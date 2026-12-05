import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Address, Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import type { Position } from "./profits";

export type Report = { path: "/trade" | "/hedera"; body: Record<string, unknown> };
export type Saved = { key: Hex; link: string; owner: Address; coins: Address[]; hedera: string[]; unsent: Report[]; positions?: Record<string, Position>; pools?: Record<string, string> };

const ETH = "0x0000000000000000000000000000000000000000" as Address;
const folder = process.env.TRENCHES_WALLET_DIR || join(homedir(), ".trenches", "agents");

export const openWallet = (name: string, owner: Address, link: string) => {
  if (!/^[0-9a-f]{16}$/.test(name)) throw new Error("trenches sent a bad wallet name");
  const file = join(folder, `${name}.json`);
  const save = (saved: Saved) => {
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    const draft = `${file}.${process.pid}`;
    writeFileSync(draft, JSON.stringify(saved, null, 2), { mode: 0o600 });
    chmodSync(draft, 0o600);
    renameSync(draft, file);
  };
  const read = (): Saved => JSON.parse(readFileSync(file, "utf8"));
  if (!existsSync(file)) save({ key: generatePrivateKey(), link, owner, coins: [], hedera: [], unsent: [] });
  else if (read().link !== link) save({ ...read(), link });
  return {
    file,
    account: privateKeyToAccount(read().key),
    owner: read().owner,
    read,
    update: (change: (saved: Saved) => Partial<Saved>) => {
      const now = read();
      save({ ...now, ...change(now) });
    },
  };
};

export const savedWallet = (link: string) => {
  const files = existsSync(folder) ? readdirSync(folder).filter(f => f.endsWith(".json")) : [];
  const file = files.find(f => (JSON.parse(readFileSync(join(folder, f), "utf8")) as Saved).link === link);
  return file ? openWallet(file.slice(0, -".json".length), ETH, link) : undefined;
};

export type AgentWallet = ReturnType<typeof openWallet>;
