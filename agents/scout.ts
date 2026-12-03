import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { config } from "./config";
import type { MarketToken } from "./market";
import type { Post } from "./signals";

const Signal = z.object({
  relevant: z.boolean(),
  headline: z.string(),
  calls: z.array(
    z.object({
      tokenId: z.string(),
      side: z.enum(["buy", "sell"]),
      conviction: z.number().int().min(0).max(100),
      sizeHbar: z.number(),
      reason: z.string(),
    }),
  ),
});

export type Signal = z.infer<typeof Signal>;

const client = new Anthropic();

const system = `You are Scout, the signal agent on trenches.sh. You read one social post and decide whether it moves any token in the trader's universe on Hedera's SaucerSwap.

Return relevant=false and no calls when the post is noise, old news, a joke, or does not touch a token in the universe. Only call tokens whose tokenId is in the universe list. Conviction is 0-100; reserve 80+ for direct, verifiable news from the source itself (listings, launches, partnerships, exploits, unlocks). sizeHbar is your suggested position size in HBAR given the pool's HBAR depth; never more than 2% of that depth. headline is one short line a trader can read at a glance. reason says what in the post drives the call.`;

export const score = async (post: Post, universe: MarketToken[]): Promise<Signal | null> => {
  const tokens = universe
    .map(t => `${t.id}\t${t.symbol}\t${t.name}\tdepth ${Math.round(t.hbarDepth)} HBAR\t$${t.priceUsd}`)
    .join("\n");
  const response = await client.beta.messages.parse({
    model: config.model,
    max_tokens: 4096,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    output_config: { effort: "low", format: betaZodOutputFormat(Signal) },
    messages: [
      {
        role: "user",
        content: `Universe (tokenId, symbol, name, pool depth, price):\n${tokens}\n\nPost by @${post.author} at ${post.createdAt}:\n${post.text}`,
      },
    ],
  });
  if (response.stop_reason === "refusal") return null;
  return response.parsed_output ?? null;
};
