import { backtest, HOLD, MIN_CANDLES, STRATEGIES, WARMUP } from "../src/trade/backtest";
import { usd, type Candle } from "../src/trade/market";

export type ChartStrategy = { name: string; rule: string; inNow: boolean; returnPct: number; lines: { name: string; values: (number | null)[] }[]; entries: number[]; exits: number[] };
export type ChartData = { pool: string; pair: string; size: string; link: string; times: number[]; closes: number[]; strategies: ChartStrategy[]; holdPct?: number };

const short = (n: number) => Number(n.toPrecision(6));
export const oneLine = (s: string) => s.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}`]/gu, "").slice(0, 40);

export const chartData = (head: Pick<ChartData, "pool" | "pair" | "size" | "link">, candles: Candle[]): ChartData => {
  const all = candles.map(c => c.c);
  const tested = all.length >= MIN_CANDLES;
  const from = tested ? WARMUP : 0;
  const inside = (marks: number[]) => marks.map(i => i - from);
  return {
    ...head,
    pair: oneLine(head.pair),
    times: candles.slice(from).map(c => c.t),
    closes: all.slice(from).map(short),
    strategies: tested
      ? STRATEGIES.map(s => {
          const r = backtest(s, candles);
          return {
            name: s.name,
            rule: s.rule,
            inNow: r.inNow,
            returnPct: Math.round(r.returnPct * 10) / 10,
            lines: s.lines(candles).map(l => ({ name: l.name, values: l.values.slice(from).map(v => (Number.isFinite(v) ? short(v) : null)) })),
            entries: inside(r.entries),
            exits: inside(r.exits),
          };
        })
      : [],
    ...(tested ? { holdPct: Math.round(backtest(HOLD, candles).returnPct * 10) / 10 } : {}),
  };
};

export const bestStrategy = (strategies: ChartStrategy[]) => {
  const traded = strategies.filter(s => s.entries.length);
  return (traded.length ? traded : strategies).reduce<ChartStrategy | undefined>((best, s) => (!best || s.returnPct > best.returnPct ? s : best), undefined);
};

const pct = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(1)}%`;

export const textChart = (d: ChartData, name?: string, width = 60, height = 10) => {
  const n = d.closes.length;
  if (n < 2) return "";
  const cols = Math.min(width, n);
  const at = (i: number) => Math.round((i / (n - 1)) * (cols - 1));
  const values = Array.from({ length: cols }, (_, c) => d.closes[Math.round((c / (cols - 1)) * (n - 1))]!);
  const [min, max] = [Math.min(...values), Math.max(...values)];
  const row = (v: number) => (max === min ? height >> 1 : Math.round(((max - v) / (max - min)) * (height - 1)));
  const grid = Array.from({ length: height }, () => Array<string>(cols).fill(" "));
  values.forEach((v, c) => {
    const [y, before] = [row(v), c ? row(values[c - 1]!) : row(v)];
    if (y === before) grid[y]![c] = "─";
    else {
      const up = y < before;
      grid[before]![c] = up ? "╯" : "╮";
      grid[y]![c] = up ? "╭" : "╰";
      for (let r = Math.min(y, before) + 1; r < Math.max(y, before); r++) grid[r]![c] = "│";
    }
  });
  const s = d.strategies.find(x => x.name === name) ?? bestStrategy(d.strategies);
  for (const i of s?.entries ?? []) grid[row(values[at(i)]!)]![at(i)] = "▲";
  for (const i of s?.exits ?? []) grid[row(values[at(i)]!)]![at(i)] = "▼";
  const label = (r: number) => (r === 0 ? usd(max) : r === height - 1 ? usd(min) : "");
  const pad = Math.max(usd(max).length, usd(min).length);
  const change = (d.closes[n - 1]! / d.closes[0]! - 1) * 100;
  return [
    `${d.pair}  ${usd(d.closes[n - 1]!)}  ${pct(change)}  ${n} candles of ${d.size}`,
    ...grid.map((line, r) => `${label(r).padStart(pad)} ┤${line.join("").trimEnd()}`),
    ...(s ? [`▲ test buy  ▼ test sell  ${s.name}: ${s.inNow ? "in" : "out"} now, tested ${pct(s.returnPct)} after fees${d.holdPct === undefined ? "" : `, holding ${pct(d.holdPct)}`}`] : []),
    d.link,
  ].join("\n");
};
