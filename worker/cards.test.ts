import { expect, test } from "bun:test";
import { addAgent, agentByKey, removeAgent, saveProposal, type AgentRef } from "./agents";
import { cardsOf } from "./cards";
import { answerHederaTrade, finishHederaTrade, saveHederaTrade } from "./hedera";
import { localDb } from "./sqlite";
import { handleMe, type Db } from "./store";

const POOL = `0x${"ab".repeat(20)}`;
const TOKEN = `0x${"cd".repeat(20)}`;
const WALLET = `0x${"11".repeat(20)}`;
const ETH = 10n ** 18n;

const setup = async (...users: string[]) => {
  const db = localDb(":memory:");
  for (const u of users) await db.prepare("INSERT INTO users (id, created_at, seen_at) VALUES (?1, 1, 1)").bind(u).run();
  return db;
};
const agentOf = async (db: Db, user: string, app: string) => (await agentByKey(db, (await addAgent(db, user, app)).key))!;
const insert = (db: Db, user: string, n: number, side: "buy" | "sell", eth: bigint, agent?: AgentRef, proposal?: string, chain = 8453) =>
  db
    .prepare("INSERT INTO trades (hash, chain, user_id, account, side, token, symbol, decimals, tokens, eth, gas, eth_usd, ts, block, agent_id, proposal_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'ABC', 18, '1000', ?7, '0', 2000, ?8, 1, ?9, ?10)")
    .bind(`0x${String(n).padStart(64, "0")}`, chain, user, WALLET, side, TOKEN, String(eth), n * 1000, agent?.id ?? null, proposal ?? null)
    .run();
const propose = (db: Db, agent: AgentRef, side: "buy" | "sell", amount: string, reason: string) => saveProposal(db, agent, { pool: POOL, side, amount, reason, strategy: "SMA 15/50", candle: "5m", at: 1 }, TOKEN, "ABC");

test("every approved trade that went through is a card, with the profit on the sale", async () => {
  const db = await setup("u1", "u2");
  const claude = await agentOf(db, "u1", "Claude Code");
  const codex = await agentOf(db, "u1", "Codex");
  await insert(db, "u1", 1, "buy", ETH, claude, await propose(db, claude, "buy", "1", "going up"));
  expect(await cardsOf(db, "u1", 8453)).toMatchObject([{ no: 1, app: "Claude Code", amount: "1 ETH", reason: "going up", strategy: "SMA 15/50", result: "holding", profitUsd: null }]);
  await insert(db, "u1", 2, "sell", 2n * ETH, codex, await propose(db, codex, "sell", "100", "take profit"));
  await propose(db, claude, "buy", "3", "never approved");
  await insert(db, "u1", 3, "buy", ETH);
  await removeAgent(db, "u1", claude.id);
  const cards = await cardsOf(db, "u1", 8453);
  expect(cards.map(c => [c.no, c.app, c.side, c.amount, c.result, c.profitUsd])).toEqual([
    [2, "Codex", "sell", "100%", "sold", 2000],
    [1, "Claude Code", "buy", "1 ETH", "sold", null],
  ]);
  expect(await cardsOf(db, "u2", 8453)).toEqual([]);
  expect(await cardsOf(db, "u1", 0)).toEqual([]);
});

test("a Hedera trade is a card once it is done, and only when an agent proposed it", async () => {
  const db = await setup("u1");
  const agent = await agentOf(db, "u1", "ChatGPT");
  const save = () => saveHederaTrade(db, agent, { tokenId: "0.0.5", symbol: "SAUCE", fee: 3000, hbar: 5, reason: "r" });
  const [done, failed] = [await save(), await save()];
  for (const id of [done, failed]) await answerHederaTrade(db, "u1", id, "approved");
  await finishHederaTrade(db, done, { status: "done", txId: "0.0.1@2", received: "9" });
  await finishHederaTrade(db, failed, { status: "failed", error: "x" });
  expect(await cardsOf(db, "u1", 8453)).toMatchObject([{ id: done, network: "hedera-testnet", app: "ChatGPT", amount: "5 HBAR", hash: "0.0.1@2", result: "bought" }]);
});

test("cards are only for the person logged in", async () => {
  const db = await setup("u1");
  const get = (env: object) => handleMe(new Request("http://x/api/me/cards"), { DB: db, ...env }, "/cards");
  expect((await get({})).status).toBe(401);
  expect(await (await get({ DEV_USER: "u1" })).json()).toEqual([]);
});
