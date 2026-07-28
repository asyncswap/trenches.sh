#!/usr/bin/env bun
/**
 * Refresh the legal documents from the app's own docs.
 *
 * The site used to import `../../rust-bot/docs/*.md` directly, which works
 * locally and fails on CI: this repo is deployed on its own, so anything above
 * its root simply does not exist on the build machine.
 *
 * The copies in `src/docs/` are the build input. Run this after editing the
 * app's docs to bring them across; it is a no-op when the app is not checked
 * out beside the site.
 */
const FROM = "../rust-bot/docs";
const SLUGS = ["terms", "privacy", "license"];

for (const slug of SLUGS) {
  const src = Bun.file(`${FROM}/${slug}.md`);
  if (!(await src.exists())) {
    console.log(`  skip ${slug}.md — ${FROM} not present`);
    continue;
  }
  await Bun.write(`src/docs/${slug}.md`, await src.text());
  console.log(`  src/docs/${slug}.md`);
}
