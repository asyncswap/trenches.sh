import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { answerHederaTrade, handleRunner, hederaReport, hederaTradesOf, hederaPools, hederaTrade, saveHederaTrade } from "./hedera";
import { connections } from "./agents";
import { localDb } from "./sqlite";

const setup = async () => {
  const db = localDb(join(mkdtempSync(join(tmpdir(), "hedera-")), "t.sqlite"));
  for (const u of ["alice", "bob"]) await db.prepare("INSERT INTO users (id, created_at, seen_at) VALUES (?1, 1, 1)").bind(u).run();
  await db.prepare("INSERT INTO agents (id, user_id, key_hash, app, created_at) VALUES ('a1', 'alice', 'h', 'Claude', 1)").run();
  return db;
};

const runner = (db: Awaited<ReturnType<typeof setup>>, method: string, path: string, body?: unknown, token = "secret") =>
  handleRunner(new Request(`http://x/api/runner${path}`, { method, headers: { authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined }), { DB: db, RUNNER_TOKEN: "secret" }, path);

test("a Hedera trade runs only after its owner approves it, once", async () => {
  const db = await setup();
  const id = await saveHederaTrade(db, { id: "a1", user: "alice", app: "Claude" }, { tokenId: "0.0.1183558", symbol: "SAUCE", fee: 3000, hbar: 10, reason: "volume up" }, 5);
  expect(((await (await runner(db, "GET", "/hedera")).json()) as { trades: unknown[] }).trades).toHaveLength(0);

  expect((await connections(db, "alice")).hedera).toMatchObject([{ id, app: "Claude", symbol: "SAUCE", answer: null }]);
  expect((await connections(db, "bob")).hedera).toEqual([]);

  await answerHederaTrade(db, "bob", id, "approved");
  expect((await hederaTrade(db, "alice", id))?.answer).toBeNull();
  expect(await hederaTrade(db, "bob", id)).toBeNull();

  await answerHederaTrade(db, "alice", id, "approved");
  await answerHederaTrade(db, "alice", id, "rejected");
  const listed = ((await (await runner(db, "GET", "/hedera")).json()) as { trades: { id: string; app: string; hbar: number }[] }).trades;
  expect(listed).toEqual([expect.objectContaining({ id, app: "Claude", hbar: 10 })]);

  expect(await (await runner(db, "POST", `/hedera/${id}/claim`)).json()).toEqual({ claimed: true });
  expect(await (await runner(db, "POST", `/hedera/${id}/claim`)).json()).toEqual({ claimed: false });
  expect(((await (await runner(db, "GET", "/hedera")).json()) as { trades: unknown[] }).trades).toHaveLength(0);

  await runner(db, "POST", `/hedera/${id}`, { status: "done", txId: "0.0.5@1.2", received: "482", topicSeq: 7 });
  expect(await hederaTrade(db, "alice", id)).toEqual(expect.objectContaining({ answer: "approved", status: "done", txId: "0.0.5@1.2", received: "482", topicSeq: 7 }));
  expect(hederaReport(await hederaTradesOf(db, "alice"), 60_005)).toMatchObject([{ trade: "buy SAUCE with 10 HBAR", from: "Claude", minutesAgo: 1, result: "bought 482", transaction: "https://hashscan.io/testnet/transaction/0.0.5@1.2" }]);
  expect(await hederaTradesOf(db, "bob")).toEqual([]);
});

test("the runner API needs its token", async () => {
  const db = await setup();
  expect((await runner(db, "GET", "/hedera", undefined, "wrong")).status).toBe(401);
});

test("hederaPools keeps the deepest HBAR pool per token", async () => {
  const t = (id: string, symbol: string) => ({ id, symbol, name: symbol, decimals: 6, priceUsd: 1 });
  const pools = [
    { tokenA: t("0.0.15058", "HBAR"), tokenB: t("0.0.1", "SAUCE"), fee: 3000, liquidity: "1", amountA: String(500e8), amountB: "1" },
    { tokenA: t("0.0.1", "SAUCE"), tokenB: t("0.0.15058", "HBAR"), fee: 10000, liquidity: "1", amountA: "1", amountB: String(900e8) },
    { tokenA: t("0.0.15058", "HBAR"), tokenB: t("0.0.2", "DRY"), fee: 3000, liquidity: "0", amountA: String(900e8), amountB: "1" },
    { tokenA: t("0.0.3", "X"), tokenB: t("0.0.2", "DRY"), fee: 3000, liquidity: "1", amountA: String(900e8), amountB: "1" },
  ];
  const get = (async () => new Response(JSON.stringify(pools))) as unknown as typeof fetch;
  expect(await hederaPools(100, get)).toEqual([{ tokenId: "0.0.1", symbol: "SAUCE", name: "SAUCE", decimals: 6, priceUsd: 1, fee: 10000, hbarDepth: 900 }]);
});
