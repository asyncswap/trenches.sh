import type { Entry } from "./board";
import type { Connected } from "./connections";

const READ = /^read (.+?)(?: trades| on \d+[smhd] candles)?$/;
const RECENT = 10 * 60_000;

export const lookingAt = (log: { at: number; app: string; text: string }[], app: string, now = Date.now()) => {
  const coins = log
    .filter(l => l.app === app && now - l.at < RECENT)
    .reverse()
    .flatMap(l => READ.exec(l.text)?.[1] ?? []);
  return [...new Set(coins)].filter(c => c !== "a pool");
};

export const withSaid = (log: Entry[], agents: Pick<Connected, "app" | "hello" | "helloAt">[]): Entry[] => {
  const said = agents.flatMap((a): Entry[] =>
    a.hello && a.helloAt && !log.some(e => e.kind === "decision" && (e.ms === a.helloAt || e.reason === a.hello)) ? [{ kind: "decision", action: "says", reason: a.hello, agent: a.app, seq: 0, ms: a.helloAt }] : [],
  );
  return [...log, ...said].sort((a, b) => a.ms - b.ms);
};
