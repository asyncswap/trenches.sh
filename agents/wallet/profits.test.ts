import { expect, test } from "bun:test";
import { bought, sold } from "./profits";

test("the profit of a sale is what came in minus what that part cost", () => {
  const held = bought(bought(undefined, { units: 100n, money: 1_000n }), { units: 100n, money: 2_000n });
  expect(held).toEqual({ units: "200", cost: "3000" });
  const half = sold(held, { units: 100n, money: 2_500n });
  expect(half).toEqual({ profit: 1_000n, left: { units: "100", cost: "1500" } });
  expect(sold(half.left, { units: 100n, money: 1_200n })).toEqual({ profit: -300n });
});

test("coins with no known cost never count as profit", () => {
  expect(sold(undefined, { units: 100n, money: 5_000n })).toEqual({ profit: 0n });
  expect(sold({ units: "100", cost: "1000" }, { units: 400n, money: 8_000n })).toEqual({ profit: 1_000n });
});
