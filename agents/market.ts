import { saucerswap } from "./config";

type ApiToken = { id: string; symbol: string; name: string; decimals: number; priceUsd: number };
type ApiPool = { id: number; tokenA: ApiToken; tokenB: ApiToken; fee: number; liquidity: string; amountA: string; amountB: string };

export type MarketToken = {
  id: string;
  symbol: string;
  name: string;
  decimals: number;
  priceUsd: number;
  fee: number;
  hbarDepth: number;
};

export const loadUniverse = async (minHbarDepth = 1000): Promise<MarketToken[]> => {
  const res = await fetch(`${saucerswap.api}/v2/pools`);
  if (!res.ok) throw new Error(`SaucerSwap pools ${res.status}`);
  const pools = (await res.json()) as ApiPool[];
  const best = new Map<string, MarketToken>();
  for (const pool of pools) {
    const hbarIsA = pool.tokenA.id === saucerswap.whbarToken;
    const hbarIsB = pool.tokenB.id === saucerswap.whbarToken;
    if (!hbarIsA && !hbarIsB) continue;
    const token = hbarIsA ? pool.tokenB : pool.tokenA;
    const hbarDepth = Number(hbarIsA ? pool.amountA : pool.amountB) / 1e8;
    if (BigInt(pool.liquidity) === 0n || hbarDepth < minHbarDepth) continue;
    const current = best.get(token.id);
    if (current && current.hbarDepth >= hbarDepth) continue;
    best.set(token.id, {
      id: token.id,
      symbol: token.symbol.trim(),
      name: token.name,
      decimals: token.decimals,
      priceUsd: token.priceUsd,
      fee: pool.fee,
      hbarDepth,
    });
  }
  return [...best.values()].sort((a, b) => b.hbarDepth - a.hbarDepth);
};
