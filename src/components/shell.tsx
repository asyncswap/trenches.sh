import React, { useEffect, useRef, useState } from "react";
import shortcutData from "../shortcuts.json";
import { applyTheme, byId, clearTheme, DEFAULT_THEME, restoreTheme, saveTheme, savedThemeId, THEMES } from "../themes";

export function Keys({ combo }: { combo: string }) {
  return (
    // `inline-flex`, not `flex`: a flex container is block-level, so sitting one
    // inside a sentence broke the line before and after it — "Press" / [T] / "to
    // open the theme picker" on three rows. `align-middle` then sits the cap on
    // the text's centre rather than its baseline, where the bevel hangs low.
    <span className="inline-flex items-center gap-1 align-middle">
      {combo.split(/\s+/).map((tok, i) =>
        tok === "/" ? (
          <span key={i} className="text-muted-foreground">
            /
          </span>
        ) : (
          <kbd key={i} className="keycap text-[11px]">
            {tok}
          </kbd>
        ),
      )}
    </span>
  );
}

/**
 * The `?` overlay — the same thing the app shows, on the same key.
 *
 * Someone reading about a keyboard-driven tool will try the key. Having it do
 * nothing on the site would be the one wrong answer.
 */
/**
 * The theme picker, on `T` — the same key that opens it in the terminal.
 *
 * A dropdown of every palette the app ships, previewing as you move through it,
 * so the page you are reading IS the swatch. Arrow keys walk the list because
 * this is a keyboard product and a picker you have to reach for the mouse to
 * use would be arguing with itself.
 */
export function ThemeMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [sel, setSel] = useState(() =>
    Math.max(0, THEMES.findIndex((t) => t.id === (savedThemeId() ?? DEFAULT_THEME))),
  );
  const listRef = useRef<HTMLDivElement>(null);
  // What to fall back to if this closes without a choice.
  const before = useRef<string | null>(null);

  useEffect(() => {
    if (!open) return;
    before.current = savedThemeId();

    const revert = () => {
      const t = byId(before.current);
      if (t) applyTheme(t);
      else clearTheme();
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        revert();
        onClose();
        return;
      }
      // hjkl beside the arrows: this mirrors a list you drive from the home
      // row in the app, and 39 entries is far enough that h/l earn a bigger
      // stride rather than doing nothing in a single column.
      const step = { ArrowDown: 1, j: 1, ArrowUp: -1, k: -1, l: 10, h: -10 }[e.key];
      if (step !== undefined) {
        e.preventDefault();
        setSel((i) => {
          const n = THEMES.length;
          const next = (((i + step) % n) + n) % n;
          applyTheme(THEMES[next]!);
          return next;
        });
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        const t = THEMES[sel]!;
        applyTheme(t);
        saveTheme(t.id);
        onClose();
      }
    };

    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose, sel]);

  // Keep the highlighted row in view while arrowing through 39 of them.
  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>('[data-sel="true"]')?.scrollIntoView({ block: "nearest" });
  }, [open, sel]);

  if (!open) return null;

  const commit = (i: number) => {
    const t = THEMES[i]!;
    applyTheme(t);
    saveTheme(t.id);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Themes"
      onClick={() => {
        const t = byId(before.current);
        if (t) applyTheme(t);
        else clearTheme();
        onClose();
      }}
      className="fixed inset-0 z-50 flex items-start justify-center bg-background/70 p-4 pt-[12vh] backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[70vh] w-full max-w-md flex-col overflow-hidden rounded-md border border-border bg-card shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-2.5 text-[11px] tracking-wider text-muted-foreground uppercase">
          <span>Theme</span>
          <span>
            <kbd className="keycap">↑↓</kbd> <kbd className="keycap">⏎</kbd>{" "}
            <kbd className="keycap">esc</kbd>
          </span>
        </div>
        <div ref={listRef} className="no-scrollbar min-h-0 flex-1 overflow-y-auto py-1">
          {THEMES.map((t, i) => (
            <button
              key={t.id}
              type="button"
              data-sel={i === sel}
              onMouseEnter={() => {
                setSel(i);
                applyTheme(t);
              }}
              onClick={() => commit(i)}
              className={`flex w-full items-center gap-3 px-4 py-1.5 text-left text-[12px] transition-colors ${
                i === sel ? "bg-foreground/[0.08] text-foreground" : "text-muted-foreground"
              }`}
            >
              <span className="flex shrink-0 gap-[3px]">
                {[t.bg, t.brand, t.accent, t.good, t.bad].map((c, j) => (
                  <span
                    key={j}
                    className="size-3 rounded-[2px] border border-border"
                    style={{ background: c }}
                  />
                ))}
              </span>
              <span className="truncate">{t.name}</span>
              <span className="ml-auto shrink-0 text-[10px] opacity-60">
                {t.light ? "light" : "dark"}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ShortcutsOverlay({ open, onClose, rows = KEYS }: { open: boolean; rows?: string[][]; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    // The page behind should not scroll under the sheet.
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/60 p-4 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[80vh] w-full max-w-3xl flex-col overflow-hidden rounded-md border border-border bg-card shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-2.5 text-[11px] tracking-wider text-muted-foreground uppercase">
          <span>Shortcuts</span>
          <span>
            <kbd className="keycap">esc</kbd> to close
          </span>
        </div>
        <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto p-4">
          {rows.map(([k, d]) => (
            <div
              key={k}
              className="flex gap-4 border-b border-border/50 px-2 py-[5px] text-[12px] transition-colors last:border-0 hover:bg-foreground/[0.06]"
            >
              <span className="w-[92px] shrink-0">
              <Keys combo={k!} />
            </span>
              <span className="text-muted-foreground">{d}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Every binding the app has, from the app's own key file. Shared by the
 * Shortcuts panel and the `?` overlay, so the two can never disagree.
 *
 * `src/shortcuts.json` is a COPY of trenches-bot/shortcuts.json — refresh it
 * with `bun run sync-shortcuts`. The bot's test suite fails if this copy has drifted,
 * so the staleness is caught where the change is made rather than here.
 *
 * This page used to keep its own hand-written list, which is how it came to say
 * `< >` was the Solana priority fee when that is `{ }`. A fourth copy of a list
 * drifts exactly as fast as the first three did.
 *
 * The shaping here matches the terminal's help: a decrease/increase pair share
 * one row, and a key that exists on only one dashboard says which.
 */
export const KEYS: string[][] = (() => {
  type Entry = { key: string; desc: string; chains: string[] };
  const src = (shortcutData as { shortcuts: Entry[] }).shortcuts;
  const where = (c: string[]) =>
    c.length > 1 ? "" : c[0] === "evm" ? "  ·  EVM" : "  ·  Solana";
  const out: string[][] = [];
  for (let i = 0; i < src.length; i++) {
    const k = src[i]!;
    const next = src[i + 1];
    const a = k.desc.startsWith("decrease ") ? k.desc.slice(9) : null;
    const b = next?.desc.startsWith("increase ") ? next.desc.slice(9) : null;
    // Same pairing rule as the app: adjacent, same thing, same dashboards.
    if (a && b && a === b && next && String(k.chains) === String(next.chains)) {
      out.push([`${k.key} ${next.key}`, `${a} − / +${where(k.chains)}`]);
      i++;
      continue;
    }
    out.push([k.key, `${k.desc}${where(k.chains)}`]);
  }
  return out;
})();

