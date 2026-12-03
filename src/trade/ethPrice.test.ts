import { expect, test } from "bun:test";
import { usdFromSqrt } from "./ethPrice";

test("reads ETH in dollars from the WETH/USDC pool", () => {
  const sqrt = BigInt(Math.floor(Math.sqrt(2500 / 1e12) * 2 ** 96));
  expect(usdFromSqrt(sqrt)).toBeCloseTo(2500, 3);
});
