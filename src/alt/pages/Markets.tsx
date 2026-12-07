import type { Pool } from "../../trade/market";
import { PageHeader } from "../bits";
import { MarketCharts } from "../MarketCharts";
import { go } from "../nav";

export const poolCache = new Map<string, Pool>();

export const openPool = (p: Pool) => {
  poolCache.set(p.address.toLowerCase(), p);
  go(`/alt/pool/${p.address.toLowerCase()}`);
};

export const MarketsPage = () => (
  <div className="alt-fill lg:flex lg:h-full lg:flex-col">
    <PageHeader title="Markets" description="Strategy charts for the coins we follow. Tap one to trade it." />
    <MarketCharts />
  </div>
);
