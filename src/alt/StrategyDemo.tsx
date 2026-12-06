import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  backtest,
  HOLD,
  MIN_CANDLES,
  STRATEGIES,
  WARMUP,
  type Line,
} from "../trade/backtest";
import type { CandleSize } from "../trade/candles";
import {
  searchPools,
  tokenPool,
  topPools,
  usd,
  type Pool,
} from "../trade/market";
import { saveChatPlan, useChatPlan } from "../trade/chat";
import { X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { loadCandles, type Coin } from "../trade/Strategies";
import { TokenIcon, usePoll } from "../trade/ui";
import { Change } from "./bits";

const ETH: Coin & { image?: string } = { pool: "", symbol: "ETH" };
const W = 1000;
const H = 100;
export const LINE_COLORS = ["#5b6cff", "#d97757"];

export const Chart = ({
  closes,
  lines,
  entries,
  exits,
  className = "h-44",
}: {
  className?: string;
  closes: number[];
  lines: Line[];
  entries: number[];
  exits: number[];
}) => {
  const shown = closes.slice(WARMUP);
  const all = [
    ...shown,
    ...lines.flatMap((l) => l.values.slice(WARMUP)),
  ].filter(Number.isFinite);
  const [min, max] = [Math.min(...all), Math.max(...all)];
  const x = (i: number) => (i / (shown.length - 1)) * W;
  const y = (v: number) => H - ((v - min) / (max - min || 1)) * H;
  const path = (values: number[]) =>
    values
      .map((v, i) =>
        Number.isFinite(v)
          ? `${Number.isFinite(values[i - 1]) ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(2)}`
          : "",
      )
      .join("");
  const mark = (i: number, buy: boolean) => (
    <span
      key={`${buy}${i}`}
      title={`${buy ? "Buy" : "Sell"} at $${Number(closes[i]!.toPrecision(5))}`}
      className={cn(
        "absolute h-2 w-2.5 -translate-x-1/2",
        buy
          ? "translate-y-1 bg-emerald-500 [clip-path:polygon(50%_0,100%_100%,0_100%)]"
          : "-translate-y-3 bg-red-500 [clip-path:polygon(0_0,100%_0,50%_100%)]",
      )}
      style={{
        left: `${(x(i - WARMUP) / W) * 100}%`,
        top: `${y(closes[i]!)}%`,
      }}
    />
  );
  return (
    <div className={cn("relative", className)}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="absolute inset-0 size-full overflow-visible"
        aria-hidden
      >
        <path
          d={path(shown)}
          fill="none"
          stroke="var(--foreground)"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
        {lines.map((l, i) => (
          <path
            key={l.name}
            d={path(l.values.slice(WARMUP))}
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
    </div>
  );
};

const Stat = ({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) => (
  <div className="grid gap-1">
    <span className="text-xs text-muted-foreground">{label}</span>
    <span className="text-sm tabular-nums">{children}</span>
  </div>
);

export const StrategyDemo = ({
  strategy: given,
  candle,
  preview,
}: {
  strategy: string;
  candle: CandleSize;
  preview?: boolean;
}) => {
  const [own, setOwn] = useState(
    STRATEGIES.some((s) => s.name === given) ? given : STRATEGIES[0]!.name,
  );
  const strategy = preview ? own : given;
  const pools = usePoll(topPools, [], 120_000).value;
  const coins = useMemo(() => {
    const seen = new Set<string>();
    return [
      ETH,
      ...(pools ?? [])
        .filter((p) => !seen.has(p.base.symbol) && seen.add(p.base.symbol))
        .map((p) => ({
          pool: p.address,
          symbol: p.base.symbol,
          image: p.base.image,
        })),
    ];
  }, [pools]);
  const plan = useChatPlan();
  const list = [
    ...(plan.coins ?? [])
      .filter((c) => !coins.some((x) => x.pool === c.pool))
      .map((c) => ({
        pool: c.pool,
        symbol: c.symbol,
        image: undefined as string | undefined,
      })),
    ...coins,
  ];
  const [pool, setPool] = useState("");
  const coin = list.find((c) => c.pool === pool) ?? ETH;
  const candles = usePoll(
    () => loadCandles(coin.pool ? coin : undefined, candle, false),
    [coin.pool, candle],
    60_000,
  );
  const bars = candles.value;
  const tests = useMemo(
    () =>
      bars && bars.length >= MIN_CANDLES
        ? [...STRATEGIES, HOLD].map((s) => backtest(s, bars))
        : undefined,
    [bars],
  );
  const at = STRATEGIES.findIndex((s) => s.name === strategy);
  const picked = STRATEGIES[at];
  const result = at >= 0 ? tests?.[at] : undefined;
  const hold = tests?.[STRATEGIES.length];

  return (
    <div className="grid gap-3">
      <TradeCoins onShow={setPool} />
      <Card className="gap-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Select
            value={coin.pool || "eth"}
            onValueChange={(v) => setPool(v === "eth" ? "" : v)}
          >
            <SelectTrigger size="sm" className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {list.map((c) => (
                <SelectItem key={c.pool || "eth"} value={c.pool || "eth"}>
                  <TokenIcon
                    token={{
                      symbol: c.symbol,
                      image: c.pool
                        ? c.image
                        : "https://raw.githubusercontent.com/ethereum-optimism/ethereum-optimism.github.io/master/data/ETH/logo.svg",
                    }}
                    className="size-4"
                  />
                  {c.symbol}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {preview ? (
            <div className="flex flex-wrap gap-1">
              {STRATEGIES.map((s) => (
                <Button
                  key={s.name}
                  size="sm"
                  variant={s.name === own ? "outline" : "ghost"}
                  className={s.name === own ? "" : "text-muted-foreground"}
                  onClick={() => setOwn(s.name)}
                >
                  {s.name}
                </Button>
              ))}
            </div>
          ) : (
            <span className="text-xs text-muted-foreground">
              {picked
                ? `${picked.name} on ${candle} candles`
                : "AI picks has no fixed rule to test"}
            </span>
          )}
        </div>
        {!picked ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            Pick a strategy to see where it would buy and sell.
          </p>
        ) : result && hold && bars ? (
          <>
            <Chart
              closes={bars.map((b) => b.c)}
              lines={picked.lines(bars)}
              entries={result.entries}
              exits={result.exits}
            />
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="h-px w-3 bg-foreground" />
                {coin.symbol}
              </span>
              {picked.lines(bars).map((l, i) => (
                <span key={l.name} className="flex items-center gap-1.5">
                  <span
                    className="h-px w-3"
                    style={{ background: LINE_COLORS[i] }}
                  />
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
            <div className="grid grid-cols-2 gap-4 border-t pt-4 sm:grid-cols-5">
              <Stat label="Now">{result.inNow ? "Holding" : "Out"}</Stat>
              <Stat label="Return">
                {result.entries.length ? (
                  <Change value={result.returnPct} />
                ) : (
                  "No trades"
                )}
              </Stat>
              <Stat label="Buy and hold">
                <Change value={hold.returnPct} />
              </Stat>
              <Stat label="Wins">
                {result.entries.length
                  ? `${result.wins} of ${result.entries.length}`
                  : "—"}
              </Stat>
              <Stat label="Drawdown">{result.maxDrawdownPct.toFixed(1)}%</Stat>
            </div>
            <p className="text-xs text-muted-foreground">{picked.rule}</p>
          </>
        ) : (
          <p className="py-10 text-center text-sm text-muted-foreground">
            {candles.error ??
              (bars
                ? "Not enough trades at this candle size."
                : "Running the strategy")}
          </p>
        )}
      </Card>
    </div>
  );
};

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

const TradeCoins = ({ onShow }: { onShow: (pool: string) => void }) => {
  const plan = useChatPlan();
  const coins = plan.coins ?? [];
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [hints, setHints] = useState<Pool[]>([]);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  useEffect(() => {
    const q = text.trim();
    if (q.length < 2 || ADDRESS.test(q)) return setHints([]);
    let live = true;
    const id = setTimeout(async () => {
      const found = await searchPools(q).catch(() => []);
      const seen = new Set<string>();
      if (live)
        setHints(
          found
            .filter(
              (p) => !seen.has(p.base.address) && seen.add(p.base.address),
            )
            .slice(0, 6),
        );
      setAt(0);
    }, 250);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [text]);
  const pick = (found: Pool) => {
    const next = {
      token: found.base.address.toLowerCase(),
      symbol: found.base.symbol,
      pool: found.address.toLowerCase(),
    };
    if (!coins.some((c) => c.token === next.token))
      saveChatPlan({ coins: [...coins, next].slice(0, 10) });
    onShow(next.pool);
    setText("");
    setHints([]);
    setOpen(false);
  };
  const add = async () => {
    const q = text.trim();
    if (!q || busy) return;
    if (open && hints[at]) return pick(hints[at]!);
    setBusy(true);
    setError(undefined);
    try {
      const found = ADDRESS.test(q)
        ? await tokenPool(q)
        : (await searchPools(q))[0];
      if (!found) throw new Error("No pool found for that token.");
      pick(found);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <div className="grid gap-2">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <div className="relative flex-1">
          <Input
            value={text}
            onChange={(e) => (setText(e.target.value), setOpen(true))}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            onKeyDown={(e) => {
              if (!open || !hints.length) return;
              if (e.key === "ArrowDown")
                (e.preventDefault(), setAt((i) => (i + 1) % hints.length));
              else if (e.key === "ArrowUp")
                (e.preventDefault(),
                  setAt((i) => (i + hints.length - 1) % hints.length));
              else if (e.key === "Escape") setOpen(false);
            }}
            role="combobox"
            aria-expanded={open && hints.length > 0}
            aria-autocomplete="list"
            autoComplete="off"
            placeholder="Token address or symbol for your agent to trade"
            aria-label="Token to trade"
            className="h-9"
          />
          {open && hints.length ? (
            <div
              role="listbox"
              className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
            >
              {hints.map((p, i) => (
                <button
                  key={p.base.address}
                  type="button"
                  role="option"
                  aria-selected={i === at}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setAt(i)}
                  onClick={() => pick(p)}
                  className={cn(
                    "flex w-full min-w-0 items-center gap-2.5 rounded-sm px-2 py-1.5 text-left text-sm",
                    i === at && "bg-accent",
                  )}
                >
                  <TokenIcon token={p.base} className="size-5" />
                  <span className="font-medium">{p.base.symbol}</span>
                  <span className="fade-x min-w-0 flex-1 overflow-hidden whitespace-nowrap text-muted-foreground">
                    {p.base.name}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {usd(p.liquidity)} liq
                  </span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <Button type="submit" variant="outline" disabled={busy || !text.trim()}>
          {busy ? "Finding" : "Add"}
        </Button>
      </form>
      {error ? (
        <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
      ) : null}
      {coins.length ? (
        <div className="flex flex-wrap items-center gap-1.5 text-sm">
          {coins.map((c) => (
            <Badge key={c.token} variant="secondary" className="gap-1 pr-1">
              <button
                type="button"
                onClick={() => onShow(c.pool)}
                className="hover:underline"
              >
                {c.symbol}
              </button>
              <button
                type="button"
                aria-label={`Remove ${c.symbol}`}
                onClick={() =>
                  saveChatPlan({
                    coins: coins.filter((x) => x.token !== c.token),
                  })
                }
                className="rounded-full p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3" />
              </button>
            </Badge>
          ))}
        </div>
      ) : null}
    </div>
  );
};
