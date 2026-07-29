import { useEffect, useState } from "react";

import "./index.css";

import config from "./docs/config.md" with { type: "text" };
import license from "./docs/license.md" with { type: "text" };
import privacy from "./docs/privacy.md" with { type: "text" };
import terms from "./docs/terms.md" with { type: "text" };

import { Gutters, SiteFooter } from "./App";
import { renderMarkdown } from "./markdown";

/**
 * The legal pages, imported as text at build time.
 *
 * They live in this repo rather than being pulled from the app's docs: the site
 * deploys on its own (nothing above its root exists on a build machine), and
 * the audiences differ — these address a visitor, the app's address someone who
 * is already running it.
 */
const PAGES: Record<string, { title: string; body: string }> = {
  config: { title: "Configuration", body: config },
  terms: { title: "Terms", body: terms },
  privacy: { title: "Privacy", body: privacy },
  license: { title: "Licence", body: license },
};

// Configuration first: it is the one page here someone arrives at with a
// question rather than an obligation.
const SLUGS = ["config", "terms", "privacy", "license"] as const;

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
    <>
      {/* The same rules as the landing page. They mark the measure, so a page
          without them reads as a different site. */}
      <Gutters />

      <div className="mx-auto flex min-h-svh w-full max-w-[1388px] flex-col lg:flex-row">
        {/* Above lg this is the rail from the landing page: same width, same
            border, same logo — the three documents index each other instead of
            hiding in a corner of the header. */}
        <nav
          aria-label="Documents"
          className="sticky top-0 hidden h-svh w-[236px] shrink-0 flex-col justify-between self-start border-r border-border py-6 lg:flex"
        >
          <div className="flex min-h-0 flex-col gap-7">
            <a href="/" className="px-6 font-display text-[1.05rem] no-underline">
              <span className="text-brand">▚ </span>Trenches.sh
            </a>

            <div className="relative">
              {SLUGS.map((sl) => {
                const here = sl === slug;
                return (
                  <a
                    key={sl}
                    href={`/${sl}`}
                    onClick={(e) => go(e, sl)}
                    aria-current={here ? "page" : undefined}
                    className={`relative flex w-full items-center border-l-2 py-2 pr-6 pl-[22px] text-left text-sm no-underline transition-colors duration-300 ${
                      here
                        ? "border-brand bg-foreground/5 font-semibold text-foreground"
                        : "border-transparent text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {PAGES[sl]!.title}
                  </a>
                );
              })}
            </div>

            {/* Set apart from the four documents: it is a file for machines,
                not another page to read. */}
            <a
              href="/llms.txt"
              className="mt-4 border-l-2 border-transparent py-2 pr-6 pl-[22px] text-sm text-muted-foreground no-underline transition-colors hover:text-foreground"
            >
              llms.txt
            </a>
          </div>

          <a
            href="/#install"
            className="mx-6 inline-flex h-9 items-center justify-center self-start rounded-sm bg-foreground px-5 text-sm font-semibold text-background no-underline transition-colors hover:bg-brand"
          >
            Install
          </a>
        </nav>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Below lg there is no room for a rail, so the links stay in the
              header — the same arrangement the landing page uses. */}
          <header className="sticky top-0 z-10 border-b border-border bg-background/90 backdrop-blur lg:hidden">
            <div className="flex h-14 items-center justify-between gap-4 px-6">
              <a href="/" className="font-display text-[1.05rem] no-underline">
                <span className="text-brand">▚ </span>Trenches.sh
              </a>
              <nav aria-label="Legal" className="flex gap-5 text-[0.85rem]">
                {SLUGS.map((sl) => (
                  <a
                    key={sl}
                    href={`/${sl}`}
                    onClick={(e) => go(e, sl)}
                    aria-current={sl === slug ? "page" : undefined}
                    className={
                      sl === slug ? "text-brand" : "text-muted-foreground hover:text-foreground"
                    }
                  >
                    {PAGES[sl]!.title}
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
      </div>
    </>
  );
}

export default LegalPage;
