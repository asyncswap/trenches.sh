import { expect, test } from "bun:test";
import { daysInMonth, fillUsd, inMonth, leadDays, since, summarise, toFills, type LedgerTrade } from "./ledger";

const T0 = new Date(2026, 11, 2, 12).getTime();
const trade = (side: "buy" | "sell", tokens: number, eth: number, at = 0, extra: Partial<LedgerTrade> = {}): LedgerTrade => ({
  account: "0xme", side, token: "0xabc", symbol: "ABC", decimals: 6, tokens: String(tokens * 1e6), eth: String(BigInt(Math.round(eth * 1e9)) * 10n ** 9n), gas: "0", ethUsd: 2000, ts: T0 + at * 1000, hash: `${side}${at}`, ...extra,
});

test("only sells are fills, against average cost", () => {
  const [f, ...rest] = toFills([trade("sell", 100, 0.3, 90), trade("buy", 100, 0.1), trade("buy", 100, 0.3, 10)]);
  expect(rest).toEqual([]);
  expect(f!.cost).toBeCloseTo(0.2);
  expect(f!.pnl).toBeCloseTo(0.1);
  expect(fillUsd(f!)).toBeCloseTo(200);
  expect(f!.heldSecs).toBe(90);
});

test("partial sells keep the rest of the cost, and a closed position restarts the clock", () => {
  const fills = toFills([trade("buy", 100, 0.2), trade("sell", 25, 0.1, 10), trade("sell", 75, 0.1, 20), trade("buy", 10, 0.1, 100), trade("sell", 10, 0.2, 130)]);
  expect(fills.map(f => Number(f.pnl.toFixed(6)))).toEqual([0.05, -0.05, 0.1]);
  expect(fills[2]!.heldSecs).toBe(30);
});

test("profit is net of gas on both sides", () => {
  const gas = String(10n ** 16n);
  const [f] = toFills([trade("buy", 10, 0.1, 0, { gas }), trade("sell", 10, 0.2, 5, { gas })]);
  expect(f!.gas).toBeCloseTo(0.02);
  expect(f!.pnl).toBeCloseTo(0.08);
});

test("a sell with no recorded buy is not profit and not a win", () => {
  const fills = toFills([trade("sell", 10, 0.5), trade("buy", 10, 0.1, 1, { account: "0xother" })]);
  expect(fills[0]).toMatchObject({ costKnown: false, pnl: 0, proceeds: 0.5 });
  expect(summarise(fills)).toEqual({ usd: 0, trades: 1, wins: 0 });
});

test("the same coin address on two chains keeps its own cost on each", () => {
  const fills = toFills([trade("buy", 10, 0.1, 0, { chain: 8453 }), trade("buy", 10, 0.3, 1, { chain: 4663 }), trade("sell", 10, 0.2, 2, { chain: 8453 }), trade("sell", 10, 0.2, 3, { chain: 4663 })]);
  expect(fills.map(f => Number(f.pnl.toFixed(6)))).toEqual([0.1, -0.1]);
  expect(fills.map(f => f.chain)).toEqual([8453, 4663]);
});

test("calendar days are local and Monday first", () => {
  expect(leadDays(2026, 11)).toBe(1);
  expect(leadDays(2026, 1)).toBe(6);
  expect(daysInMonth(2028, 1)).toBe(29);
});

test("ranges count whole days back from today", () => {
  const at = (d: number, h: number) => ({ ...toFills([trade("sell", 1, 1)])[0]!, ts: new Date(2026, 11, d, h).getTime() });
  const fills = [at(-5, 1), at(1, 23), at(2, 0)];
  const now = new Date(2026, 11, 2, 9);
  expect(since(fills, 1, now).length).toBe(1);
  expect(since(fills, 2, now).length).toBe(2);
  expect(since(fills, Infinity, now).length).toBe(3);
  expect(inMonth(fills, 2026, 11).length).toBe(2);
});
