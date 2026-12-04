import { describe, expect, test } from "bun:test";
import { DEFAULT_FILTERS, flags, hasTraction, listSort, nextSort, passes, rank, sortPools, spike } from "./discover";
import type { Pool } from "./market";

const NOW = Date.parse("2026-12-03T12:00:00Z");
const tx = (buys = 0, sells = 0, buyers = 0) => ({ buys, sells, buyers, sellers: 0 });

const pool = (o: Partial<Omit<Pool, "quote">> & { symbol?: string; quote?: string; hoursOld?: number; token?: string } = {}): Pool => ({
  address: o.address ?? `0x${Math.random().toString(16).slice(2).padEnd(40, "0")}`,
  name: "",
  dex: "uniswap-v4-base",
  base: { address: o.token ?? `0x${Math.random().toString(16).slice(2).padEnd(40, "1")}`, symbol: o.symbol ?? "ANT", name: "Ant", decimals: 18 },
  quote: { address: "0x0", symbol: o.quote ?? "WETH", name: "", decimals: 18 },
  priceUsd: 1,
  quoteUsd: 1,
  change: { m5: 0, h1: 0, h6: 0, h24: 0, ...o.change },
  volume: { m5: 0, h1: 1_000, h6: 0, h24: 24_000, ...o.volume },
  txns: { m5: tx(), h1: tx(), h6: tx(), h24: tx(), ...o.txns },
  volume24: 0,
  liquidity: o.liquidity ?? 100_000,
  marketCap: o.marketCap ?? 0,
  buys5m: 0,
  sells5m: 0,
  createdAt: new Date(NOW - (o.hoursOld ?? 48) * 3_600_000).toISOString(),
});

describe("discover", () => {
  test("default filters drop thin, quiet and major pools", () => {
    expect(passes(pool(), DEFAULT_FILTERS, NOW)).toBe(true);
    expect(passes(pool({ liquidity: 20_000 }), DEFAULT_FILTERS, NOW)).toBe(false);
    expect(passes(pool({ volume: { m5: 0, h1: 0, h6: 0, h24: 1_000 } }), DEFAULT_FILTERS, NOW)).toBe(false);
    expect(passes(pool({ symbol: "cbBTC" }), DEFAULT_FILTERS, NOW)).toBe(false);
  });

  test("a brand new pool is not dropped for low daily volume", () => {
    expect(passes(pool({ hoursOld: 0.5, volume: { m5: 0, h1: 500, h6: 0, h24: 500 } }), DEFAULT_FILTERS, NOW)).toBe(true);
  });

  test("pair and age filters", () => {
    const f = { ...DEFAULT_FILTERS, pair: "USDC" as const, maxAge: "24h" as const };
    expect(passes(pool({ quote: "USDC", hoursOld: 2 }), f, NOW)).toBe(true);
    expect(passes(pool({ quote: "WETH", hoursOld: 2 }), f, NOW)).toBe(false);
    expect(passes(pool({ quote: "USDC", hoursOld: 30 }), f, NOW)).toBe(false);
  });

  test("one pool per token, the deepest", () => {
    const shallow = pool({ token: "0xaa", liquidity: 60_000 });
    const deep = pool({ token: "0xaa", liquidity: 500_000 });
    expect(rank([shallow, deep], "trending", DEFAULT_FILTERS, NOW)).toEqual([deep]);
  });

  test("gainers, spikes and traction", () => {
    const up = pool({ change: { m5: 0, h1: 12, h6: 0, h24: 0 } });
    const down = pool({ change: { m5: 0, h1: -5, h6: 0, h24: 0 } });
    expect(rank([down, up], "gainers", DEFAULT_FILTERS, NOW)).toEqual([up]);

    const hot = pool({ volume: { m5: 0, h1: 30_000, h6: 0, h24: 48_000 } });
    expect(spike(hot)).toBe(15);
    expect(rank([pool(), hot], "spikes", DEFAULT_FILTERS, NOW)).toEqual([hot]);

    const young = pool({ hoursOld: 5, txns: { m5: tx(), h1: tx(30, 10, 25), h6: tx(), h24: tx() } });
    expect(hasTraction(young, NOW)).toBe(true);
    expect(rank([pool(), young], "traction", DEFAULT_FILTERS, NOW)).toEqual([young]);
  });

  test("young pools with huge liquidity or market cap are suspect and hidden", () => {
    const fake = pool({ hoursOld: 1, liquidity: 52_000_000 });
    expect(flags(fake, NOW)).toContain("suspect");
    expect(passes(fake, DEFAULT_FILTERS, NOW)).toBe(false);
    expect(passes(pool({ hoursOld: 24 * 400, liquidity: 52_000_000, volume: { m5: 0, h1: 100_000, h6: 0, h24: 2_000_000 }, txns: { m5: tx(), h1: tx(), h6: tx(), h24: tx(400, 300, 200) } }), DEFAULT_FILTERS, NOW)).toBe(true);
    expect(passes(pool({ symbol: "OUSD" }), DEFAULT_FILTERS, NOW)).toBe(false);
    expect(passes(pool({ hoursOld: 1, liquidity: 1_800_000 }), DEFAULT_FILTERS, NOW)).toBe(false);
    expect(passes(pool({ hoursOld: 30, liquidity: 1_800_000, volume: { m5: 0, h1: 1_000, h6: 0, h24: 40_000 } }), DEFAULT_FILTERS, NOW)).toBe(true);
    expect(passes(pool({ hoursOld: 24 * 14, liquidity: 177_000_000, volume: { m5: 0, h1: 0, h6: 0, h24: 6_000 } }), DEFAULT_FILTERS, NOW)).toBe(false);
  });

  test("big volume from a few wallets is suspect and hidden", () => {
    const of = (buyers: number, h24 = 25_000_000) => pool({ hoursOld: 24 * 200, marketCap: 10_000_000_000, volume: { m5: 0, h1: 0, h6: 0, h24 }, txns: { m5: tx(), h1: tx(), h6: tx(), h24: tx(12, 4, buyers) } });
    expect(passes(of(4), DEFAULT_FILTERS, NOW)).toBe(false);
    expect(flags(of(4), NOW)).toContain("suspect");
    expect(passes(of(60), DEFAULT_FILTERS, NOW)).toBe(true);
    expect(passes(of(4, 8_000), DEFAULT_FILTERS, NOW)).toBe(true);
  });

  test("top is by market cap, with unknown market caps last", () => {
    const small = pool({ marketCap: 5_000_000, liquidity: 900_000 });
    const big = pool({ hoursOld: 24 * 400, marketCap: 900_000_000, liquidity: 60_000 });
    const unknown = pool({ liquidity: 950_000 });
    expect(rank([unknown, small, big], "top", DEFAULT_FILTERS, NOW)).toEqual([big, small, unknown]);
    expect(listSort("top")).toEqual({ key: "mcap", desc: true });
  });

  test("a made up pool does not hide the token's real one", () => {
    const fake = pool({ token: "0xaa", liquidity: 30_000_000, volume: { m5: 0, h1: 0, h6: 0, h24: 3_000_000 } });
    const real = pool({ token: "0xaa", liquidity: 300_000 });
    expect(rank([fake, real], "top", DEFAULT_FILTERS, NOW)).toEqual([real]);
  });

  test("flags", () => {
    expect(flags(pool({ liquidity: 10_000, hoursOld: 0.2 }), NOW)).toEqual(["thin", "fresh"]);
    expect(flags(pool({ txns: { m5: tx(), h1: tx(3, 20), h6: tx(), h24: tx() } }), NOW)).toEqual(["dumping"]);
  });
});

describe("sorting", () => {
  test("a header click sorts high to low, then low to high, then back to the list order", () => {
    const a = pool({ liquidity: 60_000 });
    const b = pool({ liquidity: 900_000 });
    let s = nextSort(null, "liq");
    expect(sortPools([a, b], s, NOW)).toEqual([b, a]);
    s = nextSort(s, "liq");
    expect(sortPools([a, b], s, NOW)).toEqual([a, b]);
    s = nextSort(s, "liq");
    expect(s).toBeNull();
    expect(sortPools([b, a], s, NOW)).toEqual([b, a]);
  });

  test("unknown market caps stay last both ways", () => {
    const [none, low, high] = [0, 1_000, 2_000].map(marketCap => pool({ marketCap })) as [Pool, Pool, Pool];
    expect(sortPools([none, high, low], { key: "mcap", desc: false }, NOW)).toEqual([low, high, none]);
    expect(sortPools([none, low, high], { key: "mcap", desc: true }, NOW)).toEqual([high, low, none]);
  });

  test("age sorts newest first", () => {
    const old = pool({ hoursOld: 100 });
    const young = pool({ hoursOld: 1 });
    expect(sortPools([old, young], { key: "age", desc: true }, NOW)).toEqual([young, old]);
  });
});
