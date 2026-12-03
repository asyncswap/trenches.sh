import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { handleRunner } from "./hedera";
import { askStarter, starterOf } from "./hedera-starter";
import { localDb } from "./sqlite";

const A = "0x8e648a0b63709dd598455692bb907269ae532190";
const B = "0x1111111111111111111111111111111111111111";

const setup = async () => {
  const db = localDb(join(mkdtempSync(join(tmpdir(), "starter-")), "t.sqlite"));
  await db.prepare("INSERT INTO users (id, wallet, created_at, seen_at) VALUES ('alice', ?1, 1, 1)").bind(A).run();
  await db.prepare("INSERT INTO users (id, created_at, seen_at) VALUES ('bob', 1, 1)").run();
  return db;
};

const runner = (db: Awaited<ReturnType<typeof setup>>, method: string, path: string, body?: unknown) =>
  handleRunner(new Request(`http://x/api/runner${path}`, { method, headers: { authorization: "Bearer secret" }, body: body ? JSON.stringify(body) : undefined }), { DB: db, RUNNER_TOKEN: "secret" }, path);

test("each user gets starter HBAR once, to their own saved wallet", async () => {
  const db = await setup();
  const first = await askStarter(db, "alice", B, 10);
  expect(first).toMatchObject({ address: A, hbar: 10, status: null });
  expect(await askStarter(db, "alice", B, 11)).toMatchObject({ at: 10 });
  await expect(askStarter(db, "bob", A, 12)).rejects.toThrow("already got starter HBAR");
  expect(await askStarter(db, "bob", B, 13)).toMatchObject({ address: B });
});

test("the runner claims a starter once and a failed one can be asked again", async () => {
  const db = await setup();
  await askStarter(db, "alice", undefined, 10);
  const listed = ((await (await runner(db, "GET", "/starters")).json()) as { starters: { user: string }[] }).starters;
  expect(listed.map(s => s.user)).toEqual(["alice"]);
  expect(((await (await runner(db, "POST", "/starters/alice/claim")).json()) as { claimed: boolean }).claimed).toBe(true);
  expect(((await (await runner(db, "POST", "/starters/alice/claim")).json()) as { claimed: boolean }).claimed).toBe(false);
  await runner(db, "POST", "/starters/alice", { status: "failed", error: "INSUFFICIENT_PAYER_BALANCE" });
  expect((await starterOf(db, "alice"))?.status).toBe("failed");
  expect((await askStarter(db, "alice", undefined, 20)).status).toBeNull();
});

test("a missing wallet gets no starter HBAR", async () => {
  const db = await setup();
  await expect(askStarter(db, "bob", "not-an-address")).rejects.toThrow("log in with a wallet first");
});
