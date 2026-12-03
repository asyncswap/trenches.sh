import type { Db } from "./store";

export const STARTER_HBAR = 10;
export const STARTERS_PER_DAY = 100;
const EVM = /^0x[0-9a-f]{40}$/;
const DAY = 86_400_000;

export type Starter = { user: string; address: string; hbar: number; at: number; status: string | null; txId: string | null; error: string | null };

const COLUMNS = "user_id AS user, address, hbar, at, status, tx_id AS txId, error";

export const starterOf = (db: Db, user: string) => db.prepare(`SELECT ${COLUMNS} FROM hedera_starters WHERE user_id = ?1`).bind(user).first<Starter>();

export const askStarter = async (db: Db, user: string, given: string | undefined, now = Date.now()) => {
  const held = await starterOf(db, user);
  if (held?.status === "failed") {
    await db.prepare("UPDATE hedera_starters SET status = NULL, error = NULL, at = ?2 WHERE user_id = ?1").bind(user, now).run();
    return (await starterOf(db, user))!;
  }
  if (held) return held;
  const row = await db.prepare("SELECT wallet FROM users WHERE id = ?1").bind(user).first<{ wallet: string | null }>();
  const address = (row?.wallet ?? given ?? "").toLowerCase();
  if (!EVM.test(address)) throw new Error("log in with a wallet first");
  const today = await db.prepare("SELECT COUNT(*) AS n FROM hedera_starters WHERE at > ?1").bind(now - DAY).first<{ n: number }>();
  if ((today?.n ?? 0) >= STARTERS_PER_DAY) throw new Error("starter HBAR is used up for today, try again tomorrow or use the faucet");
  const taken = await db.prepare("SELECT 1 AS x FROM hedera_starters WHERE address = ?1").bind(address).first();
  if (taken) throw new Error("this wallet already got starter HBAR");
  await db.prepare("INSERT INTO hedera_starters (user_id, address, hbar, at) VALUES (?1, ?2, ?3, ?4)").bind(user, address, STARTER_HBAR, now).run();
  return (await starterOf(db, user))!;
};

export const pendingStarters = async (db: Db) => (await db.prepare(`SELECT ${COLUMNS} FROM hedera_starters WHERE status IS NULL ORDER BY at LIMIT 20`).all<Starter>()).results;

export const claimStarter = async (db: Db, user: string) =>
  !!(await db.prepare("UPDATE hedera_starters SET status = 'sending' WHERE user_id = ?1 AND status IS NULL RETURNING user_id").bind(user).first());

export const finishStarter = (db: Db, user: string, r: { status: "sent" | "failed"; txId?: string; error?: string }, now = Date.now()) =>
  db.prepare("UPDATE hedera_starters SET status = ?2, tx_id = ?3, error = ?4, sent_at = ?5 WHERE user_id = ?1").bind(user, r.status, r.txId ?? null, r.error?.slice(0, 300) ?? null, now).run();
