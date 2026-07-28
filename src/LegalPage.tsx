import "./index.css";

import license from "../../rust-bot/docs/license.md" with { type: "text" };
import privacy from "../../rust-bot/docs/privacy.md" with { type: "text" };
import terms from "../../rust-bot/docs/terms.md" with { type: "text" };

import { SiteFooter } from "./App";
import { renderMarkdown } from "./markdown";

/**
 * The legal pages read the SAME markdown the app renders under `D`, imported as
 * text at build time. One source, two surfaces — so the site and the app can
 * never state different terms.
 */
const PAGES: Record<string, { title: string; body: string }> = {
  terms: { title: "Terms", body: terms },
  privacy: { title: "Privacy", body: privacy },
  license: { title: "Licence", body: license },
};

const SLUGS = ["terms", "privacy", "license"] as const;

export function LegalPage() {
  const slug = location.pathname.replace(/^\/|\/$/g, "") || "terms";
  const page = PAGES[slug] ?? PAGES.terms!;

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
