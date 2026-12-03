import { expect, test } from "bun:test";
import { SHORTCUTS, shortcutsPage } from "./keys";

test("the shortcuts page lists every key once per section", () => {
  const page = shortcutsPage();
  expect(page).toStartWith("# SHORTCUTS\n\n## Trade\n\n```\nb       buy\ns       sell part\n");
  for (const s of SHORTCUTS) expect(new Set(s.keys.map(k => k.key)).size).toBe(s.keys.length);
  expect(page.match(/```/g)).toHaveLength(SHORTCUTS.length * 2);
});
