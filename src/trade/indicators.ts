import type { Candle } from "./market";

export const sma = (xs: number[], n: number) => (xs.length < n ? NaN : xs.slice(-n).reduce((a, b) => a + b, 0) / n);

export const ema = (xs: number[], n: number) => {
  if (xs.length < n) return NaN;
  const k = 2 / (n + 1);
  let e = sma(xs.slice(0, n), n);
  for (const x of xs.slice(n)) e = x * k + e * (1 - k);
  return e;
};

export const bollinger = (xs: number[], n = 20, width = 2) => {
  const mid = sma(xs, n);
  const sd = Math.sqrt(xs.slice(-n).reduce((s, x) => s + (x - mid) ** 2, 0) / n);
  return { lower: mid - width * sd, mid, upper: mid + width * sd };
};

export const rsi = (xs: number[], n = 14) => {
  if (xs.length <= n) return NaN;
  let up = 0;
  let down = 0;
  for (let i = xs.length - n; i < xs.length; i++) {
    const d = xs[i]! - xs[i - 1]!;
    if (d > 0) up += d;
    else down -= d;
  }
  return down === 0 ? 100 : 100 - 100 / (1 + up / down);
};

export const indicators = (candles: Candle[]) => {
  const closes = candles.map(c => c.c);
  const last = closes[closes.length - 1] ?? NaN;
  const band = bollinger(closes);
  const fast = ema(closes, 9);
  const slow = ema(closes, 21);
  return {
    price: last,
    ema9: fast,
    ema21: slow,
    trend: fast > slow ? "up" : fast < slow ? "down" : "flat",
    bollinger: band,
    bandPosition: (last - band.lower) / (band.upper - band.lower),
    rsi14: rsi(closes),
    changePct: closes.length > 1 ? ((last - closes[0]!) / closes[0]!) * 100 : 0,
    volumeUsd: candles.reduce((s, c) => s + c.v, 0),
  };
};
