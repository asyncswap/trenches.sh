import { expect, test } from "bun:test";
import { selectorsOf, unknownSelectors } from "./contract";

const dispatch = (...selectors: string[]) => `0x60003560e01c${selectors.map(s => `8063${s}1461002457`).join("")}00`;

test("selectors come from the dispatcher, both solc layouts", () => {
  expect(selectorsOf(dispatch("a9059cbb", "29966646") as `0x${string}`)).toEqual(["0xa9059cbb", "0x29966646"]);
  expect(selectorsOf("0x63a9059cbb8114" as `0x${string}`)).toEqual(["0xa9059cbb"]);
  expect(selectorsOf("0x7f63a9059cbb140000000000000000000000000000000000000000000000000000" as `0x${string}`)).toEqual([]);
});

test("standard token functions are not reported", () => {
  expect(unknownSelectors(dispatch("a9059cbb", "70a08231", "d505accf", "29966646") as `0x${string}`)).toEqual(["0x29966646"]);
});
