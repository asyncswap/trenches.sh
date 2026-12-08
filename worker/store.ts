import { askStarter, starterOf } from "./hedera-starter";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { mirrorUrl, type HouseAgent } from "../src/trade/board";
import type { LedgerTrade } from "../src/trade/fills";
import house from "../src/trade/house-agents.json";
import { readReceipt } from "../src/trade/receipt";
import { agentTrades, addAgent, answerProposal, connections, proposalFor, proveWallet, removeAgent, scoreKey, traderDetail, traderKey, tradeScores } from "./agents";
import { answerHederaTrade, buyOnHedera, hederaTrade, hederaTradesOf, sellOnHedera } from "./hedera";
import { cardsOf } from "./cards";
import { newWalletKey, switchWallet } from "./agent-wallet";
import { namesOf } from "./names";
import { pictureUrl, savePicture } from "./pictures";
import { EVM, evmById } from "../src/trade/chains";
import { ownClient } from "./rpc";

export type Stmt = { bind: (...values: unknown[]) => Stmt; all: <T = Record<string, unknown>>() => Promise<{ results: T[] }>; first: <T = Record<string, unknown>>() => Promise<T | null>; run: () => Promise<unknown> };
export type Db = { prepare: (sql: string) => Stmt; batch: (stmts: Stmt[]) => Promise<unknown> };
export type StoreEnv = { DB?: Db; PRIVY_APP_ID?: string; DEV_USER?: string; BASE_RPC_URL?: string; ETH_RPC_URL?: string; ENS_PARENT?: string };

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

const xHandleOf = async (token: unknown, user: string, env: StoreEnv) => {
  if (typeof token !== "string" || !env.PRIVY_APP_ID) return undefined;
  try {
    const { payload } = await jwtVerify(token, jwks(env.PRIVY_APP_ID), { issuer: "privy.io", audience: env.PRIVY_APP_ID, subject: user });
    const accounts = (typeof payload.linked_accounts === "string" ? JSON.parse(payload.linked_accounts) : payload.linked_accounts) as { type: string; username?: string }[];
    const handle = accounts.find(a => a.type === "twitter_oauth")?.username;
    return handle && /^[A-Za-z0-9_]{1,30}$/.test(handle) ? handle : undefined;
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

export const chainOf = (env: StoreEnv) => (env.DEV_USER ? 0 : 8453);
const OFF_BASE = Object.values(EVM).filter(c => c.id !== 8453).map(c => c.id);
const offBase = (chain: unknown) => typeof chain === "number" && chain !== 8453 && OFF_BASE.includes(chain);

const readTrade = (v: unknown): LedgerTrade | undefined => {
  const t = (v ?? {}) as Partial<LedgerTrade>;
  const account = String(t.account ?? "").toLowerCase();
  const token = String(t.token ?? "").toLowerCase();
  const hash = String(t.hash ?? "").toLowerCase();
  const int = (x: unknown) => typeof x === "string" && /^\d+$/.test(x);
  if (!ADDRESS.test(account) || !ADDRESS.test(token) || !HASH.test(hash) || (t.side !== "buy" && t.side !== "sell")) return undefined;
  if (!int(t.tokens) || !int(t.eth) || !int(t.gas) || !Number.isFinite(t.ethUsd) || !Number.isFinite(t.ts) || !Number.isInteger(t.decimals)) return undefined;
  if (t.chain !== undefined && !evmById(t.chain)) return undefined;
  return { account, side: t.side, token, symbol: String(t.symbol ?? "").slice(0, 40), decimals: t.decimals!, tokens: t.tokens!, eth: t.eth!, gas: t.gas!, ethUsd: t.ethUsd!, ts: t.ts!, hash, proposal: typeof t.proposal === "string" ? t.proposal : undefined, chain: t.chain };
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
      db.prepare(`SELECT * FROM trades WHERE user_id = ?1 AND (chain = ?2 OR chain IN (${OFF_BASE.join(", ")})) ORDER BY ts, block, rowid`).bind(user, chainOf(env)).all<Record<string, unknown>>(),
    ]);
    return json({
      plan: plan ? JSON.parse(plan.plan) : null,
      decisions: decisions.results.map(r => JSON.parse(r.entry)).reverse(),
      trades: trades.results.map(r => ({ account: r.account, side: r.side, token: r.token, symbol: r.symbol, decimals: r.decimals, tokens: r.tokens, eth: r.eth, gas: r.gas, ethUsd: r.eth_usd, ts: r.ts, hash: r.hash, ...(offBase(r.chain) ? { chain: r.chain } : {}) })),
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
    let read: Awaited<ReturnType<typeof readReceipt>>;
    try {
      const reader = ownClient(env, evmById(t.chain ?? 8453)!.key);
      read = await readReceipt(reader, t.side, t.token, t.account, t.hash);
    } catch (e) {
      return json({ error: (e as Error).message.split("\n")[0] }, 400);
    }
    const trade = { ...t, ...read };
    const from = await proposalFor(db, user, trade, !env.DEV_USER);
    await db
      .prepare(
        `INSERT INTO trades (hash, chain, user_id, account, side, token, symbol, decimals, tokens, eth, gas, eth_usd, ts, block, agent_id, proposal_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)
         ON CONFLICT (hash) DO UPDATE SET user_id = ?3, account = ?4, side = ?5, token = ?6, symbol = ?7, decimals = ?8, tokens = ?9, eth = ?10, gas = ?11, eth_usd = ?12, ts = ?13, agent_id = ?15, proposal_id = ?16
         WHERE EXISTS (SELECT 1 FROM wallets WHERE address = ?4 AND user_id = ?3) AND (trades.user_id <> ?3 OR trades.agent_id IS NULL)`,
      )
      .bind(trade.hash, offBase(t.chain) ? t.chain : chainOf(env), user, trade.account, trade.side, trade.token, trade.symbol, trade.decimals, trade.tokens, trade.eth, trade.gas, trade.ethUsd, trade.ts, trade.block, from?.agent ?? null, from?.id ?? null)
      .run();
    return json({ ok: true });
  }

  if (request.method === "POST" && path === "/profile") {
    const p = await body(request);
    const handle = typeof p.handle === "string" && /^[A-Za-z0-9_]{1,30}$/.test(p.handle) ? p.handle : null;
    const image = pictureUrl(p.image);
    const wallet = typeof p.wallet === "string" && ADDRESS.test(p.wallet.toLowerCase()) ? p.wallet.toLowerCase() : null;
    await db.prepare("UPDATE users SET handle = ?2, image = ?3, wallet = COALESCE(?4, wallet) WHERE id = ?1").bind(user, handle, image, wallet).run();
    const proved = env.DEV_USER ? handle : await xHandleOf(p.identity, user, env);
    if (proved) await db.prepare("UPDATE users SET x_handle = ?2 WHERE id = ?1").bind(user, proved).run();
    await savePicture(db, user, image).catch(e => console.warn("picture", (e as Error).message));
    return json({ ok: true });
  }

  try {
    if (request.method === "GET" && path === "/agents") return json({ ...(await connections(db, user, now)), trades: await agentTrades(db, user, chainOf(env)), names: await namesOf(db, user), ens: env.ENS_PARENT ?? null });
    if (request.method === "POST" && path === "/agents") return json(await addAgent(db, user, (await body(request)).app, now));
    if (request.method === "POST" && /^\/agents\/[0-9a-f]+\/wallet$/.test(path)) return json(await newWalletKey(db, user, path.split("/")[2]!));
    if (request.method === "PUT" && /^\/agents\/[0-9a-f]+\/wallet$/.test(path)) {
      await switchWallet(db, user, path.split("/")[2]!, (await body(request)).on === true);
      return json({ ok: true });
    }
    if (request.method === "DELETE" && path.startsWith("/agents/")) {
      await removeAgent(db, user, path.slice("/agents/".length), now);
      return json({ ok: true });
    }
    if (request.method === "GET" && path === "/cards") return json(await cardsOf(db, user, chainOf(env)));
    if (request.method === "GET" && path === "/hedera") return json(await hederaTradesOf(db, user));
    if (request.method === "GET" && path.startsWith("/hedera/")) {
      const t = await hederaTrade(db, user, path.slice("/hedera/".length));
      return t ? json(t) : json({ error: "not found" }, 404);
    }
    if (request.method === "GET" && path === "/hedera/starter") return json((await starterOf(db, user)) ?? null);
    if (request.method === "POST" && path === "/hedera/starter") {
      const p = await body(request);
      return json(await askStarter(db, user, typeof p.address === "string" ? p.address : undefined));
    }
    if (request.method === "POST" && path === "/hedera/sell") {
      const p = await body(request);
      return json({ id: await sellOnHedera(db, user, String(p.tokenId ?? ""), Number(p.pct)) });
    }
    if (request.method === "POST" && path === "/hedera/buy") {
      const p = await body(request);
      return json({ id: await buyOnHedera(db, user, String(p.tokenId ?? ""), Number(p.hbar)) });
    }
    if (request.method === "POST" && path === "/hedera") {
      const p = await body(request);
      if (typeof p.id !== "string" || (p.answer !== "approved" && p.answer !== "rejected")) return json({ error: "send an id and an answer" }, 400);
      await answerHederaTrade(db, user, p.id, p.answer);
      return json({ ok: true });
    }
    if (request.method === "POST" && path === "/proposals") {
      const p = await body(request);
      if (typeof p.id !== "string" || (p.answer !== "approved" && p.answer !== "rejected")) return json({ error: "send an id and an answer" }, 400);
      await answerProposal(db, user, p.id, p.answer);
      return json({ ok: true });
    }
    if (request.method === "POST" && path === "/wallet") {
      const p = await body(request);
      const address = String(p.address ?? "").toLowerCase();
      if (!ADDRESS.test(address) || !Number.isSafeInteger(p.at)) return json({ error: "send a wallet and a time" }, 400);
      return json(await proveWallet(env, user, { address, at: p.at as number, signature: p.signature }, now));
    }
  } catch (e) {
    return json({ error: (e as Error).message.split("\n")[0] }, 400);
  }

  return json({ error: "not found" }, 404);
};

const short = (wallet: string | null) => (wallet ? `${wallet.slice(0, 6)}…${wallet.slice(-4)}` : null);

export type BoardMember = { key: string; ens?: string | null; handle: string | null; image: string | null; wallet: string | null; joined: number; id: string | null; agent: string | null; seen: number | null; strategy: string | null; candle: string | null; trades: number; holds: string[]; returnPct: number | null; winRatePct: number | null; wins?: number; sells?: number };

type BoardRow = Omit<BoardMember, "key"> & { user: string };

export const leaderboard = async (db: Db, chain: number): Promise<BoardMember[]> => {
  const [users, agents, scores, live] = await Promise.all([
    db
      .prepare(
        "SELECT u.id, u.handle, COALESCE((SELECT '/api/picture/' || p.id FROM pictures p WHERE p.user_id = u.id AND p.source = u.image), u.image) AS image, u.created_at, (SELECT address FROM wallets w WHERE w.user_id = u.id AND w.address NOT IN (SELECT wallet FROM agents WHERE wallet IS NOT NULL) ORDER BY proved_at DESC LIMIT 1) AS wallet, (SELECT COUNT(*) FROM trades t JOIN wallets w ON w.address = t.account AND w.user_id = t.user_id WHERE t.user_id = u.id AND t.chain = ?1) AS trades FROM users u ORDER BY trades DESC, u.created_at LIMIT 100",
      )
      .bind(chain)
      .all<{ id: string; handle: string | null; image: string | null; wallet: string | null; created_at: number; trades: number }>(),
    db
      .prepare(
        "SELECT a.id, a.user_id, a.app, a.created_at, a.seen_at, a.removed_at, (SELECT strategy FROM proposals p WHERE p.agent_id = a.id ORDER BY at DESC LIMIT 1) AS strategy, (SELECT candle FROM proposals p WHERE p.agent_id = a.id ORDER BY at DESC LIMIT 1) AS candle FROM agents a WHERE a.last IS NOT NULL ORDER BY a.removed_at IS NOT NULL, a.seen_at DESC LIMIT 500",
      )
      .all<{ id: string; user_id: string; app: string; created_at: number; seen_at: number; removed_at: number | null; strategy: string | null; candle: string | null }>(),
    tradeScores(db, chain),
    db.prepare("SELECT user_id, app, name FROM names WHERE status = 'live'").all<{ user_id: string; app: string; name: string }>(),
  ]);
  const names = new Map(live.results.map(n => [scoreKey(n.user_id, n.app || null), n.name]));
  const none = { trades: 0, holds: [], returnPct: null, winRatePct: null };
  const rows = users.results.flatMap((u): BoardRow[] => {
    const scoreOf = (app: string | null) => {
      const score = scores.get(scoreKey(u.id, app));
      return score && { trades: score.trades, holds: score.holds, returnPct: score.returnPct, winRatePct: score.winRatePct, wins: score.wins, sells: score.sells };
    };
    const who = { user: u.id, handle: u.handle, image: u.image, wallet: short(u.wallet) };
    const links = Map.groupBy(agents.results.filter(a => a.user_id === u.id), a => a.app);
    const byAgent = [...links].flatMap(([app, [a, ...older]]): BoardRow[] => {
      const score = scoreOf(app);
      if (a!.removed_at !== null && !score) return [];
      const joined = Math.min(a!.created_at, ...(score ? older.map(o => o.created_at) : []));
      return [{ ...who, joined, id: a!.id, agent: app, seen: a!.removed_at === null ? a!.seen_at : null, strategy: a!.strategy, candle: a!.candle, ...(score ?? none) }];
    });
    const byHand = scoreOf(null);
    if (byAgent.length && !byHand) return byAgent;
    return [...byAgent, { ...who, joined: u.created_at, id: null, agent: null, seen: null, strategy: null, candle: null, ...(byHand ?? none) }];
  });
  rows.sort((a, b) => (b.returnPct ?? -Infinity) - (a.returnPct ?? -Infinity) || (b.seen ?? 0) - (a.seen ?? 0) || b.trades - a.trades || 0);
  return Promise.all(rows.map(async ({ user, ...r }) => ({ key: await traderKey(user, r.agent), ens: names.get(scoreKey(user, r.agent)) ?? null, ...r })));
};

export const boardForAgents = (rows: BoardMember[], limit: number) =>
  rows.slice(0, limit).map((r, i) => ({
    rank: i + 1,
    key: r.key,
    trader: r.ens ?? (r.handle ? `@${r.handle}` : r.wallet),
    agent: r.agent ?? "by hand",
    returnPct: r.returnPct,
    winRatePct: r.winRatePct,
    trades: r.trades,
    holds: r.holds,
    strategy: r.strategy,
    candle: r.candle,
    lastSeen: r.seen,
  }));

export const handleUsers = async (env: StoreEnv) => {
  if (!env.DB) return json({ error: "storage is not set up" }, 503);
  return new Response(JSON.stringify(await leaderboard(env.DB, chainOf(env))), { headers: { "content-type": "application/json", "cache-control": "public, max-age=10" } });
};

export const handleTrader = async (env: StoreEnv, key: string) => {
  if (!env.DB) return json({ error: "storage is not set up" }, 503);
  if (!/^[0-9a-f]{16}$/.test(key)) return json({ error: "send the key of a leaderboard row" }, 400);
  return new Response(JSON.stringify(await traderDetail(env.DB, chainOf(env), key)), { headers: { "content-type": "application/json", "cache-control": "public, max-age=10" } });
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

