import { candleSeconds, type CandleSize } from "./candles";

export const CLIENTS = ["Claude Code", "Codex", "Claude", "ChatGPT"] as const;
export type ClientName = (typeof CLIENTS)[number];

export type Loop = { slug: string; name: string; kind: "Trades" | "Only sells" | "Only looks"; minutes: number; about: string; prompt: string };

const HOUR = 60;
const DAY = 24 * HOUR;

const START = "Use the trenches MCP on Base. Call check_in first and say in one line what you are about to do.";
const LIMITS = "These steps replace the strategy in my settings. Keep my most per buy, take profit and stop loss. If a trade of mine still waits for my answer, do not propose another one.";
const OWN = "If check_in says you have your own wallet, trade from it with trade on trenches-wallet instead of propose_trade, and do not wait for me. Coins in my wallet still need propose_trade.";
const SELL_FIRST = "Look at the coins I hold first. If one reached my take profit or stop loss, propose selling all of it and stop there.";
const ONE = "Propose at most one trade with propose_trade, show me the link, and say why and why that size. If nothing fits, call report_skip for the closest coin with what was missing, and wait for the next look.";

const trader = (strategy: string, candle: CandleSize, steps: string[]) => {
  const seconds = candleSeconds(candle);
  const size = seconds < 60 ? `timeframe second, aggregate ${seconds}` : `timeframe minute, aggregate ${seconds / 60}`;
  return [
    START,
    LIMITS,
    OWN,
    SELL_FIRST,
    `For each coin I hold that you bought in this loop, call pool_candles with ${size}. If ${strategy} is out, propose selling all of it and stop there.`,
    ...steps.map(s => s.replace("CANDLES", `pool_candles with ${size} and strategy ${strategy}`)),
    ONE,
    `Put strategy ${strategy} and candle ${candle} on the proposal.`,
  ].join("\n");
};

export const LOOPS: Loop[] = [
  {
    slug: "trend",
    name: "Trend follower",
    kind: "Trades",
    minutes: 15,
    about: "Buys a coin that just started to climb and holds it until the climb ends. Slow and calm.",
    prompt: trader("EMA 50/100", "15m", [
      "Then call discover with list top. Keep coins with more than $250,000 of liquidity and read the best 8 with CANDLES.",
      "Buy only when EMA 50/100 is in, went in at most 10 candles ago, and its test made more than buy and hold.",
      "Skip a coin that is already up more than 20% in 24 hours.",
    ]),
  },
  {
    slug: "dip",
    name: "Dip buyer",
    kind: "Trades",
    minutes: 5,
    about: "Buys a sharp drop in a coin people still trade, and sells the bounce.",
    prompt: trader("Bollinger 20", "5m", [
      "Then call discover with list trending. Keep coins with more than $100,000 of liquidity and read the best 8 with CANDLES.",
      "Buy only when Bollinger 20 is in, went in at most 3 candles ago, and RSI 14 is under 35.",
      "Call pool_trades on that coin. Skip it when one wallet made most of the selling, or when it is down more than 30% in 24 hours. That is a crash, not a dip.",
    ]),
  },
  {
    slug: "crt",
    name: "CRT hunter",
    kind: "Trades",
    minutes: 15,
    about: "Waits for a failed drop and the gap up after it, then aims for the last high. Most looks end with no trade.",
    prompt: trader("CRT", "15m", [
      "Then call discover with list top. Keep coins with more than $250,000 of liquidity and read the best 10 with CANDLES.",
      "Buy only when CRT is in and went in at most 2 candles ago.",
      "Find the candle that dipped below the low before it and closed back above it. The high before that dip is the target and the low of the dip is the stop. Skip the trade when the target is less than 3% above the price, or closer than the stop.",
      "Give me the target and the stop in your reason.",
    ]),
  },
  {
    slug: "agree",
    name: "Three say yes",
    kind: "Trades",
    minutes: 15,
    about: "Reads all five strategies and only buys when at least three agree.",
    prompt: [
      START,
      LIMITS,
      OWN,
      SELL_FIRST,
      "For each coin I hold, call pool_candles with timeframe minute, aggregate 15. If four or more of the five strategies are out, propose selling all of it and stop there.",
      "Then call discover with list top. Keep coins with more than $250,000 of liquidity and read the best 8 the same way.",
      "Buy only when at least three of the five strategies are in. With three, use a third of my most per buy. With four or five, use up to all of it.",
      "Name the strategies that agree and the ones that do not in your reason.",
      ONE,
      "Put strategy AI picks and candle 15m on the proposal.",
    ].join("\n"),
  },
  {
    slug: "momentum",
    name: "Early crowd",
    kind: "Trades",
    minutes: 5,
    about: "Looks for coins where many new buyers arrive at once. Fast and risky, so it trades small.",
    prompt: [
      START,
      LIMITS,
      OWN,
      SELL_FIRST,
      "For each coin I hold, call get_pool. If it had more sellers than buyers in the last hour and its price fell in that hour, propose selling all of it and stop there.",
      "Then call discover with list trending. Keep coins older than 24 hours with more than $100,000 of liquidity.",
      "Buy only when the last 5 minutes had at least twice as many buyers as sellers, and more volume than a tenth of the last hour.",
      "Call pool_trades on that coin. Skip it when fewer than 10 different wallets bought, or when one wallet made most of the buying.",
      "Use at most a quarter of my most per buy.",
      ONE,
      "Put strategy AI picks and candle 5m on the proposal.",
    ].join("\n"),
  },
  {
    slug: "guard",
    name: "Guard my coins",
    kind: "Only sells",
    minutes: 5,
    about: "Never buys. Watches what you hold and asks to sell when it is time.",
    prompt: [
      START,
      "Never propose a buy in this loop, whatever my settings say. If a trade of mine still waits for my answer, do not propose another one.",
      OWN,
      "For each coin I hold, call get_pool, pool_trades and pool_candles with timeframe minute, aggregate 5.",
      "Propose selling all of a coin when one of these is true: it reached my take profit or stop loss, its liquidity is under $50,000, or four or more of the five strategies are out and it fell in the last hour.",
      "If more than one coin needs selling, start with the one with the least liquidity. Show me the propose_trade link and the reason.",
      "If I said no to selling a coin, wait an hour before you ask about it again.",
      "If all is fine, say so in one line with the gain or loss on each coin.",
    ].join("\n"),
  },
  {
    slug: "scout",
    name: "New coin scout",
    kind: "Only looks",
    minutes: 30,
    about: "Goes through the newest coins and tells you which ones are worth a look. Never trades.",
    prompt: [
      START,
      "Do not propose any trade in this loop.",
      "Call discover with list new and limit 40. Keep coins with more than $50,000 of liquidity that you have not told me about before.",
      "Call check_coin and pool_trades on the best 5. Drop a coin when check_coin says danger or cannot trade. Count the different wallets that bought and that sold, and look for one wallet behind most of the volume. A coin with no sells may be one you cannot sell.",
      "Give me at most 3 coins. For each one: its name and token address, age, liquidity, buyers and sellers, one good sign and one bad sign.",
      "For the coins you dropped, call report_skip with the reason. If none is worth it, say so in one line.",
    ].join("\n"),
  },
  {
    slug: "daily",
    name: "Daily report",
    kind: "Only looks",
    minutes: DAY,
    about: "One short summary a day of what you hold, what traded and what to think about.",
    prompt: [
      START,
      "Do not propose any trade in this loop.",
      "For each coin I hold, call get_pool and pool_candles with timeframe hour, aggregate 1. Give me one line each: what I paid, the price now, the change in 24 hours, and how many of the five strategies are in.",
      "Then list the trades you proposed since your last report and what I answered.",
      "End with the one coin that needs my attention most, and why. Keep it under 15 lines.",
    ].join("\n"),
  },
  {
    slug: "hedera",
    name: "Hedera practice",
    kind: "Trades",
    minutes: HOUR,
    about: "Trades on SaucerSwap with test money, so you can try a loop without risking anything.",
    prompt: [
      "Use the trenches MCP on Hedera testnet. Call check_in first and say in one line what you are about to do.",
      "Use only the Hedera tools. The coins are test coins, so do not propose anything on Base.",
      "Call hedera_trades. If a trade still waits for my answer, do not propose another one. If check_in says you have your own wallet, trade with trade_hedera on trenches-wallet instead, and do not wait for me.",
      "Call hedera_pools, then hedera_candles for the 5 deepest tokens. Skip USDC and any token with no signals.",
      "Sell first: if a token I bought here is out on the strategy we used to buy it, propose selling it with propose_hedera_trade.",
      "Otherwise buy a token with 5 HBAR when a strategy went in at most 3 candles ago. Name the strategy in your reason.",
      "Propose at most one trade and show me the link. If nothing fits, say why in one line.",
    ].join("\n"),
  },
];

export const everyText = (minutes: number) => (minutes === DAY ? "day" : minutes === HOUR ? "hour" : `${minutes} minutes`);

export const everyFor = (client: ClientName, minutes: number) => (client === "Claude" || client === "ChatGPT" ? Math.max(HOUR, minutes) : minutes);

export const loopMessage = (client: ClientName, minutes: number, prompt: string) => {
  const every = everyFor(client, minutes);
  if (client === "Claude Code") return `/loop ${every === DAY ? "1d" : every % HOUR ? `${every}m` : `${every / HOUR}h`} ${prompt}`;
  return `Schedule this${client === "Codex" ? " in this chat," : ""} every ${everyText(every)}: ${prompt}`;
};
