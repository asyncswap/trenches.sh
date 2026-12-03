import { AccountId, Hbar, TokenAssociateTransaction, TokenId, TransferTransaction } from "@hiero-ledger/sdk";
import type { HederaTrade } from "../worker/hedera";
import type { Starter } from "../worker/hedera-starter";
import { config, mirrorNode } from "./config";
import { hedera, operatorId, operatorKey, publish } from "./hedera";
import { loadUniverse } from "./market";
import { checkTrade, recordSpend } from "./policy";
import { buyWithHbar, sellForHbar } from "./saucerswap";

const site = process.env.TRENCHES_URL || "http://localhost:3313";
const token = process.env.RUNNER_TOKEN;
if (!token) throw new Error("RUNNER_TOKEN is not set");

const call = async <T>(path: string, init?: RequestInit) => {
  const res = await fetch(`${site}/api/runner${path}`, { ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" } });
  if (!res.ok) throw new Error(`${path} ${res.status} ${await res.text()}`);
  return (await res.json()) as T;
};

const finish = (id: string, result: { status: string; txId?: string; received?: string; error?: string; topicSeq?: number }) =>
  call(`/hedera/${id}`, { method: "POST", body: JSON.stringify(result) });

const associated = async (tokenId: string) => {
  const res = await fetch(`${mirrorNode}/api/v1/accounts/${config.operatorId()}/tokens?token.id=${tokenId}`);
  if (!res.ok) return false;
  return ((await res.json()) as { tokens: unknown[] }).tokens.length > 0;
};

const associate = async (tokenId: string) => {
  if (await associated(tokenId)) return;
  const tx = await new TokenAssociateTransaction().setAccountId(operatorId()).setTokenIds([TokenId.fromString(tokenId)]).freezeWith(hedera()).sign(operatorKey());
  await (await tx.execute(hedera())).getReceipt(hedera());
};

const balanceOf = async (tokenId: string) => {
  const res = await fetch(`${mirrorNode}/api/v1/accounts/${config.operatorId()}/tokens?token.id=${tokenId}`);
  if (!res.ok) return 0n;
  const held = ((await res.json()) as { tokens: { balance: number }[] }).tokens[0];
  return BigInt(held?.balance ?? 0);
};

const decision = (t: HederaTrade, kind: string, extra: Record<string, unknown>) =>
  publish(config.decisionsTopic(), {
    agent: "trader",
    kind,
    at: new Date().toISOString(),
    proposal: t.id,
    from: t.app,
    tokenId: t.tokenId,
    symbol: t.symbol,
    side: t.side ?? "buy",
    pct: t.pct ?? undefined,
    hbar: t.hbar,
    reason: t.reason,
    approvedBy: "user",
    ...extra,
  });

const run = async (t: HederaTrade) => {
  if (!(await call<{ claimed: boolean }>(`/hedera/${t.id}/claim`, { method: "POST" })).claimed) return;
  const universe = await loadUniverse(0);
  const pool = universe.find(p => p.id === t.tokenId);
  const allowlist = new Set(universe.map(p => p.id));
  const verdict = t.side === "sell" ? (allowlist.has(t.tokenId) ? { allow: true as const } : { allow: false as const, rule: "allowlist", detail: `${t.tokenId} has no pool the trader may use` }) : checkTrade({ tokenId: t.tokenId, hbar: t.hbar, allowlist });
  if (!verdict.allow || !pool) {
    const error = verdict.allow ? "no pool" : verdict.detail;
    const topicSeq = await decision(t, "blocked", { rule: verdict.allow ? "pool" : verdict.rule, detail: error });
    await finish(t.id, { status: "blocked", error, topicSeq });
    return console.log(`blocked ${t.symbol}: ${error}`);
  }
  if (t.side === "sell") return sell(t, pool);
  try {
    if (!config.dryRun) await associate(t.tokenId);
    const result = await buyWithHbar(t.tokenId, pool.fee, t.hbar);
    const received = (Number(result.expected) / 10 ** pool.decimals).toPrecision(6);
    if ("dryRun" in result) {
      const topicSeq = await decision(t, "simulated", { expectedOut: received });
      await finish(t.id, { status: "simulated", received, topicSeq });
      return console.log(`dry run ${t.symbol}: about ${received} for ${t.hbar} HBAR`);
    }
    recordSpend(t.hbar);
    const ok = result.status === "SUCCESS";
    const topicSeq = await decision(t, ok ? "trade" : "failed", { txId: result.txId, status: result.status, expectedOut: received });
    await finish(t.id, ok ? { status: "done", txId: result.txId, received, topicSeq } : { status: "failed", txId: result.txId, error: result.status, topicSeq });
    console.log(`${ok ? "bought" : "failed"} ${t.symbol} with ${t.hbar} HBAR · ${result.txId}`);
  } catch (e) {
    const error = (e as Error).message.slice(0, 300);
    const topicSeq = await decision(t, "failed", { detail: error }).catch(() => undefined);
    await finish(t.id, { status: "failed", error, topicSeq });
    console.error(`failed ${t.symbol}: ${error}`);
  }
};

async function sell(t: HederaTrade, pool: { fee: number; decimals: number }) {
  try {
    const held = await balanceOf(t.tokenId);
    const amountIn = (held * BigInt(Math.round((t.pct ?? 100) * 100))) / 10_000n;
    if (amountIn <= 0n) {
      const topicSeq = await decision(t, "blocked", { rule: "balance", detail: "nothing to sell" });
      await finish(t.id, { status: "blocked", error: `no ${t.symbol} to sell`, topicSeq });
      return console.log(`blocked sell ${t.symbol}: nothing held`);
    }
    const result = await sellForHbar(t.tokenId, pool.fee, amountIn);
    const received = `${(Number(result.expected) / 1e8).toPrecision(6)} HBAR`;
    if ("dryRun" in result) {
      const topicSeq = await decision(t, "simulated", { expectedOut: received });
      await finish(t.id, { status: "simulated", received, topicSeq });
      return console.log(`dry run sell ${t.symbol}: about ${received}`);
    }
    const ok = result.status === "SUCCESS";
    const topicSeq = await decision(t, ok ? "trade" : "failed", { txId: result.txId, status: result.status, expectedOut: received });
    await finish(t.id, ok ? { status: "done", txId: result.txId, received, topicSeq } : { status: "failed", txId: result.txId, error: result.status, topicSeq });
    console.log(`${ok ? "sold" : "failed"} ${t.pct}% ${t.symbol} for ${received} · ${result.txId}`);
  } catch (e) {
    const error = (e as Error).message.slice(0, 300);
    const topicSeq = await decision(t, "failed", { detail: error }).catch(() => undefined);
    await finish(t.id, { status: "failed", error, topicSeq });
    console.error(`failed sell ${t.symbol}: ${error}`);
  }
}

const sendStarter = async (s: Starter) => {
  if (!(await call<{ claimed: boolean }>(`/starters/${s.user}/claim`, { method: "POST" })).claimed) return;
  try {
    if (config.dryRun) throw new Error("dry run, nothing sent");
    const tx = await new TransferTransaction()
      .addHbarTransfer(operatorId(), new Hbar(-s.hbar))
      .addHbarTransfer(AccountId.fromEvmAddress(0, 0, s.address), new Hbar(s.hbar))
      .execute(hedera());
    const receipt = await tx.getReceipt(hedera());
    const ok = receipt.status.toString() === "SUCCESS";
    await call(`/starters/${s.user}`, { method: "POST", body: JSON.stringify(ok ? { status: "sent", txId: tx.transactionId.toString() } : { status: "failed", error: receipt.status.toString() }) });
    console.log(`${ok ? "sent" : "failed"} ${s.hbar} starter HBAR to ${s.address}`);
  } catch (e) {
    await call(`/starters/${s.user}`, { method: "POST", body: JSON.stringify({ status: "failed", error: (e as Error).message }) });
    console.error(`starter for ${s.address}: ${(e as Error).message}`);
  }
};

console.log(`hedera runner on ${config.network} for ${config.operatorId()}${config.dryRun ? " (dry run)" : ""}, reading ${site}`);
while (true) {
  try {
    for (const s of (await call<{ starters: Starter[] }>("/starters")).starters) await sendStarter(s);
    for (const t of (await call<{ trades: HederaTrade[] }>("/hedera")).trades) await run(t);
  } catch (e) {
    console.error((e as Error).message);
  }
  await Bun.sleep(3000);
}
