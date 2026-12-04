import { expect, test } from "bun:test";
import { decodeFunctionData, erc20Abi, getAddress } from "viem";
import { callOf, readAmount, readRecipient, spendable, type Asset } from "./move";

const me = "0x1111111111111111111111111111111111111111" as const;
const you = "0x2222222222222222222222222222222222222222" as const;
const usdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const eth: Asset = { token: null, symbol: "ETH", decimals: 18, balance: 10n ** 18n, reserve: 10n ** 15n };
const coin: Asset = { token: usdc, symbol: "USDC", decimals: 6, balance: 5_000_000n, reserve: 0n };

test("ETH keeps a reserve for fees and coins do not", () => {
  expect(spendable(eth)).toBe(999n * 10n ** 15n);
  expect(spendable({ ...eth, balance: 1n })).toBe(0n);
  expect(readAmount("0.999", eth)).toBe(999n * 10n ** 15n);
  expect(() => readAmount("1", eth)).toThrow("Keep some ETH");
  expect(readAmount("5", coin)).toBe(5_000_000n);
  expect(() => readAmount("5.000001", coin)).toThrow("up to 5 USDC");
});

test("amounts that are not plain numbers are refused", () => {
  for (const bad of ["", ".", "-1", "1e3", "1,5", "0x10", "0"]) expect(() => readAmount(bad, coin)).toThrow();
  expect(() => readAmount("0.0000001", coin)).toThrow("6 decimals");
  expect(readAmount(".5", coin)).toBe(500_000n);
});

test("addresses that would lose the coins are refused", () => {
  expect(readRecipient(you, me, usdc)).toBe(getAddress(you));
  expect(() => readRecipient("0x1234", me)).toThrow("not a wallet address");
  expect(() => readRecipient("0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02914", me)).toThrow("not a wallet address");
  expect(() => readRecipient(`0x${"0".repeat(40)}`, me)).toThrow("zero address");
  expect(() => readRecipient(me, me)).toThrow("sending from");
  expect(() => readRecipient(usdc, me, usdc)).toThrow("coin's contract");
});

test("the call sends to the right place on each network", () => {
  expect(callOf({ network: "base", from: me, asset: eth, to: you, amount: 7n })).toEqual({ to: you, data: undefined, value: 7n });
  expect(callOf({ network: "hedera", from: me, asset: { ...eth, symbol: "HBAR", decimals: 8 }, to: you, amount: 100_000_000n }).value).toBe(10n ** 18n);
  const call = callOf({ network: "hedera", from: me, asset: { ...coin, token: "0.0.1183558" }, to: you, amount: 9n });
  expect(call.to).toBe("0x0000000000000000000000000000000000120f46");
  expect(call.value).toBe(0n);
  expect(decodeFunctionData({ abi: erc20Abi, data: call.data! })).toEqual({ functionName: "transfer", args: [you, 9n] });
});
