import { useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  backtest,
  HOLD,
  MIN_CANDLES,
  STRATEGIES,
  WARMUP,
  type Line,
  type Result,
  type Strategy,
} from "../trade/backtest";
import { isCandle, type CandleSize } from "../trade/candles";
import { poolCandles, priceText, type Candle } from "../trade/market";
import { loadCandles } from "../trade/Strategies";
import { usePoll, useStored } from "../trade/ui";
import { Change } from "./bits";
import { CandleChart, LINE_COLORS, type Now } from "./CandleChart";

export { LINE_COLORS };


export const FRAMES = [
  { id: "1m", tf: "minute", agg: 1 },
  { id: "5m", tf: "minute", agg: 5 },
  { id: "15m", tf: "minute", agg: 15 },
  { id: "1h", tf: "hour", agg: 1 },
  { id: "1d", tf: "day", agg: 1 },
] as const;
export type Frame = (typeof FRAMES)[number]["id"] | CandleSize;

const WETH = "0x4200000000000000000000000000000000000006";
const WETH_USDC = "0xd0b53d9277642d899df5c87a3966a349a798f224";

export const useChartStrategy = () => {
  const [stored, set] = useStored(
    "trenches.alt.chartStrategy",
    STRATEGIES[0]!.name,
  );
  const name = STRATEGIES.some((s) => s.name === stored)
    ? stored
    : STRATEGIES[0]!.name;
  return [name, set] as const;
};

const load = (pool: string | undefined, frame: Frame): Promise<Candle[]> => {
  const f = FRAMES.find((x) => x.id === frame);
  if (f)
    return poolCandles(
      pool ?? WETH_USDC,
      f.tf,
      f.agg,
      400,
      pool ? "base" : WETH,
    );
  return loadCandles(
    pool ? { pool, symbol: "" } : undefined,
    isCandle(frame) ? frame : "5m",
    false,
  );
};

export type Run = {
  bars?: Candle[];
  picked?: Strategy;
  run?: Result;
  hold?: Result;
  now?: Now;
  since?: number;
  error?: string;
};

const nowOf = (sig: boolean[]): { now: Now; since: number } => {
  const last = !!sig.at(-1);
  let since = 0;
  while (since + 1 < sig.length && !!sig[sig.length - 2 - since] === last) since++;
  const now: Now = since === 0 ? (last ? "buy" : "sell") : last ? "hold" : "wait";
  return { now, since };
};

const NOW_TEXT: Record<Now, string> = {
  buy: "Buy now",
  sell: "Sell now",
  hold: "Holding",
  wait: "Wait",
};

export const NowBadge = ({ now, since, className }: { now: Now; since?: number; className?: string }) => (
  <span
    className={cn(
      "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
      now === "buy"
        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
        : now === "sell"
          ? "bg-red-500/15 text-red-600 dark:text-red-400"
          : "bg-secondary text-foreground/80",
      className,
    )}
  >
    <span
      className={cn(
        "size-1.5 rounded-full",
        now === "buy" ? "animate-pulse bg-emerald-500" : now === "sell" ? "animate-pulse bg-red-500" : now === "hold" ? "bg-foreground/60" : "bg-muted-foreground/50",
      )}
    />
    {NOW_TEXT[now]}
    {since && (now === "hold" || now === "wait") ? (
      <span className="font-normal text-muted-foreground">
        {since} candle{since === 1 ? "" : "s"}
      </span>
    ) : null}
  </span>
);

export const useStrategyRun = (
  pool: string | undefined,
  frame: Frame,
  strategy: string,
  wait = false,
): Run => {
  const candles = usePoll(
    async () => (wait ? undefined : load(pool, frame)),
    [wait, pool, frame],
    60_000,
  );
  const bars = candles.value;
  const picked = STRATEGIES.find((s) => s.name === strategy);
  const tests = useMemo(
    () =>
      bars && picked && bars.length >= MIN_CANDLES
        ? { run: backtest(picked, bars), hold: backtest(HOLD, bars), ...nowOf(picked.signals(bars)) }
        : undefined,
    [bars, picked],
  );
  return { bars, picked, ...tests, error: candles.error };
};

const W = 1000;
const H = 100;

const timeText = (t: number, span: number) =>
  new Date(t * 1000).toLocaleString(
    undefined,
    span > 2 * 86_400
      ? { month: "short", day: "numeric" }
      : { hour: "numeric", minute: "2-digit" },
  );

export const Plot = ({
  bars,
  lines = [],
  entries = [],
  exits = [],
  axis,
  candles,
  window,
  prices,
  volume,
  fill,
  className = "h-44",
}: {
  fill?: boolean;
  bars: Candle[];
  lines?: Line[];
  entries?: number[];
  exits?: number[];
  axis?: boolean;
  candles?: boolean;
  window?: number;
  prices?: boolean;
  volume?: boolean;
  className?: string;
}) => {
  const warm = bars.length >= MIN_CANDLES ? WARMUP : 0;
  const from = window ? Math.max(warm, bars.length - window) : warm;
  const seen = bars.slice(from);
  const n = seen.length;
  const all = [
    ...seen.flatMap((b) => (candles ? [b.h, b.l] : [b.c])),
    ...lines.flatMap((l) => l.values.slice(from)),
  ].filter(Number.isFinite);
  const [min, max] = [Math.min(...all), Math.max(...all)];
  const x = (i: number) => ((i + 0.5) / Math.max(1, n)) * W;
  const y = (v: number) => H - ((v - min) / (max - min || 1)) * H;
  const path = (values: number[]) =>
    values
      .map((v, i) =>
        Number.isFinite(v)
          ? `${Number.isFinite(values[i - 1]) ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(2)}`
          : "",
      )
      .join("");
  const box = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number>();
  const span = (bars.at(-1)?.t ?? 0) - (seen[0]?.t ?? 0);
  const ticks = axis
    ? [0.12, 0.37, 0.62, 0.88].map((p) => Math.round(p * (n - 1)))
    : [];
  const levels = prices ? [0.1, 0.35, 0.6, 0.85].map((p) => max - p * (max - min)) : [];
  const body = (W / Math.max(1, n)) * 0.64;
  const topVol = Math.max(...seen.map((b) => b.v), 1);
  const mark = (i: number, buy: boolean) =>
    i < from ? null : (
      <span
        key={`${buy}${i}`}
        className={cn(
          "pointer-events-none absolute h-2 w-2.5 -translate-x-1/2",
          buy
            ? "translate-y-1 bg-emerald-500 [clip-path:polygon(50%_0,100%_100%,0_100%)]"
            : "-translate-y-3 bg-red-500 [clip-path:polygon(0_0,100%_0,50%_100%)]",
        )}
        style={{
          left: `${(x(i - from) / W) * 100}%`,
          top: `${y(candles ? (buy ? bars[i]!.l : bars[i]!.h) : bars[i]!.c)}%`,
        }}
      />
    );
  const at = hover !== undefined ? seen[hover] : undefined;
  return (
    <div className={fill ? "flex h-full min-h-0 flex-col gap-2" : "grid gap-2"}>
      <div className={cn("flex min-h-0", fill && "flex-1", className)}>
        <div
          ref={box}
          className="relative min-w-0 flex-1 touch-pan-y"
          onPointerMove={
            axis
              ? (e) => {
                  const r = box.current!.getBoundingClientRect();
                  const p = Math.min(0.9999, Math.max(0, (e.clientX - r.left) / r.width));
                  setHover(Math.floor(p * n));
                }
              : undefined
          }
          onPointerLeave={axis ? () => setHover(undefined) : undefined}
        >
          {prices
            ? levels.map((v) => (
                <span
                  key={v}
                  className="pointer-events-none absolute inset-x-0 h-px bg-border"
                  style={{ top: `${y(v)}%` }}
                />
              ))
            : null}
          {volume ? (
            <svg
              viewBox={`0 0 ${W} ${H}`}
              preserveAspectRatio="none"
              className="absolute inset-x-0 bottom-0 h-1/5 w-full"
              aria-hidden
            >
              {seen.map((b, i) => (
                <rect
                  key={b.t}
                  x={x(i) - body / 2}
                  width={body}
                  y={H - (b.v / topVol) * H}
                  height={(b.v / topVol) * H}
                  className="fill-foreground/10"
                />
              ))}
            </svg>
          ) : null}
          <svg
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible"
            aria-hidden
          >
            {candles ? (
              seen.map((b, i) => {
                const up = b.c >= b.o;
                const top = y(Math.max(b.o, b.c));
                return (
                  <g key={b.t} className={up ? "text-emerald-500" : "text-red-500"}>
                    <line
                      x1={x(i)}
                      x2={x(i)}
                      y1={y(b.h)}
                      y2={y(b.l)}
                      stroke="currentColor"
                      strokeWidth="1"
                      vectorEffect="non-scaling-stroke"
                    />
                    <rect
                      x={x(i) - body / 2}
                      width={body}
                      y={top}
                      height={Math.max(0.4, y(Math.min(b.o, b.c)) - top)}
                      fill="currentColor"
                    />
                  </g>
                );
              })
            ) : (
              <path
                d={path(seen.map((b) => b.c))}
                fill="none"
                stroke="var(--foreground)"
                strokeWidth="1.5"
                vectorEffect="non-scaling-stroke"
              />
            )}
            {lines.map((l, i) => (
              <path
                key={l.name}
                d={path(l.values.slice(from))}
                fill="none"
                stroke={LINE_COLORS[i]}
                strokeWidth="1.25"
                strokeDasharray="4 3"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
          {entries.map((i) => mark(i, true))}
          {exits.map((i) => mark(i, false))}
          {at && hover !== undefined ? (
            <>
              <span
                className="pointer-events-none absolute inset-y-0 w-px bg-foreground/20"
                style={{ left: `${(x(hover) / W) * 100}%` }}
              />
              {candles ? null : (
                <span
                  className="pointer-events-none absolute size-2 -translate-1/2 rounded-full bg-foreground"
                  style={{ left: `${(x(hover) / W) * 100}%`, top: `${y(at.c)}%` }}
                />
              )}
              <span
                className={cn(
                  "pointer-events-none absolute -top-1 z-10 rounded-md bg-popover px-2 py-1 text-xs whitespace-nowrap tabular-nums shadow-sm ring-1 ring-border",
                  hover > n / 2 ? "-ml-2 -translate-x-full" : "ml-2",
                )}
                style={{ left: `${(x(hover) / W) * 100}%` }}
              >
                {candles ? (
                  <span className="font-mono">
                    O {priceText(at.o)} H {priceText(at.h)} L {priceText(at.l)}{" "}
                    <span className="font-medium">C {priceText(at.c)}</span>
                  </span>
                ) : (
                  <span className="font-medium">{priceText(at.c)}</span>
                )}{" "}
                <span className="text-muted-foreground">{timeText(at.t, 0)}</span>
              </span>
            </>
          ) : null}
        </div>
        {prices ? (
          <div className="relative w-16 shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
            {levels.map((v) => (
              <span
                key={v}
                className="absolute right-0 -translate-y-1/2"
                style={{ top: `${y(v)}%` }}
              >
                {priceText(v)}
              </span>
            ))}
            {seen.at(-1) ? (
              <span
                className={cn(
                  "absolute right-0 -translate-y-1/2 rounded px-1 text-white",
                  seen.at(-1)!.c >= seen.at(-1)!.o ? "bg-emerald-600" : "bg-red-600",
                )}
                style={{ top: `${y(seen.at(-1)!.c)}%` }}
              >
                {priceText(seen.at(-1)!.c)}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
      {axis ? (
        <div className={cn("relative h-4 text-xs text-muted-foreground", prices && "mr-16")}>
          {ticks.map((i) => (
            <span
              key={i}
              className="absolute -translate-x-1/2 whitespace-nowrap tabular-nums"
              style={{ left: `${(x(i) / W) * 100}%` }}
            >
              {seen[i] ? timeText(seen[i]!.t, span) : ""}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
};

export const Legend = ({
  symbol,
  lines,
}: {
  symbol?: string;
  lines: Line[];
}) => (
  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
    <span className="flex items-center gap-1.5">
      <span className="h-px w-3 bg-foreground" />
      {symbol || "Price"}
    </span>
    {lines.map((l, i) => (
      <span key={l.name} className="flex items-center gap-1.5">
        <span className="h-px w-3" style={{ background: LINE_COLORS[i] }} />
        {l.name}
      </span>
    ))}
    <span className="flex items-center gap-1.5">
      <span className="h-2 w-2.5 bg-emerald-500 [clip-path:polygon(50%_0,100%_100%,0_100%)]" />
      Buy
    </span>
    <span className="flex items-center gap-1.5">
      <span className="h-2 w-2.5 bg-red-500 [clip-path:polygon(0_0,100%_0,50%_100%)]" />
      Sell
    </span>
  </div>
);

const Stat = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="grid gap-1">
    <span className="text-xs text-muted-foreground">{label}</span>
    <span className="text-sm tabular-nums">{children}</span>
  </div>
);

export const Stats = ({ run, hold }: { run: Result; hold: Result }) => (
  <div className="grid grid-cols-2 gap-4 border-t pt-4 sm:grid-cols-4">
    <Stat label="Now">{run.inNow ? "Holding" : "Out"}</Stat>
    <Stat label="Price move">
      {run.entries.length ? <Change value={run.grossPct} /> : "No trades"}
    </Stat>
    <Stat label="Fees">
      {run.entries.length ? <Change value={run.returnPct - run.grossPct} /> : "—"}
    </Stat>
    <Stat label="Return">
      {run.entries.length ? <Change value={run.returnPct} /> : "No trades"}
    </Stat>
    <Stat label="Buy and hold">
      <Change value={hold.returnPct} />
    </Stat>
    <Stat label="Wins">
      {run.entries.length ? `${run.wins} of ${run.entries.length}` : "—"}
    </Stat>
    <Stat label="Drawdown">{run.maxDrawdownPct.toFixed(1)}%</Stat>
  </div>
);

export const Picks = <T extends string>({
  items,
  value,
  onPick,
  className,
}: {
  items: readonly T[];
  value: T;
  onPick: (v: T) => void;
  className?: string;
}) => (
  <div className={cn("flex flex-wrap gap-1", className)}>
    {items.map((s) => (
      <Button
        key={s}
        size="sm"
        variant={s === value ? "outline" : "ghost"}
        className={s === value ? "" : "text-muted-foreground"}
        onClick={() => onPick(s)}
      >
        {s}
      </Button>
    ))}
  </div>
);

const Returns = ({ run, hold, now }: { run: Result; hold: Result; now?: Now }) => (
  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
    {now ? <NowBadge now={now} /> : null}
    <span className="flex items-center gap-1.5">
      Strategy
      {run.entries.length ? <Change value={run.returnPct} /> : "no trades"}
    </span>
    <span className="flex items-center gap-1.5">
      Hold <Change value={hold.returnPct} />
    </span>
  </div>
);

export const STRATEGY_NAMES = STRATEGIES.map((s) => s.name);

export const StrategyChart = ({
  run: { bars, picked, run, hold, now, since, error },
  size = "full",
  symbol,
  stats = true,
  height,
  view,
  className,
}: {
  height?: string;
  view?: string;
  run: Run;
  size?: "card" | "full";
  symbol?: string;
  stats?: boolean;
  className?: string;
}) => {
  const full = size === "full";
  if (!bars)
    return error ? (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Chart did not load.
      </p>
    ) : (
      <Skeleton className={cn(full ? "h-72" : "h-[8.75rem]", className)} />
    );
  if (bars.length < 2)
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Not enough trades for a chart yet.
      </p>
    );
  const lines = run && picked ? picked.lines(bars) : [];
  return (
    <div className={cn("grid gap-3", className)}>
      {full ? (
        <CandleChart
          bars={bars}
          lines={lines}
          entries={run?.entries}
          exits={run?.exits}
          now={now}
          view={view ?? `${bars[0]?.t}`}
          className={height ?? "h-72"}
        />
      ) : (
        <Plot
          bars={bars}
          lines={lines}
          entries={run?.entries}
          exits={run?.exits}
          className={height ?? "h-28"}
        />
      )}
      {full ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Legend symbol={symbol} lines={lines} />
            {now ? <NowBadge now={now} since={since} /> : null}
          </div>
          {run && hold && !stats ? (
            <Returns run={run} hold={hold} />
          ) : run && hold ? (
            <>
              <Stats run={run} hold={hold} />
              <p className="text-xs text-muted-foreground">{picked?.rule}</p>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">
              Not enough candles at this size to test a strategy. Try a smaller
              one.
            </p>
          )}
        </>
      ) : run && hold ? (
        <Returns run={run} hold={hold} now={now} />
      ) : (
        <p className="text-xs text-muted-foreground">
          Not enough trades at this candle size.
        </p>
      )}
    </div>
  );
};
