import type { Candle } from "./market";

export const CANDLES = ["5s", "15s", "30s", "1m", "5m", "15m"] as const;
export type CandleSize = (typeof CANDLES)[number];

export const candleSeconds = (size: CandleSize) => Number(size.slice(0, -1)) * (size.endsWith("s") ? 1 : 60);
export const isCandle = (v: unknown): v is CandleSize => CANDLES.includes(v as CandleSize);

export type Tick = { ts: number; price: number; usd: number };

export const buildCandles = (ticks: Tick[], seconds: number, now: number, limit: number): Candle[] => {
  const end = Math.floor(now / seconds) * seconds;
  const start = end - limit * seconds;
  const candles: Candle[] = [];
  let last = NaN;
  let i = 0;
  for (; i < ticks.length && ticks[i]!.ts < start; i++) last = ticks[i]!.price;
  for (let t = start; t < end; t += seconds) {
    const open = last;
    const candle: Candle = { t, o: open, h: open, l: open, c: open, v: 0 };
    for (; i < ticks.length && ticks[i]!.ts < t + seconds; i++) {
      const { price, usd } = ticks[i]!;
      if (Number.isNaN(candle.o)) candle.o = candle.h = candle.l = price;
      candle.h = Math.max(candle.h, price);
      candle.l = Math.min(candle.l, price);
      candle.c = last = price;
      candle.v += usd;
    }
    if (!Number.isNaN(candle.c)) candles.push(candle);
  }
  return candles;
};
