import { erc20Abi, formatUnits, parseEventLogs, type Address, type Hex } from "viem";
import { CANDLES } from "../src/trade/candles";
import { CHOICES } from "../src/trade/plan";
import { REASON_LIMIT, validAmount } from "../src/trade/proposal";
import { readReceipt } from "../src/trade/receipt";
import { longZero, rpc as hederaRpc } from "../src/trade/saucer";
import { addKey, planOf, proveWallet, random, digest, saveEntry, saveProposal, traderKey, type AgentRef } from "./agents";
import { HEDERA_MAX_HBAR, TOKEN_ID, hederaPools, saveHederaTrade } from "./hedera";
import { nameAgent, saveConsent, type NamesEnv } from "./names";
import { EVM, isEvmKey, type EvmKey } from "../src/trade/chains";
import { ownClient } from "./rpc";
import { chainOf, type Db, type StoreEnv } from "./store";

const WALLET_KEY = /^w_[0-9a-f]{48}$/;
const HASH = /^0x[0-9a-f]{64}$/;
const POOL = /^0x([0-9a-f]{40}|[0-9a-f]{64})$/;
const ADDRESS = /^0x[0-9a-f]{40}$/;
export const WALLET_APPS = ["Claude Code", "Codex"];

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const clean = (v: unknown, most: number) => (typeof v === "string" ? v.replace(/\p{Cc}+/gu, " ").trim().slice(0, most) : "");
const oneOf = <T extends string>(list: readonly T[], v: unknown) => (list.includes(v as T) ? (v as T) : undefined);

export const newWalletKey = async (db: Db, user: string, id: string) => {
  const key = `w_${random(24)}`;
  const agent = await db.prepare("SELECT app, wallet_key FROM agents WHERE id = ?1 AND user_id = ?2 AND removed_at IS NULL").bind(id, user).first<{ app: string; wallet_key: string | null }>();
  if (!agent) throw new Error("that agent was removed");
  if (!WALLET_APPS.includes(agent.app)) throw new Error(`only ${WALLET_APPS.join(" and ")} can have a wallet`);
  if (agent.wallet_key) await addKey(db, id, "wallet", await digest(key));
  else await db.prepare("UPDATE agents SET wallet_key = ?3 WHERE id = ?1 AND user_id = ?2").bind(id, user, await digest(key)).run();
  return { key };
};

export const switchWallet = (db: Db, user: string, id: string, on: boolean) => db.prepare("UPDATE agents SET wallet_on = ?3 WHERE id = ?1 AND user_id = ?2").bind(id, user, on ? 1 : 0).run();

export const ownerWallet = async (db: Db, user: string) =>
  (
    await db
      .prepare("SELECT COALESCE((SELECT address FROM wallets WHERE user_id = ?1 AND address NOT IN (SELECT wallet FROM agents WHERE wallet IS NOT NULL) ORDER BY proved_at DESC LIMIT 1), (SELECT wallet FROM users WHERE id = ?1)) AS address")
      .bind(user)
      .first<{ address: string | null }>()
  )?.address ?? null;

type Found = AgentRef & { wallet: string | null; on: boolean };

const agentByWalletKey = async (db: Db, key: string): Promise<Found | undefined> => {
  if (!WALLET_KEY.test(key)) return undefined;
  const row = await db.prepare("SELECT id, user_id, app, wallet, wallet_on FROM agents WHERE removed_at IS NULL AND (wallet_key = ?1 OR id = (SELECT agent_id FROM agent_keys WHERE key_hash = ?1 AND kind = 'wallet'))").bind(await digest(key)).first<{ id: string; user_id: string; app: string; wallet: string | null; wallet_on: number }>();
  return row ? { id: row.id, user: row.user_id, app: row.app, wallet: row.wallet, on: row.wallet_on === 1 } : undefined;
};

const tokenOf = async (env: StoreEnv, token: string, key: EvmKey) => {
  const client = ownClient(env, key);
  const [symbol, decimals] = await Promise.all([
    client.readContract({ address: token as Address, abi: erc20Abi, functionName: "symbol" }),
    client.readContract({ address: token as Address, abi: erc20Abi, functionName: "decimals" }),
  ]);
  return { symbol: clean(symbol, 40), decimals };
};

type Input = Record<string, unknown>;

const saveBase = async (env: StoreEnv, db: Db, agent: Found & { wallet: string }, p: Input, now: number) => {
  const [hash, token, pool] = [p.hash, p.token, p.pool].map(v => String(v ?? "").toLowerCase()) as [string, string, string];
  const side = oneOf(["buy", "sell"] as const, p.side);
  const amount = String(p.amount ?? "");
  const reason = clean(p.reason, REASON_LIMIT);
  if (!HASH.test(hash) || !ADDRESS.test(token) || !POOL.test(pool) || !side || !reason || !validAmount(side, amount)) throw new Error("that trade is not valid");
  const chain = EVM[isEvmKey(p.network) ? p.network : "base"];
  if (await db.prepare("SELECT hash FROM trades WHERE hash = ?1 AND agent_id IS NOT NULL").bind(hash).first()) return;
  const [read, coin] = await Promise.all([readReceipt(ownClient(env, chain.key), side, token, agent.wallet, hash), tokenOf(env, token, chain.key)]);
  const [strategy, candle] = [oneOf(CHOICES, p.strategy), oneOf(CANDLES, p.candle)];
  const id = await saveProposal(db, agent, { pool, side, amount, reason, strategy, candle, at: now, ...(chain.id !== 8453 ? { chain: chain.id } : {}) }, token, coin.symbol, "approved");
  const saved = await db
    .prepare(
      "INSERT INTO trades (hash, chain, user_id, account, side, token, symbol, decimals, tokens, eth, gas, eth_usd, ts, block, agent_id, proposal_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16) ON CONFLICT (hash) DO UPDATE SET user_id = ?3, agent_id = ?15, proposal_id = ?16 WHERE trades.agent_id IS NULL RETURNING hash",
    )
    .bind(hash, chain.id === 8453 ? chainOf(env) : chain.id, agent.user, agent.wallet, side, token, coin.symbol, coin.decimals, read.tokens, read.eth, read.gas, read.ethUsd, read.ts, read.block, agent.id, id)
    .first();
  if (!saved) return void (await db.prepare("DELETE FROM proposals WHERE id = ?1").bind(id).run());
  const eth = Number(Number(formatUnits(BigInt(read.eth), 18)).toPrecision(4));
  await saveEntry(db, agent, { action: side, symbol: coin.symbol, reason, strategy, candle, detail: side === "buy" ? `bought with ${eth} ETH from its own wallet` : `sold for ${eth} ETH from its own wallet`, link: { href: `${chain.explorer}/tx/${hash}`, text: chain.explorerName } }, now);
};

const saveHedera = async (db: Db, agent: Found & { wallet: string }, p: Input) => {
  const hash = String(p.hash ?? "").toLowerCase() as Hex;
  const tokenId = String(p.tokenId ?? "");
  const side = oneOf(["buy", "sell"] as const, p.side);
  const amount = Number(p.amount);
  const reason = clean(p.reason, REASON_LIMIT);
  if (!HASH.test(hash) || !TOKEN_ID.test(tokenId) || !side || !reason || !(amount > 0) || amount > (side === "buy" ? HEDERA_MAX_HBAR : 100)) throw new Error("that trade is not valid");
  if (await db.prepare("SELECT id FROM hedera_trades WHERE tx_id = ?1").bind(hash).first()) return;
  const [receipt, pool] = await Promise.all([hederaRpc.getTransactionReceipt({ hash }), hederaPools(0).then(list => list.find(t => t.tokenId === tokenId))]);
  if (!pool) throw new Error("no SaucerSwap pool with HBAR for that token");
  if (receipt.status !== "success" || receipt.from.toLowerCase() !== agent.wallet) throw new Error("that transaction is not a trade from this wallet");
  const moved = parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs: receipt.logs }).filter(l => l.address.toLowerCase() === longZero(tokenId));
  if (!moved.length) throw new Error("that transaction did not trade this token");
  const received = /^\d+(\.\d+)?$/.test(String(p.received ?? "")) ? `${p.received} ${side === "buy" ? pool.symbol : "HBAR"}` : undefined;
  await saveHederaTrade(db, agent, { tokenId, symbol: pool.symbol, fee: pool.fee, hbar: side === "buy" ? amount : 0, pct: side === "sell" ? amount : undefined, reason, side, done: { txId: hash, received } });
};

export const handleAgentWallet = async (request: Request, env: NamesEnv, path: string, now = Date.now()) => {
  const db = env.DB;
  if (!db) return json({ error: "storage is not set up" }, 503);
  const agent = await agentByWalletKey(db, request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "");
  if (!agent) return json({ error: "This wallet is no longer linked. Open the agent's wallet on trenches and set it up again." }, 403);
  try {
    if (request.method === "GET" && path === "") {
      const [owner, plan, file] = await Promise.all([ownerWallet(db, agent.user), planOf(db, agent.user), traderKey(agent.user, agent.app)]);
      const ens = agent.wallet && owner ? await nameAgent(env, { ...agent, wallet: agent.wallet }, owner, now) : undefined;
      return json({ app: agent.app, file, owner, wallet: agent.wallet, on: agent.on, maxEth: plan.max, maxHbar: HEDERA_MAX_HBAR, sendProfits: plan.sendProfits === true, ens });
    }
    if (request.method !== "POST") return json({ error: "not found" }, 404);
    const p = ((await request.json().catch(() => null)) ?? {}) as Input;
    if (path === "/wallet") {
      const address = String(p.address ?? "").toLowerCase();
      if (!ADDRESS.test(address) || !Number.isSafeInteger(p.at)) return json({ error: "send a wallet and a time" }, 400);
      const taken = await db.prepare("SELECT user_id FROM wallets WHERE address = ?1").bind(address).first<{ user_id: string }>();
      if (taken && taken.user_id !== agent.user) return json({ error: "that wallet belongs to another account" }, 400);
      const proved = await proveWallet(env, agent.user, { address, at: p.at as number, signature: p.signature }, now);
      if ("ok" in proved) await db.prepare("UPDATE agents SET wallet = ?2 WHERE id = ?1").bind(agent.id, address).run();
      return json(proved);
    }
    if (!agent.wallet) return json({ error: "link the wallet first" }, 400);
    const linked = { ...agent, wallet: agent.wallet };
    if (path === "/name") return json((await saveConsent(env, linked, p, now), { ok: true }));
    if (path === "/trade") return json((await saveBase(env, db, linked, p, now), { ok: true }));
    if (path === "/hedera") return json((await saveHedera(db, linked, p), { ok: true }));
    return json({ error: "not found" }, 404);
  } catch (e) {
    return json({ error: (e as Error).message.split("\n")[0] }, 400);
  }
};
