import { expect, test } from "bun:test";
import { bestPool, costOfEth, fromEthSide, isEthPool, paysEth, tradedCoin } from "./ethPool";
import type { Pool } from "./market";

const WETH = { address: "0x4200000000000000000000000000000000000006", symbol: "WETH", name: "Wrapped Ether", decimals: 18 };
const USDC = { address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", symbol: "USDC", name: "USD Coin", decimals: 6 };
const XDP = { address: "0x07b3d902783c3c12b077508c3b5c00113d1291d0", symbol: "xdp", name: "xdp", decimals: 18 };
const eth = { base: WETH, quote: USDC, priceUsd: 1_600, quoteUsd: 1 } as Pool;
const coin = { base: XDP, quote: WETH, priceUsd: 0.01, quoteUsd: 1_600 } as Pool;

test("an ETH pool trades its other coin, and buying ETH spends it", () => {
  expect([isEthPool(eth), isEthPool(coin)]).toEqual([true, false]);
  expect([tradedCoin(eth), tradedCoin(coin)]).toEqual([USDC, XDP]);
  expect([paysEth(eth, "buy"), paysEth(eth, "sell")]).toEqual([false, true]);
  expect([paysEth(coin, "buy"), paysEth(coin, "sell")]).toEqual([true, false]);
});

test("an ETH size is priced in the other coin", () => {
  expect(costOfEth(eth, "0.001")).toBe(1_600_000n);
  expect(costOfEth(eth, "")).toBe(0n);
  expect(costOfEth({ ...eth, quoteUsd: 0 }, "0.001")).toBe(0n);
});

test("a USDC buy reads as an ETH sell", () => {
  const t = { account: "0xa", side: "buy" as const, token: USDC.address, symbol: "USDC", decimals: 6, tokens: "1600000", eth: "1000000000000000", gas: "0", ethUsd: 1_600, ts: 1, hash: "0xb" };
  expect(fromEthSide(t)).toMatchObject({ side: "sell", symbol: "ETH", decimals: 18, tokens: "1000000000000000", eth: "1000000000000000" });
});

test("a coin opens its busiest pool, and USDC opens an ETH pool", () => {
  const pools = [{ ...coin, volume24: 1 }, { ...coin, volume24: 9 }, { ...eth, volume24: 99 }];
  expect(bestPool(pools, XDP.address.toUpperCase().replace("0X", "0x"))).toBe(pools[1]!);
  expect(bestPool(pools, USDC.address)).toBe(pools[2]!);
  expect(bestPool(pools, WETH.address)).toBeUndefined();
});
