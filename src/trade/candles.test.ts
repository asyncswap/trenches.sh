import { expect, test } from "bun:test";
import { buildCandles, candleSeconds } from "./candles";

const tick = (ts: number, price: number) => ({ ts, price, usd: 10 });

test("sizes turn into seconds", () => {
  expect([candleSeconds("5s"), candleSeconds("15m")]).toEqual([5, 900]);
});

test("swaps fall into their candle and quiet candles keep the last price", () => {
  const c = buildCandles([tick(100, 1), tick(104, 3), tick(111, 2)], 5, 117, 3);
  expect(c).toEqual([
    { t: 100, o: 1, h: 3, l: 1, c: 3, v: 20 },
    { t: 105, o: 3, h: 3, l: 3, c: 3, v: 0 },
    { t: 110, o: 3, h: 3, l: 2, c: 2, v: 10 },
  ]);
});

test("the candle still forming is left out", () => {
  expect(buildCandles([tick(100, 1), tick(106, 9)], 5, 107, 2).map(c => c.c)).toEqual([1]);
});

test("candles start at the first known price", () => {
  expect(buildCandles([tick(107, 5)], 5, 115, 10).map(c => c.t)).toEqual([105, 110]);
  expect(buildCandles([tick(50, 4)], 5, 110, 2).map(c => c.c)).toEqual([4, 4]);
  expect(buildCandles([], 5, 110, 2)).toEqual([]);
});
