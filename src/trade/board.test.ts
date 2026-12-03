import { expect, test } from "bun:test";
import { agentStats, decodeMessages, rank, topicReader, type Entry, type TopicMessage } from "./board";

const HOUR = 3_600_000;
const T0 = 1_790_000_000_000;

const message = (seq: number, body: unknown): TopicMessage => ({
  sequence_number: seq,
  consensus_timestamp: `${T0 / 1000 + seq}.000000001`,
  message: Buffer.from(JSON.stringify(body)).toString("base64"),
});

const mark = (hour: number, equityEth: number, extra: Partial<Entry> = {}): Entry => ({ kind: "mark", seq: hour + 1, ms: T0 + hour * HOUR, equityEth, ...extra });
const sell = (seq: number, pnlEth: number, extra: Partial<Entry> = {}): Entry => ({ kind: "trade", side: "sell", hash: `0x${seq}`, seq, ms: T0 + seq, pnlEth, ...extra });

test("reassembles chunked messages, splitting inside a multi-byte character", () => {
  const raw = Buffer.from(JSON.stringify({ kind: "decision", reason: "café ⭐" }));
  const cut = raw.indexOf(Buffer.from("⭐")) + 1;
  const chunk = (number: number, part: Buffer): TopicMessage => ({
    sequence_number: 4 + number,
    consensus_timestamp: "1790000000.5",
    message: part.toString("base64"),
    chunk_info: { initial_transaction_id: { account_id: "0.0.5", transaction_valid_start: "1.2" }, number, total: 2 },
  });
  const parts = [chunk(2, raw.subarray(cut)), chunk(1, raw.subarray(0, cut))];
  expect(decodeMessages(parts)).toMatchObject([{ kind: "decision", reason: "café ⭐", seq: 5 }]);
  expect(decodeMessages(parts.slice(0, 1))).toEqual([]);
});

test("skips messages that are not agent entries", () => {
  const junk = { ...message(1, {}), message: "bm90IGpzb24=" };
  expect(decodeMessages([junk, message(2, { kind: "hello" }), message(3, null), message(4, { kind: "mark", equityEth: 1 })]).map(e => e.seq)).toEqual([4]);
});

test("return is a percent of budget from the first funded mark", () => {
  const s = agentStats([mark(0, 0), mark(1, 0.01), mark(2, 0.015), mark(3, 0.012)], 0.01, T0 + 3 * HOUR);
  expect(s.returnPct).toBeCloseTo(20);
  expect(s.maxDrawdownPct).toBeCloseTo(-20);
  expect(s.status).toBe("running");
  expect(s.lastSeq).toBe(4);
  expect(s.sharpe).toBeUndefined();
});

test("the budget written on the topic wins over the local one", () => {
  expect(agentStats([mark(0, 0.02, { budgetEth: 0.02 }), mark(1, 0.03, { budgetEth: 0.02 })], 0.01).returnPct).toBeCloseTo(50);
});

test("dry runs never count", () => {
  const s = agentStats([mark(0, 1, { dryRun: true }), sell(2, 5, { dryRun: true, hash: undefined })], 1, T0);
  expect(s).toEqual({ status: "dry run", trades: 0, positions: [] });
});

test("win rate uses closed live trades", () => {
  expect(agentStats([mark(0, 1), sell(2, 1), sell(3, -1), sell(4, 2), sell(5, 1)], 1).winRatePct).toBe(75);
});

test("risk ratios need a day of hourly returns", () => {
  const marks = Array.from({ length: 26 }, (_, i) => mark(i, 1 + i * 0.01 - (i % 3 === 0 ? 0.02 : 0)));
  const s = agentStats(marks, 1);
  expect(s.sharpe).toBeGreaterThan(0);
  expect(s.sortino).toBeGreaterThan(s.sharpe!);
  expect(agentStats(marks.slice(0, 24), 1).sharpe).toBeUndefined();
});

test("agents without a return rank last", () => {
  const row = (id: string, returnPct?: number) => ({ id, stats: { status: "running" as const, trades: 0, positions: [], returnPct } });
  expect(rank([row("none"), row("down", -5), row("also none"), row("up", 3)]).map(r => r.id)).toEqual(["up", "down", "none", "also none"]);
});

test("reads every page once, then only new messages", async () => {
  const urls: string[] = [];
  const pages = [
    { messages: [message(1, { kind: "mark" })], links: { next: "/next" } },
    { messages: [message(2, { kind: "mark" })], links: { next: null } },
    { messages: [message(3, { kind: "mark" })], links: { next: null } },
  ];
  const read = topicReader("testnet", "0.0.9", async url => (urls.push(url), Response.json(pages.shift())));
  expect((await Promise.all([read(), read()])).map(e => e.length)).toEqual([2, 2]);
  expect((await read()).map(e => e.seq)).toEqual([1, 2, 3]);
  expect(urls.length).toBe(3);
  expect(urls[0]).toEndWith("sequencenumber=gte:1");
  expect(urls[2]).toEndWith("sequencenumber=gte:3");
});
