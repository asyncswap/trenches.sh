import { config } from "./config";

export type Verdict =
  | { allow: true; needsApproval: boolean }
  | { allow: false; rule: string; detail: string };

const spentToday = new Map<string, number>();

const today = () => new Date().toISOString().slice(0, 10);

export const checkTrade = (input: { tokenId: string; hbar: number; allowlist: Set<string> }): Verdict => {
  if (!input.allowlist.has(input.tokenId)) {
    return { allow: false, rule: "allowlist", detail: `${input.tokenId} has no pool the trader may use` };
  }
  if (!(input.hbar > 0)) {
    return { allow: false, rule: "size", detail: "size must be positive" };
  }
  if (input.hbar > config.maxTradeHbar) {
    return { allow: false, rule: "max-trade", detail: `${input.hbar} HBAR is over the ${config.maxTradeHbar} HBAR per-trade cap` };
  }
  const spent = spentToday.get(today()) ?? 0;
  if (spent + input.hbar > config.dailyCapHbar) {
    return { allow: false, rule: "daily-cap", detail: `${spent + input.hbar} HBAR would pass the ${config.dailyCapHbar} HBAR daily cap` };
  }
  return { allow: true, needsApproval: input.hbar > config.approvalAboveHbar };
};

export const recordSpend = (hbar: number) => {
  spentToday.set(today(), (spentToday.get(today()) ?? 0) + hbar);
};
