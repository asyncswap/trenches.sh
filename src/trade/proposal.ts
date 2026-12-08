import { isCandle, type CandleSize } from "./candles";
import { evmById } from "./chains";
import { CHOICES } from "./plan";

export type Proposal = { pool: string; side: "buy" | "sell"; amount: string; reason: string; strategy?: string; candle?: CandleSize; at: number; id?: string; chain?: number };

export const REASON_LIMIT = 400;
export const OLD_AFTER = 10 * 60_000;

const POOL = /^0x([0-9a-f]{40}|[0-9a-f]{64})$/;
const AMOUNT = /^[0-9]{1,9}(\.[0-9]{1,18})?$/;

export const validAmount = (side: Proposal["side"], amount: string) => AMOUNT.test(amount) && Number(amount) > 0 && (side === "buy" || (Number(amount) <= 100 && Number.isInteger(Number(amount))));

export const proposalLink = (origin: string, p: Proposal) => {
  const hash = new URLSearchParams({ side: p.side, amount: p.amount, why: p.reason, at: String(p.at) });
  if (p.strategy) hash.set("strategy", p.strategy);
  if (p.candle) hash.set("candle", p.candle);
  if (p.id) hash.set("id", p.id);
  return `${origin}/trade?pool=${p.pool}${p.chain && p.chain !== 8453 ? `&chain=${p.chain}` : ""}#${hash}`;
};

export const readProposal = (href: string): Proposal | undefined => {
  const url = new URL(href);
  const hash = new URLSearchParams(url.hash.slice(1));
  const pool = url.searchParams.get("pool")?.toLowerCase() ?? "";
  const side = hash.get("side");
  const amount = hash.get("amount") ?? "";
  const at = Number(hash.get("at"));
  if (!POOL.test(pool) || (side !== "buy" && side !== "sell") || !validAmount(side, amount) || !(at > 0)) return undefined;
  const strategy = hash.get("strategy") ?? undefined;
  const candle = hash.get("candle");
  const id = hash.get("id") ?? "";
  const chain = evmById(Number(url.searchParams.get("chain")))?.id;
  return {
    pool,
    side,
    amount,
    reason: (hash.get("why") ?? "").slice(0, REASON_LIMIT),
    strategy: strategy && CHOICES.includes(strategy) ? strategy : undefined,
    candle: isCandle(candle) ? candle : undefined,
    at,
    ...(/^[0-9a-f]{16}$/.test(id) ? { id } : {}),
    ...(chain && chain !== 8453 ? { chain } : {}),
  };
};
