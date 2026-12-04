import { useEffect, useRef, useState, type MouseEvent } from "react";
import agents from "../docs/trade/agents.md" with { type: "text" };
import data from "../docs/trade/data.md" with { type: "text" };
import leaderboard from "../docs/trade/leaderboard.md" with { type: "text" };
import overview from "../docs/trade/overview.md" with { type: "text" };
import strategies from "../docs/trade/strategies.md" with { type: "text" };
import trading from "../docs/trade/trading.md" with { type: "text" };
import welcome from "../docs/trade/welcome.md" with { type: "text" };
import { renderMarkdown } from "../markdown";
import { shortcutsPage } from "./keys";
import { PromptsPage } from "./PromptsPage";
import { itemFromUrl, ITEM } from "./CopyRow";
import { Box, Key, useKeys } from "./ui";

const PAGES = [
  { slug: "welcome", title: "Welcome", body: welcome },
  { slug: "overview", title: "Overview", body: overview },
  { slug: "trading", title: "Trading", body: trading },
  { slug: "agents", title: "Agents", body: agents },
  { slug: "strategies", title: "Strategies", body: strategies },
  { slug: "prompts", title: "Prompts", body: "" },
  { slug: "leaderboard", title: "Leaderboard", body: leaderboard },
  { slug: "data", title: "Your data", body: data },
  { slug: "shortcuts", title: "Shortcuts", body: shortcutsPage() },
];
const LINE = 24;

const fromUrl = () => Math.max(0, PAGES.findIndex(p => p.slug === new URLSearchParams(location.search).get("docs")));

export const Docs = ({ act, onBack }: { act: (k: string) => void; onBack: () => void }) => {
  const [index, setIndex] = useState(fromUrl);
  const reader = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLElement>(null);
  const page = PAGES[index]!;
  const open = (i: number) => {
    const next = (i + PAGES.length) % PAGES.length;
    setIndex(next);
    const url = new URL(location.href);
    url.searchParams.set("docs", PAGES[next]!.slug);
    url.searchParams.delete(ITEM);
    history.replaceState(null, "", url);
  };
  useEffect(() => {
    reader.current?.scrollTo(0, 0);
    reader.current?.querySelector(`#item-${CSS.escape(itemFromUrl() ?? "")}`)?.scrollIntoView({ block: "start" });
    list.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [index]);
  const scroll = (by: number) => reader.current?.scrollBy(0, by);
  const follow = (e: MouseEvent) => {
    const slug = (e.target as HTMLElement).closest("a")?.getAttribute("href")?.match(/^\?docs=(\w+)$/)?.[1];
    const to = PAGES.findIndex(p => p.slug === slug);
    if (to < 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    open(to);
  };
  useKeys(
    e => {
      const k = e.key;
      if (k === "Escape" || k === "q") onBack();
      else if ((k === "Tab" && e.shiftKey) || k === "k" || k === "h" || k === "ArrowLeft") open(index - 1);
      else if (k === "Tab" || k === "j" || k === "l" || k === "ArrowRight") open(index + 1);
      else if (k === "ArrowDown") scroll(2 * LINE);
      else if (k === "ArrowUp") scroll(-2 * LINE);
      else if (k === "PageDown" || k === " ") scroll(10 * LINE);
      else if (k === "PageUp") scroll(-10 * LINE);
      else if (k === "Home") reader.current?.scrollTo(0, 0);
      else if (k === "End") reader.current?.scrollTo(0, reader.current.scrollHeight);
      else return false;
    },
    [index],
  );
  return (
    <>
      <div className="-mt-3 flex min-h-0 flex-1 flex-col gap-4 pt-3 lg:flex-row">
        <Box title="Docs" className="shrink-0 lg:w-52">
          <nav ref={list} aria-label="Docs" className="fade-x flex gap-x-5 overflow-x-auto lg:[mask-image:none]! max-lg:pr-6 lg:block">
            {PAGES.map((p, i) => (
              <button key={p.slug} type="button" onClick={() => open(i)} aria-current={i === index ? "page" : undefined} className={`block whitespace-nowrap text-left lg:w-full lg:px-1 ${i === index ? "text-sky-400 lg:bg-sky-400 lg:text-background" : "hover:text-brand"}`}>
                <span className="max-lg:hidden">{i === index ? "▶ " : "  "}</span>
                {p.title}
              </button>
            ))}
          </nav>
        </Box>
        <Box title={page.title} className="flex min-h-0 flex-1 flex-col">
          <div ref={reader} onClick={follow} className="min-h-0 flex-1 overflow-y-auto">
            {page.slug === "prompts" ? <PromptsPage /> : <article className="legal docs max-w-[76ch] py-2" dangerouslySetInnerHTML={{ __html: renderMarkdown(page.body) }} />}
          </div>
        </Box>
      </div>
      <footer className="border border-brand/70 px-3 py-2">
        <div className="fade-x flex gap-5 overflow-x-auto pr-6">
          <Key k="Esc" onClick={onBack}>back</Key>
          <Key k="Tab" onClick={() => open(index + 1)}>next page</Key>
          <Key k="↑" onClick={() => scroll(-10 * LINE)} />
          <Key k="↓" onClick={() => scroll(10 * LINE)}>scroll</Key>
          <Key k="T" onClick={() => act("T")}>theme</Key>
        </div>
      </footer>
    </>
  );
};
