import { useState, type ReactNode } from "react";
import { candleSeconds } from "./candles";
import { openLots, type LedgerTrade } from "./fills";
import { poolCandles, usd, type Pool } from "./market";
import { Box, num, pct, tone, usePoll } from "./ui";

const SIZES = ["1m", "5m", "15m", "1h", "4h"] as const;
type Size = (typeof SIZES)[number];
const SECONDS: Record<Size, number> = { "1m": candleSeconds("1m"), "5m": candleSeconds("5m"), "15m": candleSeconds("15m"), "1h": 3600, "4h": 14_400 };
const SHOWN = 150;
const W = 1000;
const H = 100;

const load = (pool: string, size: Size) => {
  const s = SECONDS[size];
  return s < 3600 ? poolCandles(pool, "minute", s / 60, SHOWN) : poolCandles(pool, "hour", s / 3600, SHOWN);
};

const clock = (t: number, day: boolean) => new Date(t * 1000).toLocaleString(undefined, day ? { month: "short", day: "numeric" } : { hour: "2-digit", minute: "2-digit" });

export const priceOf = (t: LedgerTrade) => {
  const tokens = Number(t.tokens) / 10 ** t.decimals;
  return tokens ? ((Number(t.eth) / 1e18) * t.ethUsd) / tokens : 0;
};

export const candleAt = (times: number[], seconds: number, ms: number) => {
  const i = times.findLastIndex(t => t * 1000 <= ms);
  if (i < 0) return undefined;
  return i < times.length - 1 || ms < (times[i]! + seconds) * 1000 ? i : undefined;
};

const PriceChart = ({ pool, size, mine }: { pool: Pool; size: Size; mine: LedgerTrade[] }) => {
  const { value: candles, error } = usePoll(() => load(pool.address, size), [pool.address, size], 20_000);
  if (!candles?.length) return <p className={`pt-4 text-center ${error ? "text-bad" : "text-muted-foreground italic"}`}>{error?.endsWith("429") ? "market data is busy, trying again soon" : (error ?? (candles ? "no trades at this candle size" : "loading the chart"))}</p>;
  const seconds = SECONDS[size];
  const placed = mine.map(t => ({ t, i: candleAt(candles.map(c => c.t), seconds, t.ts) }));
  const marks = new Map<string, { i: number; buy: boolean; trades: LedgerTrade[] }>();
  for (const { t, i } of placed) {
    if (i === undefined) continue;
    const at = marks.get(`${t.side}${i}`) ?? { i, buy: t.side === "buy", trades: [] };
    at.trades.push(t);
    marks.set(`${t.side}${i}`, at);
  }
  const hidden = placed.filter(p => p.i === undefined).length;
  const lot = openLots(mine)[0];
  const entry = lot && lot.qty > 0 ? lot.costUsd / lot.qty : undefined;
  const low = Math.min(...candles.map(c => c.l));
  const high = Math.max(...candles.map(c => c.h));
  const pad = (high - low || high || 1) * 0.12;
  const [min, max] = [low - pad, high + pad];
  const step = W / candles.length;
  const x = (i: number) => (i + 0.5) * step;
  const y = (v: number) => H - ((v - min) / (max - min)) * H;
  const last = candles.at(-1)!;
  const ticks = [0.1, 0.37, 0.63, 0.9].map(f => max - (max - min) * f).filter(v => Math.abs(y(v) - y(last.c)) > 5);
  const entryShown = entry !== undefined && entry > min && entry < max;
  const times = [0.16, 0.39, 0.61, 0.82].map(f => Math.floor(f * (candles.length - 1)));
  return (
    <>
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_auto] grid-rows-[minmax(14rem,1fr)_auto] gap-x-3 tabular-nums">
        <div className="relative min-h-56">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${pool.base.symbol} price with your buys and sells`} className="absolute inset-0 size-full">
            {candles.map((c, i) => {
              const color = c.c >= c.o ? "var(--good)" : "var(--bad)";
              return (
                <g key={c.t} stroke={color} fill={color}>
                  <line x1={x(i)} x2={x(i)} y1={y(c.h)} y2={y(c.l)} strokeWidth="1" vectorEffect="non-scaling-stroke" />
                  <rect x={i * step + step * 0.15} width={step * 0.7} y={y(Math.max(c.o, c.c))} height={Math.max(0.3, Math.abs(y(c.o) - y(c.c)))} stroke="none" />
                </g>
              );
            })}
            {entryShown ? <line x1="0" x2={W} y1={y(entry)} y2={y(entry)} stroke="var(--brand)" strokeWidth="1" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" /> : null}
          </svg>
          {[...marks.values()].map(({ i, buy, trades }) => {
            return (
              <span
                key={`${buy}${i}`}
                title={trades.map(t => `You ${buy ? "bought" : "sold"} ${num(Number(t.tokens) / 10 ** t.decimals, 4)} ${t.symbol} at $${num(priceOf(t), 4)}`).join("\n")}
                className={`absolute flex h-4 min-w-4 px-0.5 -translate-x-1/2 items-center justify-center text-[11px] leading-none font-bold text-background ${buy ? "translate-y-1 bg-good" : "-translate-y-5 bg-bad"}`}
                style={{ left: `${(x(i) / W) * 100}%`, top: `${y(buy ? candles[i]!.l : candles[i]!.h)}%` }}
              >
                {buy ? "B" : "S"}
                {trades.length > 1 ? trades.length : ""}
              </span>
            );
          })}
        </div>
        <div className="relative w-20 text-muted-foreground">
          {ticks.map(v => (
            <span key={v} className="absolute left-0 -translate-y-1/2 whitespace-nowrap" style={{ top: `${y(v)}%` }}>
              {num(v, 4)}
            </span>
          ))}
          <span className={`absolute left-0 -translate-y-1/2 px-1 text-background ${last.c >= last.o ? "bg-good" : "bg-bad"}`} style={{ top: `${y(last.c)}%` }}>
            {num(last.c, 4)}
          </span>
        </div>
        <div className="relative h-6 overflow-hidden text-muted-foreground">
          {times.map((i, n) => (
            <span key={i} className={`absolute -translate-x-1/2 whitespace-nowrap ${n === 1 || n === 2 ? "max-sm:hidden" : ""}`} style={{ left: `${(x(i) / W) * 100}%` }}>
              {clock(candles[i]!.t, seconds >= 3600)}
            </span>
          ))}
        </div>
      </div>
      <p className="flex flex-wrap gap-x-4 text-muted-foreground">
        {mine.length ? (
          <>
            <span><span className="bg-good px-1 font-bold text-background">B</span> you bought</span>
            <span><span className="bg-bad px-1 font-bold text-background">S</span> you sold</span>
            {entry ? (
              <span>
                <span className="text-brand">┄</span> your average {usd(entry)} <span className={tone(pool.priceUsd - entry)}>{pct((pool.priceUsd / entry - 1) * 100)}</span>
              </span>
            ) : null}
            {hidden ? <span>{hidden} older, pick a bigger candle to see {hidden === 1 ? "it" : "them"}</span> : null}
          </>
        ) : (
          <span>Your buys and sells show up here</span>
        )}
      </p>
    </>
  );
};

export const ChartBox = ({ pool, mine, right }: { pool: Pool; mine: LedgerTrade[]; right: ReactNode }) => {
  const [size, setSize] = useState<Size>("5m");
  const [outside, setOutside] = useState(false);
  const pick = (on: boolean) => `${on ? "text-foreground underline underline-offset-4" : "text-muted-foreground hover:text-foreground"}`;
  return (
    <Box title={`Chart ${pool.base.symbol}/${pool.quote.symbol}`} right={right} className="flex min-h-[30rem] flex-1 flex-col">
      <div className="mb-2 flex flex-wrap gap-x-4">
        {SIZES.map(s => (
          <button key={s} type="button" aria-pressed={!outside && s === size} onClick={() => (setSize(s), setOutside(false))} className={pick(!outside && s === size)}>
            {s}
          </button>
        ))}
        <button type="button" aria-pressed={outside} onClick={() => setOutside(!outside)} className={`ml-auto ${pick(outside)}`}>
          GeckoTerminal
        </button>
      </div>
      {outside ? <iframe title="chart" src={`https://www.geckoterminal.com/base/pools/${pool.address}?embed=1&info=0&swaps=0`} className="min-h-0 w-full flex-1" /> : <PriceChart pool={pool} size={size} mine={mine} />}
    </Box>
  );
};
