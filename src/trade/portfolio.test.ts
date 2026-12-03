import { expect, test } from "bun:test";
import { totalUsd } from "./portfolio";

test("the portfolio adds every coin, at the live price where there is one", () => {
  const holdings = [
    { address: "0xe", amount: 2, priceUsd: 1_500 },
    { address: "0xa", amount: 100, priceUsd: 0.5 },
    { address: "0xb", amount: 10, priceUsd: 0 },
  ];
  expect(totalUsd(holdings, {})).toBe(3_050);
  expect(totalUsd(holdings, { "0xa": 0.6 })).toBe(3_060);
  expect(totalUsd(holdings, { "0xa": 0 })).toBe(3_050);
});
