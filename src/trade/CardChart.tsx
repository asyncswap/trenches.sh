import { backtest, MIN_CANDLES, STRATEGIES, WARMUP } from "./backtest";
import type { CandleSize } from "./candles";
import { loadCandles } from "./Strategies";
import { usePoll } from "./ui";

const W = 300;
const H = 80;
const SHOWN = 120;
const COLORS = ["var(--brand)", "var(--color-sky-400)"];

export const CardChart = ({ pool, symbol, strategy: name, candle = "5m" }: { pool: string; symbol: string; strategy?: string; candle?: CandleSize }) => {
  const { value, error } = usePoll(() => loadCandles({ pool, symbol }, candle, false), [pool, candle], 60_000);
  const bars = value ?? [];
  const closes = bars.map(c => c.c);
  if (closes.length < 2) return <div className="flex h-24 items-center text-muted-foreground italic">{error || value ? "no chart yet" : "loading the chart"}</div>;
  const strategy = STRATEGIES.find(s => s.name === name);
  const tested = strategy && closes.length >= MIN_CANDLES;
  const from = Math.max(tested ? WARMUP : 0, closes.length - SHOWN);
  const lines = tested ? strategy.lines(bars) : [];
  const { entries, exits } = tested ? backtest(strategy, bars) : { entries: [], exits: [] };
  const all = [closes, ...lines.map(l => l.values)].flatMap(v => v.slice(from)).filter(Number.isFinite);
  const [min, max] = [Math.min(...all), Math.max(...all)];
  const x = (i: number) => ((i - from) / (closes.length - 1 - from)) * W;
  const y = (v: number) => H - ((v - min) / (max - min || 1)) * H;
  const path = (values: number[]) => values.slice(from).map((v, i, shown) => (Number.isFinite(v) ? `${Number.isFinite(shown[i - 1]) ? "L" : "M"}${x(i + from).toFixed(1)},${y(v).toFixed(1)}` : "")).join("");
  return (
    <svg viewBox={`-6 -14 ${W + 12} ${H + 28}`} role="img" aria-label={`${symbol} price on ${candle} candles${tested ? ` with ${name}` : ""}`} className="mt-1 w-full">
      <path d={path(closes)} fill="none" stroke="var(--muted-foreground)" strokeWidth="1" />
      {lines.map((l, i) => (
        <path key={l.name} d={path(l.values)} fill="none" stroke={COLORS[i]} strokeWidth="2" />
      ))}
      {entries.filter(i => i >= from).map(i => (
        <path key={`b${i}`} d={`M${x(i) - 5} ${y(closes[i]!) + 12}h10l-5-8z`} fill="var(--good)" />
      ))}
      {exits.filter(i => i >= from).map(i => (
        <path key={`s${i}`} d={`M${x(i) - 5} ${y(closes[i]!) - 12}h10l-5 8z`} fill="var(--bad)" />
      ))}
    </svg>
  );
};
