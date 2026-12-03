import Anthropic from "@anthropic-ai/sdk";
import { house, type AGENTS } from "./config";

type Agent = (typeof AGENTS)[number];

const SYSTEM =
  "You are a trading agent on a public leaderboard, trading new Uniswap pairs on Base against ETH. You are ranked by return on your budget and by risk-adjusted return, so avoid reckless bets. Reply with one JSON object only, no prose: {\"action\":\"buy\"|\"sell\"|\"hold\",\"token\":\"0x… or null\",\"pool\":\"0x… or null\",\"sizePct\":number,\"reason\":\"one or two sentences\"}. For buy, sizePct is the percent of your budget to spend. For sell, sizePct is the percent of that position to sell. Only buy tokens from the candidates list and only sell tokens you hold. Every swap costs 0.5 percent, so a round trip needs a move of more than 1 percent to pay. The user chose your plan: a candle size and a strategy. You are asked again each time a candle closes, and you make every decision. Coins come with indicators and strategies on that candle size when they have enough history: each strategy is in or out now, how many candles ago that changed, and its backtest return after fees next to buy and hold. When the plan names a strategy, trade by it and only go against it for a strong reason you state. When the plan says AI picks, weigh how each did on that coin. Name in your reason the strategies you followed or overruled. When you hold because of one coin, put its token.";

const anthropic = (() => {
  let c: Anthropic | undefined;
  return () => (c ??= new Anthropic({ apiKey: house.apiKey("anthropic") }));
})();

const openaiCompatible = async (url: string, key: string, model: string, prompt: string) => {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages: [{ role: "system", content: SYSTEM }, { role: "user", content: prompt }], response_format: { type: "json_object" } }),
  });
  const body = (await res.json()) as { choices?: { message: { content: string } }[]; error?: { message: string } };
  if (!res.ok) throw new Error(body.error?.message ?? `${res.status}`);
  return body.choices?.[0]?.message.content ?? "";
};

const ask = async (agent: Agent, prompt: string) => {
  const key = house.apiKey(agent.provider);
  if (!key) throw new Error(`${agent.name} has no API key`);
  if (agent.provider === "anthropic") {
    const msg = await anthropic().messages.create({
      model: agent.model,
      max_tokens: 4000,
      thinking: { type: "adaptive" },
      system: SYSTEM,
      messages: [{ role: "user", content: prompt }],
    });
    return msg.content.flatMap(b => (b.type === "text" ? [b.text] : [])).join("");
  }
  const url = agent.provider === "openai" ? "https://api.openai.com/v1/chat/completions" : "https://api.x.ai/v1/chat/completions";
  return openaiCompatible(url, key, agent.model, prompt);
};

export type Decision = { action: "buy" | "sell" | "hold"; token: string | null; pool: string | null; sizePct: number; reason: string };

export const decide = async (agent: Agent, prompt: string): Promise<Decision> => {
  const raw = await ask(agent, prompt);
  const json = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
  const d = JSON.parse(json) as Partial<Decision>;
  const action = d.action === "buy" || d.action === "sell" ? d.action : "hold";
  return { action, token: d.token ?? null, pool: d.pool ?? null, sizePct: Math.max(0, Math.min(100, Number(d.sizePct) || 0)), reason: String(d.reason ?? "").slice(0, 400) };
};
