import { expect, test } from "bun:test";
import { createCipheriv, randomBytes, scryptSync } from "node:crypto";
import { mkdtempSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { concat, keccak256 } from "viem";
import { decryptKeystore, keyFromOlive } from "./keystore";

const KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const seal = (password: string) => {
  const salt = randomBytes(32);
  const iv = randomBytes(16);
  const derived = scryptSync(password, salt, 32, { N: 1024, r: 8, p: 1 });
  const cipher = createCipheriv("aes-128-ctr", derived.subarray(0, 16), iv);
  const text = Buffer.concat([cipher.update(Buffer.from(KEY.slice(2), "hex")), cipher.final()]);
  return JSON.stringify({ version: 3, crypto: { cipher: "aes-128-ctr", ciphertext: text.toString("hex"), cipherparams: { iv: iv.toString("hex") }, kdf: "scrypt", kdfparams: { dklen: 32, salt: salt.toString("hex"), n: 1024, r: 8, p: 1 }, mac: keccak256(concat([derived.subarray(16, 32), text])).slice(2) } });
};

test("a Foundry keystore opens only with its password", () => {
  const json = seal("right horse");
  expect(decryptKeystore(json, "right horse")).toBe(KEY);
  expect(() => decryptKeystore(json, "wrong")).toThrow("password is wrong");
});

test("the key comes from olive's password file, which is removed once read", () => {
  const dir = mkdtempSync(join(tmpdir(), "olive-"));
  writeFileSync(join(dir, "trenches-x"), seal("pw"));
  const file = join(dir, "password");
  writeFileSync(file, "pw\n");
  Object.assign(process.env, { FOUNDRY_KEYSTORES_DIR: dir, OLIVE_ACCOUNT: "trenches-x", OLIVE_PASSWORD_FILE: file });
  expect(keyFromOlive("other")).toBeUndefined();
  expect(keyFromOlive("trenches-x")).toBe(KEY);
  expect(existsSync(file)).toBe(false);
  expect(keyFromOlive("trenches-x")).toBe(KEY);
  for (const k of ["FOUNDRY_KEYSTORES_DIR", "OLIVE_ACCOUNT", "OLIVE_PASSWORD_FILE"]) delete process.env[k];
});
