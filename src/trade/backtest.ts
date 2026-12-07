export type Line = { name: string; values: number[] };
export type Bar = { h: number; l: number; c: number };
export type Strategy = { name: string; rule: string; signals: (bars: Bar[]) => boolean[]; lines: (bars: Bar[]) => Line[] };
export type Result = { inNow: boolean; entries: number[]; exits: number[]; wins: number; returnPct: number; grossPct: number; maxDrawdownPct: number };

export const FEE = 0.005;
export const WARMUP = 100;
export const RISE = 10;
export const MIN_CANDLES = WARMUP + 20;

const onCloses = <T,>(f: (closes: number[]) => T) => (bars: Bar[]) => f(bars.map(b => b.c));

export const smaSeries = (xs: number[], n: number) => {
  let sum = 0;
  return xs.map((x, i) => {
    sum += x - (i >= n ? xs[i - n]! : 0);
    return i >= n - 1 ? sum / n : NaN;
  });
};

export const emaSeries = (xs: number[], n: number) => {
  const k = 2 / (n + 1);
  const seed = xs.slice(0, n).reduce((a, b) => a + b, 0) / n;
  let e = NaN;
  return xs.map((x, i) => (e = i < n - 1 ? NaN : i === n - 1 ? seed : x * k + e * (1 - k)));
};

const cross = (average: typeof smaSeries, short: number, long: number) => (closes: number[]) => {
  const slow = average(closes, long);
  let held = false;
  return average(closes, short).map((v, i) => (held = v > slow[i]! && (held || slow[i]! > slow[i - RISE]!)));
};

const averages = (label: string, average: typeof smaSeries, short: number, long: number) => (closes: number[]) =>
  [short, long].map(n => ({ name: `${label} ${n}`, values: average(closes, n) }));

const deviation = (closes: number[], mid: number[], n: number) =>
  mid.map((m, i) => (Number.isNaN(m) ? NaN : Math.sqrt(closes.slice(i - n + 1, i + 1).reduce((s, x) => s + (x - m) ** 2, 0) / n)));

const bandLines = (n: number, width: number) => (closes: number[]) => {
  const mid = smaSeries(closes, n);
  const sd = deviation(closes, mid, n);
  return [
    { name: "upper band", values: mid.map((m, i) => m + width * sd[i]!) },
    { name: "lower band", values: mid.map((m, i) => m - width * sd[i]!) },
  ];
};

const bands = (n: number, width: number) => (closes: number[]) => {
  const [upper, lower] = bandLines(n, width)(closes);
  let held = false;
  return closes.map((c, i) => {
    if (c < lower!.values[i]!) held = true;
    else if (c > upper!.values[i]!) held = false;
    return held;
  });
};

export const GAP_WAIT = 5;

const crt = (bars: Bar[]) => {
  const held: boolean[] = [];
  const target: number[] = [];
  const stop: number[] = [];
  let setup: { target: number; stop: number; at: number } | undefined;
  let inside = false;
  bars.forEach((b, i) => {
    const before = bars[i - 1];
    if (setup && (b.c < setup.stop || b.c >= setup.target || (!inside && i - setup.at > GAP_WAIT))) {
      setup = undefined;
      inside = false;
    }
    if (!inside && before && b.l < before.l && b.c > before.l && b.c < before.h) setup = { target: before.h, stop: b.l, at: i };
    else if (setup && !inside && i > setup.at && b.l > bars[i - 2]!.h) inside = true;
    held.push(inside);
    target.push(setup?.target ?? NaN);
    stop.push(setup?.stop ?? NaN);
  });
  return { held, target, stop };
};

const crtLines = (bars: Bar[]) => {
  const { target, stop } = crt(bars);
  return [
    { name: "target", values: target },
    { name: "stop", values: stop },
  ];
};

export const STRATEGIES: Strategy[] = [
  { name: "SMA 15/50", rule: "Buy when the 15 candle average is above the 50 and the 50 is rising. Sell when the 15 drops below.", signals: onCloses(cross(smaSeries, 15, 50)), lines: onCloses(averages("SMA", smaSeries, 15, 50)) },
  { name: "SMA 50/100", rule: "Buy when the 50 candle average is above the 100 and the 100 is rising. Sell when the 50 drops below.", signals: onCloses(cross(smaSeries, 50, 100)), lines: onCloses(averages("SMA", smaSeries, 50, 100)) },
  { name: "EMA 50/100", rule: "The same rule as SMA 50/100, with more weight on recent candles.", signals: onCloses(cross(emaSeries, 50, 100)), lines: onCloses(averages("EMA", emaSeries, 50, 100)) },
  { name: "Bollinger 20", rule: "Buy below the lower band, sell above the upper band.", signals: onCloses(bands(20, 2)), lines: onCloses(bandLines(20, 2)) },
  { name: "CRT", rule: "Buy when a candle dips below the last low, closes back above it, and a gap up follows. Sell at the last high, or on a close below the dip.", signals: bars => crt(bars).held, lines: crtLines },
];

export const HOLD: Strategy = { name: "Buy and hold", rule: "Buy at the start and keep it.", signals: bars => bars.map(() => true), lines: () => [] };

export const backtest = (strategy: Strategy, bars: Bar[], fee = FEE, start = WARMUP): Result => {
  const signals = strategy.signals(bars);
  let equity = 1;
  let gross = 1;
  let peak = 1;
  let drawdown = 0;
  const entries: number[] = [];
  const exits: number[] = [];
  let wins = 0;
  let held = false;
  let entry = 0;
  const exit = () => {
    equity *= 1 - fee;
    if (equity > entry) wins++;
    held = false;
  };
  for (let i = start; i < bars.length - 1; i++) {
    if (signals[i] && !held) {
      entry = equity;
      equity *= 1 - fee;
      held = true;
      entries.push(i);
    } else if (!signals[i] && held) {
      exit();
      exits.push(i);
    }
    if (held) {
      equity *= bars[i + 1]!.c / bars[i]!.c;
      gross *= bars[i + 1]!.c / bars[i]!.c;
    }
    peak = Math.max(peak, equity);
    drawdown = Math.min(drawdown, equity / peak - 1);
  }
  if (held) exit();
  drawdown = Math.min(drawdown, equity / peak - 1);
  return { inNow: !!signals[signals.length - 1], entries, exits, wins, returnPct: (equity - 1) * 100, grossPct: (gross - 1) * 100, maxDrawdownPct: drawdown * 100 };
};

export type Signals = { strategies: { name: string; now: "in" | "out"; candlesAgo: number; returnPct: number; trades: number }[]; buyAndHoldPct: number };

const round = (n: number) => Math.round(n * 10) / 10;

export const strategySignals = (bars: Bar[]): Signals | undefined => {
  if (bars.length < MIN_CANDLES) return undefined;
  return {
    strategies: STRATEGIES.map(s => {
      const signals = s.signals(bars);
      const now = signals[signals.length - 1]!;
      const { returnPct, entries } = backtest(s, bars);
      return { name: s.name, now: now ? "in" : "out", candlesAgo: signals.length - 1 - signals.lastIndexOf(!now), returnPct: round(returnPct), trades: entries.length };
    }),
    buyAndHoldPct: round(backtest(HOLD, bars).returnPct),
  };
};
