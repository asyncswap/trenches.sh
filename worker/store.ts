import { createRemoteJWKSet, jwtVerify } from "jose";
import type { Hex } from "viem";
import { mirrorUrl, type HouseAgent } from "../src/trade/board";
import house from "../src/trade/house-agents.json";
import { clientFor } from "./rpc";

export type Stmt = { bind: (...values: unknown[]) => Stmt; all: <T = Record<string, unknown>>() => Promise<{ results: T[] }>; first: <T = Record<string, unknown>>() => Promise<T | null>; run: () => Promise<unknown> };
export type Db = { prepare: (sql: string) => Stmt; batch: (stmts: Stmt[]) => Promise<unknown> };
export type StoreEnv = { DB?: Db; PRIVY_APP_ID?: string; DEV_USER?: string; BASE_RPC_URL?: string };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const ADDRESS = /^0x[0-9a-f]{40}$/;
const HASH = /^0x[0-9a-f]{64}$/;
const KEEP = 200;
const agentsOf = () => house.agents as HouseAgent[];

const keys = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
const jwks = (app: string) => {
  let k = keys.get(app);
  if (!k) keys.set(app, (k = createRemoteJWKSet(new URL(`https://auth.privy.io/api/v1/apps/${app}/jwks.json`))));
  return k;
};

export const userOf = async (request: Request, env: StoreEnv) => {
  if (env.DEV_USER) return env.DEV_USER;
  const token = request.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token || !env.PRIVY_APP_ID) return undefined;
  try {
    const { payload } = await jwtVerify(token, jwks(env.PRIVY_APP_ID), { issuer: "privy.io", audience: env.PRIVY_APP_ID });
    return typeof payload.sub === "string" ? payload.sub : undefined;
  } catch {
    return undefined;
  }
};

const body = async (request: Request) => {
  try {
    return (await request.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
};

const chainOf = (env: StoreEnv) => (env.DEV_USER ? 0 : 8453);

const verified = async (env: StoreEnv, hash: string, account: string) => {
  const client = env.BASE_RPC_URL ? clientFor(env.BASE_RPC_URL) : clientFor();
  const receipt = await client.getTransactionReceipt({ hash: hash as Hex });
  if (receipt.status !== "success" || receipt.from.toLowerCase() !== account) throw new Error("that trade is not from this wallet");
  return Number(receipt.blockNumber);
};

type Trade = { account: string; side: string; token: string; symbol: string; decimals: number; tokens: string; eth: string; gas: string; ethUsd: number; ts: number; hash: string };

const readTrade = (v: unknown): Trade | undefined => {
  const t = v as Partial<Trade>;
  const account = String(t.account ?? "").toLowerCase();
  const token = String(t.token ?? "").toLowerCase();
  const hash = String(t.hash ?? "").toLowerCase();
  const int = (x: unknown) => typeof x === "string" && /^\d+$/.test(x);
  if (!ADDRESS.test(account) || !ADDRESS.test(token) || !HASH.test(hash) || (t.side !== "buy" && t.side !== "sell")) return undefined;
  if (!int(t.tokens) || !int(t.eth) || !int(t.gas) || !Number.isFinite(t.ethUsd) || !Number.isFinite(t.ts) || !Number.isInteger(t.decimals)) return undefined;
  return { account, side: t.side, token, symbol: String(t.symbol ?? "").slice(0, 40), decimals: t.decimals!, tokens: t.tokens!, eth: t.eth!, gas: t.gas!, ethUsd: t.ethUsd!, ts: t.ts!, hash };
};

export const handleMe = async (request: Request, env: StoreEnv, path: string) => {
  const db = env.DB;
  if (!db) return json({ error: "storage is not set up" }, 503);
  const user = await userOf(request, env);
  if (!user) return json({ error: "log in first" }, 401);
  const now = Date.now();
  await db.prepare("INSERT INTO users (id, created_at, seen_at) VALUES (?1, ?2, ?2) ON CONFLICT (id) DO UPDATE SET seen_at = ?2").bind(user, now).run();

  if (request.method === "GET" && path === "") {
    const [plan, decisions, trades] = await Promise.all([
      db.prepare("SELECT plan FROM plans WHERE user_id = ?1").bind(user).first<{ plan: string }>(),
      db.prepare("SELECT entry FROM decisions WHERE user_id = ?1 ORDER BY ms DESC LIMIT ?2").bind(user, KEEP).all<{ entry: string }>(),
      db.prepare("SELECT * FROM trades WHERE user_id = ?1 AND chain = ?2 ORDER BY ts").bind(user, chainOf(env)).all<Record<string, unknown>>(),
    ]);
    return json({
      plan: plan ? JSON.parse(plan.plan) : null,
      decisions: decisions.results.map(r => JSON.parse(r.entry)).reverse(),
      trades: trades.results.map(r => ({ account: r.account, side: r.side, token: r.token, symbol: r.symbol, decimals: r.decimals, tokens: r.tokens, eth: r.eth, gas: r.gas, ethUsd: r.eth_usd, ts: r.ts, hash: r.hash })),
    });
  }

  if (request.method === "PUT" && path === "/plan") {
    const plan = JSON.stringify((await body(request)).plan ?? null);
    if (plan.length > 2000) return json({ error: "plan is too big" }, 400);
    await db.prepare("INSERT INTO plans (user_id, plan, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT (user_id) DO UPDATE SET plan = ?2, updated_at = ?3").bind(user, plan, now).run();
    return json({ ok: true });
  }

  if (request.method === "POST" && path === "/decisions") {
    const list = (await body(request)).decisions;
    if (!Array.isArray(list) || list.length > KEEP) return json({ error: "send up to 200 decisions" }, 400);
    const rows = list.filter(e => e && Number.isFinite(e.ms) && typeof e.kind === "string" && JSON.stringify(e).length < 4000);
    if (rows.length) await db.batch(rows.map(e => db.prepare("INSERT OR IGNORE INTO decisions (user_id, ms, kind, entry) VALUES (?1, ?2, ?3, ?4)").bind(user, e.ms, e.kind.slice(0, 20), JSON.stringify(e))));
    return json({ saved: rows.length });
  }

  if (request.method === "POST" && path === "/trades") {
    const t = readTrade((await body(request)).trade);
    if (!t) return json({ error: "that trade is not valid" }, 400);
    let block: number;
    try {
      block = await verified(env, t.hash, t.account);
    } catch (e) {
      return json({ error: (e as Error).message.split("\n")[0] }, 400);
    }
    await db.prepare("UPDATE users SET wallet = ?2 WHERE id = ?1").bind(user, t.account).run();
    await db
      .prepare("INSERT OR IGNORE INTO trades (hash, chain, user_id, account, side, token, symbol, decimals, tokens, eth, gas, eth_usd, ts, block) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)")
      .bind(t.hash, chainOf(env), user, t.account, t.side, t.token, t.symbol, t.decimals, t.tokens, t.eth, t.gas, t.ethUsd, t.ts, block)
      .run();
    return json({ ok: true });
  }

  if (request.method === "POST" && path === "/profile") {
    const p = await body(request);
    const handle = typeof p.handle === "string" && /^[A-Za-z0-9_]{1,30}$/.test(p.handle) ? p.handle : null;
    const image = typeof p.image === "string" && /^https:\/\/[^\s"']{1,300}$/.test(p.image) ? p.image : null;
    const wallet = typeof p.wallet === "string" && ADDRESS.test(p.wallet.toLowerCase()) ? p.wallet.toLowerCase() : null;
    await db.prepare("UPDATE users SET handle = ?2, image = ?3, wallet = COALESCE(?4, wallet) WHERE id = ?1").bind(user, handle, image, wallet).run();
    return json({ ok: true });
  }

  return json({ error: "not found" }, 404);
};

const short = (wallet: string | null) => (wallet ? `${wallet.slice(0, 6)}…${wallet.slice(-4)}` : null);

export const handleUsers = async (env: StoreEnv) => {
  if (!env.DB) return json({ error: "storage is not set up" }, 503);
  const { results } = await env.DB.prepare(
    "SELECT u.handle, u.image, u.wallet, u.created_at, COUNT(t.hash) AS trades FROM users u LEFT JOIN trades t ON t.user_id = u.id AND t.chain = ?1 GROUP BY u.id ORDER BY trades DESC, u.created_at LIMIT 100",
  )
    .bind(chainOf(env))
    .all<{ handle: string | null; image: string | null; wallet: string | null; created_at: number; trades: number }>();
  const users = results.map(r => ({ handle: r.handle, image: r.image, wallet: short(r.wallet), joined: r.created_at, trades: r.trades }));
  return new Response(JSON.stringify(users), { headers: { "content-type": "application/json", "cache-control": "public, max-age=30" } });
};

export const handleBoard = async (env: StoreEnv, agents = agentsOf()) => {
  if (!env.DB) return json({ error: "storage is not set up" }, 503);
  const out: Record<string, unknown[]> = {};
  for (const a of agents) {
    const { results } = await env.DB.prepare("SELECT seq, at, message, chunk FROM agent_entries WHERE topic = ?1 ORDER BY seq").bind(a.topic).all<{ seq: number; at: string; message: string; chunk: string | null }>();
    out[a.id] = results.map(r => ({ sequence_number: r.seq, consensus_timestamp: r.at, message: r.message, chunk_info: r.chunk ? JSON.parse(r.chunk) : null }));
  }
  return new Response(JSON.stringify(out), { headers: { "content-type": "application/json", "cache-control": "public, max-age=10" } });
};

export const indexTopics = async (env: StoreEnv, get: (url: string) => Promise<Response> = url => fetch(url), agents = agentsOf()) => {
  const db = env.DB;
  if (!db) return 0;
  let added = 0;
  for (const a of agents) {
    const last = await db.prepare("SELECT MAX(seq) AS seq FROM agent_entries WHERE topic = ?1").bind(a.topic).first<{ seq: number | null }>();
    let path: string | null = `/api/v1/topics/${a.topic}/messages?order=asc&limit=100&sequencenumber=gte:${(last?.seq ?? 0) + 1}`;
    for (let page = 0; path && page < 20; page++) {
      const res = await get(`${mirrorUrl(house.network)}${path}`);
      if (!res.ok) break;
      const data = (await res.json()) as { messages: { sequence_number: number; consensus_timestamp: string; message: string; chunk_info?: unknown }[]; links?: { next?: string | null } };
      if (data.messages.length) {
        await db.batch(data.messages.map(m => db.prepare("INSERT OR IGNORE INTO agent_entries (topic, seq, at, message, chunk) VALUES (?1, ?2, ?3, ?4, ?5)").bind(a.topic, m.sequence_number, m.consensus_timestamp, m.message, m.chunk_info ? JSON.stringify(m.chunk_info) : null)));
        added += data.messages.length;
      }
      path = data.messages.length ? (data.links?.next ?? null) : null;
    }
  }
  return added;
};

