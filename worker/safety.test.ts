import { expect, test } from "bun:test";
import { judge, type Evidence } from "./safety";

const NOW = Date.parse("2026-12-04T00:00:00Z");
const holder = (percent: number, extra = {}) => ({ address: `0x${"aa".repeat(20)}`, percent: String(percent / 100), is_locked: 0, is_contract: 0, ...extra });
const trades = (buys: number, sells: number) => [...Array(buys)].map((_, i) => ({ kind: "buy" as const, from: `b${i}` })).concat([...Array(sells)].map((_, i) => ({ kind: "sell" as const, from: `s${i}` })) as never[]);
const good: Evidence = {
  tradable: true,
  goplus: { sell_tax: "0", buy_tax: "0", is_open_source: "1", holder_count: "900", holders: [holder(4), holder(3)], lp_holders: [holder(100, { is_locked: 1 })] },
  honeypot: { simulationSuccess: true, honeypotResult: { isHoneypot: false }, simulationResult: { buyTax: 0, sellTax: 0 } },
  pool: { createdAt: "2026-11-01T00:00:00Z", liquidity: 90_000 },
  trades: trades(30, 20),
  contract: { hidden: [], acceptsAnyCall: false },
};
const check = (change: Partial<Evidence>) => judge({ ...good, ...change }, NOW);

test("a coin passes only when everything could be checked", () => {
  expect(check({})).toMatchObject({ verdict: "no problem found", why: [], testSale: "worked", holders: 900, biggestHolderPercent: 4, tenBiggestHoldersPercent: 7, liquidityLockedPercent: 100, walletsThatSoldLately: 20 });
  expect(check({ goplus: undefined })).toMatchObject({ verdict: "not sure", couldNotCheck: ["who holds it", "if the liquidity is locked"] });
  expect(check({ honeypot: undefined, trades: trades(3, 1) }).couldNotCheck).toEqual(["if it can be sold"]);
  expect(check({ honeypot: undefined }).verdict).toBe("no problem found");
});

test("a coin Uniswap has no route for is skipped, and danger still comes first", () => {
  expect(check({ tradable: false })).toMatchObject({ verdict: "cannot trade", next: expect.stringContaining("Skip it") });
  expect(check({ tradable: false, trades: trades(25, 0) }).verdict).toBe("danger");
  expect(check({ tradable: undefined })).toMatchObject({ verdict: "not sure", couldNotCheck: ["if Uniswap can trade it"] });
});

test("holders come from the backup when GoPlus has none", () => {
  const pair = `0x${"bb".repeat(20)}`;
  const backup = { goplus: undefined, pools: [pair], owners: [holder(70, { address: pair }), holder(8)], lpOwners: [holder(100)] };
  expect(check(backup)).toMatchObject({ verdict: "no problem found", biggestHolderPercent: 8, liquidityLockedPercent: 0 });
  expect(check({ ...backup, pool: { createdAt: "2026-12-03T20:00:00Z", liquidity: 90_000 } }).verdict).toBe("careful");
  expect(check({ ...backup, goplus: { sell_tax: "0", holders: [], lp_holders: [] } }).biggestHolderPercent).toBe(8);
});

test("a coin that cannot be sold is danger", () => {
  expect(check({ honeypot: { ...good.honeypot, honeypotResult: { isHoneypot: true } } }).why).toEqual(["One scanner says some wallets could not sell it, but 20 sold lately"]);
  for (const bad of [
    { honeypot: { simulationSuccess: false } },
    { honeypot: { ...good.honeypot, honeypotResult: { isHoneypot: true } }, trades: trades(30, 5) },
    { honeypot: { ...good.honeypot, honeypotResult: { isHoneypot: true } }, pool: { createdAt: "2026-12-03T20:00:00Z", liquidity: 90_000 } },
    { goplus: { ...good.goplus, is_honeypot: "1" } },
    { honeypot: { ...good.honeypot, simulationResult: { sellTax: 35 } } },
    { goplus: { ...good.goplus, sell_tax: "1" } },
    { goplus: { ...good.goplus, cannot_sell_all: "1" } },
    { trades: trades(25, 0) },
    { owners: [holder(1e57)] },
  ]) {
    const { verdict, why, next } = check(bad);
    expect([verdict, why.length > 0]).toEqual(["danger", true]);
    expect(next).toContain("Do not buy");
  }
});

test("big holders, open liquidity and owner powers need care, and pools do not count as holders", () => {
  const pair = `0x${"bb".repeat(20)}`;
  expect(check({ goplus: { ...good.goplus, holders: [holder(60, { address: pair }), holder(20, { is_locked: 1 }), holder(5)], dex: [{ pair }] } })).toMatchObject({ verdict: "no problem found", biggestHolderPercent: 5 });
  expect(check({ goplus: { ...good.goplus, holders: [holder(22)] } }).why).toEqual(["One wallet or contract holds 22% of it"]);
  expect(check({ goplus: { ...good.goplus, transfer_pausable: "1" } }).why).toEqual(["Trading can be paused"]);
  const open = { ...good.goplus, lp_holders: [holder(100)] };
  expect(check({ goplus: open }).verdict).toBe("no problem found");
  expect(check({ goplus: open, pool: { createdAt: "2026-12-03T20:00:00Z", liquidity: 90_000 } })).toMatchObject({ verdict: "careful", poolAgeHours: 4 });
});

test("code that hides owner controls is danger", () => {
  expect(check({ contract: { hidden: ["0x29966646"], acceptsAnyCall: true } })).toMatchObject({ verdict: "danger", why: [expect.stringContaining("quietly accepts calls")] });
  expect(check({ contract: { hidden: ["0x29966646", "0x4ef98ff9"], acceptsAnyCall: false }, pool: { createdAt: "2026-12-03T20:00:00Z", liquidity: 90_000 } })).toMatchObject({ verdict: "danger", why: [expect.stringContaining("2 functions a normal coin does not have (0x29966646, 0x4ef98ff9)")] });
  expect(check({ contract: { hidden: ["0x40c10f19"], acceptsAnyCall: false } }).verdict).toBe("no problem found");
  expect(check({ contract: { hidden: ["0x40c10f19"], acceptsAnyCall: false }, pool: undefined })).toMatchObject({ verdict: "careful", why: [expect.stringContaining("its age is unknown")] });
  expect(check({ contract: undefined })).toMatchObject({ verdict: "not sure", couldNotCheck: ["what its code can do"] });
});
