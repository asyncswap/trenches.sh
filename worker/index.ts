import { handleMcp } from "./mcp";

export type Env = {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
  UNISWAP_API_KEY?: string;
  FEE_BIPS?: string;
  FEE_RECIPIENT?: string;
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
  const headers: Record<string, string> = { "content-type": "application/json", "x-api-key": key, "x-universal-router-version": "2.0", ...extra };
  const upstream = await fetch(`${UNISWAP}${path}`, { method: "POST", headers, body: JSON.stringify(body) });
  return new Response(upstream.body, { status: upstream.status, headers: { "content-type": "application/json" } });
};

export const uniswap = async (request: Request, env: Env, path: string) => {
  if (request.method !== "POST" || !ALLOWED_UNISWAP.has(path)) return json({ error: "not found" }, 404);
  const erc20eth = request.headers.get("x-erc20eth-enabled");
  return callUniswap(env, path, (await request.json()) as Record<string, unknown>, erc20eth ? { "x-erc20eth-enabled": erc20eth } : {});
};

const memory = new Map<string, { body: string; status: number; at: number }>();

export const gecko = async (request: Request, path: string, search: string) => {
  if (request.method !== "GET") return json({ error: "not found" }, 404);
  const key = `${path}${search}`;
  const ttl = path.endsWith("/trades") ? 4 : 10;
  const reply = (body: string, status: number) =>
    new Response(body, { status, headers: { "content-type": "application/json", "cache-control": `public, max-age=${ttl}` } });
  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < ttl * 1000) return reply(hit.body, hit.status);
  const upstream = await fetch(`${GECKO}${key}`, { headers: { accept: "application/json" } });
  if (!upstream.ok) return hit ? reply(hit.body, hit.status) : reply(await upstream.text(), upstream.status);
  const body = await upstream.text();
  memory.set(key, { body, status: upstream.status, at: Date.now() });
  if (memory.size > 500) memory.delete(memory.keys().next().value!);
  return reply(body, upstream.status);
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/uniswap/")) return uniswap(request, env, url.pathname.slice("/api/uniswap".length));
    if (url.pathname === "/mcp") return handleMcp(request, env);
    if (url.pathname.startsWith("/api/market/")) return gecko(request, url.pathname.slice("/api/market".length), url.search);
    return env.ASSETS.fetch(request);
  },
};
