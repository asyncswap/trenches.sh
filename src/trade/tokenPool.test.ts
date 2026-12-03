import { expect, test } from "bun:test";
import { combine, type Pool } from "./market";

const tx = (buys: number, sells: number) => ({ buys, sells, buyers: buys, sellers: sells });
const pool = (address: string, base: string, liquidity: number, h1: number, createdAt: string): Pool => ({
  address,
  name: "",
  dex: "uniswap-v4-base",
  base: { address: base, symbol: "ANT", name: "Ant", decimals: 18 },
  quote: { address: "0xq", symbol: "WETH", name: "", decimals: 18 },
  priceUsd: 1,
  quoteUsd: 1,
  change: { m5: 0, h1: 0, h6: 0, h24: 0 },
  volume: { m5: 0, h1, h6: 0, h24: h1 * 10 },
  txns: { m5: tx(1, 1), h1: tx(5, 2), h6: tx(0, 0), h24: tx(0, 0) },
  volume24: h1 * 10,
  liquidity,
  marketCap: 0,
  buys5m: 1,
  sells5m: 1,
  createdAt,
});

test("a token sums liquidity, volume and trades across its pools and keeps the deepest pool for price", () => {
  const deep = pool("0xdeep", "0xAnt", 900, 100, "2026-11-01T00:00:00Z");
  const thin = pool("0xthin", "0xant", 100, 50, "2026-10-01T00:00:00Z");
  const other = pool("0xother", "0xelse", 5_000, 999, "2026-09-01T00:00:00Z");
  const t = combine("0xANT", [thin, other, deep])!;
  expect(t.address).toBe("0xdeep");
  expect(t.poolCount).toBe(2);
  expect(t.liquidity).toBe(1_000);
  expect(t.volume.h1).toBe(150);
  expect(t.volume24).toBe(1_500);
  expect(t.txns.h1).toEqual({ buys: 10, sells: 4, buyers: 10, sellers: 4 });
  expect(t.createdAt).toBe("2026-10-01T00:00:00Z");
});

test("no pool for the token", () => {
  expect(combine("0xnone", [])).toBeNull();
});
