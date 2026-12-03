import { config } from "./config";
import { publish } from "./hedera";
import { loadUniverse, type MarketToken } from "./market";
import { checkTrade, recordSpend } from "./policy";
import { buyWithHbar } from "./saucerswap";
import { score } from "./scout";
import { nextPosts, type Post } from "./signals";

const now = () => new Date().toISOString();

const log = async (topic: "signals" | "decisions", entry: Parameters<typeof publish>[1]) => {
  const seq = await publish(topic === "signals" ? config.signalsTopic() : config.decisionsTopic(), entry);
  console.log(`[${entry.agent}] ${entry.kind} #${seq}`, entry.headline ?? entry.detail ?? "");
  return seq;
};

const handle = async (post: Post, universe: MarketToken[]) => {
  const signal = await score(post, universe);
  if (!signal || !signal.relevant) return;
  const signalSeq = await log("signals", {
    agent: "scout",
    kind: "signal",
    at: now(),
    headline: signal.headline,
    source: post.url,
    author: post.author,
    calls: signal.calls,
  });

  const allowlist = new Set(universe.map(t => t.id));
  for (const call of signal.calls) {
    const token = universe.find(t => t.id === call.tokenId);
    const base = { agent: "trader" as const, at: now(), signal: signalSeq, tokenId: call.tokenId, symbol: token?.symbol, side: call.side, conviction: call.conviction, reason: call.reason };

    if (call.conviction < config.minConviction) {
      await log("decisions", { ...base, kind: "pass", detail: `conviction ${call.conviction} is under ${config.minConviction}` });
      continue;
    }
    if (call.side === "sell") {
      await log("decisions", { ...base, kind: "pass", detail: "no position to sell" });
      continue;
    }

    const hbar = Math.min(call.sizeHbar, config.maxTradeHbar);
    const verdict = checkTrade({ tokenId: call.tokenId, hbar, allowlist });
    if (!verdict.allow) {
      await log("decisions", { ...base, agent: "policy", kind: "blocked", rule: verdict.rule, detail: verdict.detail, hbar });
      continue;
    }
    if (verdict.needsApproval) {
      await log("decisions", { ...base, kind: "awaiting-approval", hbar, detail: `${hbar} HBAR needs a signature` });
      continue;
    }

    try {
      const result = await buyWithHbar(call.tokenId, token!.fee, hbar);
      recordSpend(hbar);
      await log("decisions", {
        ...base,
        kind: "dryRun" in result ? "simulated" : "trade",
        hbar,
        expectedOut: (Number(result.expected) / 10 ** token!.decimals).toString(),
        txId: "txId" in result ? result.txId : undefined,
        status: "status" in result ? result.status : undefined,
        detail: `buy ${token!.symbol} with ${hbar} HBAR`,
      });
    } catch (error) {
      await log("decisions", { ...base, kind: "failed", hbar, detail: (error as Error).message.slice(0, 300) });
    }
  }
};

let universe = await loadUniverse();
console.log(`trader universe: ${universe.map(t => t.symbol).join(", ")}${config.dryRun ? " (dry run)" : ""}`);

while (true) {
  try {
    universe = await loadUniverse();
    for (const post of await nextPosts()) await handle(post, universe);
  } catch (error) {
    console.error((error as Error).message);
  }
  await Bun.sleep(config.pollSeconds * 1000);
}
