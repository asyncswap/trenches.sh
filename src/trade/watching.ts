const READ = /^read (.+?)(?: trades| on \d+[smhd] candles)?$/;
const RECENT = 10 * 60_000;

export const lookingAt = (log: { at: number; app: string; text: string }[], app: string, now = Date.now()) => {
  const coins = log
    .filter(l => l.app === app && now - l.at < RECENT)
    .reverse()
    .flatMap(l => READ.exec(l.text)?.[1] ?? []);
  return [...new Set(coins)].filter(c => c !== "a pool");
};
