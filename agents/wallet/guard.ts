import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

const asRule = (path: string) => (path.startsWith(`${homedir()}/`) ? `~${path.slice(homedir().length)}` : `/${path}`);

export const rulesFor = (folder: string) => {
  const at = asRule(folder);
  return [`Read(${at}/**)`, `Edit(${at}/**)`, `Bash(*${folder.split("/").slice(-2).join("/")}*)`];
};

export const guardClaude = (folder: string, settings = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "settings.json")) => {
  const now = existsSync(settings) ? (JSON.parse(readFileSync(settings, "utf8")) as { permissions?: { deny?: string[] } }) : {};
  const deny = now.permissions?.deny ?? [];
  const missing = rulesFor(folder).filter(r => !deny.includes(r));
  if (!missing.length) return false;
  mkdirSync(dirname(settings), { recursive: true });
  const draft = `${settings}.${process.pid}`;
  writeFileSync(draft, `${JSON.stringify({ ...now, permissions: { ...now.permissions, deny: [...deny, ...missing] } }, null, 2)}\n`);
  if (existsSync(settings)) chmodSync(draft, statSync(settings).mode & 0o777);
  renameSync(draft, settings);
  return true;
};
