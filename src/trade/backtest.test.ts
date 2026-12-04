import { expect, test } from "bun:test";
import { backtest, emaSeries, GAP_WAIT, MIN_CANDLES, smaSeries, STRATEGIES, strategySignals, type Strategy } from "./backtest";

const fixed = (signals: boolean[]): Strategy => ({ name: "t", rule: "", signals: () => signals, lines: () => [] });
const flatBars = (closes: number[]) => closes.map(c => ({ h: c, l: c, c }));
const byName = (name: string) => STRATEGIES.find(s => s.name === name)!;

test("moving averages start once the window is full", () => {
  expect(smaSeries([1, 2, 3, 4], 2)).toEqual([NaN, 1.5, 2.5, 3.5]);
  expect(emaSeries([1, 3, 5], 2)).toEqual([NaN, 2, 4]);
});

test("a signal earns from the next candle, not the one that made it", () => {
  expect(backtest(fixed([false, true, true]), flatBars([100, 200, 200]), 0, 0).returnPct).toBe(0);
  expect(backtest(fixed([true, false, false]), flatBars([100, 200, 400]), 0, 0)).toMatchObject({ returnPct: 100, entries: [0], exits: [1], wins: 1 });
});

test("fees are charged on the way in and out", () => {
  const r = backtest(fixed([true, true, true]), flatBars([100, 100, 100]), 0.01, 0);
  expect(r.returnPct).toBeCloseTo((0.99 * 0.99 - 1) * 100);
  expect(r).toMatchObject({ entries: [0], exits: [], wins: 0 });
});

test("drawdown is measured from the peak", () => {
  expect(backtest(fixed([true, true, true, true]), flatBars([100, 200, 100, 150]), 0, 0).maxDrawdownPct).toBeCloseTo(-50);
});

test("the crossover holds in a rise and is out in a fall", () => {
  const up = Array.from({ length: 150 }, (_, i) => 100 + i);
  expect(byName("SMA 50/100").signals(flatBars(up)).at(-1)).toBe(true);
  expect(byName("EMA 50/100").signals(flatBars([...up].reverse())).at(-1)).toBe(false);
  expect(byName("SMA 50/100").signals(flatBars(up)).slice(0, 99).some(Boolean)).toBe(false);
});

test("a crossover waits for the long average to rise, then holds until the short one drops below", () => {
  const fall = Array.from({ length: 120 }, (_, i) => 400 - 2 * i);
  const bounce = Array.from({ length: 60 }, (_, i) => 162 + 3 * i);
  const drop = Array.from({ length: 60 }, (_, i) => 339 - 4 * i);
  const closes = [...fall, ...bounce, ...drop];
  const [short, long] = [smaSeries(closes, 15), smaSeries(closes, 50)];
  const s = byName("SMA 15/50").signals(flatBars(closes));
  const crossed = short.findIndex((v, i) => v > long[i]!);
  const bought = s.indexOf(true);
  expect(long[crossed]!).toBeLessThan(long[crossed - 10]!);
  expect(bought).toBeGreaterThan(crossed);
  expect(long[bought]!).toBeGreaterThan(long[bought - 10]!);
  const sold = s.indexOf(false, bought);
  expect(sold).toBe(short.findIndex((v, i) => i > bought && v <= long[i]!));
  expect(s.slice(sold).some(Boolean)).toBe(false);
});

test("bollinger buys a drop under the band and sells a jump over it", () => {
  const flat = Array.from({ length: 30 }, (_, i) => 100 + (i % 2));
  const s = byName("Bollinger 20").signals(flatBars([...flat, 90, 100, 100, 130]));
  expect(s.slice(30)).toEqual([true, true, true, false]);
});

test("signals say where each strategy stands and for how long", () => {
  const flat = Array.from({ length: 150 }, () => 100);
  const s = strategySignals(flatBars([...flat, 101, 102, 103]))!;
  expect(s.strategies.map(x => x.name)).toEqual(STRATEGIES.map(x => x.name));
  expect(s.strategies[0]).toMatchObject({ name: "SMA 15/50", now: "in", candlesAgo: 3 });
  expect(strategySignals(flatBars(flat.slice(0, MIN_CANDLES - 1)))).toBeUndefined();
});

const bar = (h: number, l: number, c: number) => ({ h, l, c });
const dip = [bar(110, 100, 105), bar(106, 95, 102)];

test("crt waits for a gap after the dip, then sells at the high before it", () => {
  const s = byName("CRT");
  expect(s.signals([...dip, bar(104, 101, 103), bar(109, 107, 108), bar(109, 106, 108), bar(112, 108, 111)])).toEqual([false, false, false, true, true, false]);
  expect(s.lines([...dip, bar(104, 101, 103)]).map(l => l.values)).toEqual([[NaN, 110, 110], [NaN, 95, 95]]);
});

test("crt sells on a close below the dip, not on a wick", () => {
  expect(byName("CRT").signals([...dip, bar(104, 101, 103), bar(109, 107, 108), bar(108, 94, 99), bar(99, 93, 94)])).toEqual([false, false, false, true, true, false]);
});

test("crt lets a dip go when no gap follows in time", () => {
  const quiet = Array.from({ length: GAP_WAIT }, () => bar(104, 101, 103));
  expect(byName("CRT").signals([...dip, ...quiet, bar(109, 107, 108)]).some(Boolean)).toBe(false);
  expect(byName("CRT").signals([...dip, ...quiet.slice(1), bar(109, 107, 108)]).at(-1)).toBe(true);
});
