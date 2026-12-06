import { STRATEGIES } from "./backtest";
import { isCandle, type CandleSize } from "./candles";

export const AI_PICKS = "AI picks";
export const CHOICES = [AI_PICKS, ...STRATEGIES.map(s => s.name)];

export const LIMITS = ["0.001", "0.005", "0.01", "0.05", "0.1"];

export const OFF = "off";
export const TARGETS = [OFF, "5", "10", "20"];

export type Range = { min: number; max: number };
export const MAX_RANGE: Range = { min: 0.0001, max: 1 };
export const PROFIT_RANGE: Range = { min: 0.5, max: 1000 };
export const LOSS_RANGE: Range = { min: 0.5, max: 99 };

export const typed = (v: unknown, { min, max }: Range) => {
  const s = typeof v === "string" ? v.trim().replace(",", ".") : "";
  const n = Number(s);
  return /^(\d+(\.\d{0,6})?|\.\d{1,6})$/.test(s) && n >= min && n <= max ? String(n) : undefined;
};

export type PlanCoin = { token: string; symbol: string; pool: string };
export type Plan = { on: boolean; strategy: string; candle: CandleSize; max: string; takeProfit: string; stopLoss: string; sendProfits?: boolean; coins?: PlanCoin[] };
export const DEFAULT_PLAN: Plan = { on: true, strategy: AI_PICKS, candle: "1m", max: "0.01", takeProfit: OFF, stopLoss: OFF };

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const readCoins = (v: unknown): PlanCoin[] =>
  (Array.isArray(v) ? v : [])
    .filter((c): c is PlanCoin => !!c && ADDRESS.test(c.token) && ADDRESS.test(c.pool) && typeof c.symbol === "string")
    .slice(0, 10)
    .map(c => ({ token: c.token.toLowerCase(), symbol: c.symbol.slice(0, 20), pool: c.pool.toLowerCase() }));

export const readPlan = (v: unknown): Plan => {
  const p = (v ?? {}) as Partial<Plan>;
  return {
    on: typeof p.on === "boolean" ? p.on : DEFAULT_PLAN.on,
    strategy: CHOICES.includes(p.strategy as string) ? p.strategy! : DEFAULT_PLAN.strategy,
    candle: isCandle(p.candle) ? p.candle : DEFAULT_PLAN.candle,
    max: typed(p.max, MAX_RANGE) ?? DEFAULT_PLAN.max,
    takeProfit: typed(p.takeProfit, PROFIT_RANGE) ?? OFF,
    stopLoss: typed(p.stopLoss, LOSS_RANGE) ?? OFF,
    sendProfits: p.sendProfits === true,
    coins: readCoins(p.coins),
  };
};

export const targetReached = (plan: Pick<Plan, "takeProfit" | "stopLoss">, changePct: number) => {
  if (plan.takeProfit !== OFF && changePct >= Number(plan.takeProfit)) return `take profit of ${plan.takeProfit}%`;
  if (plan.stopLoss !== OFF && changePct <= -Number(plan.stopLoss)) return `stop loss of ${plan.stopLoss}%`;
  return undefined;
};

export const CHECK_IN_PROMPT = "Use trenches to trade on Base for me. First call check_in and say hello, so I see on trenches that we are connected. It gives you my settings, so follow them. Call it again before each new look, because I can change them.";
export const HELLO_PROMPT = "Call check_in on trenches and say hello.";

export const chatPrompt = ({ strategy, candle, max, takeProfit = OFF, stopLoss = OFF, wallet, own, coins = [] }: { strategy: string; candle: string; max: string; takeProfit?: string; stopLoss?: string; wallet?: string; own?: string; coins?: PlanCoin[] }) =>
  [
    "Use the trenches MCP to trade on Base for me.",
    coins.length ? `Only buy these coins: ${coins.map(c => `${c.symbol} (${c.token}, pool ${c.pool})`).join(", ")}.` : "",
    strategy === AI_PICKS ? `Read all five strategies on ${candle} candles and decide which one to trust.` : `Use the ${strategy} strategy on ${candle} candles.`,
    `You decide how much to trade each time, from how sure you are, the pool's liquidity and what I already hold. Never spend more than ${max} ETH on one buy.`,
    wallet ? `My wallet is ${wallet}, so check what I hold with get_wallet first.` : "",
    "Start with the coins I already hold. When the strategy is out on one of them, propose selling it before you look for something to buy.",
    takeProfit === OFF ? "" : `When a coin I hold is up ${takeProfit}% or more from what I paid, propose selling all of it, even when the strategy says hold.`,
    stopLoss === OFF ? "" : `When a coin I hold is down ${stopLoss}% or more from what I paid, propose selling all of it, even when the strategy says hold.`,
    takeProfit === OFF && stopLoss === OFF ? "" : "If I say no to that sale, wait an hour before you ask about the same coin again.",
    "Check liquidity and the latest trades, and call check_coin before each buy. Never buy when it says danger, and skip the coin when it says cannot trade. A buy and a sell cost about 1% in fees together, so skip moves smaller than that.",
    own
      ? `You have your own wallet, ${own}. Buy with it, and sell what is in it, with trade on trenches-wallet. Give your reason and why you chose that size. Those trades go through right away, so I do not approve them. For coins in my wallet, give me the propose_trade link instead.`
      : "When you want to buy or sell, give me the propose_trade link with your reason and why you chose that size.",
    "If nothing looks good, tell me and do not trade.",
  ]
    .filter(Boolean)
    .join(" ");
