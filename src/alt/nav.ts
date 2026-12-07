import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

export type Route =
  | { name: "home" }
  | { name: "markets" }
  | { name: "pool"; id: string }
  | { name: "board" }
  | { name: "trader"; id: string }
  | { name: "pnl" }
  | { name: "agents"; id?: string }
  | { name: "plans" }
  | { name: "me" }
  | { name: "portfolio" }
  | { name: "docs"; id?: string };

export const TABS = ["markets", "board", "pnl", "agents", "plans", "me", "portfolio", "docs"] as const;
export type Tab = (typeof TABS)[number];

const parse = (path: string): Route => {
  const [, , name = "", id] = path.split("/");
  if (!name) return { name: "home" };
  if (name === "pool" && id) return { name, id };
  if (name === "trader" && id) return { name, id };
  if (name === "docs" || name === "agents") return { name, id };
  if ((TABS as readonly string[]).includes(name)) return { name } as Route;
  return { name: "markets" };
};

export const tabOf = (r: Route): Tab => (r.name === "pool" || r.name === "home" ? "markets" : r.name === "trader" ? "board" : r.name);

let route = parse(location.pathname);
const listeners = new Set<() => void>();

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const show = (next: Route, dir: "forward" | "back") => {
  const apply = () =>
    flushSync(() => {
      route = next;
      listeners.forEach(l => l());
    });
  if (!document.startViewTransition || calm()) return apply();
  const from = TABS.indexOf(tabOf(route));
  const to = TABS.indexOf(tabOf(next));
  document.documentElement.dataset.nav = from === to ? dir : to > from ? "forward" : "back";
  document.startViewTransition(apply).finished.finally(() => delete document.documentElement.dataset.nav);
};

export const go = (path: string) => {
  if (path === location.pathname) return;
  history.pushState({ alt: true }, "", path);
  show(parse(path), "forward");
  scrollTo(0, 0);
  document.querySelector("[data-scroll]")?.scrollTo(0, 0);
};

export const back = (fallback: string) => (history.state?.alt ? history.back() : go(fallback));

addEventListener("popstate", () => show(parse(location.pathname), "back"));

export const useRoute = () =>
  useSyncExternalStore(
    l => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => route,
  );

export const vt = (kind: string, id: string) => ({ viewTransitionName: `${kind}-${id.toLowerCase().replace(/[^a-z0-9]/g, "-")}` });

export const soft = (change: () => void) => (!document.startViewTransition || calm() ? change() : document.startViewTransition(() => flushSync(change)));
