import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  backtest,
  HOLD,
  MIN_CANDLES,
  STRATEGIES,
} from "../trade/backtest";
import type { CandleSize } from "../trade/candles";
import { priceText, tokenPool, type Pool } from "../trade/market";
import { loadCandles } from "../trade/Strategies";
import { TokenIcon, usePoll, useStored } from "../trade/ui";
import { Change } from "./bits";
import { openPool } from "./pages/Markets";
import { Chart } from "./StrategyDemo";

const ETH_IMAGE =
  "https://raw.githubusercontent.com/ethereum-optimism/ethereum-optimism.github.io/master/data/ETH/logo.svg";

export const CHART_TOKENS: { symbol: string; token?: string }[] = [
  { symbol: "cbBTC", token: "0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf" },
  { symbol: "ETH" },
  { symbol: "UNI", token: "0xc3de830ea07524a0761646a6a4e4be0e114a3c83" },
  { symbol: "MORPHO", token: "0xbaa5cc21fd487b8fcc2f632f3f4e8d37262a0842" },
  { symbol: "AAVE", token: "0x63706e401c06ac8513145b7687a14804d17f814b" },
  { symbol: "VVV", token: "0xacfe6019ed1a7dc6f7b508c02d1b04ec88cc21bf" },
  { symbol: "AERO", token: "0x940181a94a35a4569e4529a3cdfb74e38fd98631" },
  { symbol: "NVDAc", token: "0xb20000000000000000000078ee7ce2fe4908108c" },
  { symbol: "ANTc", token: "0xb20000000000000000000016e38fd364d271ba28" },
  { symbol: "xdp", token: "0x07b3d902783c3c12b077508c3b5c00113d1291d0" },
];

const SIZES: CandleSize[] = ["1m", "5m", "15m"];

const TokenChart = ({
  symbol,
  token,
  strategy,
  candle,
}: {
  symbol: string;
  token?: string;
  strategy: string;
  candle: CandleSize;
}) => {
  const pool = usePoll(
    async (): Promise<Pool | null> => (token ? tokenPool(token) : null),
    [token],
    300_000,
  );
  const coin =
    token && pool.value
      ? { pool: pool.value.address, symbol: pool.value.base.symbol }
      : undefined;
  const ready = !token || !!pool.value;
  const candles = usePoll(
    async () => (ready ? loadCandles(coin, candle, false) : undefined),
    [ready, coin?.pool, candle],
    60_000,
  );
  const bars = candles.value;
  const picked = STRATEGIES.find((s) => s.name === strategy)!;
  const tests = useMemo(
    () =>
      bars && bars.length >= MIN_CANDLES
        ? { run: backtest(picked, bars), hold: backtest(HOLD, bars) }
        : undefined,
    [bars, picked],
  );
  const last = bars?.at(-1)?.c;
  return (
    <Card
      role={pool.value ? "button" : undefined}
      onClick={pool.value ? () => openPool(pool.value!) : undefined}
      className={`gap-3 p-4 ${pool.value ? "cursor-pointer transition-colors hover:bg-accent/40" : ""}`}
    >
      <div className="flex items-center gap-2.5">
        <TokenIcon
          token={{ symbol, image: token ? pool.value?.base.image : ETH_IMAGE }}
          className="size-6"
        />
        <span className="font-medium">{symbol}</span>
        <span className="ml-auto text-sm tabular-nums">
          {last ? priceText(last) : ""}
        </span>
      </div>
      {tests && bars ? (
        <>
          <Chart
            className="h-28"
            closes={bars.map((b) => b.c)}
            lines={picked.lines(bars)}
            entries={tests.run.entries}
            exits={tests.run.exits}
          />
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              Strategy
              {tests.run.entries.length ? (
                <Change value={tests.run.returnPct} />
              ) : (
                "no trades"
              )}
            </span>
            <span className="flex items-center gap-1.5">
              Hold <Change value={tests.hold.returnPct} />
            </span>
          </div>
        </>
      ) : candles.error || pool.error ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          Chart did not load.
        </p>
      ) : bars ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          Not enough trades at this candle size.
        </p>
      ) : (
        <Skeleton className="h-[8.75rem]" />
      )}
    </Card>
  );
};

export const MarketCharts = () => {
  const [stored, setStrategy] = useStored(
    "trenches.alt.chartStrategy",
    STRATEGIES[0]!.name,
  );
  const strategy = STRATEGIES.some((s) => s.name === stored)
    ? stored
    : STRATEGIES[0]!.name;
  const [candle, setCandle] = useState<CandleSize>("5m");
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1">
          {STRATEGIES.map((s) => (
            <Button
              key={s.name}
              size="sm"
              variant={s.name === strategy ? "outline" : "ghost"}
              className={s.name === strategy ? "" : "text-muted-foreground"}
              onClick={() => setStrategy(s.name)}
            >
              {s.name}
            </Button>
          ))}
        </div>
        <div className="flex gap-1">
          {SIZES.map((c) => (
            <Button
              key={c}
              size="sm"
              variant={c === candle ? "outline" : "ghost"}
              className={c === candle ? "" : "text-muted-foreground"}
              onClick={() => setCandle(c)}
            >
              {c}
            </Button>
          ))}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {CHART_TOKENS.map((t) => (
          <TokenChart
            key={t.symbol}
            symbol={t.symbol}
            token={t.token}
            strategy={strategy}
            candle={candle}
          />
        ))}
      </div>
    </div>
  );
};
