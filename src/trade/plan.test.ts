import { expect, test } from "bun:test";
import { chatPrompt, DEFAULT_PLAN, LOSS_RANGE, MAX_RANGE, readPlan, typed, targetReached } from "./plan";

test("targets are off until the user picks or types one, and bad values are dropped", () => {
  expect(readPlan({ on: true, strategy: "SMA 50/100", candle: "5m", max: "0.005" })).toMatchObject({ takeProfit: "off", stopLoss: "off" });
  expect(readPlan({ takeProfit: "12.5", stopLoss: "7", max: "0.02" })).toMatchObject({ takeProfit: "12.5", stopLoss: "7", max: "0.02" });
  expect(readPlan({ takeProfit: "-5", stopLoss: "100", max: "50" })).toMatchObject({ takeProfit: "off", stopLoss: "off", max: DEFAULT_PLAN.max });
  expect(targetReached(DEFAULT_PLAN, 500)).toBeUndefined();
});

test("a target is reached at its percent, up for profit and down for loss", () => {
  const plan = { takeProfit: "10", stopLoss: "5" };
  expect([9.9, 10, -4.9, -5].map(c => targetReached(plan, c))).toEqual([undefined, "take profit of 10%", undefined, "stop loss of 5%"]);
});

test("a typed amount is cleaned up, or refused when it is not a number in range", () => {
  expect([" 0.020 ", ".5", "0,03", "1"].map(v => typed(v, MAX_RANGE))).toEqual(["0.02", "0.5", "0.03", "1"]);
  expect(["", "0", "2", "1e-3", "abc", "0.1 ETH", "Infinity"].map(v => typed(v, MAX_RANGE))).toEqual(Array(7).fill(undefined));
  expect([typed("99", LOSS_RANGE), typed("99.5", LOSS_RANGE), typed("off", LOSS_RANGE)]).toEqual(["99", undefined, undefined]);
});

test("the message names only the targets that are on", () => {
  expect(chatPrompt({ ...DEFAULT_PLAN, takeProfit: "10" })).toContain("up 10% or more");
  expect(chatPrompt({ ...DEFAULT_PLAN, takeProfit: "10" })).not.toContain("is down");
  expect(chatPrompt(DEFAULT_PLAN)).not.toContain("wait an hour");
});
