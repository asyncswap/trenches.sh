import { useEffect, useRef } from "react";

/**
 * The site's cursor.
 *
 * Adapted from Originkit's User Cursor: an arrow tracking the pointer on a
 * stiff spring, a label pill trailing behind on a laggier one, rocking with
 * horizontal velocity and dipping on press. The gap between the two springs is
 * the whole effect. The springs are integrated here rather than through
 * framer-motion — two springs and a scale are not worth a runtime, and this
 * file is the only thing on the site that would have pulled one in.
 *
 * Page-wide, so it replaces the OS cursor everywhere. Two things that costs,
 * both handled below rather than left to bite:
 *
 *   - a spring-followed arrow lags the real pointer, which matters most over
 *     links, so the arrow tightens and the pill names what you are on;
 *   - `cursor: none` over a text field means no I-beam, so fields keep theirs.
 */

type Spring = { pos: number; vel: number };

function step(s: Spring, target: number, stiffness: number, damping: number, dt: number) {
  // Semi-implicit Euler at a clamped dt. A backgrounded tab returns with a huge
  // delta, and an unclamped step sends the spring across the room.
  const d = Math.min(dt, 1 / 30);
  s.vel += ((target - s.pos) * stiffness - s.vel * damping) * d;
  s.pos += s.vel * d;
}

const HITS = "a, button, [role='button'], input, textarea, select";

/**
 * The visible text of an element.
 *
 * `textContent` alone is wrong here: the shiny Install label paints a second,
 * `aria-hidden` copy of its own text under a moving mask, and reading the node
 * raw gives you "InstallInstall". Anything hidden from assistive tech is hidden
 * from this too — it is decoration by definition.
 *
 * Cached per element, because this runs off pointer movement.
 */
const labels = new WeakMap<Element, string>();

function visibleText(el: Element): string {
  const hit = labels.get(el);
  if (hit !== undefined) return hit;
  const clone = el.cloneNode(true) as Element;
  clone.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
  const text = (clone.textContent || "").replace(/\s+/g, " ").trim();
  labels.set(el, text);
  return text;
}

/** What the pill says for whatever is under the pointer. */
function labelFor(hit: Element | null): string {
  if (!hit) return "you";
  if (hit.matches("input, textarea, select")) return "type";
  const text = hit.getAttribute("aria-label") || visibleText(hit);
  if (!text) return "click";
  // A whole sentence in a cursor pill is unreadable at speed.
  return text.length > 18 ? "click" : text;
}

export function Cursor() {
  const arrow = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const arrowEl = arrow.current;
    const pillEl = pill.current;
    const textEl = text.current;
    if (!arrowEl || !pillEl || !textEl) return;

    // Touch has no pointer to follow, and reduced motion has no appetite for a
    // second one chasing the first. In both cases the OS cursor is left alone.
    if (matchMedia("(pointer: coarse)").matches) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // Hide the OS cursor from here rather than from the stylesheet.
    //
    // The decision to run at all is made three lines up; the rule that hides
    // the native cursor should live with it, not in a sheet that can be cached,
    // reordered, or out-lived by a Tailwind utility. `cursor-pointer` sits on
    // every link and button at the same specificity as a `*` selector and later
    // in the cascade, so this needs `!important` either way — injected, it also
    // cannot be a stale-build problem.
    // Reused rather than recreated, and deliberately NOT removed on cleanup.
    // Fast Refresh can run an effect's teardown without running the effect
    // again; a sheet that is torn down and not reinstated leaves the OS cursor
    // back on the page with no way to notice from the code. One page-lifetime
    // singleton has no such gap.
    const sheet =
      document.querySelector<HTMLStyleElement>('style[data-cursor="custom"]') ??
      document.createElement("style");
    sheet.dataset.cursor = "custom";
    sheet.textContent = `
      *, *::before, *::after { cursor: none !important; }
      /* Except where the shape of the cursor IS the information: a text field
         with no I-beam gives you no idea where the caret will land, and no
         arrow drawn on top can tell you. */
      input, textarea, select, [contenteditable="true"] { cursor: auto !important; }
    `;
    if (!sheet.isConnected) document.head.appendChild(sheet);

    // Make Chrome look again.
    //
    // Chrome resolves the cursor for the element under the pointer once and
    // keeps painting it: a rule injected after that element was hit does not
    // take effect until something forces a re-resolve. Firefox and Safari
    // re-read it immediately, which is why this only ever showed up in Chrome,
    // and only when the pointer happened to be over the page as the script ran
    // — hence "sometimes".
    //
    // Setting a cursor on <body> and clearing it on the next frame is the
    // cheapest thing that counts as a change to re-resolve. Done once here, and
    // again on the first real pointer event, which is when a returning
    // bfcache'd page needs it.
    const kick = () => {
      document.body.style.cursor = "default";
      requestAnimationFrame(() => document.body.style.removeProperty("cursor"));
    };
    kick();
    addEventListener("pointerover", kick, { once: true });
    addEventListener("pageshow", kick);

    // Off-screen to start, so the springs do not fly in from the corner.
    const target = { x: -9999, y: -9999 };
    const ax: Spring = { pos: -9999, vel: 0 };
    const ay: Spring = { pos: -9999, vel: 0 };
    const lx: Spring = { pos: -9999, vel: 0 };
    const ly: Spring = { pos: -9999, vel: 0 };
    const tilt: Spring = { pos: 0, vel: 0 };
    const scale: Spring = { pos: 1, vel: 0 };

    let tiltTarget = 0;
    let pressed = false;
    let hot = false; // over something clickable
    let hit: Element | null = null;
    let label = "you";
    let raf = 0;
    let last = 0;
    let prev: { x: number; y: number; t: number } | null = null;

    const onMove = (e: MouseEvent) => {
      const x = e.clientX;
      const y = e.clientY;

      const now = performance.now();
      if (prev) {
        const dt = Math.max(1, now - prev.t);
        const vx = ((x - prev.x) / dt) * 1000;
        const vy = ((y - prev.y) / dt) * 1000;
        tiltTarget = Math.sign(vx) * Math.min(1, Math.hypot(vx, vy) / 1500) * 22;
      }
      prev = { x, y, t: now };
      target.x = x;
      target.y = y;

      const next = (e.target as Element)?.closest?.(HITS) ?? null;
      if (next !== hit) {
        hit = next;
        label = labelFor(next);
        textEl.textContent = label;
        hot = next !== null;
        pillEl.dataset.hot = String(hot);
      }
      document.documentElement.style.setProperty("--cursor-on", "1");
    };

    // Leaving the document entirely — not merely crossing between elements.
    const onOut = (e: MouseEvent) => {
      if (e.relatedTarget === null) {
        document.documentElement.style.setProperty("--cursor-on", "0");
        prev = null;
        tiltTarget = 0;
        pressed = false;
      }
    };

    const down = () => (pressed = true);
    const up = () => (pressed = false);

    const frame = (t: number) => {
      const dt = last ? (t - last) / 1000 : 0;
      last = t;

      // Over a link the arrow stiffens toward the true pointer: the trailing
      // feel is charming on empty space and irritating when aiming at a target.
      const k = hot ? 900 : 380;
      const c = hot ? 46 : 32;
      step(ax, target.x, k, c, dt);
      step(ay, target.y, k, c, dt);
      step(lx, target.x, 200, 26, dt);
      step(ly, target.y, 200, 26, dt);
      step(tilt, tiltTarget, 200, 24, dt);
      step(scale, pressed ? 0.9 : 1, 500, 28, dt);

      arrowEl.style.transform = `translate3d(${ax.pos}px, ${ay.pos}px, 0) scale(${scale.pos})`;
      pillEl.style.transform =
        `translate3d(${lx.pos + 20}px, ${ly.pos + 16}px, 0) rotate(${tilt.pos}deg) scale(${scale.pos})`;

      raf = requestAnimationFrame(frame);
    };

    addEventListener("mousemove", onMove, { passive: true });
    addEventListener("mouseout", onOut);
    addEventListener("mousedown", down);
    addEventListener("mouseup", up);
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      // `pointerover` was registered with `once`, so it removes itself; this one
      // outlives the effect otherwise and would fire against a dead component.
      removeEventListener("pageshow", kick);
      removeEventListener("mousemove", onMove);
      removeEventListener("mouseout", onOut);
      removeEventListener("mousedown", down);
      removeEventListener("mouseup", up);
    };
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[100] overflow-hidden">
      {/* The pill is drawn first, so the arrow tip always sits on top of it. */}
      <div
        ref={pill}
        data-hot="false"
        className="cursor-follow absolute top-0 left-0 rounded-full bg-brand px-2.5 py-[3px] text-[11px] leading-none font-semibold whitespace-nowrap text-background data-[hot=true]:bg-foreground"
        style={{ transformOrigin: "0% 50%" }}
      >
        <span ref={text}>you</span>
      </div>
      <div ref={arrow} className="cursor-follow absolute top-0 left-0" style={{ transformOrigin: "0% 0%" }}>
        <svg width="26" height="26" viewBox="0 0 28 28" fill="none" style={{ display: "block", overflow: "visible" }}>
          <path
            d="M5 3 L23 14 L14 16 L11 24 Z"
            fill="var(--brand)"
            stroke="var(--background)"
            strokeWidth={1.2}
            strokeLinejoin="round"
          />
        </svg>
      </div>
    </div>
  );
}

export default Cursor;
