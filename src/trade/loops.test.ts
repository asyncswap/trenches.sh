import { expect, test } from "bun:test";
import { STRATEGIES } from "./backtest";
import { CLIENTS, everyFor, LOOPS, loopMessage } from "./loops";

const sources = await Promise.all(["worker/mcp.ts", "agents/wallet/main.ts"].map(f => Bun.file(`${import.meta.dir}/../../${f}`).text()));
const tools = new Set(sources.flatMap(s => [...s.matchAll(/registerTool\(\s*"(\w+)"/g)].map(m => m[1]!)));
const named = (text: string) => text.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? [];

test("loops only name tools that exist", () => {
  expect(tools.has("propose_trade")).toBe(true);
  for (const l of LOOPS) for (const name of named(l.prompt)) expect(`${l.slug} ${tools.has(name) ? "" : name}`).toBe(`${l.slug} `);
});

test("each loop checks in first, and only trading loops can buy", () => {
  expect(new Set(LOOPS.map(l => l.slug)).size).toBe(LOOPS.length);
  for (const l of LOOPS) {
    expect(l.prompt).toContain("Call check_in first");
    expect(l.prompt).not.toContain("CANDLES");
    if (l.kind === "Only looks") expect(named(l.prompt).some(n => n.startsWith("propose_"))).toBe(false);
    if (l.kind === "Only sells") expect(l.prompt).toContain("Never propose a buy");
  }
});

test("prompts follow the number of strategies", () => {
  expect(STRATEGIES.length).toBe(5);
  expect(LOOPS.some(l => l.prompt.includes("of the five strategies"))).toBe(true);
});

test("the message fits each app and its fastest repeat", () => {
  expect(loopMessage("Claude Code", 5, "x")).toBe("/loop 5m x");
  expect(loopMessage("Claude Code", 60, "x")).toBe("/loop 1h x");
  expect(loopMessage("Claude Code", 1440, "x")).toBe("/loop 1d x");
  expect(loopMessage("Codex", 5, "x")).toBe("Schedule this in this chat, every 5 minutes: x");
  expect(loopMessage("ChatGPT", 5, "x")).toBe("Schedule this every hour: x");
  for (const c of CLIENTS) expect(everyFor(c, 1440)).toBe(1440);
});
