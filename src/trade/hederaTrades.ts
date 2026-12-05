import { parseEther, parseUnits } from "viem";
import type { HederaTrade } from "../../worker/hedera";
import type { Entry } from "./board";
import type { LedgerTrade } from "./fills";
import type { Trade } from "./market";

const HASHSCAN = "https://hashscan.io/testnet/transaction";

export const progress = (t: HederaTrade) => {
  if (!t.answer) return "waiting for your answer";
  if (!t.status) return "approved, waiting for the agent account to trade";
  if (t.status === "running") return "approved, trading now";
  if (t.status === "done") return t.side === "buy" ? `bought${t.received ? ` ${t.received}` : ""}` : `sold${t.received ? ` for ${t.received}` : ""}`;
  if (t.status === "simulated") return "checked but not sent";
  return t.error ?? "did not go through";
};

export const hederaEntry = (t: HederaTrade): Entry => ({
  kind: "decision",
  seq: 0,
  ms: t.at,
  action: t.side,
  symbol: t.side === "buy" ? `${t.symbol} with ${t.hbar} HBAR` : `${t.pct}% of ${t.symbol}`,
  agent: t.app,
  reason: t.reason,
  ...(t.answer === "rejected" ? { blocked: "you said no" } : t.status === "blocked" ? { blocked: t.error ?? "a limit" } : { detail: progress(t) }),
  ...(t.txId ? { link: { href: `${HASHSCAN}/${t.txId}`, text: "hashscan" } } : t.answer ? {} : { link: { href: `/trade?hedera=${t.id}`, text: "review" } }),
});

export const withHedera = (log: Entry[], trades: HederaTrade[]) => [...log, ...trades.map(hederaEntry)].sort((a, b) => a.ms - b.ms);

const amount = (text: string | null) => text?.match(/\d+(\.\d+)?/)?.[0] ?? "0";

const units = (text: string | null, decimals: number) => {
  const [whole, frac = ""] = amount(text).split(".");
  return parseUnits(`${whole}.${frac.slice(0, decimals) || "0"}`, decimals);
};

const tradedAt = (t: HederaTrade) => Number(t.txId?.split("@")[1]) * 1000 || t.at;

export const agentFills = (trades: HederaTrade[], token: string, decimals: number, hbarUsd: number): LedgerTrade[] =>
  trades
    .filter(t => t.status === "done" && t.tokenId === token)
    .map(t => ({
      account: "agent",
      side: t.side,
      token,
      symbol: t.symbol,
      decimals,
      tokens: String(t.side === "buy" ? units(t.received, decimals) : 0n),
      eth: String(parseEther(t.side === "buy" ? String(t.hbar) : amount(t.received))),
      gas: "0",
      ethUsd: hbarUsd,
      ts: tradedAt(t),
      hash: t.txId ?? t.id,
    }));

export const walletFills = (trades: Trade[], token: string, symbol: string, decimals: number): LedgerTrade[] =>
  trades.map(t => ({
    account: t.from.toLowerCase(),
    side: t.kind,
    token,
    symbol,
    decimals,
    tokens: String(parseUnits(t.baseAmount.toFixed(decimals), decimals)),
    eth: String(parseEther(t.usd.toFixed(18))),
    gas: "0",
    ethUsd: 1,
    ts: Date.parse(t.at),
    hash: t.hash,
  }));
