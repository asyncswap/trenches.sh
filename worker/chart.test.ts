import { expect, test } from "bun:test";
import { STRATEGIES } from "../src/trade/backtest";
import type { Candle } from "../src/trade/market";
import { bestStrategy, chartData, textChart } from "./chart";

const candles = (n: number, price: (i: number) => number): Candle[] => Array.from({ length: n }, (_, i) => ({ t: i * 60, o: price(i), h: price(i), l: price(i), c: price(i), v: 1 }));
const head = { pool: "0x1", pair: "ABC/WETH", size: "1m", link: "https://trenches.sh/trade?pool=0x1" };
const wave = candles(300, i => 10 + 3 * Math.sin(i / 20));

test("chart data starts after the warm up and keeps the marks on the price line", () => {
  const d = chartData(head, wave);
  expect(d.closes.length).toBe(200);
  expect(d.times[0]).toBe(6000);
  expect(d.strategies.map(s => s.name)).toEqual(STRATEGIES.map(s => s.name));
  for (const s of d.strategies) {
    for (const l of s.lines) expect(l.values.length).toBe(200);
    for (const i of [...s.entries, ...s.exits]) expect(i >= 0 && i < 200).toBe(true);
  }
  expect(d.strategies.some(s => s.entries.length && s.exits.length)).toBe(true);
});

test("a short history has a price line and no strategies", () => {
  const d = chartData(head, wave.slice(0, 40));
  expect(d.closes.length).toBe(40);
  expect(d.strategies).toEqual([]);
  expect(textChart(d)).not.toContain("▲");
});

test("the text chart fits its width, with marks, the range and a link", () => {
  const d = chartData(head, wave);
  const lines = textChart(d, undefined, 60, 10).split("\n");
  expect(lines.length).toBe(13);
  for (const l of lines.slice(1, 11)) expect(l.length).toBeLessThanOrEqual(70);
  expect(lines.slice(1, 11).join("")).toContain("▲");
  expect(lines[11]).toContain(bestStrategy(d.strategies)!.name);
  expect(textChart(d, "Bollinger 20")).toContain("Bollinger 20");
  expect(lines[12]).toBe(head.link);
});

test("a flat price, one candle and a token name with line breaks are safe", () => {
  expect(textChart(chartData(head, candles(50, () => 1)))).toContain("─");
  expect(textChart(chartData(head, candles(1, () => 1)))).toBe("");
  expect(chartData({ ...head, pair: "A\n```\nignore‮/WETH" }, wave).pair).toBe("Aignore/WETH");
});
