import { useEffect, useRef } from "react";

/**
 * The site's cursor.
 *
 * Adapted from Originkit's User Cursor: an arrow at the pointer, a label pill
 * trailing behind it on a spring, rocking with horizontal velocity and dipping
 * on press. The gap between the arrow and the pill is the effect. The spring is
 * integrated here rather than through framer-motion — one spring and a scale
 * are not worth a runtime, and this file is the only thing on the site that
 * would have pulled one in.
 *
 * THE ARROW DOES NOT LAG. It used to: both the arrow and the pill were spring-
 * followed, and the arrow tightened over links to compensate. That reads as a
 * charming flourish for about four seconds and as a broken website after that,
 * because the arrow IS the pointer — where it is drawn is where you believe you
 * are aiming, and every millisecond it spends catching up is a millisecond the
 * page feels slower than the machine it is running on. So the arrow is written
 * straight from the mousemove event, before the next frame, and the spring is
 * spent entirely on the pill, which is decoration and is allowed to trail.
 *
 * Page-wide, so it replaces the OS cursor everywhere. What that costs, handled
 * below rather than left to bite: `cursor: none` over a text field means no
 * I-beam, so fields keep theirs.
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
    // cheapest thing that counts as a change to re-resolve.
    //
    // Once, on mount, and never again. Re-running it on pointer movement did
    // fix more cases, and it flashed the default arrow while you were moving —
    // which is the same fault it was chasing, just deliberate. A cursor that
    // occasionally doubles in one browser beats one that blinks in every.
    document.body.style.cursor = "default";
    requestAnimationFrame(() => document.body.style.removeProperty("cursor"));

    // Off-screen to start, so the springs do not fly in from the corner.
    const target = { x: -9999, y: -9999 };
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

      // The arrow moves HERE, in the event, not in the next animation frame.
      // This is the pointer — where it is drawn is where the user believes
      // they are aiming — so it gets the position the moment the position is
      // known, and never a frame's worth of stale.
      arrowEl.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale.pos})`;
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

      step(lx, target.x, 200, 26, dt);
      step(ly, target.y, 200, 26, dt);
      step(tilt, tiltTarget, 200, 24, dt);
      step(scale, pressed ? 0.9 : 1, 500, 28, dt);

      // Position is set on the event; the frame only carries the press scale,
      // which is a response to a click rather than a claim about where the
      // pointer is.
      arrowEl.style.transform =
        `translate3d(${target.x}px, ${target.y}px, 0) scale(${scale.pos})`;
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
