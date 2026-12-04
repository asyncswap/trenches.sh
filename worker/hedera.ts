import { claimStarter, finishStarter, pendingStarters } from "./hedera-starter";
import { progress } from "../src/trade/hederaTrades";
import type { AgentRef } from "./agents";
import type { Db } from "./store";

export const SAUCERSWAP_API = "https://test-api.saucerswap.finance";
export const WHBAR = "0.0.15058";
export const HEDERA_MAX_HBAR = 25;
export const TOKEN_ID = /^0\.0\.\d{1,12}$/;

type ApiToken = { id: string; symbol: string; name: string; decimals: number; priceUsd: number };
type ApiPool = { tokenA: ApiToken; tokenB: ApiToken; fee: number; liquidity: string; amountA: string; amountB: string };

export type HederaPool = { tokenId: string; symbol: string; name: string; decimals: number; priceUsd: number; fee: number; hbarDepth: number };

export const hederaPools = async (minHbarDepth = 100, get: typeof fetch = fetch): Promise<HederaPool[]> => {
  const res = await get(`${SAUCERSWAP_API}/v2/pools`);
  if (!res.ok) throw new Error(`SaucerSwap pools ${res.status}`);
  const best = new Map<string, HederaPool>();
  for (const pool of (await res.json()) as ApiPool[]) {
    const hbarIsA = pool.tokenA.id === WHBAR;
    if (!hbarIsA && pool.tokenB.id !== WHBAR) continue;
    const token = hbarIsA ? pool.tokenB : pool.tokenA;
    const hbarDepth = Number(hbarIsA ? pool.amountA : pool.amountB) / 1e8;
    if (BigInt(pool.liquidity) === 0n || hbarDepth < minHbarDepth) continue;
    const held = best.get(token.id);
    if (held && held.hbarDepth >= hbarDepth) continue;
    best.set(token.id, { tokenId: token.id, symbol: token.symbol.trim(), name: token.name.trim(), decimals: token.decimals, priceUsd: token.priceUsd, fee: pool.fee, hbarDepth: Math.round(hbarDepth) });
  }
  return [...best.values()].sort((a, b) => b.hbarDepth - a.hbarDepth);
};

const MIRROR = "https://testnet.mirrornode.hedera.com/api/v1";

export type HederaAccount = { account: string | null; evm: string | null; hbar: number; hbarUsd: number; tokens: { tokenId: string; balance: string }[]; missing?: boolean; agent?: boolean };

const EVM = /^0x[0-9a-fA-F]{40}$/;

export const hederaAccount = async (id: string | undefined, get: typeof fetch = fetch): Promise<HederaAccount> => {
  const prices = (await get(`${SAUCERSWAP_API}/tokens`).then(r => (r.ok ? r.json() : [])).catch(() => [])) as { id: string; priceUsd: number }[];
  const hbarUsd = prices.find(t => t.id === WHBAR)?.priceUsd ?? 0;
  if (!id || !(TOKEN_ID.test(id) || EVM.test(id))) return { account: null, evm: null, hbar: 0, hbarUsd, tokens: [] };
  const res = await get(`${MIRROR}/accounts/${id}`);
  if (res.status === 404) return { account: null, evm: EVM.test(id) ? id : null, hbar: 0, hbarUsd, tokens: [], missing: true };
  if (!res.ok) throw new Error(`mirror node ${res.status}`);
  const a = (await res.json()) as { account: string; evm_address?: string; balance: { balance: number; tokens: { token_id: string; balance: number }[] } };
  return { account: a.account, evm: a.evm_address ?? null, hbar: a.balance.balance / 1e8, hbarUsd, tokens: a.balance.tokens.map(t => ({ tokenId: t.token_id, balance: String(t.balance) })) };
};

export const hederaAccountRoute = async (request: Request, agentId: string | undefined) => {
  const wanted = new URL(request.url).searchParams.get("id") ?? undefined;
  const id = wanted && EVM.test(wanted) ? wanted : agentId;
  try {
    return Response.json({ ...(await hederaAccount(id)), agent: id === agentId }, { headers: { "cache-control": "public, max-age=10" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
};

export const hederaPoolsRoute = async () => {
  try {
    return new Response(JSON.stringify(await hederaPools(100)), { headers: { "content-type": "application/json", "cache-control": "public, max-age=15" } });
  } catch (e) {
    return new Response(JSON.stringify({ error: (e as Error).message }), { status: 502, headers: { "content-type": "application/json" } });
  }
};

export type HederaTrade = {
  id: string;
  agent: string | null;
  app: string;
  tokenId: string;
  symbol: string;
  fee: number;
  hbar: number;
  reason: string;
  at: number;
  answer: string | null;
  status: string | null;
  txId: string | null;
  received: string | null;
  error: string | null;
  topicSeq: number | null;
  side: "buy" | "sell";
  pct: number | null;
};

const COLUMNS =
  "h.id, h.agent_id AS agent, COALESCE(a.app, 'you') AS app, h.token_id AS tokenId, h.symbol, h.fee, h.hbar, h.reason, h.at, h.answer, h.status, h.tx_id AS txId, h.received, h.error, h.topic_seq AS topicSeq, h.side, h.pct";

const random = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, "0")).join("");

export const saveHederaTrade = async (db: Db, agent: AgentRef, t: { tokenId: string; symbol: string; fee: number; hbar: number; reason: string; side?: "buy" | "sell"; pct?: number; done?: { txId: string; received?: string } }, now = Date.now()) => {
  const id = random();
  await db
    .prepare("INSERT INTO hedera_trades (id, agent_id, user_id, token_id, symbol, fee, hbar, reason, at, side, pct, answer, answered_at, status, tx_id, received) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)")
    .bind(id, agent.id, agent.user, t.tokenId, t.symbol, t.fee, t.hbar, t.reason, now, t.side ?? "buy", t.pct ?? null, t.done ? "approved" : null, t.done ? now : null, t.done ? "done" : null, t.done?.txId ?? null, t.done?.received ?? null)
    .run();
  return id;
};

export const sellOnHedera = async (db: Db, user: string, tokenId: string, pct: number, now = Date.now()) => {
  if (!TOKEN_ID.test(tokenId)) throw new Error("send a Hedera token id");
  if (!(pct > 0) || pct > 100) throw new Error("sell more than 0 and up to 100 percent");
  const pool = (await hederaPools(0)).find(p => p.tokenId === tokenId);
  if (!pool) throw new Error("no SaucerSwap pool with HBAR for that token");
  const id = random();
  await db
    .prepare("INSERT INTO hedera_trades (id, agent_id, user_id, token_id, symbol, fee, hbar, reason, at, answer, answered_at, side, pct) VALUES (?1, NULL, ?2, ?3, ?4, ?5, 0, ?6, ?7, 'approved', ?7, 'sell', ?8)")
    .bind(id, user, tokenId, pool.symbol, pool.fee, `sell ${pct}% from trenches`, now, pct)
    .run();
  return id;
};

export const buyOnHedera = async (db: Db, user: string, tokenId: string, hbar: number, now = Date.now()) => {
  if (!TOKEN_ID.test(tokenId)) throw new Error("send a Hedera token id");
  if (!(hbar > 0) || hbar > HEDERA_MAX_HBAR) throw new Error(`spend more than 0 and up to ${HEDERA_MAX_HBAR} HBAR`);
  const pool = (await hederaPools(0)).find(p => p.tokenId === tokenId);
  if (!pool) throw new Error("no SaucerSwap pool with HBAR for that token");
  const id = random();
  await db
    .prepare("INSERT INTO hedera_trades (id, agent_id, user_id, token_id, symbol, fee, hbar, reason, at, answer, answered_at) VALUES (?1, NULL, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'approved', ?8)")
    .bind(id, user, tokenId, pool.symbol.slice(0, 40), pool.fee, hbar, "bought from the dashboard", now)
    .run();
  return id;
};

export const hederaReport = (trades: HederaTrade[], now = Date.now()) =>
  trades.map(t => ({
    trade: t.side === "buy" ? `buy ${t.symbol} with ${t.hbar} HBAR` : `sell ${t.pct}% of ${t.symbol}`,
    tokenId: t.tokenId,
    from: t.app,
    minutesAgo: Math.round((now - t.at) / 60_000),
    result: t.answer === "rejected" ? "the user said no" : progress(t),
    ...(t.txId ? { transaction: `https://hashscan.io/testnet/transaction/${t.txId}` } : {}),
  }));

export const hederaHoldings = async (id: string | undefined) => {
  const [a, pools] = await Promise.all([hederaAccount(id), hederaPools(0)]);
  return {
    account: a.account,
    hbar: a.hbar,
    tokens: a.tokens.flatMap(t => {
      const pool = pools.find(p => p.tokenId === t.tokenId);
      const amount = pool ? Number(t.balance) / 10 ** pool.decimals : 0;
      return pool && amount > 0 ? [{ tokenId: t.tokenId, symbol: pool.symbol, amount, usd: Number((amount * pool.priceUsd).toFixed(2)) }] : [];
    }),
  };
};

export const hederaTrade = (db: Db, user: string, id: string) =>
  db.prepare(`SELECT ${COLUMNS} FROM hedera_trades h LEFT JOIN agents a ON a.id = h.agent_id WHERE h.id = ?1 AND h.user_id = ?2`).bind(id, user).first<HederaTrade>();

export const hederaTradesOf = async (db: Db, user: string) =>
  (await db.prepare(`SELECT ${COLUMNS} FROM hedera_trades h LEFT JOIN agents a ON a.id = h.agent_id WHERE h.user_id = ?1 ORDER BY h.at DESC LIMIT 100`).bind(user).all<HederaTrade>()).results;

export const answerHederaTrade = (db: Db, user: string, id: string, answer: "approved" | "rejected", now = Date.now()) =>
  db.prepare("UPDATE hedera_trades SET answer = ?3, answered_at = ?4 WHERE id = ?1 AND user_id = ?2 AND answer IS NULL").bind(id, user, answer, now).run();

export const approvedHederaTrades = async (db: Db) =>
  (await db.prepare(`SELECT ${COLUMNS} FROM hedera_trades h LEFT JOIN agents a ON a.id = h.agent_id WHERE h.answer = 'approved' AND h.status IS NULL ORDER BY h.answered_at LIMIT 20`).all<HederaTrade>()).results;

export const claimHederaTrade = async (db: Db, id: string) =>
  !!(await db.prepare("UPDATE hedera_trades SET status = 'running' WHERE id = ?1 AND answer = 'approved' AND status IS NULL RETURNING id").bind(id).first<{ id: string }>());

export const finishHederaTrade = (db: Db, id: string, r: { status: string; txId?: string; received?: string; error?: string; topicSeq?: number }) =>
  db
    .prepare("UPDATE hedera_trades SET status = ?2, tx_id = ?3, received = ?4, error = ?5, topic_seq = ?6 WHERE id = ?1")
    .bind(id, r.status, r.txId ?? null, r.received ?? null, r.error ?? null, r.topicSeq ?? null)
    .run();

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

export const handleRunner = async (request: Request, env: { DB?: Db; RUNNER_TOKEN?: string }, path: string) => {
  const token = request.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!env.RUNNER_TOKEN || token !== env.RUNNER_TOKEN) return json({ error: "not allowed" }, 401);
  if (!env.DB) return json({ error: "storage is not set up" }, 503);
  if (request.method === "GET" && path === "/starters") return json({ starters: await pendingStarters(env.DB) });
  if (request.method === "POST" && path.startsWith("/starters/") && path.endsWith("/claim")) return json({ claimed: await claimStarter(env.DB, path.slice("/starters/".length, -"/claim".length)) });
  if (request.method === "POST" && path.startsWith("/starters/")) {
    const r = (await request.json()) as { status?: string; txId?: string; error?: string };
    if (r.status !== "sent" && r.status !== "failed") return json({ error: "send a status" }, 400);
    await finishStarter(env.DB, path.slice("/starters/".length), { status: r.status, txId: r.txId, error: r.error });
    return json({ ok: true });
  }
  if (request.method === "GET" && path === "/hedera") return json({ trades: await approvedHederaTrades(env.DB) });
  if (request.method === "POST" && path.startsWith("/hedera/") && path.endsWith("/claim")) {
    return json({ claimed: await claimHederaTrade(env.DB, path.slice("/hedera/".length, -"/claim".length)) });
  }
  if (request.method === "POST" && path.startsWith("/hedera/")) {
    const id = path.slice("/hedera/".length);
    const r = (await request.json()) as { status?: string; txId?: string; received?: string; error?: string; topicSeq?: number };
    if (!r.status || !["done", "failed", "blocked", "simulated"].includes(r.status)) return json({ error: "send a status" }, 400);
    await finishHederaTrade(env.DB, id, { ...r, status: r.status, error: r.error?.slice(0, 300) });
    return json({ ok: true });
  }
  return json({ error: "not found" }, 404);
};
