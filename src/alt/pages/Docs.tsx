import { useMemo, type MouseEvent } from "react";
import agents from "../../docs/trade/agents.md" with { type: "text" };
import data from "../../docs/trade/data.md" with { type: "text" };
import leaderboard from "../../docs/trade/leaderboard.md" with { type: "text" };
import overview from "../../docs/trade/overview.md" with { type: "text" };
import strategies from "../../docs/trade/strategies.md" with { type: "text" };
import trading from "../../docs/trade/trading.md" with { type: "text" };
import welcome from "../../docs/trade/welcome.md" with { type: "text" };
import { renderMarkdown } from "../../markdown";
import { go } from "../nav";

export const DOC_PAGES = [
  { slug: "welcome", title: "Welcome", body: welcome },
  { slug: "overview", title: "Overview", body: overview },
  { slug: "trading", title: "Trading", body: trading },
  { slug: "agents", title: "Agents", body: agents },
  { slug: "strategies", title: "Strategies", body: strategies },
  { slug: "leaderboard", title: "Leaderboard", body: leaderboard },
  { slug: "data", title: "Your data", body: data },
];

export const docOf = (slug?: string) => DOC_PAGES.find(p => p.slug === slug) ?? DOC_PAGES[0]!;

export const DocsPage = ({ slug }: { slug?: string }) => {
  const page = docOf(slug);
  const html = useMemo(() => renderMarkdown(page.body.replace(/^# .+$/m, `# ${page.title}`)), [page]);
  const follow = (e: MouseEvent) => {
    const to = (e.target as HTMLElement).closest("a")?.getAttribute("href")?.match(/^\?docs=(\w+)$/)?.[1];
    if (!to || !DOC_PAGES.some(p => p.slug === to)) return;
    e.preventDefault();
    go(`/alt/docs/${to}`);
  };
  return <article onClick={follow} className="alt-prose max-w-[37rem]" dangerouslySetInnerHTML={{ __html: html }} />;
};
