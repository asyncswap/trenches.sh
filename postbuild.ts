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
for (const slug of ["config", "terms", "privacy", "license"]) {
  await Bun.write(`dist/${slug}/index.html`, legal);
  console.log(`  dist/${slug}/index.html`);
}

// Same headers the site would want anywhere.
//
// `no-cache` on everything by default means "revalidate before serving", not
// "do not store" — the documents are small and the bundles they point at are
// content-hashed. Without it Cloudflare cached the HTML at the edge and kept
// serving a build whose chunk names no longer existed, so a deploy looked like
// it had not happened. The hashed chunks keep their immutable year.
await Bun.write(
  "dist/_headers",
  `/*
  X-Frame-Options: DENY
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Cache-Control: no-cache

/chunk-*
  Cache-Control: public, max-age=31536000, immutable
`,
);
console.log("  dist/_headers");

// The config schema, at the `$schema` URL a fresh config points to. Editors
// fetch it to validate and complete the file, so it has to be served from the
// exact URL the app writes into every new config.
await Bun.write("dist/config.schema.json", Bun.file("config.schema.json"));
console.log("  dist/config.schema.json");

// The installer, at the path the site tells people to curl.
//
// The landing page offers `curl -fsSL https://trenches.sh/install | sh` as a
// command to copy, and the SPA catch-all would otherwise answer that path with
// HTML — which the shell would then try to execute. A real file here means the
// worst case is a message, not a screenful of syntax errors.
await Bun.write("dist/install", Bun.file("install.sh"));
console.log("  dist/install");

// The card image is referenced by absolute URL from the meta tags, so it has to
// land at the root of the output with its name intact — not hashed like a
// bundled asset.
await Bun.write("dist/og.png", Bun.file("og.png"));
console.log("  dist/og.png");
