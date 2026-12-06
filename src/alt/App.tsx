import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  CalendarDays,
  ChartCandlestick,
  LogIn,
  Moon,
  Sun,
  Trophy,
  User,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import baseLogo from "../assets/chains/base.svg";
import bnbLogo from "../assets/chains/bnb.svg";
import robinhoodLogo from "../assets/robinhood.png";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import pkg from "../../package.json";
import type { Status } from "../trade/Logs";
import { explorer } from "../trade/market";
import { onTradeStatus } from "../trade/Trade";
import { useSync } from "../trade/useSync";
import { LOGIN_BLOCKED, openLogin, useWallet } from "../trade/wallet";
import { showToast } from "./bits";
import { go, tabOf, useRoute, type Route, type Tab } from "./nav";
import { AgentPage } from "./pages/AgentPages";
import { AgentsPage } from "./pages/Agents";
import { useConnections, type Connected } from "../trade/connections";
import { BoardPage } from "./pages/Board";
import { DOC_PAGES, docOf, DocsPage } from "./pages/Docs";
import { HomePage } from "./pages/Home";
import { MarketsPage } from "./pages/Markets";
import { MePage } from "./pages/Me";
import { PlansPage } from "./pages/Plans";
import { PnlPage } from "./pages/Pnl";
import { PortfolioPage } from "./pages/Portfolio";
import { PoolPage } from "./pages/Pool";
import { TraderPage } from "./pages/Trader";

const tradeToast = (s: Status) => {
  const opts = {
    id: "trade",
    action: s.hash
      ? {
          label: "View",
          onClick: () => open(explorer("tx", s.hash!), "_blank"),
        }
      : undefined,
  };
  const text = s.text.charAt(0).toUpperCase() + s.text.slice(1);
  if (s.tone === "good") toast.success(text, opts);
  else if (s.tone === "bad") toast.error(text, opts);
  else toast.loading(text, opts);
};
onTradeStatus(tradeToast);

type Sub = {
  key: string;
  label: string;
  path: string;
  on: (r: Route) => boolean;
};
type Link = Sub & { badge?: string; children?: Sub[] };
const tabLink = (
  tab: Tab,
  label: string,
  path: string,
  badge?: string,
): Link => ({ key: tab, label, path, badge, on: (r) => tabOf(r) === tab });
const NAV: { section?: string; links: Link[] }[] = [
  {
    links: [
      tabLink("agents", "Agents", "/alt/agents"),
      tabLink("markets", "Markets", "/alt/markets"),
      tabLink("board", "Leaderboard", "/alt/board"),
      tabLink("pnl", "PnL", "/alt/pnl"),
    ],
  },
  {
    section: "You",
    links: [
      tabLink("portfolio", "Portfolio", "/alt/portfolio"),
      tabLink("me", "Account", "/alt/me"),
      tabLink("plans", "Plans", "/alt/plans", "Pro"),
    ],
  },
  {
    section: "Resources",
    links: [
      {
        ...tabLink("docs", "Docs", "/alt/docs"),
        children: DOC_PAGES.map((d) => ({
          key: d.slug,
          label: d.title,
          path: `/alt/docs/${d.slug}`,
          on: (r) => r.name === "docs" && docOf(r.id) === d,
        })),
      },
    ],
  },
];
const DOCK: {
  tab: Tab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  path: string;
}[] = [
  {
    tab: "agents",
    label: "Agents",
    icon: ({ className }) => <Mark className={className} />,
    path: "/alt/agents",
  },
  {
    tab: "markets",
    label: "Markets",
    icon: ChartCandlestick,
    path: "/alt/markets",
  },
  { tab: "board", label: "Leaderboard", icon: Trophy, path: "/alt/board" },
  { tab: "pnl", label: "PnL", icon: CalendarDays, path: "/alt/pnl" },
  {
    tab: "portfolio",
    label: "Portfolio",
    icon: Wallet,
    path: "/alt/portfolio",
  },
  { tab: "me", label: "Account", icon: User, path: "/alt/me" },
];

export const Mark = ({ className = "size-4" }: { className?: string }) => (
  <svg
    viewBox="0 0 16 16"
    shapeRendering="crispEdges"
    aria-hidden
    className={className}
  >
    <rect x="4" y="1" width="4" height="7" fill="currentColor" />
    <rect x="8" y="8" width="4" height="7" fill="currentColor" />
  </svg>
);

const Wordmark = () => (
  <button
    type="button"
    onClick={() => go("/alt")}
    aria-label="Trenches home"
    className="flex items-center gap-1.5 text-[17px] font-medium tracking-[-0.02em] text-foreground"
  >
    <Mark className="size-5" />
    Trenches
  </button>
);

const SOON_CHAINS = [
  {
    name: "Ethereum",
    logo: "https://raw.githubusercontent.com/ethereum-optimism/ethereum-optimism.github.io/master/data/ETH/logo.svg",
  },
  { name: "Robinhood", logo: robinhoodLogo },
  { name: "BNB", logo: bnbLogo },
];

const ChainSwitch = ({ className }: { className?: string }) => (
  <Select value="base">
    <SelectTrigger
      size="sm"
      aria-label="Chain"
      className={cn(
        "border-0 bg-secondary shadow-none hover:bg-secondary/80 dark:bg-secondary",
        className,
      )}
    >
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      <SelectItem value="base">
        <img src={baseLogo} alt="" className="size-4 rounded-[4px]" />
        Base
      </SelectItem>
      {SOON_CHAINS.map((c) => (
        <SelectItem key={c.name} value={c.name} disabled>
          <img src={c.logo} alt="" className="size-4 rounded-full" />
          {c.name}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
);

const useTheme = () => {
  const [dark, setDark] = useState(() =>
    document.documentElement.classList.contains("dark"),
  );
  const flip = () => {
    const apply = () =>
      flushSync(() => {
        document.documentElement.classList.toggle("dark", !dark);
        localStorage.setItem("trenches.alt.theme", dark ? "light" : "dark");
        setDark(!dark);
      });
    if (
      !document.startViewTransition ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return apply();
    document.startViewTransition(apply);
  };
  return [dark, flip] as const;
};

const Nested = ({
  items,
  open,
  onGo,
}: {
  items: Sub[];
  open: boolean;
  onGo?: () => void;
}) => {
  const r = useRoute();
  const list = useRef<HTMLUListElement>(null);
  const [bar, setBar] = useState<{ top: number; height: number }>();
  const at = items.findIndex((i) => i.on(r));
  useLayoutEffect(() => {
    const ul = list.current;
    if (!ul) return;
    const measure = () => {
      const el = ul.querySelectorAll("li")[at];
      setBar(el ? { top: el.offsetTop, height: el.offsetHeight } : undefined);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(ul);
    return () => watch.disconnect();
  }, [at, open]);
  return (
    <div
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.19,1,0.22,1)]",
        open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
      )}
    >
      <div className="overflow-hidden">
        <ul
          ref={list}
          className="relative my-1.5 ml-0.5 border-l border-border"
        >
          {bar ? (
            <span
              aria-hidden
              className="absolute -left-px w-px bg-foreground transition-[top,height] duration-300 ease-[cubic-bezier(0.19,1,0.22,1)]"
              style={bar}
            />
          ) : null}
          {items.map((i) => (
            <li key={i.key}>
              <button
                type="button"
                tabIndex={open ? 0 : -1}
                onClick={() => (onGo?.(), go(i.path))}
                aria-current={i.on(r) ? "location" : undefined}
                className={cn(
                  "alt-link block w-full py-[3px] pl-3 text-left text-[13px] leading-normal",
                  i.on(r)
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground/80",
                )}
              >
                {i.label}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

const withAgents = (l: Link, agents: Connected[]): Link =>
  l.key !== "agents"
    ? l
    : {
        ...l,
        children: [
          ...agents.map((a) => ({
            key: a.id,
            label: a.app,
            path: `/alt/agents/${a.id}`,
            on: (r: Route) => r.name === "agents" && r.id === a.id,
          })),
        ],
      };

const Links = ({ onGo }: { onGo?: () => void }) => {
  const r = useRoute();
  const { agents } = useConnections();
  return (
    <div className="flex flex-col gap-0.5">
      {NAV.map((g, i) => (
        <div key={i} className="flex flex-col gap-0.5">
          {g.section ? (
            <div className="mt-3 mb-0.5 text-xs text-muted-foreground [font-variation-settings:'wght'_500]">
              {g.section}
            </div>
          ) : null}
          {g.links
            .map((l) => withAgents(l, agents))
            .map((l) => (
              <div key={l.key}>
                <button
                  type="button"
                  onClick={() => (onGo?.(), go(l.path))}
                  aria-current={l.on(r) ? "page" : undefined}
                  className={cn(
                    "alt-link -mx-1.5 flex items-center gap-1.5 rounded px-1.5 py-[3px] text-left text-sm leading-normal",
                    l.on(r)
                      ? "text-foreground"
                      : "text-muted-foreground hover:text-foreground/80",
                  )}
                >
                  {l.label}
                  {l.badge ? (
                    <span className="translate-y-px text-[9px] tracking-[0.02em] text-muted-foreground/70 uppercase">
                      {l.badge}
                    </span>
                  ) : null}
                </button>
                {l.children ? (
                  <Nested items={l.children} open={l.on(r)} onGo={onGo} />
                ) : null}
              </div>
            ))}
        </div>
      ))}
    </div>
  );
};

const Meta = () => {
  const [dark, flip] = useTheme();
  return (
    <div className="flex items-center gap-1 text-[10px] text-muted-foreground/60">
      <a
        href="/trade"
        className="underline decoration-dotted underline-offset-2 hover:text-muted-foreground"
      >
        v{pkg.version}
      </a>
      <span>·</span>
      <button
        type="button"
        onClick={flip}
        aria-label={dark ? "Light mode" : "Dark mode"}
        className="hover:text-muted-foreground"
      >
        {dark ? <Sun className="size-3" /> : <Moon className="size-3" />}
      </button>
    </div>
  );
};

const Login = ({ onGo }: { onGo?: () => void }) => {
  const { account, profile } = useWallet();
  if (!account)
    return (
      <Button className="w-full" onClick={() => openLogin()}>
        <LogIn />
        Log in
      </Button>
    );
  const name = profile?.handle ? `@${profile.handle}` : "Signed in";
  return (
    <button
      type="button"
      onClick={() => (onGo?.(), go("/alt/me"))}
      className="-mx-1.5 flex w-[calc(100%+0.75rem)] items-center gap-2.5 rounded-xl px-1.5 py-1.5 text-left transition-colors hover:bg-foreground/5"
    >
      <Avatar className="size-8">
        {profile?.image ? (
          <AvatarImage src={profile.image} referrerPolicy="no-referrer" />
        ) : null}
        <AvatarFallback>
          {name.replace("@", "")[0]!.toUpperCase()}
        </AvatarFallback>
      </Avatar>
      <span className="min-w-0 flex-1">
        <span className="fade-x block overflow-hidden text-sm font-medium whitespace-nowrap">
          {profile?.name ?? name}
        </span>
        <span className="fade-x block overflow-hidden text-xs whitespace-nowrap text-muted-foreground">
          {name}
        </span>
      </span>
    </button>
  );
};

const HomeLogin = () => {
  const { account, profile } = useWallet();
  if (!account)
    return (
      <Button size="sm" onClick={() => openLogin()}>
        <LogIn />
        Log in
      </Button>
    );
  return (
    <Button size="sm" variant="outline" onClick={() => go("/alt/me")}>
      <Avatar className="size-5">
        {profile?.image ? (
          <AvatarImage src={profile.image} referrerPolicy="no-referrer" />
        ) : null}
        <AvatarFallback className="text-[10px]">
          {(profile?.handle ?? "?")[0]!.toUpperCase()}
        </AvatarFallback>
      </Avatar>
      {profile?.handle ? `@${profile.handle}` : "Account"}
    </Button>
  );
};

const SideNav = ({ tab }: { tab: Tab }) => (
  <nav
    aria-label="Trenches"
    className="alt-side sticky top-0 hidden h-svh w-44 shrink-0 flex-col px-2.5 pt-12 pb-6 lg:flex"
  >
    <div className="mb-4 grid gap-3">
      <Wordmark />
      <ChainSwitch className="w-full" />
    </div>
    <div className="min-h-0 flex-1 overflow-y-auto">
      <Links />
    </div>
    <div className="grid gap-3 pt-3">
      <Login />
      <Meta />
    </div>
  </nav>
);

const MobileNav = ({ tab }: { tab: Tab }) => {
  const [open, setOpen] = useState(false);
  return (
    <nav aria-label="Trenches" className="alt-head px-6 pt-4 pb-1.5 lg:hidden">
      <div className="flex items-center justify-between gap-3">
        <Wordmark />
        <ChainSwitch className="ml-auto" />
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label="Menu"
          className="relative size-8 text-foreground/70"
        >
          <span
            className={cn(
              "absolute left-2 h-px w-4 bg-current transition-transform duration-300 ease-[cubic-bezier(0.19,1,0.22,1)]",
              open ? "top-1/2 rotate-45" : "top-[13px]",
            )}
          />
          <span
            className={cn(
              "absolute left-2 h-px w-4 bg-current transition-transform duration-300 ease-[cubic-bezier(0.19,1,0.22,1)]",
              open ? "top-1/2 -rotate-45" : "top-[19px]",
            )}
          />
        </button>
      </div>
      <div
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.19,1,0.22,1)]",
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
        )}
      >
        <div className="overflow-hidden">
          <div className="py-3">
            <Links onGo={() => setOpen(false)} />
            <div className="mt-4 grid gap-3">
              <Login onGo={() => setOpen(false)} />
              <Meta />
            </div>
          </div>
        </div>
      </div>
    </nav>
  );
};

const Dock = ({ tab }: { tab: Tab }) => {
  const main = DOCK.find((d) => d.tab === "agents")!;
  const rest = DOCK.filter((d) => d !== main);
  const half = Math.floor(rest.length / 2);
  const order = [...rest.slice(0, half), main, ...rest.slice(half)];
  return (
    <nav
      aria-label="Quick"
      className="alt-dock fixed left-1/2 -translate-x-1/2 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 flex items-center gap-1 rounded-full bg-black p-1.5 text-white shadow-[0_2px_8px_rgba(0,0,0,0.2),0_4px_16px_rgba(0,0,0,0.1)] lg:hidden"
    >
      {order.map((d) => {
        const here = tab === d.tab;
        const big = d === main;
        return (
          <button
            key={d.tab}
            type="button"
            onClick={() => go(d.path)}
            aria-label={d.label}
            aria-current={here ? "page" : undefined}
            className={cn(
              "flex items-center justify-center rounded-full transition-colors",
              big
                ? cn(
                    "mx-1 size-11 bg-white text-black hover:bg-white/90",
                    here &&
                      "ring-2 ring-white/40 ring-offset-2 ring-offset-black",
                  )
                : cn(
                    "size-9",
                    here
                      ? "bg-white/15 text-white"
                      : "text-white/60 hover:bg-white/10 hover:text-white",
                  ),
            )}
          >
            <d.icon
              className={cn(
                big ? "size-5" : "size-[18px]",
                here && !big && "fill-current/50",
              )}
            />
          </button>
        );
      })}
    </nav>
  );
};

const Page = () => {
  const r = useRoute();
  if (r.name === "pool") return <PoolPage id={r.id} />;
  if (r.name === "board") return <BoardPage />;
  if (r.name === "trader") return <TraderPage id={r.id} />;
  if (r.name === "pnl") return <PnlPage />;
  if (r.name === "agents") {
    if (r.id) return <AgentPage id={r.id} />;
    return <AgentsPage />;
  }
  if (r.name === "plans") return <PlansPage />;
  if (r.name === "me") return <MePage />;
  if (r.name === "portfolio") return <PortfolioPage />;
  if (r.name === "docs") return <DocsPage slug={r.id} />;
  return <MarketsPage />;
};

export const App = () => {
  useSync();
  const route = useRoute();
  const tab = tabOf(route);
  const blocked = useWallet().loginBlocked;
  useEffect(() => {
    if (blocked) showToast({ tone: "bad", text: LOGIN_BLOCKED });
  }, [blocked]);
  return (
    <TooltipProvider>
      <div className="alt-root min-h-svh bg-background text-foreground">
        {route.name === "home" ? (
          <main className="alt-page">
            <HomePage nav={<Wordmark />} login={<HomeLogin />} />
          </main>
        ) : (
          <>
            <MobileNav tab={tab} />
            <div className="mx-auto flex w-full max-w-[66rem] gap-12 px-6 lg:px-4">
              <SideNav tab={tab} />
              <main className="alt-page min-w-0 flex-1 pt-6 pb-28 lg:pt-13 lg:pb-16">
                <Page />
              </main>
            </div>
            <Dock tab={tab} />
          </>
        )}
      </div>
      <Toaster position="bottom-right" />
    </TooltipProvider>
  );
};
