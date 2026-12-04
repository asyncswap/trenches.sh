import { expect, test } from "bun:test";
import type { LedgerTrade } from "./fills";
import { pnlPop } from "./pop";

const trade = (side: "buy" | "sell", tokens: number, eth: number, ts: number): LedgerTrade => ({
  account: "0xme", side, token: "0xabc", symbol: "ABC", decimals: 6, tokens: String(tokens * 1e6), eth: String(BigInt(Math.round(eth * 1e9)) * 10n ** 9n), gas: "0", ethUsd: 2000, ts, hash: `${side}${ts}`,
});

test("a sale shows its own profit or loss", () => {
  const buy = trade("buy", 100, 0.1, 1);
  const win = trade("sell", 50, 0.06, 2);
  const loss = trade("sell", 50, 0.0495, 3);
  expect(pnlPop(win, [buy, win, loss])).toEqual({ text: "+$20.00", good: true });
  expect(pnlPop(loss, [buy, win, loss])).toEqual({ text: "−$1.00", good: false });
});

test("big and tiny results stay readable", () => {
  const buy = trade("buy", 100, 0.1, 1);
  const big = trade("sell", 100, 1.1, 2);
  const tiny = trade("sell", 100, 0.099999, 2);
  expect(pnlPop(big, [buy, big])!.text).toBe("+$2,000");
  expect(pnlPop(tiny, [buy, tiny])!.text).toBe("−$0.0020");
});

test("buys and sales with no known cost show nothing", () => {
  const buy = trade("buy", 100, 0.1, 1);
  const sell = trade("sell", 100, 0.2, 2);
  expect(pnlPop(buy, [buy])).toBeUndefined();
  expect(pnlPop(sell, [sell])).toBeUndefined();
});
