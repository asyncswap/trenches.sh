#!/usr/bin/env bun
/**
 * Static hosting has no router, so the three legal URLs need real files.
 *
 * Each is a copy of the built legal document at `<slug>/index.html`; the page
 * itself reads `location.pathname` to decide which document to show. Asset
 * references are rewritten from relative to absolute — a copy living one
 * directory down would otherwise look for its bundle in that directory.
 */
const abs = async (file: string) => (await Bun.file(file).text()).replaceAll('="./', '="/');

const legal = await abs("dist/legal.html");
for (const slug of ["terms", "privacy", "license"]) {
  await Bun.write(`dist/${slug}/index.html`, legal);
  console.log(`  dist/${slug}/index.html`);
}

// Same headers the site would want anywhere: no third-party requests are made,
// so the policy can stay tight.
await Bun.write(
  "dist/_headers",
  `/*
  X-Frame-Options: DENY
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin

/chunk-*
  Cache-Control: public, max-age=31536000, immutable
`,
);
console.log("  dist/_headers");

// The card image is referenced by absolute URL from the meta tags, so it has to
// land at the root of the output with its name intact — not hashed like a
// bundled asset.
await Bun.write("dist/og.png", Bun.file("og.png"));
console.log("  dist/og.png");
