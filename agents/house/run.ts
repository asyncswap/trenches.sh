import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createPublicClient, createWalletClient, erc20Abi, formatEther, formatUnits, http, parseUnits, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import type { Signals } from "../../src/trade/backtest";
import { STRATEGIES } from "../../src/trade/backtest";
import { candleSeconds, type CandleSize } from "../../src/trade/candles";
import { ethPriceUsd } from "../../src/trade/ethPrice";
import { AI_PICKS, type Plan } from "../../src/trade/plan";
import { AGENTS, house, type AgentId } from "./config";
import { record, type Entry } from "./hedera";
import { tool } from "./mcp";
import { decide } from "./models";
import { appendLog, planFor, trimLog } from "./store";

type PoolSummary = {
  pool: string;
  pair: string;
  token: string;
  decimals: number;
  priceUsd: number;
  marketCapUsd: number;
  liquidityUsd: number;
  volumeUsd: Record<string, number>;
  changePct: Record<string, number>;
  txns: Record<string, { buys: number; sells: number }>;
  createdAt: string;
};
type Indicators = Record<string, unknown>;
type Read = { indicators: Indicators; signals?: Signals };
type Position = { token: string; symbol: string; pool: string; decimals: number; costEth: number; openedAt: string; dryRaw?: bigint };
type State = Record<AgentId, { positions: Record<string, Position> }>;
type Tx = { to: string; data: string; value?: string; gasLimit?: string };

const STATE = new URL("./state.json", import.meta.url).pathname;

const chain = createPublicClient({ chain: base, transport: http(house.rpc) });
const now = () => new Date().toISOString();
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

const state: State = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : { claude: { positions: {} }, gpt: { positions: {} }, grok: { positions: {} } };
const dryEth: Partial<Record<AgentId, number>> = {};
const save = () => writeFileSync(STATE, JSON.stringify(state, null, 2));

const HEDERA_EVERY = 60_000;
const recorded = new Map<string, number>();

const log = async (id: AgentId, plan: Plan, entry: Omit<Entry, "agent" | "at">) => {
  const full = { agent: id, at: now(), ...entry, strategy: plan.strategy, candle: plan.candle } as unknown as Entry;
  const routine = full.kind === "mark" || full.action === "hold";
  const key = `${id} ${full.kind}`;
  const due = !routine || Date.now() - (recorded.get(key) ?? 0) >= HEDERA_EVERY - 5_000;
  if (due) recorded.set(key, Date.now());
  const topic = due ? house.topic(id) : undefined;
  const seq = topic ? await record(topic, full).catch(e => (console.error(`[${id}] hedera: ${(e as Error).message}`), 0)) : 0;
  if (full.kind !== "mark" || due) appendLog({ ...full, seq, ms: Date.now() });
  console.log(`[${id}] ${full.kind}${seq ? ` #${seq}` : ""} ${JSON.stringify({ ...entry, kind: undefined }).slice(0, 220)}`);
};

const candleArgs = (candle: CandleSize) => (candle.endsWith("s") ? { timeframe: "second", aggregate: candleSeconds(candle) } : { timeframe: "minute", aggregate: candleSeconds(candle) / 60 });

const readPool = async (pool: string, candle: CandleSize): Promise<Read | undefined> => {
  const until = Date.now() + Math.min(45_000, candleSeconds(candle) * 1000);
  for (;;) {
    try {
      return await tool<Read>("pool_candles", { pool, ...candleArgs(candle) });
    } catch (e) {
      if (!(e as Error).message.includes("429") || Date.now() + 15_000 > until) {
        console.warn(`no candles for ${pool}: ${(e as Error).message.slice(0, 120)}`);
        return undefined;
      }
      await sleep(15_000);
    }
  }
};

const memo = <T,>(load: () => Promise<T>, ttl: number) => {
  let hit: { at: number; value: Promise<T> } | undefined;
  return () => {
    if (!hit || Date.now() - hit.at > ttl) {
      const value = load();
      hit = { at: Date.now(), value };
      value.catch(() => (hit = undefined));
    }
    return hit.value;
  };
};

const ethUsdNow = memo(() => ethPriceUsd(chain), 30_000);
const trendingNow = memo(() => tool<PoolSummary[]>("discover", { list: "trending", limit: 20 }), 120_000);

const snapshot = async (candle: CandleSize) => {
  const [ethUsd, trending] = await Promise.all([ethUsdNow(), trendingNow()]);
  const pools = trending.filter(p => p.liquidityUsd >= house.minLiquidityUsd && p.pair.split("/")[1]?.match(/^(WETH|ETH|USDC)$/i)).slice(0, house.candidates);
  const reads = new Map<string, Promise<Read | undefined>>();
  const read = (pool: string) => {
    if (!reads.has(pool)) reads.set(pool, readPool(pool, candle));
    return reads.get(pool)!;
  };
  const candidates = await Promise.all(pools.map(async p => ({ ...p, ...(await read(p.pool)) })));
  return { ethUsd, candidates, read };
};
type Market = Awaited<ReturnType<typeof snapshot>>;

const wallets = Object.fromEntries(
  AGENTS.filter(a => house.only.includes(a.id) && house.walletKey(a.id)).map(a => {
    const account = privateKeyToAccount(house.walletKey(a.id) as Hex);
    return [a.id, { account, client: createWalletClient({ account, chain: base, transport: http(house.rpc) }) }];
  }),
) as unknown as Record<AgentId, { account: ReturnType<typeof privateKeyToAccount>; client: ReturnType<typeof createWalletClient> }>;

const send = async (id: AgentId, tx: Tx) => {
  const w = wallets[id];
  const hash = await w.client.sendTransaction({
    account: w.account,
    chain: base,
    to: tx.to as Address,
    data: tx.data as Hex,
    value: BigInt(tx.value || "0"),
    ...(tx.gasLimit ? { gas: BigInt(tx.gasLimit) } : {}),
  });
  const receipt = await chain.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`reverted ${hash}`);
  return hash;
};

const balanceOf = (token: string, owner: Address) => chain.readContract({ address: token as Address, abi: erc20Abi, functionName: "balanceOf", args: [owner] });

const portfolio = async (id: AgentId, { ethUsd, read }: Market, candle: CandleSize) => {
  const owner = wallets[id].account.address;
  const ethBalance = Number(formatEther(await chain.getBalance({ address: owner }))) + (dryEth[id] ?? 0);
  const positions = [];
  for (const p of Object.values(state[id].positions)) {
    const raw = p.dryRaw ?? (await balanceOf(p.token, owner));
    const amount = Number(formatUnits(raw, p.decimals));
    const live = raw > 0n && candle.endsWith("s") ? Number((await read(p.pool))?.indicators.price) : 0;
    const priceUsd = raw > 0n ? (live > 0 ? live : (await tool<PoolSummary>("get_pool", { pool: p.pool })).priceUsd) : 0;
    if (raw > 0n && !(priceUsd > 0)) throw new Error(`no price for ${p.symbol}`);
    const valueEth = (amount * priceUsd) / ethUsd;
    positions.push({ ...p, raw, amount, priceUsd, valueEth, pnlPct: p.costEth ? ((valueEth - p.costEth) / p.costEth) * 100 : 0 });
  }
  const equityEth = ethBalance + positions.reduce((s, p) => s + p.valueEth, 0);
  return { ethBalance, positions, equityEth };
};

const received = (result: Awaited<ReturnType<typeof swap>>, decimals: number) => parseUnits((result.quote as { receive: string }).receive.split(" ")[0]!, decimals);

const swap = async (id: AgentId, side: "buy" | "sell", token: string, amount: string) => {
  const args = { side, token, amount, swapper: wallets[id].account.address };
  if (house.dryRun) return { dryRun: true, quote: await tool("quote_trade", args) };
  let prepared = await tool<{ step: string; approval?: Tx; resetAllowanceFirst?: Tx; transaction?: Tx; quote?: unknown }>("prepare_trade", args);
  if (prepared.step === "approve") {
    if (prepared.resetAllowanceFirst) await send(id, prepared.resetAllowanceFirst);
    await send(id, prepared.approval!);
    prepared = await tool("prepare_trade", args);
  }
  const hash = await send(id, prepared.transaction!);
  return { hash, quote: prepared.quote };
};

const only = (signals: Signals | undefined, plan: Plan): Signals | undefined =>
  signals && plan.strategy !== AI_PICKS ? { ...signals, strategies: signals.strategies.filter(s => s.name === plan.strategy) } : signals;

const tick = async (agent: (typeof AGENTS)[number], plan: Plan) => {
  const id = agent.id;
  const market = await snapshot(plan.candle);
  const book = await portfolio(id, market, plan.candle);
  const note = (entry: Omit<Entry, "agent" | "at">) => log(id, plan, entry);
  await note({
    kind: "mark",
    budgetEth: house.budgetEth,
    dryRun: house.dryRun,
    equityEth: book.equityEth,
    equityUsd: book.equityEth * market.ethUsd,
    ethUsd: market.ethUsd,
    ethBalance: book.ethBalance,
    positions: book.positions.map(p => ({ token: p.token, symbol: p.symbol, valueEth: p.valueEth, pnlPct: p.pnlPct })),
  });

  const reads = new Map<string, Read | undefined>();
  for (const p of book.positions) reads.set(p.token, await market.read(p.pool));

  const prompt = JSON.stringify({
    time: now(),
    plan: { strategy: plan.strategy, rule: STRATEGIES.find(s => s.name === plan.strategy)?.rule, candle: plan.candle },
    budgetEth: house.budgetEth,
    ethBalance: book.ethBalance,
    equityEth: book.equityEth,
    maxTradePctOfBudget: house.maxTradePct,
    maxPositions: house.maxPositions,
    positions: book.positions.map(p => ({ token: p.token, symbol: p.symbol, pool: p.pool, costEth: p.costEth, valueEth: p.valueEth, pnlPct: p.pnlPct, openedAt: p.openedAt, indicators: reads.get(p.token)?.indicators, strategies: only(reads.get(p.token)?.signals, plan) })),
    candidates: market.candidates.map(c => ({
      token: c.token,
      pool: c.pool,
      pair: c.pair,
      liquidityUsd: c.liquidityUsd,
      marketCapUsd: c.marketCapUsd,
      volumeUsd: c.volumeUsd,
      changePct: c.changePct,
      txns5m: c.txns.m5,
      createdAt: c.createdAt,
      indicators: c.indicators,
      strategies: only(c.signals, plan),
    })),
  });

  const asked = Date.now();
  const d = await decide(agent, prompt);
  const seconds = Math.round((Date.now() - asked) / 100) / 10;
  const held = d.token ? state[id].positions[d.token.toLowerCase()] : undefined;
  const candidate = d.token ? market.candidates.find(c => c.token.toLowerCase() === d.token!.toLowerCase()) : undefined;
  const seen = only(candidate?.signals ?? (held ? reads.get(held.token)?.signals : undefined), plan);
  const signals = seen ? { signals: Object.fromEntries(seen.strategies.map(s => [s.name, s.now])) } : {};

  if (d.action === "buy") {
    const sizeEth = Math.min((Math.min(d.sizePct, house.maxTradePct) / 100) * house.budgetEth, book.ethBalance - house.gasReserveEth);
    const blocked = !candidate ? "not in the candidates" : !held && book.positions.length >= house.maxPositions ? `already ${house.maxPositions} positions` : sizeEth < 0.0001 ? "not enough ETH" : undefined;
    await note({ kind: "decision", action: blocked ? "hold" : "buy", token: d.token, symbol: candidate?.pair.split("/")[0], sizeEth: blocked ? 0 : sizeEth, reason: d.reason, seconds, ...signals, ...(blocked ? { blocked } : {}) });
    if (blocked || !candidate) return;
    const result = await swap(id, "buy", candidate.token, sizeEth.toFixed(6));
    const prev = state[id].positions[candidate.token.toLowerCase()];
    state[id].positions[candidate.token.toLowerCase()] = {
      token: candidate.token.toLowerCase(),
      symbol: candidate.pair.split("/")[0]!,
      pool: candidate.pool,
      decimals: candidate.decimals,
      costEth: (prev?.costEth ?? 0) + sizeEth,
      openedAt: prev?.openedAt ?? now(),
      ...(house.dryRun ? { dryRaw: (book.positions.find(p => p.token === candidate.token.toLowerCase())?.raw ?? 0n) + received(result, candidate.decimals) } : {}),
    };
    if (house.dryRun) dryEth[id] = (dryEth[id] ?? 0) - sizeEth;
    else save();
    await note({ kind: "trade", side: "buy", token: candidate.token, symbol: candidate.pair.split("/")[0], spendEth: sizeEth, ...result });
    return;
  }

  if (d.action === "sell") {
    const pos = book.positions.find(p => p.token === d.token?.toLowerCase());
    const blocked = !pos ? "no such position" : pos.raw === 0n ? "balance is zero" : undefined;
    await note({ kind: "decision", action: blocked ? "hold" : "sell", token: d.token, symbol: pos?.symbol, sizePct: d.sizePct, reason: d.reason, seconds, ...signals, ...(blocked ? { blocked } : {}) });
    if (blocked || !pos) return;
    const pct = d.sizePct || 100;
    const raw = pct >= 100 ? pos.raw : (pos.raw * BigInt(Math.round(pct))) / 100n;
    const result = await swap(id, "sell", pos.token, formatUnits(raw, pos.decimals));
    const exitEth = (pos.valueEth * pct) / 100;
    const costPart = (pos.costEth * pct) / 100;
    if (pct >= 100) delete state[id].positions[pos.token];
    else state[id].positions[pos.token]!.costEth -= costPart;
    if (house.dryRun) {
      dryEth[id] = (dryEth[id] ?? 0) + Number(formatEther(received(result, 18)));
      if (pct < 100) state[id].positions[pos.token]!.dryRaw = pos.raw - raw;
    } else save();
    await note({ kind: "trade", side: "sell", token: pos.token, symbol: pos.symbol, sizePct: pct, exitEth, costEth: costPart, pnlEth: exitEth - costPart, ethUsd: market.ethUsd, ...result });
    return;
  }

  await note({ kind: "decision", action: "hold", ...(candidate || held ? { token: d.token, symbol: held?.symbol ?? candidate?.pair.split("/")[0] } : {}), reason: d.reason, seconds, ...signals });
};

const active = AGENTS.filter(a => house.only.includes(a.id));
const missing = active.filter(a => !wallets[a.id] || !house.apiKey(a.provider));
if (missing.length) console.warn(`skipping ${missing.map(a => `${a.name} (${!wallets[a.id] ? "no wallet" : "no API key"})`).join(", ")}`);
const ready = active.filter(a => !missing.includes(a));
if (!ready.length) throw new Error("No agent is ready. Run bun run agents:house:setup and add the model API keys to agents/.env.");

console.log(`trenches house agents: ${ready.map(a => `${a.name} (${a.model}, ${planFor(a.id).strategy}, ${planFor(a.id).candle})`).join(", ")} · ${house.dryRun ? "DRY RUN" : "LIVE"} via ${house.trenchesUrl}/mcp`);

const attempt = async (agent: (typeof AGENTS)[number], plan: Plan) => {
  try {
    await tick(agent, plan);
  } catch (e) {
    await log(agent.id, plan, { kind: "error", detail: (e as Error).message.slice(0, 300) });
    await sleep(5_000);
  }
};

const nextPlan = async (id: AgentId) => {
  let before = JSON.stringify(planFor(id));
  for (let close = 0; ; ) {
    const plan = planFor(id);
    const text = JSON.stringify(plan);
    const size = candleSeconds(plan.candle) * 1000;
    if (!close || text !== before) close = (Math.floor(Date.now() / size) + 1) * size + 1_000;
    before = text;
    if (plan.on && Date.now() >= close) return plan;
    await sleep(plan.on ? Math.min(1_000, Math.max(50, close - Date.now())) : 1_000);
  }
};

trimLog();
if (process.argv.includes("--once")) {
  for (const agent of ready) await attempt(agent, planFor(agent.id));
  process.exit(0);
}
await Promise.all(
  ready.map(async agent => {
    for (;;) await attempt(agent, await nextPlan(agent.id));
  }),
);
