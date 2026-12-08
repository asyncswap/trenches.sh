import { CANDLES, candleSeconds, isCandle } from "../src/trade/candles";
import { evmById } from "../src/trade/chains";
import { setMarketSource } from "../src/trade/market";
import { delayedCandles, fastCandles } from "./fast";
import { HEDERA_NET, hederaGecko } from "./hedera-market";
import { handleRunner, hederaAccountRoute, hederaPoolsRoute } from "./hedera";
import { handleAgentWallet } from "./agent-wallet";
import { handlePro, type BillingEnv } from "./billing";
import { handleMcp } from "./mcp";
import { handleAvatar, handleName, issueNames, type NamesEnv } from "./names";
import { handlePicture } from "./pictures";
import { handleBoard, handleMe, handleTrader, handleUsers, indexTopics } from "./store";

export type Env = NamesEnv & BillingEnv & {
  HEDERA_AGENT_ID?: string;
  ASSETS: { fetch: (request: Request) => Promise<Response> };
  UNISWAP_API_KEY?: string;
  COINGECKO_API_KEY?: string;
  COINGECKO_PLAN?: string;
  SWAPS_RPC_URL?: string;
  BASE_RPC_URL?: string;
  ETH_RPC_URL?: string;
  FEE_BIPS?: string;
  FEE_RECIPIENT?: string;
  RUNNER_TOKEN?: string;
};

const UNISWAP = "https://trade-api.gateway.uniswap.org/v1";
const GECKO = "https://api.geckoterminal.com/api/v2";
const ALLOWED_UNISWAP = new Set(["/quote", "/check_approval", "/swap"]);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const integratorFees = (env: Env) => {
  const bips = Number(env.FEE_BIPS ?? 0);
  if (!env.FEE_RECIPIENT || !/^0x[0-9a-fA-F]{40}$/.test(env.FEE_RECIPIENT) || !(bips > 0)) return undefined;
  return [{ bips: Math.min(bips, 500), recipient: env.FEE_RECIPIENT }];
};

export const callUniswap = async (env: Env, path: string, input: Record<string, unknown>, extra: Record<string, string> = {}) => {
  const key = env.UNISWAP_API_KEY?.split(",").map(k => k.trim()).filter(Boolean)[0];
  if (!key) return json({ error: "UNISWAP_API_KEY is not set" }, 500);
  let body = input;
  if (path === "/quote") {
    const fees = integratorFees(env);
    body = { ...body, protocols: ["V2", "V3", "V4"], routingPreference: "BEST_PRICE", ...(fees ? { integratorFees: fees } : {}) };
  }
  const chain = evmById(Number(input.tokenInChainId ?? input.chainId ?? (input.quote as { chainId?: number } | undefined)?.chainId));
  const version = chain ? chain.routerVersion : "2.0";
  const headers: Record<string, string> = { "content-type": "application/json", "x-api-key": key, ...(version ? { "x-universal-router-version": version } : {}), ...extra };
  const upstream = await fetch(`${UNISWAP}${path}`, { method: "POST", headers, body: JSON.stringify(body) });
  return new Response(upstream.body, { status: upstream.status, headers: { "content-type": "application/json" } });
};

export const uniswap = async (request: Request, env: Env, path: string) => {
  if (request.method !== "POST" || !ALLOWED_UNISWAP.has(path)) return json({ error: "not found" }, 404);
  const passed = ["x-erc20eth-enabled", "x-permit2-disabled"].flatMap(name => (request.headers.get(name) === "true" ? [[name, "true"]] : []));
  return callUniswap(env, path, (await request.json()) as Record<string, unknown>, Object.fromEntries(passed));
};

const FRESH_ENOUGH = 60_000;

const coingecko = (env: Env, key: string) => {
  const pro = env.COINGECKO_PLAN === "pro";
  return fetch(`https://${pro ? "pro-api" : "api"}.coingecko.com/api/v3/onchain${key}`, {
    headers: { accept: "application/json", [pro ? "x-cg-pro-api-key" : "x-cg-demo-api-key"]: env.COINGECKO_API_KEY! },
  });
};

export const secondCandles = async (env: Env, pool: string, seconds: number) => {
  try {
    return { candles: await fastCandles(env.SWAPS_RPC_URL, pool, seconds), behindSeconds: 0 };
  } catch (e) {
    if (!env.COINGECKO_API_KEY) throw e;
    return delayedCandles(path => coingecko(env, path), pool, seconds).catch(() => Promise.reject(e));
  }
};

const memory = new Map<string, { body: string; status: number; at: number }>();

export const gecko = async (request: Request, env: Env, path: string, search: string) => {
  if (request.method !== "GET") return json({ error: "not found" }, 404);
  if (path.includes(`/${HEDERA_NET}`) || search.includes(`network=${HEDERA_NET}`)) return hederaGecko(path, search);
  const key = `${path}${search}`;
  const ttl = path.endsWith("/trades") ? 4 : path.includes("/ohlcv/") ? 60 : 10;
  const reply = (body: string, status: number) =>
    new Response(body, { status, headers: { "content-type": "application/json", "cache-control": `public, max-age=${ttl}` } });
  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < ttl * 1000) return reply(hit.body, hit.status);
  let upstream = await fetch(`${GECKO}${key}`, { headers: { accept: "application/json" } });
  if (upstream.status === 429 && env.COINGECKO_API_KEY && !(hit && Date.now() - hit.at < FRESH_ENOUGH)) {
    const backup = await coingecko(env, key);
    if (backup.ok) upstream = backup;
    else console.warn(`coingecko ${backup.status} for ${path}`);
  }
  if (!upstream.ok) return hit ? reply(hit.body, hit.status) : reply(await upstream.text(), upstream.status);
  const body = await upstream.text();
  memory.set(key, { body, status: upstream.status, at: Date.now() });
  if (memory.size > 500) memory.delete(memory.keys().next().value!);
  return reply(body, upstream.status);
};

export const candles = async (request: Request, env: Env) => {
  const url = new URL(request.url);
  const pool = (url.searchParams.get("pool") ?? "").toLowerCase();
  const size = url.searchParams.get("size");
  if (request.method !== "GET" || !/^0x([0-9a-f]{40}|[0-9a-f]{64})$/.test(pool) || !isCandle(size) || candleSeconds(size) >= 60) return json({ error: `send a pool and a size of ${CANDLES.filter(c => candleSeconds(c) < 60).join(", ")}` }, 400);
  setMarketSource(path => gecko(new Request("https://trenches.sh"), env, path, ""));
  try {
    const { candles: list, behindSeconds } = await secondCandles(env, pool, candleSeconds(size));
    const res = json(list);
    res.headers.set("x-behind-seconds", String(behindSeconds));
    return res;
  } catch (e) {
    return json({ error: (e as Error).message.split("\n")[0] }, 502);
  }
};

const NAMES_CRON = "* * * * *";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/uniswap/")) return uniswap(request, env, url.pathname.slice("/api/uniswap".length));
    if (url.pathname === "/api/candles") return candles(request, env);
    if (url.pathname === "/api/hedera/pools") return hederaPoolsRoute();
    if (url.pathname === "/api/hedera/account") return hederaAccountRoute(request, env.HEDERA_AGENT_ID);
    if (url.pathname.startsWith("/api/runner/")) return handleRunner(request, env, url.pathname.slice("/api/runner".length));
    if (url.pathname === "/api/agent" || url.pathname.startsWith("/api/agent/")) return handleAgentWallet(request, env, url.pathname.slice("/api/agent".length));
    if (url.pathname === "/mcp") return handleMcp(request, env);
    if (url.pathname === "/api/pro" || url.pathname.startsWith("/api/pro/")) return handlePro(request, env, url.pathname.slice("/api/pro".length));
    if (url.hostname.startsWith("pro.") && url.pathname === "/") return Response.redirect(`${url.origin}/alt`, 302);
    if (url.pathname === "/alt" || url.pathname.startsWith("/alt/")) return env.ASSETS.fetch(new Request(`${url.origin}/alt/`, request));
    if (url.pathname.startsWith("/mcp/")) return handleMcp(request, env, url.pathname.slice("/mcp/".length));
    if (url.pathname === "/api/me" || url.pathname.startsWith("/api/me/")) return handleMe(request, env, url.pathname.slice("/api/me".length));
    if (url.pathname === "/api/board") return handleBoard(env);
    if (url.pathname === "/api/users") return handleUsers(env);
    if (url.pathname.startsWith("/api/picture/")) return handlePicture(env, url.pathname.slice("/api/picture/".length));
    if (url.pathname === "/api/trader") return handleTrader(env, url.searchParams.get("key") ?? "");
    if (url.pathname.startsWith("/api/avatar/")) return handleAvatar(env, url.pathname.slice("/api/avatar/".length));
    if (url.pathname.startsWith("/api/name/")) return handleName(env, url.pathname.slice("/api/name/".length));
    if (url.pathname.startsWith("/api/market/")) return gecko(request, env, url.pathname.slice("/api/market".length), url.search);
    return env.ASSETS.fetch(request);
  },
  async scheduled(event: { cron: string }, env: Env, ctx: { waitUntil: (p: Promise<unknown>) => void }) {
    ctx.waitUntil(event.cron === NAMES_CRON ? issueNames(env) : indexTopics(env));
  },
};
