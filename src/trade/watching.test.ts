import { expect, test } from "bun:test";
import { lookingAt, withSaid } from "./watching";

test("the coins an agent read in the last 10 minutes, newest first", () => {
  const now = 100 * 60_000;
  const line = (minutesAgo: number, text: string, app = "Claude Code") => ({ at: now - minutesAgo * 60_000, app, text });
  const log = [line(11, "read OLD trades"), line(4, "read ANTc on 1m candles"), line(3, "read AXIS trades"), line(2, "read a pool"), line(2, "read xdp", "Codex"), line(1, "read ANTc"), line(1, "priced a buy")];
  expect(lookingAt(log, "Claude Code", now)).toEqual(["ANTc", "AXIS"]);
  expect(lookingAt(log, "Codex", now)).toEqual(["xdp"]);
});

test("the newest message of each agent sits in the decisions at the time it was said", () => {
  const log = [1, 5].map(ms => ({ kind: "decision" as const, action: "skip", seq: 0, ms }));
  const agents = [
    { app: "Claude Code", hello: "Checking both pools", helloAt: 3 },
    { app: "Codex", hello: "Hello", helloAt: 5 },
    { app: "ChatGPT", hello: null, helloAt: null },
  ];
  expect(withSaid(log, agents).map(e => [e.ms, e.action, e.reason])).toEqual([[1, "skip", undefined], [3, "says", "Checking both pools"], [5, "skip", undefined]]);
});
