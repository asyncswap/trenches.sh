import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { guardClaude, rulesFor } from "./guard";

test("setup blocks Claude Code from the key folder and keeps the user's own settings", () => {
  const settings = join(mkdtempSync(join(tmpdir(), "guard-")), "settings.json");
  writeFileSync(settings, JSON.stringify({ theme: "dark", permissions: { allow: ["Bash(ls)"], deny: ["Read(.env)"] } }));
  const folder = join(homedir(), ".trenches", "agents");
  expect(guardClaude(folder, settings)).toBe(true);
  const saved = JSON.parse(readFileSync(settings, "utf8"));
  expect(saved).toMatchObject({ theme: "dark", permissions: { allow: ["Bash(ls)"] } });
  expect(saved.permissions.deny).toEqual(["Read(.env)", "Read(~/.trenches/agents/**)", "Edit(~/.trenches/agents/**)", "Bash(*.trenches/agents*)"]);
  expect(guardClaude(folder, settings)).toBe(false);
});

test("a folder outside home gets an absolute rule", () => {
  expect(rulesFor("/opt/keys/agents")[0]).toBe("Read(//opt/keys/agents/**)");
});
