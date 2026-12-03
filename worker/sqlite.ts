import { Database } from "bun:sqlite";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Db, Stmt } from "./store";

type Local = Stmt & { go: () => unknown };

export const localDb = (file: string, migrations = join(import.meta.dir, "../migrations")): Db => {
  mkdirSync(dirname(file), { recursive: true });
  const db = new Database(file, { create: true });
  db.run("CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY)");
  const done = new Set(db.query("SELECT name FROM _migrations").all().map(r => (r as { name: string }).name));
  for (const name of readdirSync(migrations).filter(f => f.endsWith(".sql")).sort()) {
    if (done.has(name)) continue;
    db.transaction(() => {
      db.run(readFileSync(join(migrations, name), "utf8"));
      db.run("INSERT INTO _migrations (name) VALUES (?1)", [name]);
    })();
  }
  const stmt = (sql: string, values: unknown[] = []): Local => ({
    bind: (...v) => stmt(sql, v),
    all: async <T,>() => ({ results: db.query(sql).all(...(values as never[])) as T[] }),
    first: async <T,>() => (db.query(sql).get(...(values as never[])) as T) ?? null,
    run: async () => db.query(sql).run(...(values as never[])),
    go: () => db.query(sql).run(...(values as never[])),
  });
  return { prepare: sql => stmt(sql), batch: async list => db.transaction(() => list.map(s => (s as Local).go()))() };
};
