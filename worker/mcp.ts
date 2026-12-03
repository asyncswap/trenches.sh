import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createPublicClient, erc20Abi, formatUnits, http, parseUnits, type Address } from "viem";
import { base } from "viem/chains";
import { z } from "zod";
import { indicators } from "../src/trade/indicators";
import { newPools, poolByAddress, poolCandles, poolTrades, searchPools, setMarketSource, trendingPools, type Pool } from "../src/trade/market";
import { callUniswap, gecko, type Env } from "./index";

export const MCP_VERSION = "0.1.0";
const NATIVE = "0x0000000000000000000000000000000000000000";
const BASE = 8453;

const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/, "0x-prefixed 20-byte address");
const poolId = z.string().regex(/^0x([0-9a-fA-F]{40}|[0-9a-fA-F]{64})$/, "Pool address, or 32-byte pool id for Uniswap v4").describe("Pool address, or pool id for Uniswap v4");
const decimal = z.string().regex(/^[0-9]+(\.[0-9]+)?$/, "Decimal string such as 0.01");

const text = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] });

const summary = (p: Pool) => ({
  pool: p.address,
  pair: `${p.base.symbol}/${p.quote.symbol}`,
  token: p.base.address,
  name: p.base.name,
  decimals: p.base.decimals,
  dex: p.dex,
  priceUsd: p.priceUsd,
  marketCapUsd: p.marketCap,
  liquidityUsd: p.liquidity,
  volumeUsd: p.volume,
  changePct: p.change,
  txns: p.txns,
  createdAt: p.createdAt,
});

const tradeInput = {
  side: z.enum(["buy", "sell"]).describe("buy spends ETH for the token, sell spends the token for ETH"),
  token: address.describe("Token on Base"),
  amount: decimal.describe("Amount spent, as a decimal: ETH for buy, the token for sell"),
  swapper: address.describe("Wallet that will send the transactions and receive the output"),
};

const chain = createPublicClient({ chain: base, transport: http("https://mainnet.base.org") });

const tokenDecimals = async (token: string) => {
  const [decimals, symbol] = await Promise.all([
    chain.readContract({ address: token as Address, abi: erc20Abi, functionName: "decimals" }),
    chain.readContract({ address: token as Address, abi: erc20Abi, functionName: "symbol" }),
  ]).catch(() => {
    throw new Error(`${token} is not an ERC-20 token on Base`);
  });
  return { decimals, symbol };
};

const uniswapJson = async (env: Env, path: string, body: Record<string, unknown>, headers: Record<string, string> = {}) => {
  const res = await callUniswap(env, path, body, headers);
  const data = (await res.json()) as Record<string, unknown>;
  if (!res.ok) throw new Error(`Uniswap ${path} ${res.status}: ${String(data.detail ?? data.errorCode ?? data.error ?? "")}`);
  return data;
};

const quoteFor = async (env: Env, a: z.output<z.ZodObject<typeof tradeInput>>) => {
  const meta = await tokenDecimals(a.token);
  const [tokenIn, tokenOut] = a.side === "buy" ? [NATIVE, a.token] : [a.token, NATIVE];
  const amount = parseUnits(a.amount, a.side === "buy" ? 18 : meta.decimals);
  const headers: Record<string, string> = { "x-permit2-disabled": "true", ...(a.side === "buy" ? { "x-erc20eth-enabled": "true" } : {}) };
  const response = await uniswapJson(
    env,
    "/quote",
    { type: "EXACT_INPUT", amount: amount.toString(), tokenIn, tokenOut, tokenInChainId: BASE, tokenOutChainId: BASE, swapper: a.swapper, autoSlippage: "DEFAULT" },
    headers,
  );
  const q = response.quote as { input: { amount: string }; output: { amount: string }; priceImpact?: number; slippage?: number; gasFeeUSD?: string; aggregatedOutputs?: { amount: string; bps?: number; recipient: string }[] };
  const outDecimals = a.side === "buy" ? meta.decimals : 18;
  return {
    meta,
    amount,
    headers,
    response,
    summary: {
      side: a.side,
      symbol: meta.symbol,
      spend: `${a.amount} ${a.side === "buy" ? "ETH" : meta.symbol}`,
      receive: `${formatUnits(BigInt(q.output.amount), outDecimals)} ${a.side === "buy" ? meta.symbol : "ETH"}`,
      priceImpactPercent: q.priceImpact,
      slippagePercent: q.slippage,
      gasFeeUSD: q.gasFeeUSD,
      frontEndFee: "0.5%",
      routing: response.routing,
    },
  };
};

export const buildServer = (env: Env) => {
  setMarketSource(path => gecko(new Request("https://trenches.sh"), path, ""));
  const server = new McpServer(
    { name: "trenches", version: MCP_VERSION },
    {
      instructions:
        "trenches finds and trades new token pairs on Base through the Uniswap Trading API, with a 0.5% front-end fee. Use discover or find_pools to pick a pool, get_pool, pool_trades and pool_candles to read it, quote_trade to price a trade, and prepare_trade for the unsigned transactions. trenches never signs or sends: the swapper wallet sends the approval first when one is returned, then calls prepare_trade again for the swap. Thin and new pools are risky: check liquidity and the trade tape before trading.",
    },
  );

  server.registerTool(
    "discover",
    {
      title: "Discover pairs",
      description: "Uniswap pairs on Base: trending (most trades in 5 minutes), top (most liquidity) or new (newest pools). Returns price, market cap, liquidity, volume, change and buys and sells per timeframe.",
      inputSchema: { list: z.enum(["trending", "top", "new"]).default("trending"), limit: z.number().int().min(1).max(40).default(20) },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ list, limit }) => {
      const pools = list === "new" ? await newPools() : await trendingPools();
      const sorted = list === "top" ? [...pools].sort((a, b) => b.liquidity - a.liquidity) : pools;
      return text(sorted.slice(0, limit).map(summary));
    },
  );

  server.registerTool(
    "find_pools",
    {
      title: "Find pools",
      description: "Search Uniswap pools on Base by token name, symbol or address.",
      inputSchema: { query: z.string().min(1) },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ query }) => text((await searchPools(query)).slice(0, 20).map(summary)),
  );

  server.registerTool(
    "get_pool",
    {
      title: "Get a pool",
      description: "One Uniswap pool on Base by its address.",
      inputSchema: { pool: poolId },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ pool }) => {
      const p = await poolByAddress(pool.toLowerCase());
      if (!p) throw new Error("No Uniswap pool on Base at that address");
      return text(summary(p));
    },
  );

  server.registerTool(
    "pool_trades",
    {
      title: "Pool trades",
      description: "The latest trades in a pool: side, USD size, token amount, price, trader and transaction.",
      inputSchema: { pool: poolId, limit: z.number().int().min(1).max(300).default(50) },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ pool, limit }) => {
      const p = await poolByAddress(pool.toLowerCase());
      if (!p) throw new Error("No Uniswap pool on Base at that address");
      return text((await poolTrades(p.address, p.base.address)).slice(0, limit));
    },
  );

  server.registerTool(
    "pool_candles",
    {
      title: "Pool candles and indicators",
      description: "USD candles for a pool with EMA 9 and 21, the trend between them, Bollinger bands (20, 2), where price sits in the band (0 lower, 1 upper), RSI 14 and the change over the window.",
      inputSchema: {
        pool: poolId,
        timeframe: z.enum(["minute", "hour", "day"]).default("minute"),
        aggregate: z.number().int().refine(n => [1, 4, 5, 12, 15].includes(n), "1, 4, 5, 12 or 15").default(5),
        limit: z.number().int().min(30).max(300).default(100),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ pool, timeframe, aggregate, limit }) => {
      const candles = await poolCandles(pool.toLowerCase(), timeframe, aggregate, limit);
      return text({ indicators: indicators(candles), candles: candles.slice(-30) });
    },
  );

  server.registerTool(
    "quote_trade",
    {
      title: "Quote a trade",
      description: "Price a buy or sell of a Base token against ETH through the Uniswap Trading API, including the 0.5% front-end fee. Read-only.",
      inputSchema: tradeInput,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async args => text((await quoteFor(env, args)).summary),
  );

  server.registerTool(
    "prepare_trade",
    {
      title: "Prepare a trade",
      description: "Unsigned transactions for a buy or sell on Base. A sell may first return only an approval: send it from swapper, wait for it to confirm, then call prepare_trade again. Otherwise returns the swap transaction with a fresh quote. trenches never signs or sends.",
      inputSchema: tradeInput,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async args => {
      if (args.side === "sell") {
        const meta = await tokenDecimals(args.token);
        const approval = await uniswapJson(env, "/check_approval", { walletAddress: args.swapper, token: args.token, amount: parseUnits(args.amount, meta.decimals).toString(), chainId: BASE }, { "x-permit2-disabled": "true" });
        if (approval.approval) return text({ step: "approve", note: "Send this from swapper, wait for confirmation, then call prepare_trade again.", ...(approval.cancel ? { resetAllowanceFirst: approval.cancel } : {}), approval: approval.approval });
      }
      const q = await quoteFor(env, args);
      const swap = await uniswapJson(env, "/swap", { quote: q.response.quote }, q.headers);
      if (!swap.swap) throw new Error("Uniswap returned no transaction for this quote. Check the balance and retry.");
      return text({ step: "swap", quote: q.summary, transaction: { ...(swap.swap as object), chainId: BASE } });
    },
  );

  return server;
};

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,DELETE,OPTIONS",
  "access-control-allow-headers": "content-type, mcp-session-id, mcp-protocol-version, accept",
  "access-control-expose-headers": "mcp-session-id, mcp-protocol-version",
};

export const handleMcp = async (request: Request, env: Env) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  const server = buildServer(env);
  await server.connect(transport);
  try {
    const res = await transport.handleRequest(request);
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  } finally {
    await transport.close().catch(() => {});
  }
};
