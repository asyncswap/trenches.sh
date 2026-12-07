import { useState } from "react";
import { Card } from "@/components/ui/card";
import type { CandleSize } from "../trade/candles";
import { priceText, tokenPool, type Pool } from "../trade/market";
import { TokenIcon, usePoll } from "../trade/ui";
import { openPool } from "./pages/Markets";
import {
  Picks,
  STRATEGY_NAMES,
  StrategyChart,
  useChartStrategy,
  useStrategyRun,
} from "./StrategyChart";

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
  const run = useStrategyRun(
    pool.value?.address,
    candle,
    strategy,
    !!token && !pool.value,
  );
  const last = run.bars?.at(-1)?.c;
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
      <StrategyChart
        size="card"
        run={pool.error ? { error: pool.error } : run}
      />
    </Card>
  );
};

export const MarketCharts = () => {
  const [strategy, setStrategy] = useChartStrategy();
  const [candle, setCandle] = useState<CandleSize>("15m");
  return (
    <div className="grid gap-4 lg:min-h-0 lg:flex-1 lg:grid-rows-[auto_minmax(0,1fr)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Picks items={STRATEGY_NAMES} value={strategy} onPick={setStrategy} />
        <Picks items={SIZES} value={candle} onPick={setCandle} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:scroll-fade lg:-mx-3 lg:overflow-y-auto lg:overscroll-contain lg:px-3 lg:pt-1 lg:pb-10">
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
