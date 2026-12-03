import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createPublicClient, createWalletClient, erc20Abi, formatEther, formatUnits, http, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { AGENTS, house, type AgentId } from "./config";
import { record, type Entry } from "./hedera";
import { tool } from "./mcp";
import { decide } from "./models";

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
type Position = { token: string; symbol: string; pool: string; decimals: number; costEth: number; openedAt: string };
type State = Record<AgentId, { positions: Record<string, Position> }>;
type Tx = { to: string; data: string; value?: string; gasLimit?: string };

const WETH_USDC = "0xd0b53d9277642d899df5c87a3966a349a798f224";
const STATE = new URL("./state.json", import.meta.url).pathname;

const chain = createPublicClient({ chain: base, transport: http(house.rpc) });
const now = () => new Date().toISOString();
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

const state: State = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : { claude: { positions: {} }, gpt: { positions: {} }, grok: { positions: {} } };
const save = () => writeFileSync(STATE, JSON.stringify(state, null, 2));

const log = async (id: AgentId, entry: Omit<Entry, "agent" | "at">) => {
  const full = { agent: id, at: now(), ...entry } as Entry;
  const topic = house.topic(id);
  const seq = topic ? await record(topic, full).catch(e => (console.error(`[${id}] hedera: ${(e as Error).message}`), 0)) : 0;
  console.log(`[${id}] ${full.kind}${seq ? ` #${seq}` : ""} ${JSON.stringify({ ...entry, kind: undefined }).slice(0, 220)}`);
};

const snapshot = async () => {
  const eth = await tool<PoolSummary>("get_pool", { pool: WETH_USDC });
  const ethUsd = eth.priceUsd;
  const trending = await tool<PoolSummary[]>("discover", { list: "trending", limit: 20 });
  const pools = trending.filter(p => p.liquidityUsd >= house.minLiquidityUsd && p.pair.split("/")[1]?.match(/WETH|ETH|USDC/i)).slice(0, house.candidates);
  const candidates = [];
  for (const p of pools) {
    const c = await tool<{ indicators: Indicators }>("pool_candles", { pool: p.pool }).catch(() => undefined);
    candidates.push({ ...p, indicators: c?.indicators });
  }
  return { ethUsd, candidates };
};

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

const portfolio = async (id: AgentId, ethUsd: number) => {
  const owner = wallets[id].account.address;
  const ethBalance = Number(formatEther(await chain.getBalance({ address: owner })));
  const positions = [];
  for (const p of Object.values(state[id].positions)) {
    const raw = await balanceOf(p.token, owner);
    const amount = Number(formatUnits(raw, p.decimals));
    const pool = await tool<PoolSummary>("get_pool", { pool: p.pool }).catch(() => undefined);
    const valueEth = pool ? (amount * pool.priceUsd) / ethUsd : 0;
    positions.push({ ...p, raw, amount, priceUsd: pool?.priceUsd ?? 0, valueEth, pnlPct: p.costEth ? ((valueEth - p.costEth) / p.costEth) * 100 : 0 });
  }
  const equityEth = ethBalance + positions.reduce((s, p) => s + p.valueEth, 0);
  return { ethBalance, positions, equityEth };
};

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

const tick = async (agent: (typeof AGENTS)[number], market: Awaited<ReturnType<typeof snapshot>>) => {
  const id = agent.id;
  const book = await portfolio(id, market.ethUsd);
  await log(id, {
    kind: "mark",
    equityEth: book.equityEth,
    equityUsd: book.equityEth * market.ethUsd,
    ethUsd: market.ethUsd,
    ethBalance: book.ethBalance,
    positions: book.positions.map(p => ({ token: p.token, symbol: p.symbol, valueEth: p.valueEth, pnlPct: p.pnlPct })),
  });

  const prompt = JSON.stringify({
    time: now(),
    budgetEth: house.budgetEth,
    ethBalance: book.ethBalance,
    equityEth: book.equityEth,
    maxTradePctOfBudget: house.maxTradePct,
    maxPositions: house.maxPositions,
    positions: book.positions.map(p => ({ token: p.token, symbol: p.symbol, pool: p.pool, costEth: p.costEth, valueEth: p.valueEth, pnlPct: p.pnlPct, openedAt: p.openedAt })),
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
      indicators5m: c.indicators,
    })),
  });

  const d = await decide(agent, prompt);
  const held = d.token ? state[id].positions[d.token.toLowerCase()] : undefined;
  const candidate = d.token ? market.candidates.find(c => c.token.toLowerCase() === d.token!.toLowerCase()) : undefined;

  if (d.action === "buy") {
    const sizeEth = Math.min((Math.min(d.sizePct, house.maxTradePct) / 100) * house.budgetEth, book.ethBalance - house.gasReserveEth);
    const blocked = !candidate ? "not in the candidates" : !held && book.positions.length >= house.maxPositions ? `already ${house.maxPositions} positions` : sizeEth < 0.0001 ? "not enough ETH" : undefined;
    await log(id, { kind: "decision", action: blocked ? "hold" : "buy", token: d.token, symbol: candidate?.pair.split("/")[0], sizeEth: blocked ? 0 : sizeEth, reason: d.reason, ...(blocked ? { blocked } : {}) });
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
    };
    if (!house.dryRun) save();
    await log(id, { kind: "trade", side: "buy", token: candidate.token, symbol: candidate.pair.split("/")[0], spendEth: sizeEth, ...result });
    return;
  }

  if (d.action === "sell") {
    const pos = book.positions.find(p => p.token === d.token?.toLowerCase());
    const blocked = !pos ? "no such position" : pos.raw === 0n ? "balance is zero" : undefined;
    await log(id, { kind: "decision", action: blocked ? "hold" : "sell", token: d.token, symbol: pos?.symbol, sizePct: d.sizePct, reason: d.reason, ...(blocked ? { blocked } : {}) });
    if (blocked || !pos) return;
    const pct = d.sizePct || 100;
    const raw = pct >= 100 ? pos.raw : (pos.raw * BigInt(Math.round(pct))) / 100n;
    const result = await swap(id, "sell", pos.token, formatUnits(raw, pos.decimals));
    const exitEth = (pos.valueEth * pct) / 100;
    const costPart = (pos.costEth * pct) / 100;
    if (pct >= 100) delete state[id].positions[pos.token];
    else state[id].positions[pos.token]!.costEth -= costPart;
    if (!house.dryRun) save();
    await log(id, { kind: "trade", side: "sell", token: pos.token, symbol: pos.symbol, sizePct: pct, exitEth, costEth: costPart, pnlEth: exitEth - costPart, ...result });
    return;
  }

  await log(id, { kind: "decision", action: "hold", reason: d.reason });
};

const active = AGENTS.filter(a => house.only.includes(a.id));
const missing = active.filter(a => !wallets[a.id] || !house.apiKey(a.provider));
if (missing.length) console.warn(`skipping ${missing.map(a => `${a.name} (${!wallets[a.id] ? "no wallet" : "no API key"})`).join(", ")}`);
const ready = active.filter(a => !missing.includes(a));
if (!ready.length) throw new Error("No agent is ready. Run bun run agents:house:setup and add the model API keys to agents/.env.");

console.log(`trenches house agents: ${ready.map(a => `${a.name} (${a.model})`).join(", ")} · ${house.dryRun ? "DRY RUN" : "LIVE"} · every ${house.tickSeconds}s via ${house.trenchesUrl}/mcp`);

const once = process.argv.includes("--once");
while (true) {
  const started = Date.now();
  try {
    const market = await snapshot();
    for (const agent of ready) {
      try {
        await tick(agent, market);
      } catch (e) {
        await log(agent.id, { kind: "error", detail: (e as Error).message.slice(0, 300) });
      }
    }
  } catch (e) {
    console.error(`market: ${(e as Error).message}`);
  }
  if (once) break;
  await sleep(Math.max(5_000, house.tickSeconds * 1000 - (Date.now() - started)));
}
