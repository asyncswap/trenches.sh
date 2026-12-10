import { hederaReport, hederaTradesOf } from "./hedera";
import { formatEther, formatUnits, verifyMessage, type Address, type Hex } from "viem";
import { fromEthSide } from "../src/trade/ethPool";
import { fillUsd, openLots, toFills, type LedgerTrade } from "../src/trade/fills";
import { tokenPrices } from "../src/trade/market";
import { chatPrompt, OFF, readPlan, targetReached, type Plan } from "../src/trade/plan";
import { OLD_AFTER, type Proposal } from "../src/trade/proposal";
import { USDC } from "../src/trade/swaps";
import { ownerWallet } from "./agent-wallet";
import { clientFor } from "./rpc";
import type { Db, StoreEnv } from "./store";

export type AgentRef = { id: string; user: string; app: string };
export const APPS = ["Claude Code", "Codex", "Claude", "ChatGPT", "Other"];
export const MAX_AGENTS = 10;
const KEEP_DECISIONS = 1000;
const KEEP_LOG = 200;
const ASK_AGAIN = 60 * 60_000;
const PROOF_AGE = 10 * 60_000;
const KEY = /^k_[0-9a-f]{48}$/;

const hex = (bytes: Uint8Array) => [...bytes].map(b => b.toString(16).padStart(2, "0")).join("");
export const random = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)));
export const digest = async (key: string) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key))));

export const KEEP_KEYS = 10;

export const addKey = async (db: Db, agent: string, kind: "link" | "wallet", hash: string, now = Date.now()) =>
  db.batch([
    db.prepare("INSERT INTO agent_keys (key_hash, agent_id, kind, created_at) VALUES (?1, ?2, ?3, ?4)").bind(hash, agent, kind, now),
    db.prepare("DELETE FROM agent_keys WHERE agent_id = ?1 AND kind = ?2 AND key_hash NOT IN (SELECT key_hash FROM agent_keys WHERE agent_id = ?1 AND kind = ?2 ORDER BY created_at DESC LIMIT ?3)").bind(agent, kind, KEEP_KEYS),
  ]);

export const addAgent = async (db: Db, user: string, app: unknown, now = Date.now()) => {
  if (!APPS.includes(app as string)) throw new Error(`app must be one of ${APPS.join(", ")}`);
  const key = `k_${random(24)}`;
  const same = await db.prepare("SELECT id FROM agents WHERE user_id = ?1 AND app = ?2 AND removed_at IS NULL ORDER BY seen_at IS NULL, seen_at DESC, created_at DESC LIMIT 1").bind(user, app).first<{ id: string }>();
  if (same) {
    await addKey(db, same.id, "link", await digest(key), now);
    return { id: same.id, key };
  }
  const used = await db.prepare("SELECT COUNT(*) AS n FROM agents WHERE user_id = ?1 AND removed_at IS NULL").bind(user).first<{ n: number }>();
  if ((used?.n ?? 0) >= MAX_AGENTS) throw new Error(`you have ${MAX_AGENTS} agents, remove one first`);
  const id = random(8);
  await db.prepare("INSERT INTO agents (id, user_id, key_hash, app, created_at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(id, user, await digest(key), app, now).run();
  return { id, key };
};

export const removeAgent = (db: Db, user: string, id: string, now = Date.now()) =>
  db.prepare("UPDATE agents SET removed_at = ?3 WHERE id = ?1 AND user_id = ?2 AND removed_at IS NULL").bind(id, user, now).run();

export const agentByKey = async (db: Db | undefined, key: string): Promise<AgentRef | undefined> => {
  if (!db || !KEY.test(key)) return undefined;
  const row = await db
    .prepare("SELECT id, user_id, app FROM agents WHERE removed_at IS NULL AND (key_hash = ?1 OR id = (SELECT agent_id FROM agent_keys WHERE key_hash = ?1 AND kind = 'link'))")
    .bind(await digest(key)).first<{ id: string; user_id: string; app: string }>();
  return row ? { id: row.id, user: row.user_id, app: row.app } : undefined;
};

export const touchAgent = async (db: Db, agent: AgentRef, { last, client, error }: { last?: string; client?: string; error?: string }, now = Date.now()) => {
  await db
    .prepare("UPDATE agents SET seen_at = ?2, last = COALESCE(?3, last), last_at = CASE WHEN ?3 IS NULL THEN last_at ELSE ?2 END, client = COALESCE(?4, client) WHERE id = ?1")
    .bind(agent.id, now, last ?? null, client ?? null)
    .run();
  if (!last) return;
  await db.batch([
    db.prepare("INSERT INTO agent_log (user_id, agent_id, at, text, error) VALUES (?1, ?2, ?3, ?4, ?5)").bind(agent.user, agent.id, now, last, error ?? null),
    db.prepare("DELETE FROM agent_log WHERE user_id = ?1 AND id <= (SELECT id FROM agent_log WHERE user_id = ?1 ORDER BY id DESC LIMIT 1 OFFSET ?2)").bind(agent.user, KEEP_LOG),
  ]);
};

export const saveProposal = async (db: Db, agent: AgentRef, p: Proposal, token: string, symbol: string, answer: "approved" | null = null) => {
  const id = random(8);
  await db
    .prepare("INSERT INTO proposals (id, agent_id, user_id, pool, token, symbol, side, amount, reason, strategy, candle, at, answer) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)")
    .bind(id, agent.id, agent.user, p.pool, token.toLowerCase(), symbol, p.side, p.amount, p.reason, p.strategy ?? null, p.candle ?? null, p.at, answer)
    .run();
  return id;
};

export const answerProposal = (db: Db, user: string, id: string, answer: "approved" | "rejected") =>
  db.prepare("UPDATE proposals SET answer = ?3 WHERE id = ?1 AND user_id = ?2 AND answer IS NULL").bind(id, user, answer).run();

export const proposalFor = async (db: Db, user: string, trade: LedgerTrade, liveClock = true) => {
  if (!trade.proposal) return undefined;
  const p = await db
    .prepare("SELECT id, agent_id, at FROM proposals WHERE id = ?1 AND user_id = ?2 AND side = ?3 AND token = ?4 AND answer IS NOT 'rejected'")
    .bind(trade.proposal, user, trade.side, trade.token)
    .first<{ id: string; agent_id: string; at: number }>();
  if (!p || (liveClock && trade.ts < p.at - 60_000)) return undefined;
  const used = await db.prepare("SELECT hash FROM trades WHERE proposal_id = ?1").bind(p.id).first<{ hash: string }>();
  return used && used.hash !== trade.hash ? undefined : { id: p.id, agent: p.agent_id };
};

export const planOf = async (db: Db, user: string) => {
  const row = await db.prepare("SELECT plan FROM plans WHERE user_id = ?1").bind(user).first<{ plan: string }>();
  return readPlan(row ? JSON.parse(row.plan) : null);
};

type Row = { account: string; side: "buy" | "sell"; token: string; symbol: string; decimals: number; tokens: string; eth: string; gas: string; eth_usd: number; ts: number; hash: string };

const heldBy = async (db: Db, user: string, chain: number, pricesOf: typeof tokenPrices) => {
  const [trades, pools] = await Promise.all([
    db
      .prepare("SELECT t.account, t.side, t.token, t.symbol, t.decimals, t.tokens, t.eth, t.gas, t.eth_usd, t.ts, t.hash FROM trades t JOIN wallets w ON w.address = t.account AND w.user_id = t.user_id WHERE t.user_id = ?1 AND t.chain = ?2 ORDER BY t.ts, t.block, t.rowid")
      .bind(user, chain)
      .all<Row>(),
    db.prepare("SELECT token, pool FROM proposals WHERE user_id = ?1 ORDER BY at").bind(user).all<{ token: string; pool: string }>(),
  ]);
  const poolOf = new Map(pools.results.map(p => [p.token, p.pool]));
  const lots = openLots(trades.results.map(({ eth_usd, ...t }) => ({ ...t, ethUsd: eth_usd }))).filter(l => l.token !== USDC);
  const prices: Record<string, number> = lots.length ? await pricesOf([...new Set(lots.map(l => l.token))]).catch(() => ({})) : {};
  return lots.map(l => {
    const paid = l.costUsd / l.qty;
    const price = prices[l.token];
    return {
      symbol: l.symbol,
      token: l.token,
      account: l.account,
      pool: poolOf.get(l.token) ?? "use find_pools with the token",
      amount: Number(l.qty.toPrecision(6)),
      averagePriceUsd: Number(paid.toPrecision(6)),
      ...(price && paid ? { priceUsd: Number(price.toPrecision(6)), changePct: Math.round((price / paid - 1) * 1000) / 10 } : {}),
      heldMinutes: Math.round((Date.now() - l.openedAt) / 60_000),
    };
  });
};

type Held = Awaited<ReturnType<typeof heldBy>>[number];

const dueSales = (plan: Plan, holding: Held[], own: string | null, proposals: { side: string; token: string; at: number; answer: string | null; hash: string | null }[], now: number) =>
  holding.flatMap(h => {
    const target = h.changePct === undefined ? undefined : targetReached(plan, h.changePct);
    const asked = proposals.some(p => p.side === "sell" && p.token === h.token && !p.hash && now - p.at < (p.answer === "rejected" ? ASK_AGAIN : OLD_AFTER));
    return target && !asked ? [`${h.symbol} is ${h.changePct! >= 0 ? "up" : "down"} ${Math.abs(h.changePct!)}% and reached their ${target}. ${h.account === own ? "Sell 100% of it now with trade" : "Propose selling 100% of it now"}, even when your strategy says hold.`] : [];
  });

export const checkIn = async (db: Db, agent: AgentRef, message: string, chain: number, now = Date.now(), pricesOf = tokenPrices) => {
  const first = await db.prepare("SELECT hello, hello_at, wallet, wallet_on FROM agents WHERE id = ?1").bind(agent.id).first<{ hello: string | null; hello_at: number | null; wallet: string | null; wallet_on: number }>();
  await db.prepare("UPDATE agents SET hello = ?2, hello_at = ?3 WHERE id = ?1").bind(agent.id, message, now).run();
  if (!first?.hello_at || first.hello !== message) await saveEntry(db, agent, { action: first?.hello_at ? "says" : "hello", reason: message }, now);
  const [plan, wallet, holding, proposals, onHedera] = await Promise.all([
    planOf(db, agent.user),
    ownerWallet(db, agent.user),
    heldBy(db, agent.user, chain, pricesOf),
    db
      .prepare("SELECT p.side, p.amount, p.symbol, p.token, p.pool, p.at, p.answer, t.hash FROM proposals p LEFT JOIN trades t ON t.proposal_id = p.id AND t.chain = ?2 WHERE p.agent_id = ?1 ORDER BY p.at DESC LIMIT 10")
      .bind(agent.id, chain)
      .all<{ side: string; amount: string; symbol: string; token: string; pool: string; at: number; answer: string | null; hash: string | null }>(),
    hederaTradesOf(db, agent.user),
  ]);
  const own = first?.wallet && first.wallet_on ? first.wallet : null;
  const due = dueSales(plan, holding, own, proposals.results, now);
  const percent = (v: string) => (v === OFF ? OFF : `${v}%`);
  return {
    connected: true,
    settings: { strategy: plan.strategy, candle: plan.candle, maxEthPerBuy: plan.max, takeProfit: percent(plan.takeProfit), stopLoss: percent(plan.stopLoss), ...(plan.coins?.length ? { onlyBuy: plan.coins } : {}) },
    wallet,
    ...(first?.wallet ? { yourOwnWallet: first.wallet_on ? { address: first.wallet, use: "Trade from it with the trenches-wallet tools. Those trades need no approval." } : { address: first.wallet, use: "The user paused it. Do not trade from it." } } : {}),
    instructions: chatPrompt({ ...plan, wallet: wallet ?? undefined, own: own ?? undefined }),
    holding: holding.map(({ account, ...h }) => ({ ...h, in: account === first?.wallet ? "your own wallet" : "the user's wallet" })),
    ...(holding.length ? { next: `${due.map(d => `${d} `).join("")}They hold ${holding.map(h => h.symbol).join(", ")}. Read each one first, and check the exact balance with get_wallet. If your strategy is out, ${own ? "sell it, or propose selling it when it is in the user's wallet" : "propose selling it"}.` } : {}),
    yourTrades: proposals.results.map(p => ({
      trade: p.side === "buy" ? `buy ${p.symbol} with ${p.amount} ETH` : `sell ${p.amount}% of their ${p.symbol}`,
      token: p.token,
      pool: p.pool,
      minutesAgo: Math.round((now - p.at) / 60_000),
      answer: p.hash ? "approved and traded" : p.answer === "approved" ? "approved, but no trade went through yet" : p.answer === "rejected" ? "the user said no" : now - p.at > OLD_AFTER ? "no answer, now too old" : "waiting for the user",
      ...(p.hash ? { transaction: p.hash } : {}),
    })),
    ...(onHedera.length ? { hederaTrades: hederaReport(onHedera.slice(0, 10), now) } : {}),
  };
};

export const saveSkip = (db: Db, agent: AgentRef, skip: { symbol: string; reason: string; strategy?: string; candle?: string }, now = Date.now()) => saveEntry(db, agent, { action: "skip", ...skip }, now);

export const saveEntry = async (db: Db, agent: AgentRef, what: { action: string; reason: string; symbol?: string; strategy?: string; candle?: string; detail?: string; link?: { href: string; text: string } }, now: number) => {
  const entry = { kind: "decision", seq: 0, ms: now, agent: agent.app, ...what };
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO decisions (user_id, ms, kind, entry) VALUES (?1, ?2, 'decision', ?3)").bind(agent.user, now, JSON.stringify(entry)),
    db.prepare("DELETE FROM decisions WHERE user_id = ?1 AND ms < (SELECT ms FROM decisions WHERE user_id = ?1 ORDER BY ms DESC LIMIT 1 OFFSET ?2)").bind(agent.user, KEEP_DECISIONS),
  ]);
};

export const connections = async (db: Db, user: string, now = Date.now()) => {
  const [agents, pending, wallets, skips, log, hedera] = await Promise.all([
    db.prepare("SELECT id, app, client, created_at AS created, seen_at AS seen, last, last_at AS lastAt, hello, hello_at AS helloAt, wallet, wallet_on AS walletOn FROM agents WHERE user_id = ?1 AND removed_at IS NULL ORDER BY created_at").bind(user).all(),
    db
      .prepare("SELECT p.id, p.pool, p.symbol, p.side, p.amount, p.reason, p.strategy, p.candle, p.at, a.app FROM proposals p JOIN agents a ON a.id = p.agent_id WHERE p.user_id = ?1 AND p.answer IS NULL AND p.at > ?2 AND a.removed_at IS NULL ORDER BY p.at DESC LIMIT 10")
      .bind(user, now - OLD_AFTER)
      .all(),
    db.prepare("SELECT address FROM wallets WHERE user_id = ?1").bind(user).all<{ address: string }>(),
    db.prepare("SELECT entry FROM decisions WHERE user_id = ?1 AND kind = 'decision' ORDER BY ms DESC LIMIT 20").bind(user).all<{ entry: string }>(),
    db.prepare("SELECT l.at, l.text, l.error, a.app FROM agent_log l JOIN agents a ON a.id = l.agent_id WHERE l.user_id = ?1 ORDER BY l.id DESC LIMIT 100").bind(user).all(),
    hederaTradesOf(db, user),
  ]);
  return { agents: agents.results, pending: pending.results, wallets: wallets.results.map(w => w.address), decisions: skips.results.map(r => JSON.parse(r.entry)).reverse(), log: log.results.reverse(), hedera };
};

export const agentTrades = async (db: Db, user: string, chain: number): Promise<LedgerTrade[]> => {
  const { results } = await db
    .prepare("SELECT account, side, token, symbol, decimals, tokens, eth, gas, eth_usd, ts, hash FROM trades WHERE user_id = ?1 AND chain = ?2 AND account IN (SELECT wallet FROM agents WHERE user_id = ?1 AND wallet IS NOT NULL) ORDER BY ts DESC, block DESC, rowid DESC LIMIT 20")
    .bind(user, chain)
    .all<Row>();
  return results.reverse().map(({ eth_usd, ...t }) => ({ ...t, ethUsd: eth_usd }));
};

export const proofMessage = (user: string, address: string, at: number) =>
  ["trenches.sh", "", "Prove this wallet is mine, so its trades count for my account.", "This does not move money or allow any spending.", "", `Wallet: ${address}`, `Account: ${user}`, `Time: ${new Date(at).toISOString()}`].join("\n");

export const proveWallet = async (env: StoreEnv, user: string, input: { address: string; at: number; signature?: unknown }, now = Date.now()) => {
  const { address, at, signature } = input;
  if (Math.abs(now - at) > PROOF_AGE) throw new Error("that took too long, try again");
  const message = proofMessage(user, address, at);
  if (signature === undefined && !env.DEV_USER) return { message };
  if (!env.DEV_USER) {
    if (typeof signature !== "string" || !/^0x[0-9a-fA-F]{2,20000}$/.test(signature)) throw new Error("that signature is not valid");
    const proof = { address: address as Address, message, signature: signature as Hex };
    const client = env.BASE_RPC_URL ? clientFor(env.BASE_RPC_URL) : clientFor();
    const ok = (await verifyMessage(proof).catch(() => false)) || (await client.verifyMessage(proof).catch(() => false));
    if (!ok) throw new Error("that signature is not from this wallet");
  }
  await env.DB!.prepare("INSERT INTO wallets (address, user_id, proved_at) VALUES (?1, ?2, ?3) ON CONFLICT (address) DO UPDATE SET user_id = ?2, proved_at = ?3").bind(address, user, now).run();
  return { ok: true };
};

export const scoreKey = (user: string, app: string | null) => `${user} ${app ?? ""}`;

export const traderKey = async (user: string, app: string | null) => (await digest(scoreKey(user, app))).slice(0, 16);

const traders = async (db: Db, chain: number) => {
  const { results } = await db
    .prepare("SELECT t.user_id, a.app, t.account, t.side, t.token, t.symbol, t.decimals, t.tokens, t.eth, t.gas, t.eth_usd, t.ts, t.hash FROM trades t JOIN wallets w ON w.address = t.account AND w.user_id = t.user_id LEFT JOIN agents a ON a.id = t.agent_id WHERE t.chain = ?1 ORDER BY t.ts DESC, t.block DESC, t.rowid DESC LIMIT 5000")
    .bind(chain)
    .all<Row & { user_id: string; app: string | null }>();
  const rows = results.reverse().map(({ user_id, app, eth_usd, ...t }) => ({ user: user_id, app, trade: { ...t, ethUsd: eth_usd } as LedgerTrade }));
  const lotKey = (l: { account: string; token: string }) => `${l.account} ${l.token}`;
  const open = new Map([...Map.groupBy(rows, r => r.user)].map(([user, list]) => [user, new Map(openLots(list.map(r => r.trade)).map(l => [lotKey(l), l.qty]))]));
  return [...Map.groupBy(rows, r => scoreKey(r.user, r.app))].map(([key, list]) => {
    const { user, app } = list[0]!;
    const trades = list.map(r => r.trade);
    const lots = openLots(trades).flatMap(l => {
      const share = Math.min(1, (open.get(user)!.get(lotKey(l)) ?? 0) / l.qty);
      return share > 0 && l.token !== USDC ? [{ ...l, qty: l.qty * share, costUsd: l.costUsd * share }] : [];
    });
    return { key, user, app, trades, lots };
  });
};

export type TraderTrade = { side: "buy" | "sell"; symbol: string; token: string; amount: number; usd: number; ts: number; hash: string; profitUsd: number | null; profitPct: number | null };
export type Trader = { profitUsd: number | null; holds: { symbol: string; token: string; amount: number; paidUsd: number }[]; trades: TraderTrade[] };
const SHOWN_TRADES = 100;

export const traderDetail = async (db: Db, chain: number, key: string): Promise<Trader> => {
  for (const t of await traders(db, chain)) {
    if ((await traderKey(t.user, t.app)) !== key) continue;
    const fills = new Map(toFills(t.trades).filter(f => f.costKnown).map(f => [f.hash, f]));
    return {
      profitUsd: fills.size ? [...fills.values()].reduce((s, f) => s + fillUsd(f), 0) : null,
      holds: t.lots.map(l => ({ symbol: l.symbol, token: l.token, amount: l.qty, paidUsd: l.costUsd })),
      trades: t.trades
        .slice(-SHOWN_TRADES)
        .reverse()
        .map(trade => {
          const s = trade.token === USDC ? fromEthSide(trade) : trade;
          const f = fills.get(trade.hash);
          return {
            side: s.side,
            symbol: s.symbol,
            token: trade.token,
            amount: Number(formatUnits(BigInt(s.tokens), s.decimals)),
            usd: Number(formatEther(BigInt(trade.eth))) * trade.ethUsd,
            ts: trade.ts,
            hash: trade.hash,
            profitUsd: f ? fillUsd(f) : null,
            profitPct: f && f.cost > 0 ? (f.pnl / f.cost) * 100 : null,
          };
        }),
    };
  }
  return { profitUsd: null, holds: [], trades: [] };
};

export const tradeScores = async (db: Db, chain: number) =>
  new Map(
    (await traders(db, chain)).map(({ key, user, app, trades, lots }) => {
      const closed = toFills(trades).filter(f => f.costKnown);
      const cost = closed.reduce((s, f) => s + f.cost, 0);
      return [
        key,
        {
          user,
          app,
          holds: [...new Set(lots.map(l => l.symbol))],
          trades: trades.length,
          returnPct: cost > 0 ? (closed.reduce((s, f) => s + f.pnl, 0) / cost) * 100 : null,
          winRatePct: closed.length ? (closed.filter(f => f.pnl > 0).length / closed.length) * 100 : null,
          wins: closed.filter(f => f.pnl > 0).length,
          sells: closed.length,
        },
      ];
    }),
  );
