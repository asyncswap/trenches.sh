import { expect, test } from "bun:test";
import { chatPrompt, DEFAULT_PLAN, readPlan, targetReached } from "./plan";

test("targets are off until the user picks one, and unknown values are dropped", () => {
  expect(readPlan({ on: true, strategy: "SMA 50/100", candle: "5m", max: "0.005" })).toMatchObject({ takeProfit: "off", stopLoss: "off" });
  expect(readPlan({ takeProfit: "10", stopLoss: "7" })).toMatchObject({ takeProfit: "10", stopLoss: "off" });
  expect(targetReached(DEFAULT_PLAN, 500)).toBeUndefined();
});

test("a target is reached at its percent, up for profit and down for loss", () => {
  const plan = { takeProfit: "10", stopLoss: "5" };
  expect([9.9, 10, -4.9, -5].map(c => targetReached(plan, c))).toEqual([undefined, "take profit of 10%", undefined, "stop loss of 5%"]);
});

test("the message names only the targets that are on", () => {
  expect(chatPrompt({ ...DEFAULT_PLAN, takeProfit: "10" })).toContain("up 10% or more");
  expect(chatPrompt({ ...DEFAULT_PLAN, takeProfit: "10" })).not.toContain("is down");
  expect(chatPrompt(DEFAULT_PLAN)).not.toContain("wait an hour");
});
