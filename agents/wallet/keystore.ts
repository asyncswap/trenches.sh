import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes, randomUUID, scryptSync } from "node:crypto";
import { readFileSync, unlinkSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { bytesToHex, concat, keccak256, type Hex } from "viem";

type Crypto = {
  cipher: string;
  ciphertext: string;
  cipherparams: { iv: string };
  kdf: "scrypt" | "pbkdf2";
  kdfparams: { dklen: number; salt: string; n?: number; r?: number; p?: number; c?: number; prf?: string };
  mac: string;
};

const hex = (s: string) => Buffer.from(s.replace(/^0x/, ""), "hex");

export const decryptKeystore = (json: string, password: string): Hex => {
  const parsed = JSON.parse(json) as { crypto?: Crypto; Crypto?: Crypto };
  const c = parsed.crypto ?? parsed.Crypto;
  if (!c || c.cipher !== "aes-128-ctr") throw new Error("This keystore uses a cipher the wallet does not read");
  const k = c.kdfparams;
  const derived =
    c.kdf === "scrypt"
      ? scryptSync(password, hex(k.salt), k.dklen, { N: k.n!, r: k.r!, p: k.p!, maxmem: 256 * k.n! * k.r! + 1024 * 1024 })
      : pbkdf2Sync(password, hex(k.salt), k.c!, k.dklen, "sha256");
  const text = hex(c.ciphertext);
  if (keccak256(concat([derived.subarray(16, 32), text])).slice(2) !== c.mac.replace(/^0x/, "").toLowerCase()) throw new Error("The keystore password is wrong");
  const decipher = createDecipheriv("aes-128-ctr", derived.subarray(0, 16), hex(c.cipherparams.iv));
  return bytesToHex(Buffer.concat([decipher.update(text), decipher.final()]));
};

export const encryptKeystore = (key: Hex, password: string) => {
  const salt = randomBytes(32);
  const iv = randomBytes(16);
  const params = { n: 8192, r: 8, p: 1, dklen: 32 };
  const derived = scryptSync(password, salt, params.dklen, { N: params.n, r: params.r, p: params.p });
  const cipher = createCipheriv("aes-128-ctr", derived.subarray(0, 16), iv);
  const text = Buffer.concat([cipher.update(hex(key)), cipher.final()]);
  const mac = keccak256(concat([derived.subarray(16, 32), text])).slice(2);
  return JSON.stringify({ crypto: { cipher: "aes-128-ctr", cipherparams: { iv: iv.toString("hex") }, ciphertext: text.toString("hex"), kdf: "scrypt", kdfparams: { ...params, salt: salt.toString("hex") }, mac }, id: randomUUID(), version: 3 });
};

export const keystoreDir = () => process.env.FOUNDRY_KEYSTORES_DIR || join(homedir(), ".foundry", "keystores");

const unlocked = new Map<string, Hex>();

export const keyFromOlive = (account: string): Hex | undefined => {
  if (unlocked.has(account)) return unlocked.get(account);
  const file = process.env.OLIVE_PASSWORD_FILE;
  if (!file || process.env.OLIVE_ACCOUNT !== account) return undefined;
  const password = readFileSync(file, "utf8").replace(/\r?\n$/, "");
  try {
    unlinkSync(file);
  } catch {}
  const key = decryptKeystore(readFileSync(join(keystoreDir(), account), "utf8"), password);
  unlocked.set(account, key);
  return key;
};
