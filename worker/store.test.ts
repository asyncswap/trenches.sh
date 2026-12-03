import { expect, test } from "bun:test";
import type { HouseAgent } from "../src/trade/board";
import { localDb } from "./sqlite";
import { handleBoard, handleMe, indexTopics } from "./store";

const agent = { id: "a", name: "A", model: "m", address: "0x0000000000000000000000000000000000000001", topic: "0.0.1", budgetEth: 1 } as HouseAgent;
const message = (seq: number) => ({ sequence_number: seq, consensus_timestamp: `${1700000000 + seq}.000000001`, message: btoa(JSON.stringify({ kind: "mark", equityEth: 1 })), chunk_info: null });

test("indexes new topic messages once and serves them", async () => {
  const env = { DB: localDb(":memory:") };
  const pages = [{ messages: [message(1), message(2)], links: { next: "/next" } }, { messages: [message(3)], links: { next: null } }];
  let calls = 0;
  const get = async (url: string) => {
    calls++;
    if (url.includes("gte:4")) return Response.json({ messages: [], links: { next: null } });
    return Response.json(pages[url.endsWith("/next") ? 1 : 0]);
  };
  expect(await indexTopics(env, get, [agent])).toBe(3);
  expect(await indexTopics(env, get, [agent])).toBe(0);
  const board = (await (await handleBoard(env, [agent])).json()) as Record<string, { sequence_number: number }[]>;
  expect(board.a!.map(m => m.sequence_number)).toEqual([1, 2, 3]);
  expect(calls).toBe(3);
});

test("keeps a user's plan and decisions and refuses strangers", async () => {
  const env = { DB: localDb(":memory:"), DEV_USER: "u1" };
  const call = (path: string, init?: RequestInit) => handleMe(new Request(`http://x/api/me${path}`, init), env, path);
  await call("/plan", { method: "PUT", body: JSON.stringify({ plan: { strategy: "SMA 15/50" } }) });
  await call("/decisions", { method: "POST", body: JSON.stringify({ decisions: [{ kind: "decision", ms: 5, symbol: "X" }, { kind: "decision", ms: 5, symbol: "X" }] }) });
  const me = (await (await call("")).json()) as { plan: { strategy: string }; decisions: unknown[] };
  expect(me.plan.strategy).toBe("SMA 15/50");
  expect(me.decisions).toHaveLength(1);
  const stranger = await handleMe(new Request("http://x/api/me"), { DB: env.DB, PRIVY_APP_ID: "app" }, "");
  expect(stranger.status).toBe(401);
});
