import { expect, test } from "bun:test";
import { EVM, EVM_KEYS, TRADE_KEYS, evmById, txUrl } from "./chains";

test("every chain is found by its id and links to its own explorer", () => {
  for (const k of EVM_KEYS) {
    expect(evmById(EVM[k].id)?.key).toBe(k);
    expect(txUrl("0xab", EVM[k].id)).toBe(`${EVM[k].explorer}/tx/0xab`);
  }
  expect(txUrl("0xab")).toBe("https://basescan.org/tx/0xab");
});

test("only chains with Uniswap routers can trade", () => {
  expect(TRADE_KEYS).toEqual(["base", "ethereum", "robinhood"]);
  for (const k of TRADE_KEYS) expect(EVM[k].buyRouter && EVM[k].sellProxy).toBeTruthy();
  expect(EVM.robinhood.routerVersion).toBe("");
});
