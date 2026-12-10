import { afterEach, expect, test } from "bun:test";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { addAgent, agentByKey, KEEP_KEYS, agentTrades, answerProposal, checkIn, connections, MAX_AGENTS, proposalFor, removeAgent, saveProposal, scoreKey, touchAgent, tradeScores, type AgentRef, type Trader } from "./agents";
import { USDC } from "../src/trade/swaps";
import type { Env } from "./index";
import { describeCall, handleMcp } from "./mcp";
import { localDb } from "./sqlite";
import { boardForAgents, handleMe, handleTrader, handleUsers, leaderboard, type Db } from "./store";

const POOL = `0x${"ab".repeat(20)}`;
const TOKEN = `0x${"cd".repeat(20)}`;
const WALLET = `0x${"11".repeat(20)}`;
const real = globalThis.fetch;
afterEach(() => void (globalThis.fetch = real));

const setup = async (...users: string[]) => {
  const db = localDb(":memory:");
  for (const u of users) await db.prepare("INSERT INTO users (id, created_at, seen_at) VALUES (?1, 1, 1)").bind(u).run();
  return db;
};
const agentOf = async (db: Db, user: string, app = "Claude Code") => (await agentByKey(db, (await addAgent(db, user, app)).key))!;
const rpc = (env: Partial<Env>, key: string, method: string, params: unknown) =>
  handleMcp(new Request(`http://x/mcp/${key}`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }), env as Env, key);
const trade = (n: number, side: "buy" | "sell", eth: string, extra = {}) => ({ account: WALLET, side, token: TOKEN, symbol: "ABC", decimals: 18, tokens: "1000", eth, gas: "0", ethUsd: 2000, ts: 1000 * n, hash: `0x${String(n).padStart(64, "0")}`, ...extra });
const insert = (db: Db, user: string, t: ReturnType<typeof trade> & { block?: number }, agent?: AgentRef) =>
  db
    .prepare("INSERT INTO trades (hash, chain, user_id, account, side, token, symbol, decimals, tokens, eth, gas, eth_usd, ts, block, agent_id) VALUES (?1, 8453, ?2, ?3, ?4, ?5, 'ABC', 18, ?6, ?7, '0', 2000, ?8, ?10, ?9)")
    .bind(t.hash, user, t.account, t.side, t.token, t.tokens, t.eth, t.ts, agent?.id ?? null, t.block ?? 1)
    .run();

test("a link belongs to one user, is stored as a hash and stops when removed", async () => {
  const db = await setup("u1", "u2");
  const { id, key } = await addAgent(db, "u1", "Claude Code");
  expect(await agentByKey(db, key)).toEqual({ id, user: "u1", app: "Claude Code" });
  expect(await agentByKey(db, `k_${"0".repeat(48)}`)).toBeUndefined();
  expect(JSON.stringify((await db.prepare("SELECT * FROM agents").all()).results)).not.toContain(key.slice(2));
  await removeAgent(db, "u2", id);
  expect(await agentByKey(db, key)).toBeDefined();
  await removeAgent(db, "u1", id);
  expect(await agentByKey(db, key)).toBeUndefined();
  expect(await (await rpc({ DB: db }, key, "tools/list", {})).json()).toMatchObject({ id: 1, error: { code: -32001 } });
  expect((await connections(db, "u1")).agents).toEqual([]);
});

test("a link key also works in an Authorization header, off the URL", async () => {
  const db = await setup("u1");
  const { id, key } = await addAgent(db, "u1", "Claude Code");
  const call = (auth?: string) =>
    handleMcp(new Request("http://x/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(auth ? { authorization: auth } : {}) }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }), { DB: db } as never).then(r => r.json() as Promise<{ result?: { tools: { name: string }[] }; error?: { code: number } }>);
  expect((await call(`Bearer ${key}`)).result!.tools.map(t => t.name)).toContain("report_skip");
  expect((await call()).result!.tools.map(t => t.name)).not.toContain("report_skip");
  expect(await call(`Bearer k_${"0".repeat(48)}`)).toMatchObject({ error: { code: -32001 } });
  await removeAgent(db, "u1", id);
  expect(await call(`Bearer ${key}`)).toMatchObject({ error: { code: -32001 } });
});

test("a user can have a limited number of agents from known apps", async () => {
  const db = await setup("u1");
  expect(addAgent(db, "u1", "<script>")).rejects.toThrow("app must be");
  for (let i = 0; i < MAX_AGENTS; i++) await db.prepare("INSERT INTO agents (id, user_id, key_hash, app, created_at) VALUES (?1, 'u1', ?1, 'Other', 1)").bind(`a${i}`).run();
  expect(addAgent(db, "u1", "Codex")).rejects.toThrow("remove one first");
});

test("a new link for the same app joins that agent, old links keep working until it is removed", async () => {
  const db = await setup("u1");
  const first = await addAgent(db, "u1", "Claude Code");
  const second = await addAgent(db, "u1", "Claude Code");
  const other = await addAgent(db, "u1", "Codex");
  expect(second.id).toBe(first.id);
  expect(second.key).not.toBe(first.key);
  expect(other.id).not.toBe(first.id);
  expect(await agentByKey(db, first.key)).toEqual({ id: first.id, user: "u1", app: "Claude Code" });
  expect(await agentByKey(db, second.key)).toEqual({ id: first.id, user: "u1", app: "Claude Code" });
  expect((await rpc({ DB: db }, first.key, "tools/list", {})).status).toBe(200);
  expect((await connections(db, "u1")).agents).toHaveLength(2);
  expect(JSON.stringify((await db.prepare("SELECT * FROM agent_keys").all()).results)).not.toContain(second.key.slice(2));
  const keys = [second.key];
  for (let i = 0; i < KEEP_KEYS; i++) keys.push((await addAgent(db, "u1", "Claude Code", Date.now() + 1000 + i)).key);
  expect(await agentByKey(db, keys[0]!)).toBeUndefined();
  expect(await agentByKey(db, keys.at(-1)!)).toBeDefined();
  expect(await agentByKey(db, first.key)).toBeDefined();
  await removeAgent(db, "u1", first.id);
  for (const k of [first.key, ...keys]) expect(await agentByKey(db, k)).toBeUndefined();
  const res = await rpc({ DB: db }, keys.at(-1)!, "tools/list", {});
  expect(res.status).toBe(200);
  expect(((await res.json()) as { error: { message: string } }).error.message).toContain("open a new chat");
  expect((await addAgent(db, "u1", "Claude Code")).id).not.toBe(first.id);
});

test("calls through a link show the app and what it did, and skips reach the decisions", async () => {
  globalThis.fetch = (async () => new Response("{}", { status: 500 })) as unknown as typeof fetch;
  const db = await setup("u1");
  const { key } = await addAgent(db, "u1", "Claude Code");
  expect((await connections(db, "u1")).agents[0]).toMatchObject({ app: "Claude Code", seen: null });
  await rpc({ DB: db }, key, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "claude-code", version: "2.1" } });
  expect((await connections(db, "u1")).agents[0]).toMatchObject({ client: "claude-code 2.1", last: null });
  const tools = async (k: string | undefined) => ((await (await handleMcp(new Request("http://x/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }), { DB: db } as never, k)).json()) as { result: { tools: { name: string }[] } }).result.tools.map(t => t.name);
  expect(await tools(key)).toContain("report_skip");
  expect(await tools(undefined)).not.toContain("report_skip");
  await rpc({ DB: db }, key, "tools/call", { name: "report_skip", arguments: { pool: POOL, reason: "move too small", strategy: "SMA 50/100", candle: "1m" } });
  const mine = await connections(db, "u1");
  expect(mine.agents[0]).toMatchObject({ last: "skipped a pool" });
  expect(mine.decisions).toMatchObject([{ kind: "decision", action: "skip", reason: "move too small", agent: "Claude Code" }]);
});

test("a call is described in plain words", () => {
  expect(describeCall({ method: "tools/call", params: { name: "pool_candles", arguments: { pool: POOL, timeframe: "second", aggregate: 15 } } })).toBe("read a pool on 15s candles");
  expect(describeCall({ method: "tools/call", params: { name: "propose_hedera_trade", arguments: { side: "sell" } } })).toBe("proposed a sell on Hedera");
  expect(describeCall({ method: "tools/call", params: { name: "constructor" } })).toBeUndefined();
  expect(describeCall({ method: "tools/list" })).toBeUndefined();
});

test("a trade counts for the agent that proposed it, once, and only for its user", async () => {
  const db = await setup("u1", "u2");
  const agent = await agentOf(db, "u1");
  const at = 10_000;
  const id = await saveProposal(db, agent, { pool: POOL, side: "buy", amount: "0.001", reason: "r", at }, TOKEN, "ABC");
  const good = trade(20, "buy", "1000", { proposal: id });
  expect(await proposalFor(db, "u1", good)).toEqual({ id, agent: agent.id });
  expect(await proposalFor(db, "u2", good)).toBeUndefined();
  expect(await proposalFor(db, "u1", { ...good, side: "sell" })).toBeUndefined();
  expect(await proposalFor(db, "u1", { ...good, token: WALLET })).toBeUndefined();
  expect(await proposalFor(db, "u1", { ...good, ts: at - 120_000 })).toBeUndefined();
  expect(await proposalFor(db, "u1", { ...good, ts: at - 120_000 }, false)).toBeDefined();
  expect((await connections(db, "u1", at + 1)).pending).toMatchObject([{ id, side: "buy", app: "Claude Code" }]);
  expect((await connections(db, "u1", at + 11 * 60_000)).pending).toEqual([]);
  await answerProposal(db, "u2", id, "rejected");
  expect((await connections(db, "u1", at + 1)).pending).toHaveLength(1);
  await answerProposal(db, "u1", id, "rejected");
  expect((await connections(db, "u1", at + 1)).pending).toEqual([]);
  expect(await proposalFor(db, "u1", good)).toBeUndefined();
});

test("a wallet is linked only with a signature from it, and trades count only after that", async () => {
  const db = await setup("u1", "u2");
  const owner = privateKeyToAccount(generatePrivateKey());
  const stranger = privateKeyToAccount(generatePrivateKey());
  const { proveWallet } = await import("./agents");
  const env = { DB: db, BASE_RPC_URL: "http://127.0.0.1:1" };
  const at = Date.now();
  const address = owner.address.toLowerCase();
  const { message } = (await proveWallet(env, "u1", { address, at })) as { message: string };
  expect(proveWallet(env, "u1", { address, at, signature: await stranger.signMessage({ message }) })).rejects.toThrow("not from this wallet");
  expect(proveWallet(env, "u2", { address, at, signature: await owner.signMessage({ message }) })).rejects.toThrow("not from this wallet");
  expect(proveWallet(env, "u1", { address, at: at - 3_600_000, signature: "0x12" })).rejects.toThrow("too long");
  const agent = await agentOf(db, "u1");
  await db.prepare("UPDATE agents SET seen_at = 5, last = 'checked in'").bind().run();
  await insert(db, "u1", trade(1, "buy", "1000", { account: address }), agent);
  await insert(db, "u1", trade(2, "sell", "1100", { account: address, ts: 1000 }), agent);
  const key = scoreKey("u1", "Claude Code");
  expect((await tradeScores(db, 8453)).size).toBe(0);
  await proveWallet(env, "u1", { address, at, signature: await owner.signMessage({ message }) });
  expect((await tradeScores(db, 8453)).get(key)).toMatchObject({ trades: 2, winRatePct: 100 });
  expect((await tradeScores(db, 8453)).get(key)!.returnPct).toBeCloseTo(10);
  const rows = (await (await handleUsers({ DB: db })).json()) as { agent: string | null; returnPct: number | null }[];
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({ agent: "Claude Code", seen: 5, trades: 2 });
  expect(rows[1]).toMatchObject({ agent: null, trades: 0 });
  expect(JSON.stringify(rows)).not.toContain("u1");
});

test("the leaderboard keeps trades from removed links and trades made by hand", async () => {
  const db = await setup("u1");
  await db.prepare("INSERT INTO wallets (address, user_id, proved_at) VALUES (?1, 'u1', 1)").bind(WALLET).run();
  const board = async () => (await (await handleUsers({ DB: db })).json()) as Record<string, unknown>[];
  const old = await agentOf(db, "u1");
  await touchAgent(db, old, { last: "checked in" });
  await insert(db, "u1", trade(1, "buy", "1000"), old);
  await insert(db, "u1", trade(2, "sell", "1100", { ts: 2000 }), old);
  await removeAgent(db, "u1", old.id);
  expect(await board()).toMatchObject([{ agent: "Claude Code", trades: 2, seen: null }]);
  const now = await agentOf(db, "u1");
  await touchAgent(db, now, { last: "checked in" }, 5);
  await insert(db, "u1", trade(3, "buy", "1000", { ts: 3000 }));
  const rows = await board();
  expect(rows).toHaveLength(2);
  expect(rows.find(r => r.agent)).toMatchObject({ id: now.id, trades: 2, seen: 5, winRatePct: 100, holds: [] });
  expect(rows.find(r => !r.agent)).toMatchObject({ trades: 1, holds: ["ABC"], returnPct: null });
  await insert(db, "u1", trade(4, "sell", "1000", { ts: 4000 }), now);
  expect((await board()).find(r => !r.agent)).toMatchObject({ trades: 1, holds: [] });
});

test("the agent routes need a login", async () => {
  const db = await setup();
  for (const [method, path] of [["GET", "/agents"], ["POST", "/agents"], ["DELETE", "/agents/x"], ["POST", "/wallet"], ["POST", "/proposals"]] as const)
    expect((await handleMe(new Request(`http://x/api/me${path}`, { method }), { DB: db, PRIVY_APP_ID: "app" }, path)).status).toBe(401);
});

test("an agent checks in, the user sees its message, and it gets their settings and answers", async () => {
  globalThis.fetch = (async () => new Response("{}", { status: 500 })) as unknown as typeof fetch;
  const db = await setup("u1");
  const { key } = await addAgent(db, "u1", "Codex");
  const agent = (await agentByKey(db, key))!;
  await db.prepare("INSERT INTO plans (user_id, plan, updated_at) VALUES ('u1', ?1, 1)").bind(JSON.stringify({ on: true, strategy: "SMA 50/100", candle: "5m", max: "0.005" })).run();
  await db.prepare("INSERT INTO wallets (address, user_id, proved_at) VALUES (?1, 'u1', 1)").bind(WALLET).run();
  const call = async (name: string, args: unknown) => ((await (await rpc({ DB: db }, key, "tools/call", { name, arguments: args })).json()) as { result: { isError?: boolean; content: { text: string }[] } }).result;
  const first = JSON.parse((await call("check_in", { message: "Hello,\n I am here" })).content[0]!.text);
  expect(first).toMatchObject({ connected: true, settings: { strategy: "SMA 50/100", candle: "5m", maxEthPerBuy: "0.005" }, wallet: WALLET, yourTrades: [] });
  expect(first.instructions).toContain("0.005 ETH");
  expect((await connections(db, "u1")).agents[0]).toMatchObject({ hello: "Hello, I am here", last: "checked in" });

  const now = Date.now();
  const p = { pool: POOL, side: "buy", amount: "0.001", reason: "r", at: now } as const;
  const no = await saveProposal(db, agent, p, TOKEN, "NO");
  await answerProposal(db, "u1", no, "rejected");
  await saveProposal(db, agent, { ...p, at: now + 1 }, TOKEN, "WAIT");
  const second = JSON.parse((await call("check_in", { message: "Looking again" })).content[0]!.text);
  expect(second.yourTrades.map((t: { answer: string }) => t.answer)).toEqual(["waiting for the user", "the user said no"]);
  const mine = await connections(db, "u1");
  expect(mine.agents[0]).toMatchObject({ hello: "Looking again" });
  expect(mine.decisions.filter((d: { action: string }) => d.action === "hello")).toHaveLength(1);

  const big = await call("propose_trade", { pool: POOL, side: "buy", amount: "0.01", reason: "r" });
  expect(big.isError).toBe(true);
  expect(big.content[0]!.text).toContain("up to 0.005 ETH");
  expect((await connections(db, "u1")).agents[0]).toMatchObject({ last: "proposed a buy of a pool, but it did not work" });
  const { log } = await connections(db, "u1");
  expect(log.map(l => (l as { text: string }).text)).toEqual(["checked in", "checked in", "proposed a buy of a pool, but it did not work"]);
  expect(log.at(-1)).toMatchObject({ app: "Codex", error: "The user allows up to 0.005 ETH a buy. Propose a smaller one" });

  await insert(db, "u1", trade(1, "buy", "1000000000000000", { tokens: "2000000000000000000" }), agent);
  const again = JSON.parse((await call("check_in", {})).content[0]!.text);
  expect(again.holding).toMatchObject([{ symbol: "ABC", token: TOKEN, pool: POOL, amount: 2, averagePriceUsd: 1 }]);
  expect(again.next).toContain("They hold ABC");
  await insert(db, "u1", trade(3, "sell", "1", { tokens: "5000000000000000000", ts: 9000, block: 9 }), agent);
  await insert(db, "u1", trade(2, "buy", "1", { tokens: "3000000000000000000", ts: 9000, block: 8 }), agent);
  expect(JSON.parse((await call("check_in", { message: "Hi" })).content[0]!.text).holding).toEqual([]);
  for (let i = 0; i < 210; i++) await touchAgent(db, agent, { last: `call ${i}` });
  expect(await db.prepare("SELECT COUNT(*) AS n FROM agent_log").first<{ n: number }>()).toEqual({ n: 200 });
});

test("check in tells the agent which coins reached a target, and does not repeat a sale the user answered", async () => {
  const ETH = "1000000000000000000";
  let price = 2300;
  const db = await setup("u1");
  const agent = await agentOf(db, "u1");
  await db.prepare("INSERT INTO plans (user_id, plan, updated_at) VALUES ('u1', ?1, 1)").bind(JSON.stringify({ takeProfit: "10", stopLoss: "10" })).run();
  await db.prepare("INSERT INTO wallets (address, user_id, proved_at) VALUES (?1, 'u1', 1)").bind(WALLET).run();
  await insert(db, "u1", trade(1, "buy", ETH, { tokens: ETH }), agent);
  await insert(db, "u1", trade(2, "buy", ETH, { tokens: ETH, token: USDC }), agent);
  const now = Date.now();
  const at = (ms: number) => checkIn(db, agent, "hi", 8453, ms, async () => ({ [TOKEN]: price }));
  const first = await at(now);
  expect(first.settings).toMatchObject({ takeProfit: "10%", stopLoss: "10%" });
  expect(first.holding).toMatchObject([{ token: TOKEN, averagePriceUsd: 2000, priceUsd: 2300, changePct: 15 }]);
  expect(first.next).toContain("ABC is up 15% and reached their take profit of 10%");
  const id = await saveProposal(db, agent, { pool: POOL, side: "sell", amount: "100", reason: "r", at: now }, TOKEN, "ABC");
  expect((await at(now + 1)).next).not.toContain("reached");
  await answerProposal(db, "u1", id, "rejected");
  expect((await at(now + 30 * 60_000)).next).not.toContain("reached");
  expect((await at(now + 61 * 60_000)).next).toContain("reached");
  price = 2100;
  expect((await at(now + 61 * 60_000)).next).not.toContain("reached");
  price = 1700;
  expect((await at(now + 61 * 60_000)).next).toContain("down 15% and reached their stop loss of 10%");
});

test("a leaderboard row opens to its trades and coins, without the user id", async () => {
  const ETH = "1000000000000000000";
  const db = await setup("u1", "u2");
  await db.prepare("INSERT INTO wallets (address, user_id, proved_at) VALUES (?1, 'u1', 1)").bind(WALLET).run();
  const agent = await agentOf(db, "u1");
  await touchAgent(db, agent, { last: "checked in" });
  await insert(db, "u1", trade(1, "buy", ETH, { tokens: ETH }), agent);
  await insert(db, "u1", trade(2, "sell", "600000000000000000", { tokens: "500000000000000000" }), agent);
  await insert(db, "u1", trade(3, "buy", ETH, { tokens: "2000000000", token: USDC }));
  const rows = (await (await handleUsers({ DB: db })).json()) as { key: string; agent: string | null; holds: string[]; trades: number }[];
  const open = async (key: string) => (await handleTrader({ DB: db }, key)).json() as Promise<Trader>;
  const mine = await open(rows.find(r => r.agent)!.key);
  expect(mine.holds).toEqual([{ symbol: "ABC", token: TOKEN, amount: 0.5, paidUsd: 1000 }]);
  expect(mine.trades).toMatchObject([
    { side: "sell", symbol: "ABC", token: TOKEN, amount: 0.5, usd: 1200 },
    { side: "buy", profitUsd: null },
  ]);
  expect(mine.trades[0]!.profitUsd).toBeCloseTo(200);
  expect(mine.profitUsd).toBeCloseTo(200);
  expect(mine.trades[0]!.profitPct).toBeCloseTo(20);
  const hand = rows.find(r => !r.agent && r.trades)!;
  expect(hand.holds).toEqual([]);
  expect(await open(hand.key)).toMatchObject({ holds: [], trades: [{ side: "sell", symbol: "ETH", amount: 1, usd: 2000 }] });
  expect(await open("0".repeat(16))).toEqual({ profitUsd: null, holds: [], trades: [] });
  expect((await handleTrader({ DB: db }, "u1")).status).toBe(400);
  expect(JSON.stringify([rows, mine])).not.toContain("u1");
});

test("only trades from the user's agent wallets are sent while the app is open", async () => {
  const db = localDb(":memory:");
  for (const u of ["u1", "u2"]) await db.prepare("INSERT INTO users (id, created_at, seen_at) VALUES (?1, 1, 1)").bind(u).run();
  const { id } = await addAgent(db, "u1", "Claude Code");
  await insert(db, "u1", trade(1, "buy", "1000000"));
  expect(await agentTrades(db, "u1", 8453)).toEqual([]);
  const { account } = trade(1, "buy", "1000000");
  await db.prepare("UPDATE agents SET wallet = ?2 WHERE id = ?1").bind(id, account).run();
  expect(await agentTrades(db, "u1", 8453)).toMatchObject([{ account, side: "buy", ethUsd: 2000 }]);
  expect(await agentTrades(db, "u2", 8453)).toEqual([]);
});

test("agents read the leaderboard in short rows", async () => {
  const ETH = "1000000000000000000";
  const db = await setup("u1", "u2");
  await db.prepare("INSERT INTO wallets (address, user_id, proved_at) VALUES (?1, 'u1', 1)").bind(WALLET).run();
  const agent = await agentOf(db, "u1");
  await touchAgent(db, agent, { last: "checked in" });
  await insert(db, "u1", trade(1, "buy", ETH, { tokens: ETH }), agent);
  await insert(db, "u1", trade(2, "sell", "1200000000000000000", { tokens: ETH }), agent);
  const rows = boardForAgents(await leaderboard(db, 8453), 2);
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({ rank: 1, trades: 2 });
  expect(rows[0]!.agent).not.toBe("by hand");
  expect(rows[0]!.returnPct).toBeGreaterThan(0);
  expect(Object.keys(rows[0]!)).not.toContain("image");
});

test("every check in message stays in the decisions log", async () => {
  const db = await setup("u1");
  const agent = await agentOf(db, "u1");
  await checkIn(db, agent, "first", 8453, 1000, async () => ({}));
  await checkIn(db, agent, "second", 8453, 2000, async () => ({}));
  await checkIn(db, agent, "second", 8453, 3000, async () => ({}));
  const rows = (await db.prepare("SELECT entry FROM decisions WHERE user_id = 'u1' ORDER BY ms").all<{ entry: string }>()).results.map(r => JSON.parse(r.entry));
  expect(rows.map(r => [r.action, r.reason])).toEqual([["hello", "first"], ["says", "second"]]);
});
