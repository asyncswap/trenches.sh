import { expect, test } from "bun:test";
import { STRATEGIES } from "../src/trade/backtest";
import { decodeSwap, filledCandles, type Swap } from "./hedera-market";

const HOUR = 3600;
const now = 1_000 * HOUR + 60;
const swap = (hoursAgo: number, price: number): Swap => ({ hash: "0x", at: (now - hoursAgo * HOUR) * 1000, buy: true, base: 1, hbar: 10, price, who: "0x" });

test("quiet hours keep the last price, and the running hour is included", () => {
  const c = filledCandles([swap(5, 2), swap(2, 3)], 0.5, HOUR, 400, now);
  expect(c.map(x => x.c)).toEqual([1, 1, 1, 1.5, 1.5, 1.5]);
  expect(c.map(x => x.v)).toEqual([5, 0, 0, 5, 0, 0]);
  expect(c.at(-1)!.t).toBe(1_000 * HOUR);
});

test("a price from before the window fills it, so the strategies can run", () => {
  const c = filledCandles([swap(450, 2), swap(100, 3)], 1, HOUR, 400, now);
  expect(c).toHaveLength(400);
  expect(STRATEGIES.every(s => s.signals(c.map(x => x.c)).length === 400)).toBe(true);
});

test("a swap carries the pool price after it", () => {
  const word = (n: bigint) => (n < 0n ? n + (1n << 256n) : n).toString(16).padStart(64, "0");
  const s = decodeSwap({ data: `0x${word(-200n)}${word(100n)}${word(2n ** 96n)}${word(1n)}${word(0n)}`, topics: ["", "", `0x${"0".repeat(64)}`], timestamp: "1.5", transaction_hash: "0xa" }, true, 8);
  expect(s).toMatchObject({ buy: true, price: 1 });
});
