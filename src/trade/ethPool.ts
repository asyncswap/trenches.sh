import { parseUnits } from "viem";
import type { LedgerTrade } from "./fills";
import type { Pool } from "./market";
import { isEth } from "./swaps";

export const isEthPool = (pool: Pool) => isEth(pool.base);

export const tradedCoin = (pool: Pool) => (isEthPool(pool) ? pool.quote : pool.base);

export const paysEth = (pool: Pool, side: "buy" | "sell") => (side === "buy") !== isEthPool(pool);

export const costOfEth = (pool: Pool, eth: string) => {
  const cost = (Number(eth) * pool.priceUsd) / pool.quoteUsd;
  return Number.isFinite(cost) && cost > 0 ? parseUnits(cost.toFixed(pool.quote.decimals), pool.quote.decimals) : 0n;
};

export const fromEthSide = (t: LedgerTrade): LedgerTrade => ({ ...t, side: t.side === "buy" ? "sell" : "buy", symbol: "ETH", decimals: 18, tokens: t.eth });
