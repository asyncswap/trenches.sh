import { onHederaNet, type Pool } from "./market";

export const LISTS = ["trending", "top", "new", "gainers", "spikes", "traction"] as const;
export type List = (typeof LISTS)[number];

export const LIQUIDITY = [0, 10_000, 50_000, 250_000] as const;
export const AGES = ["any", "1h", "24h", "7d"] as const;
export const PAIRS = ["any", "ETH", "USDC"] as const;

export type Filters = { minLiquidity: number; maxAge: (typeof AGES)[number]; pair: (typeof PAIRS)[number]; hideMajors: boolean };
export const DEFAULT_FILTERS: Filters = { minLiquidity: 50_000, maxAge: "any", pair: "any", hideMajors: true };
export const HEDERA_FILTERS: Filters = { minLiquidity: 0, maxAge: "any", pair: "any", hideMajors: false };
export const defaultFilters = () => (onHederaNet() ? HEDERA_FILTERS : DEFAULT_FILTERS);

const HOUR = 3_600_000;
const AGE_MS: Record<Filters["maxAge"], number> = { any: Infinity, "1h": HOUR, "24h": 24 * HOUR, "7d": 7 * 24 * HOUR };
const MAJORS = new Set(["USDC", "USDT", "DAI", "USDBC", "EURC", "USDS", "WETH", "ETH", "CBETH", "WSTETH", "CBBTC", "WBTC", "LBTC", "TBTC"]);
const ETHS = new Set(["WETH", "ETH"]);

export const THIN = 50_000;
export const MIN_VOLUME_24H = 5_000;
export const CROWD_VOLUME_24H = 100_000;
export const CROWD = 25;

export const ageMs = (p: Pool, now = Date.now()) => now - new Date(p.createdAt).getTime();

export const spike = (p: Pool) => {
  const hourly = p.volume.h24 / 24;
  return hourly > 0 ? p.volume.h1 / hourly : p.volume.h1 > 0 ? Infinity : 0;
};

export const hasTraction = (p: Pool, now = Date.now()) =>
  ageMs(p, now) < 24 * HOUR && p.liquidity >= 20_000 && p.txns.h1.buyers >= 10 && p.txns.h1.buys > p.txns.h1.sells;

export const fewTraders = (p: Pool, now = Date.now()) =>
  ageMs(p, now) > HOUR && p.volume.h24 > CROWD_VOLUME_24H && p.txns.h24.buyers + p.txns.h24.sellers < CROWD;

export const suspect = (p: Pool, now = Date.now()) => {
  const age = ageMs(p, now);
  if (fewTraders(p, now)) return true;
  if (age < 24 * HOUR && (p.liquidity > 1_000_000 || p.marketCap > 100_000_000)) return true;
  if (p.liquidity > 1_000_000 && p.volume.h24 < p.liquidity / 100) return true;
  return age < 7 * 24 * HOUR && (p.liquidity > 5_000_000 || p.marketCap > 500_000_000);
};

const major = (symbol: string) => MAJORS.has(symbol.toUpperCase()) || /USD/i.test(symbol);

export type Flag = "suspect" | "thin" | "dumping" | "fresh" | "spike";

export const flags = (p: Pool, now = Date.now()): Flag[] => {
  const out: Flag[] = suspect(p, now) ? ["suspect"] : [];
  if (p.liquidity < THIN) out.push("thin");
  const { buys, sells } = p.txns.h1;
  if (sells >= 10 && sells > 2 * buys) out.push("dumping");
  if (ageMs(p, now) < HOUR) out.push("fresh");
  if (p.volume.h1 >= 5_000 && spike(p) >= 3) out.push("spike");
  return out;
};

export const FLAG_TEXT: Record<Flag, string> = {
  suspect: "too young, too quiet or too few traders for its size, the price is likely made up",
  thin: "liquidity under $50K, hard to sell",
  dumping: "sells are more than twice the buys this hour",
  fresh: "pool under an hour old",
  spike: "volume this hour is over 3x its daily pace",
};

export const passes = (p: Pool, f: Filters, now = Date.now()) => {
  if (p.liquidity < f.minLiquidity) return false;
  const testnet = onHederaNet();
  if (!testnet && p.volume.h24 < MIN_VOLUME_24H && ageMs(p, now) > HOUR) return false;
  if (ageMs(p, now) > AGE_MS[f.maxAge]) return false;
  const quote = p.quote.symbol.toUpperCase();
  if (f.pair === "ETH" && !ETHS.has(quote)) return false;
  if (f.pair === "USDC" && quote !== "USDC") return false;
  if (f.hideMajors && major(p.base.symbol)) return false;
  if (!testnet && suspect(p, now)) return false;
  return true;
};

export const rank = (pools: Pool[], list: List, f: Filters, now = Date.now()) => {
  const deepest = new Map<string, Pool>();
  for (const p of pools.filter(p => passes(p, f, now))) {
    const key = p.base.address.toLowerCase();
    const held = deepest.get(key);
    if (!held || p.liquidity > held.liquidity) deepest.set(key, p);
  }
  const kept = [...deepest.values()];
  const by = (score: (p: Pool) => number) => [...kept].sort((a, b) => score(b) - score(a));
  if (list === "top") return by(p => p.marketCap);
  if (list === "new") return by(p => -ageMs(p, now));
  if (list === "gainers") return by(p => p.change.h1).filter(p => p.change.h1 > 0);
  if (list === "spikes") return by(spike).filter(p => p.volume.h1 >= 5_000 && spike(p) >= 2);
  if (list === "traction") return by(p => p.txns.h1.buyers).filter(p => hasTraction(p, now));
  return by(p => p.volume.h1);
};

export const sources = (list: List): ("trending" | "top" | "new")[] => (list === "new" || list === "traction" ? ["new"] : list === "trending" ? ["trending"] : list === "top" ? ["top"] : ["trending", "new"]);


export const SORTS = ["age", "price", "mcap", "liq", "vol", "txns", "change"] as const;
export type SortKey = (typeof SORTS)[number];
export type Sort = { key: SortKey; desc: boolean } | null;

const SORT_VALUE: Record<SortKey, (p: Pool, now: number) => number> = {
  age: (p, now) => -ageMs(p, now),
  price: p => p.priceUsd,
  mcap: p => p.marketCap,
  liq: p => p.liquidity,
  vol: p => p.volume.h1,
  txns: p => p.txns.m5.buys + p.txns.m5.sells,
  change: p => p.change.m5,
};

export const sortPools = (pools: Pool[], sort: Sort, now = Date.now()) => {
  if (!sort) return pools;
  const value = SORT_VALUE[sort.key];
  const unknown = (p: Pool) => Number(sort.key === "mcap" && !p.marketCap);
  return [...pools].sort((a, b) => unknown(a) - unknown(b) || (sort.desc ? value(b, now) - value(a, now) : value(a, now) - value(b, now)));
};

export const listSort = (list: List): Sort =>
  list === "top" ? { key: "mcap", desc: true } : list === "new" ? { key: "age", desc: true } : list === "trending" ? { key: "vol", desc: true } : null;

export const nextSort = (sort: Sort, key: SortKey): Sort => (sort?.key !== key ? { key, desc: true } : sort.desc ? { key, desc: false } : null);
