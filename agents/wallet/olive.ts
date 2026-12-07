import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { decryptKeystore, encryptKeystore, keystoreDir } from "./keystore";
import type { AgentWallet } from "./store";

const askHidden = (question: string) =>
  new Promise<string>((done, fail) => {
    const input = process.stdin;
    if (!input.isTTY) return fail(new Error("Run this in a terminal, so the password can be typed"));
    process.stdout.write(question);
    input.setRawMode(true);
    input.resume();
    let typed = "";
    const onData = (chunk: Buffer) => {
      for (const ch of chunk.toString("utf8").replace(/\x1b\[20[01]~/g, "")) {
        if (ch === "\r" || ch === "\n") {
          input.setRawMode(false);
          input.pause();
          input.off("data", onData);
          process.stdout.write("\n");
          return done(typed);
        }
        if (ch === "\u0003") {
          input.setRawMode(false);
          process.stdout.write("\n");
          return fail(new Error("Stopped"));
        }
        if (ch === "\u007f" || ch === "\b") typed = typed.slice(0, -1);
        else if (ch >= " ") typed += ch;
      }
    };
    input.on("data", onData);
  });

export const moveToOlive = async (wallet: AgentWallet, name: string) => {
  const saved = wallet.read();
  if (saved.keystore) return saved.keystore;
  if (!saved.key) throw new Error("This wallet has no key to move");
  if (spawnSync("olive", ["list"], { stdio: "ignore" }).status !== 0) throw new Error("olive is not installed");
  const password = await askHidden("New keystore password (you need it if your fingerprints change): ");
  if (password.length < 8) throw new Error("Use at least 8 characters");
  if ((await askHidden("Repeat password: ")) !== password) throw new Error("The passwords do not match");
  const sealed = join(keystoreDir(), name);
  if (existsSync(sealed)) throw new Error(`olive already has a keystore named ${name}. Remove it first, so the wallet file is unchanged`);
  const json = encryptKeystore(saved.key, password);
  if (decryptKeystore(json, password) !== saved.key) throw new Error("The keystore did not check out, so the wallet file is unchanged");
  mkdirSync(keystoreDir(), { recursive: true });
  writeFileSync(sealed, json, { mode: 0o600 });
  const made = spawnSync("olive", ["enroll", name, "--password-stdin"], { input: `${password}\n`, stdio: ["pipe", "inherit", "inherit"] });
  if (made.status !== 0) {
    rmSync(sealed, { force: true });
    throw new Error("olive could not enroll the keystore, so the wallet file is unchanged");
  }
  const shown = spawnSync("olive", ["address", name], { encoding: "utf8" });
  if (!shown.stdout?.toLowerCase().includes(wallet.account.address.toLowerCase())) throw new Error("olive shows a different address, so the wallet file is unchanged");
  wallet.update(() => ({ key: undefined, keystore: name, address: wallet.account.address }));
  return name;
};
