import { expect, test } from "bun:test";
import { proposalLink, readProposal, type Proposal } from "./proposal";

const POOL = `0x${"ab".repeat(20)}`;
const buy: Proposal = { pool: POOL, side: "buy", amount: "0.001", reason: "trend up & volume #1 100%", strategy: "SMA 15/50", candle: "5s", at: 1_796_272_000_000 };

test("a proposal survives its link", () => {
  expect(readProposal(proposalLink("https://trenches.sh", buy))).toEqual(buy);
  const sell: Proposal = { ...buy, side: "sell", amount: "50", strategy: undefined, candle: undefined };
  expect(readProposal(proposalLink("http://localhost:3312", sell))).toEqual(sell);
});

test("bad links are ignored", () => {
  const link = (change: Partial<Proposal>) => readProposal(proposalLink("https://trenches.sh", { ...buy, ...change }));
  expect(link({ pool: "0x12" })).toBeUndefined();
  expect(link({ amount: "0" })).toBeUndefined();
  expect(link({ amount: "-1" })).toBeUndefined();
  expect(link({ amount: "1e9" })).toBeUndefined();
  expect(link({ side: "sell", amount: "101" })).toBeUndefined();
  expect(link({ side: "send" as never })).toBeUndefined();
  expect(link({ at: NaN })).toBeUndefined();
  expect(readProposal(`https://trenches.sh/trade?pool=${POOL}`)).toBeUndefined();
});

test("an unknown strategy or candle is dropped and a long reason is cut", () => {
  const p = readProposal(proposalLink("https://trenches.sh", { ...buy, strategy: "Moon", candle: "2s" as never, reason: "x".repeat(900) }))!;
  expect(p.strategy).toBeUndefined();
  expect(p.candle).toBeUndefined();
  expect(p.reason.length).toBe(400);
});
