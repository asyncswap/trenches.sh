import { expect, test } from "bun:test";
import type { HederaTrade } from "../../worker/hedera";
import { agentFills, hederaEntry, walletFills, withHedera } from "./hederaTrades";

const trade: HederaTrade = { id: "t1", agent: "a", app: "Claude Code", tokenId: "0.0.1", symbol: "SAUCE", fee: 3000, hbar: 5, reason: "deep pool", at: 10_000, answer: null, status: null, txId: null, received: null, error: null, topicSeq: null, side: "buy", pct: null };

test("a Hedera trade sits in the decisions from the moment it is suggested", () => {
  expect(hederaEntry(trade)).toMatchObject({ ms: 10_000, action: "buy", symbol: "SAUCE with 5 HBAR", agent: "Claude Code", detail: "waiting for your answer", link: { href: "/trade?hedera=t1", text: "review" } });
  expect(hederaEntry({ ...trade, answer: "approved" })).toMatchObject({ detail: "approved, waiting for the agent account to trade" });
  expect(hederaEntry({ ...trade, answer: "approved" }).link).toBeUndefined();
  expect(hederaEntry({ ...trade, answer: "rejected" })).toMatchObject({ blocked: "you said no" });
  expect(hederaEntry({ ...trade, answer: "approved", status: "done", received: "482", txId: "0.0.5@20.1" })).toMatchObject({ detail: "bought 482", link: { text: "hashscan" } });
  expect(withHedera([{ kind: "decision", seq: 0, ms: 20_000 }], [trade]).map(e => e.ms)).toEqual([10_000, 20_000]);
});

test("only trades that went through are marked, at the time they traded", () => {
  const done = { ...trade, answer: "approved", status: "done", received: "482.5", txId: "0.0.5@20.1" };
  const fills = agentFills([trade, done, { ...done, tokenId: "0.0.2" }, { ...done, side: "sell", received: "4.9 HBAR", txId: "0.0.5@30.5" }], "0.0.1", 6, 0.1);
  expect(fills.map(f => [f.side, f.ts, f.tokens, f.eth])).toEqual([["buy", 20_100, "482500000", "5000000000000000000"], ["sell", 30_500, "0", "4900000000000000000"]]);
});

test("a wallet's own Hedera swaps keep their side, size and time", () => {
  const at = "2026-12-04T11:00:00.000Z";
  expect(walletFills([{ hash: "h", kind: "sell", usd: 2, baseAmount: 1.5, priceUsd: 1.33, from: "0xAB", at }], "0.0.1", "SAUCE", 6)).toMatchObject([{ account: "0xab", side: "sell", tokens: "1500000", eth: "2000000000000000000", ethUsd: 1, ts: Date.parse(at) }]);
});

test("a received amount with the coin name still makes a fill", () => {
  const done = { ...trade, answer: "approved", status: "done", received: "1159.658045 SAUCE", txId: "0.0.5@20.1" } as HederaTrade;
  expect(agentFills([done], "0.0.1", 6, 0.1)[0]?.tokens).toBe("1159658045");
  expect(agentFills([{ ...done, received: "1.1234567 SAUCE" }], "0.0.1", 6, 0.1)[0]?.tokens).toBe("1123456");
});
