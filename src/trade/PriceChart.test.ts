import { expect, test } from "bun:test";
import { openLots, type LedgerTrade } from "./fills";
import { candleAt, priceOf, stepFor, weekly } from "./PriceChart";

const t = (side: "buy" | "sell", tokens: string, eth: string, ts: number): LedgerTrade => ({ account: "0x1", side, token: "0x2", symbol: "ABC", decimals: 0, tokens, eth, gas: "0", ethUsd: 2000, ts, hash: `${ts}` });

test("a trade lands on the candle it happened in", () => {
  const times = [0, 60, 120];
  expect(candleAt(times, 60, 61_000)).toBe(1);
  expect(candleAt(times, 60, 179_000)).toBe(2);
  expect(candleAt(times, 60, 181_000)).toBeUndefined();
  expect(candleAt([100], 60, 1_000)).toBeUndefined();
});

test("an open buy keeps its average price after a part is sold", () => {
  const buy = t("buy", "100", "1000000000000000000", 1);
  expect(priceOf(buy)).toBe(20);
  const [lot] = openLots([buy, t("sell", "50", "600000000000000000", 2)]);
  expect(lot!.costUsd / lot!.qty).toBeCloseTo(20);
  expect(openLots([buy, t("sell", "100", "1", 2)])).toEqual([]);
});

test("a week runs from Monday to Sunday", () => {
  const day = (date: string, o: number, h: number, l: number, c: number) => ({ t: Date.parse(date) / 1000, o, h, l, c, v: 1 });
  const monday = Date.parse("2026-11-30") / 1000;
  expect(weekly([day("2026-11-29", 1, 2, 1, 2), day("2026-11-30", 2, 5, 2, 4), day("2026-12-02", 4, 4, 1, 3)])).toEqual([
    { t: monday - 604_800, o: 1, h: 2, l: 1, c: 2, v: 1 },
    { t: monday, o: 2, h: 5, l: 1, c: 3, v: 2 },
  ]);
});

test("all time picks a candle that fits the coin's age", () => {
  expect(stepFor(3600)).toBe(60);
  expect(stepFor(65 * 86_400)).toBe(43_200);
  expect(stepFor(900 * 86_400)).toBe(86_400);
});
