import { expect, test } from "bun:test";
import type { Hex } from "viem";
import type { Pool } from "./market";
import { countSince, readSwap, withSwaps, type RawLog, type Swap } from "./swaps";

const token = (address: string, symbol: string, decimals = 18) => ({ address, symbol, name: symbol, decimals });
const USDC = token("0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", "USDC", 6);
const WETH = token("0x4200000000000000000000000000000000000006", "WETH");
const pool = (address: string, dex: string, base: Pool["base"], quote: Pool["quote"]) => ({ address, dex, base, quote }) as Pool;
const log = (data: string, ...topics: string[]): RawLog => ({ data: data as Hex, topics: topics as Hex[], transactionHash: "0xaa", logIndex: "0x2", blockNumber: "0x64" });
const head = { block: 150, ts: 1_000 };
const ADDRESS = `0x${"0".repeat(24)}${"11".repeat(20)}`;

test("a V3 sell is read from the pool's side", () => {
  const s = readSwap(
    pool("0x2df380544b88adb3ad0a94100dcc45fd705aae2d", "uniswap-v3-base", token("0x07b3d902783c3c12b077508c3b5c00113d1291d0", "xdp"), USDC),
    log(
      "0x0000000000000000000000000000000000000000000000bb807e127dc57d3600fffffffffffffffffffffffffffffffffffffffffffffffffffffffffd847e0b0000000000000000000000000000000000000000000001d74c0d303d1810125f0000000000000000000000000000000000000000000000002ec086825efe12cffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffb1bf7",
      "0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67",
      ADDRESS,
      ADDRESS,
    ),
    head,
  )!;
  expect(s).toMatchObject({ key: "0xaa:2", buy: false, ts: 990 });
  expect(s.base).toBeCloseTo(3458.8);
  expect(s.quote / s.base).toBeCloseTo(0.01204, 5);
  expect(s.price / 0.01197).toBeCloseTo(1, 1);
});

test("a V4 buy is read from the trader's side", () => {
  const id = "0xbe86962563075a49b566f17832f8b1122a229ffdbf175766d26194d7bff6b59d";
  const s = readSwap(
    pool(id, "uniswap-v4-base", token("0x2730260dafdce37038af9beadfc4ed1f5e54f166", "ABR"), WETH),
    log(
      "0x0000000000000000000000000000000000000000000043362d460491c3d18be4fffffffffffffffffffffffffffffffffffffffffffffffffffde9d41fd97aec00000000000000000000000000000000000000000002d1ab37319fa670574b80000000000000000000000000000000000000000000018c56ce37a2749bd3f02cfffffffffffffffffffffffffffffffffffffffffffffffffffffffffffcee7e0000000000000000000000000000000000000000000000000000000000000064",
      "0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f",
      id,
      ADDRESS,
    ),
    head,
  )!;
  expect(s.buy).toBe(true);
  expect(s.base).toBeCloseTo(317397.94, 1);
  expect((s.price * 1527.89) / 0.00000288).toBeCloseTo(1, 1);
});

test("a V2 buy is read from what goes in and out", () => {
  const s = readSwap(
    pool("0x0ba30b0fd63c9ebb56e2f5ad8a02a3592c26c267", "uniswap-v2-base", token("0x13ae6807df87b79d5fea8a681c157c0c22fffdba", "SNDKB"), WETH),
    log(
      "0x0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000007a667c820e705f0000000000000000000000000000000000000000001c6aaf1dce5c293d0402980000000000000000000000000000000000000000000000000000000000000000",
      "0xd78ad95fa46c994b6551d0da85fc275fe613ce37657fb8d5e3d130840159d822",
      ADDRESS,
      ADDRESS,
    ),
    head,
  )!;
  expect(s.buy).toBe(true);
  expect(s.base).toBeCloseTo(34353724.12, 1);
  expect(s.quote).toBeCloseTo(0.034454, 5);
});

test("live swaps finish the last candle and start new ones", () => {
  const at = (ts: number, price: number) => ({ ts, price }) as Swap;
  const candles = [{ t: 60, o: 1, h: 2, l: 1, c: 2, v: 5 }];
  expect(withSwaps(candles, 60, [at(59, 9), at(100, 3), at(130, 2.5), at(250, 4)], 2)).toEqual([
    { t: 60, o: 1, h: 6, l: 1, c: 6, v: 5 },
    { t: 120, o: 6, h: 6, l: 5, c: 5, v: 0 },
    { t: 240, o: 5, h: 8, l: 5, c: 8, v: 0 },
  ]);
  expect(candles[0]!.c).toBe(2);
  expect(withSwaps([], 60, [at(61, 1)], 1)).toEqual([{ t: 60, o: 1, h: 1, l: 1, c: 1, v: 0 }]);
});

test("buys and sells are counted from a moment on", () => {
  const at = (ts: number, buy: boolean) => ({ ts, buy }) as Swap;
  const swaps = [at(10, true), at(60, true), at(61, false), at(90, true)];
  expect(countSince(swaps, 60)).toEqual({ buys: 2, sells: 1 });
  expect(countSince(swaps, 91)).toEqual({ buys: 0, sells: 0 });
});
