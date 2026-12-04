import { useMemo, type ReactNode } from "react";
import { openLots, type LedgerTrade } from "./fills";
import { poolCandles, usd, type Candle, type Pool, onHederaNet } from "./market";
import { withSwaps, type Swap } from "./swaps";
import { Box, num, pct, tone, usePoll, useStored } from "./ui";

const SIZES = ["1m", "5m", "15m", "1h", "4h", "1d", "all"] as const;
type Size = (typeof SIZES)[number];
const DAY = 86_400;
const SECONDS: Record<Exclude<Size, "all">, number> = { "1m": 60, "5m": 300, "15m": 900, "1h": 3600, "4h": 14_400, "1d": DAY };
const STEPS = [60, 300, 900, 3600, 14_400, 43_200, DAY];
const SHOWN = 150;
const DAYS = 1000;
const WIDEST = 11;
type Live = { swaps: Swap[]; quoteUsd: number };
const W = 1000;
const H = 100;

export const stepFor = (ageSeconds: number) => STEPS.find(s => ageSeconds / s < SHOWN) ?? DAY;

const load = async (pool: Pool, size: Size): Promise<{ candles: Candle[]; seconds: number }> => {
  const all = size === "all";
  const seconds = all ? stepFor((Date.now() - Date.parse(pool.createdAt)) / 1000 || Infinity) : SECONDS[size];
  if (seconds < DAY) return { candles: await (seconds < 3600 ? poolCandles(pool.address, "minute", seconds / 60, SHOWN) : poolCandles(pool.address, "hour", seconds / 3600, SHOWN)), seconds };
  return { candles: await poolCandles(pool.address, "day", 1, all ? DAYS : SHOWN), seconds };
};

const clock = (t: number, seconds: number) =>
  new Date(t * 1000).toLocaleString(undefined, seconds >= 3600 ? { month: "short", day: "numeric", timeZone: seconds >= DAY ? "UTC" : undefined } : { hour: "2-digit", minute: "2-digit" });

export const priceOf = (t: LedgerTrade) => {
  const tokens = Number(t.tokens) / 10 ** t.decimals;
  return tokens ? ((Number(t.eth) / 1e18) * t.ethUsd) / tokens : 0;
};

export const candleAt = (times: number[], seconds: number, ms: number) => {
  const i = times.findLastIndex(t => t * 1000 <= ms);
  if (i < 0) return undefined;
  return i < times.length - 1 || ms < (times[i]! + seconds) * 1000 ? i : undefined;
};

const PriceChart = ({ pool, size, mine, live }: { live: Live; pool: Pool; size: Size; mine: LedgerTrade[] }) => {
  const { value, error } = usePoll(() => load(pool, size), [pool.address, size], 20_000);
  const candles = useMemo(() => value && withSwaps(value.candles, value.seconds, live.swaps, live.quoteUsd), [value, live]);
  if (!candles?.length) return <p className={`pt-4 text-center ${error ? "text-bad" : "text-muted-foreground italic"}`}>{error?.endsWith("429") ? "market data is busy, trying again soon" : (error ?? (candles ? "no trades at this candle size" : "loading the chart"))}</p>;
  const seconds = value!.seconds;
  const cut = size === "all" && candles[0]!.t * 1000 > Date.parse(pool.createdAt) + 2 * DAY * 1000;
  const placed = mine.map(t => ({ t, i: candleAt(candles.map(c => c.t), seconds, t.ts) }));
  const marks = new Map<string, { i: number; buy: boolean; trades: LedgerTrade[] }>();
  for (const { t, i } of placed) {
    if (i === undefined) continue;
    const at = marks.get(`${t.side}${i}`) ?? { i, buy: t.side === "buy", trades: [] };
    at.trades.push(t);
    marks.set(`${t.side}${i}`, at);
  }
  const hidden = placed.filter(p => p.i === undefined).length;
  const lot = onHederaNet() ? undefined : openLots(mine)[0];
  const entry = lot && lot.qty > 0 ? lot.costUsd / lot.qty : undefined;
  const low = Math.min(...candles.map(c => c.l));
  const high = Math.max(...candles.map(c => c.h));
  const pad = (high - low || high || 1) * 0.12;
  const [min, max] = [low - pad, high + pad];
  const step = Math.min(W / candles.length, WIDEST);
  const body = step * 0.7;
  const x = (i: number) => (i + 0.5) * step;
  const y = (v: number) => H - ((v - min) / (max - min)) * H;
  const last = candles.at(-1)!;
  const ticks = [0.1, 0.37, 0.63, 0.9].map(f => max - (max - min) * f).filter(v => Math.abs(y(v) - y(last.c)) > 5);
  const entryShown = entry !== undefined && entry > min && entry < max;
  const times = [0.16, 0.39, 0.61, 0.82].map(f => Math.floor(f * (candles.length - 1))).reduce<number[]>((kept, i) => (kept.length && x(i) - x(kept.at(-1)!) < W * 0.2 ? kept : [...kept, i]), []);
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
                  <rect x={x(i) - body / 2} width={body} y={y(Math.max(c.o, c.c))} height={Math.max(0.3, Math.abs(y(c.o) - y(c.c)))} stroke="none" />
                </g>
              );
            })}
            {entryShown ? <line x1="0" x2={W} y1={y(entry)} y2={y(entry)} stroke="var(--brand)" strokeWidth="1" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" /> : null}
          </svg>
          {[...marks.values()].map(({ i, buy, trades }) => {
            return (
              <span
                key={`${buy}${i}`}
                title={trades.map(t => t.tokens === "0" ? `You sold ${t.symbol}` : `You ${buy ? "bought" : "sold"} ${num(Number(t.tokens) / 10 ** t.decimals, 4)} ${t.symbol} at $${num(priceOf(t), 4)}`).join("\n")}
                className={`absolute flex h-4 min-w-4 px-0.5 -translate-x-1/2 items-center justify-center text-[11px] leading-none font-bold text-background ${buy ? "translate-y-1 bg-good" : "-translate-y-5 bg-bad"}`}
                style={{ left: `${(x(i) / W) * 100}%`, top: `${y(buy ? candles[i]!.l : candles[i]!.h)}%` }}
              >
                {buy ? "B" : "S"}
                {trades.length > 1 ? trades.length : ""}
              </span>
            );
          })}
        </div>
        <div className="relative min-w-20 text-muted-foreground">
          <span aria-hidden className="invisible whitespace-nowrap px-1">{[...ticks, last.c].map(v => num(v, 4)).reduce((a, b) => (b.length > a.length ? b : a))}</span>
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
            <span key={i} className={`absolute -translate-x-1/2 whitespace-nowrap ${n && (n < times.length - 1 || x(i) - x(times[0]!) < W * 0.35) ? "max-sm:hidden" : ""}`} style={{ left: `clamp(2.25rem, ${(x(i) / W) * 100}%, 100% - 2.25rem)` }}>
              {clock(candles[i]!.t, seconds)}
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
            {hidden ? <span>{hidden} older, pick {size === "all" ? "a smaller" : "a bigger"} candle to see {hidden === 1 ? "it" : "them"}</span> : null}
          </>
        ) : (
          <span>Your buys and sells show up here</span>
        )}
        {cut ? <span>prices start {clock(candles[0]!.t, seconds)}, older ones are not available</span> : null}
      </p>
    </>
  );
};

export const ChartBox = ({ pool, mine, live, right }: { live: Live; pool: Pool; mine: LedgerTrade[]; right: ReactNode }) => {
  const [saved, setSaved] = useStored("trenches.candle", "5m");
  const [source, setSource] = useStored("trenches.chart", "own");
  const size = SIZES.find(s => s === saved) ?? "5m";
  const outside = source === "geckoterminal";
  const pick = (on: boolean) => `${on ? "text-foreground underline underline-offset-4" : "text-muted-foreground hover:text-foreground"}`;
  return (
    <Box title={`Chart ${pool.base.symbol}/${pool.quote.symbol}`} right={right} className="flex min-h-[30rem] flex-1 flex-col">
      <div className="mb-2 flex flex-wrap gap-x-4">
        {SIZES.map(s => (
          <button key={s} type="button" aria-pressed={!outside && s === size} onClick={() => (setSaved(s), setSource("own"))} className={pick(!outside && s === size)}>
            {s}
          </button>
        ))}
        {onHederaNet() ? null : <button type="button" aria-pressed={outside} onClick={() => setSource(outside ? "own" : "geckoterminal")} className={`ml-auto ${pick(outside)}`}>
          GeckoTerminal
        </button>}
      </div>
      {outside && !onHederaNet() ? <iframe title="chart" src={`https://www.geckoterminal.com/base/pools/${pool.address}?embed=1&info=0&swaps=0`} className="min-h-0 w-full flex-1" /> : <PriceChart pool={pool} size={size} mine={mine} live={live} />}
    </Box>
  );
};
