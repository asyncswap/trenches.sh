import { useEffect, useState } from "react";

import "./index.css";

import license from "./docs/license.md" with { type: "text" };
import privacy from "./docs/privacy.md" with { type: "text" };
import terms from "./docs/terms.md" with { type: "text" };

import { SiteFooter } from "./App";
import { renderMarkdown } from "./markdown";

/**
 * The legal pages read the same markdown the app renders under `D`, imported as
 * text at build time.
 *
 * The copies live in `src/docs/` rather than being imported from the app's tree:
 * this repo deploys on its own, so a path above its root resolves locally and
 * breaks on CI. `bun sync-docs.ts` brings changes across.
 */
const PAGES: Record<string, { title: string; body: string }> = {
  terms: { title: "Terms", body: terms },
  privacy: { title: "Privacy", body: privacy },
  license: { title: "Licence", body: license },
};

const SLUGS = ["terms", "privacy", "license"] as const;

export function LegalPage() {
  // Real URLs, real files — and moving between them client-side. The server
  // already serves each path its own document, so a hard load works if JS is
  // off or a crawler asks; this just avoids re-fetching the bundle when a
  // reader clicks between three pages that share one.
  const [slug, setSlug] = useState(() => location.pathname.replace(/^\/|\/$/g, "") || "terms");
  const page = PAGES[slug] ?? PAGES.terms!;

  useEffect(() => {
    const onPop = () => setSlug(location.pathname.replace(/^\/|\/$/g, "") || "terms");
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const go = (e: React.MouseEvent, next: string) => {
    // Leave modified clicks alone — a middle-click or cmd-click means "new tab".
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    history.pushState(null, "", `/${next}`);
    setSlug(next);
    scrollTo({ top: 0 });
  };

  return (
    <div className="mx-auto flex min-h-svh w-full max-w-[1388px] flex-col">
      <header className="sticky top-0 z-10 border-b border-border bg-background/90 backdrop-blur">
        <div className="flex h-14 items-center justify-between gap-4 px-6 lg:px-10">
          <a href="/" className="font-display text-[1.05rem] no-underline">
            <span className="text-brand">▚ </span>Trenches.sh
          </a>
          <nav className="flex gap-5 text-[0.85rem]">
            {SLUGS.map((s) => (
              <a
                key={s}
                href={`/${s}`}
                onClick={(e) => go(e, s)}
                aria-current={s === slug ? "page" : undefined}
                className={s === slug ? "text-brand" : "text-muted-foreground hover:text-foreground"}
              >
                {PAGES[s]!.title}
              </a>
            ))}
          </nav>
        </div>
      </header>

      <main className="flex-1 px-6 py-12 lg:px-10 lg:py-16">
        <article
          className="legal max-w-[70ch] leading-relaxed text-muted-foreground"
          dangerouslySetInnerHTML={{ __html: renderMarkdown(page.body) }}
        />
      </main>

      <SiteFooter />
    </div>
  );
}

export default LegalPage;
