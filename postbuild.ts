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

/** Every path that serves a document rather than an asset. */
const DOCS = ["/", "/desk/", "/trade/", "/config/", "/support/", "/terms/", "/privacy/", "/license/", "/install", "/llms.txt"];

const legal = await abs("dist/legal.html");
await Bun.write("dist/desk/index.html", await abs("dist/desk.html"));
await Bun.write("dist/trade/index.html", await abs("dist/trade.html"));
console.log("  dist/trade/index.html");
console.log("  dist/desk/index.html");

for (const slug of ["config", "support", "terms", "privacy", "license"]) {
  await Bun.write(`dist/${slug}/index.html`, legal);
  console.log(`  dist/${slug}/index.html`);
}

// Same headers the site would want anywhere.
//
// `no-store` on the documents, listed one by one rather than as `/*`.
//
// These rules MERGE; they do not override. A blanket `/* Cache-Control:
// no-store` was being appended to the chunk rule, so the bundles came back as
// `no-store, public, max-age=31536000, immutable` — contradictory, with
// no-store winning, which meant the content-hashed files nobody ever needs to
// revalidate were not cached at all.
//
// The original reason for no-store stands:
//
// `no-cache` asks for revalidation and the edge kept serving a stale copy
// anyway — twice, each time pointing at content-hashed chunks that no longer
// existed, which is a blank page rather than an old one. The documents are a
// kilobyte and name the bundle they need, so there is nothing to gain by
// storing them and a broken site to lose. The hashed chunks keep their
// immutable year, which is what makes that safe.
await Bun.write(
  "dist/_headers",
  `/*
  X-Frame-Options: DENY
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin

/chunk-*
  Cache-Control: public, max-age=31536000, immutable

${DOCS.map((path) => `${path}\n  Cache-Control: no-store`).join("\n\n")}
`,
);
console.log("  dist/_headers");

// The config schema, at the `$schema` URL a fresh config points to. Editors
// fetch it to validate and complete the file, so it has to be served from the
// exact URL the app writes into every new config.
await Bun.write("dist/config.schema.json", Bun.file("config.schema.json"));
console.log("  dist/config.schema.json");
// The shortcuts file names this by URL, so both repos resolve it the same way.
await Bun.write("dist/shortcuts.schema.json", Bun.file("shortcuts.schema.json"));
console.log("  dist/shortcuts.schema.json");

// Setup notes for assistants, at the conventional path. Same reason the schema
// is served: the useful thing is a URL something else can fetch.
await Bun.write("dist/llms.txt", Bun.file("llms.txt"));
console.log("  dist/llms.txt");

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
// The card image, at the URL the meta tags name. Padded to 1200x628 rather
// than cropped: X renders `summary_large_image` at about 1.91:1, and a centre
// crop of the full-size artwork cut the second line of the blurb off the
// bottom. The full-resolution original is kept beside it as the source.
await Bun.write("dist/trenches-robinhood-og.png", Bun.file("trenches-robinhood-og.png"));
console.log("  dist/trenches-robinhood-og.png");
