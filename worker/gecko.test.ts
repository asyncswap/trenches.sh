import { afterEach, expect, test } from "bun:test";
import { gecko, type Env } from "./index";

const real = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = real;
});

const run = async (path: string, env: Partial<Env>, free: number, backup = 200) => {
  const calls: { host: string; path: string; headers: Record<string, string> }[] = [];
  globalThis.fetch = (async (input: string, init: { headers: Record<string, string> }) => {
    const url = new URL(input);
    calls.push({ host: url.host, path: url.pathname, headers: init.headers });
    const status = url.host === "api.geckoterminal.com" ? free : backup;
    return new Response(JSON.stringify({ from: url.host }), { status });
  }) as never;
  const res = await gecko(new Request("http://localhost"), env as Env, path, "");
  return { calls, status: res.status, text: await res.text() };
};

test("the free source is used while it answers", async () => {
  const r = await run("/a", { COINGECKO_API_KEY: "k" }, 200);
  expect(r.calls.map(c => c.host)).toEqual(["api.geckoterminal.com"]);
});

test("the key is used when the free source refuses", async () => {
  const r = await run("/b", { COINGECKO_API_KEY: "k" }, 429);
  expect(r.status).toBe(200);
  expect(r.calls[1]).toMatchObject({ host: "api.coingecko.com", path: "/api/v3/onchain/b", headers: { "x-cg-demo-api-key": "k" } });
});

test("a pro key goes to the pro address", async () => {
  const r = await run("/c", { COINGECKO_API_KEY: "k", COINGECKO_PLAN: "pro" }, 429);
  expect(r.calls[1]).toMatchObject({ host: "pro-api.coingecko.com", headers: { "x-cg-pro-api-key": "k" } });
});

test("without a key, or when the key is refused, the refusal comes back", async () => {
  expect((await run("/d", {}, 429)).calls.length).toBe(1);
  const r = await run("/e", { COINGECKO_API_KEY: "k" }, 429, 401);
  expect(r.status).toBe(429);
});

test("a copy under a minute old is served before the key is spent", async () => {
  const clock = Date.now;
  await run("/f/trades", { COINGECKO_API_KEY: "k" }, 200);
  Date.now = () => clock() + 10_000;
  const recent = await run("/f/trades", { COINGECKO_API_KEY: "k" }, 429);
  Date.now = () => clock() + 70_000;
  const old = await run("/f/trades", { COINGECKO_API_KEY: "k" }, 429);
  Date.now = clock;
  expect([recent.status, recent.calls.length]).toEqual([200, 1]);
  expect(old.calls.length).toBe(2);
});
