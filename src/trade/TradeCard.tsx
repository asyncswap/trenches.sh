import type { ReactNode } from "react";
import { AGENT_LOGOS } from "./agentLogos";
import { TokenIcon } from "./ui";

export const AgentLogo = ({ app, className = "size-5" }: { app: string; className?: string }) => {
  const logo = AGENT_LOGOS[app];
  return (
    <svg viewBox="0 0 24 24" aria-hidden fill={logo?.color ?? "var(--brand)"} fillRule="evenodd" clipRule="evenodd" className={`${className} shrink-0`}>
      <path d={logo?.path ?? "M4 3h8v9H4zM12 12h8v9h-8z"} />
    </svg>
  );
};

const paper = (app = "") => `color-mix(in oklab, ${app === "ChatGPT" ? "var(--muted-foreground)" : (AGENT_LOGOS[app]?.color ?? "var(--brand)")} 14%, var(--background))`;

export const Folder = ({ app, tab, className = "", children }: { app?: string; tab: ReactNode; className?: string; children: ReactNode }) => (
  <div className={`flex min-w-0 flex-col ${className}`} style={{ "--paper": paper(app) } as React.CSSProperties}>
    <div className="relative -mb-px flex h-9 w-fit max-w-[calc(100%-2.5rem)] items-center gap-2 rounded-t-xl bg-(--paper) px-3 pt-1 whitespace-nowrap">
      {tab}
      <span aria-hidden className="absolute bottom-px left-full size-3 bg-[radial-gradient(circle_at_100%_0,transparent_11.5px,var(--paper)_12px)]" />
    </div>
    <div className="flex min-h-0 flex-1 flex-col rounded-xl rounded-tl-none bg-(--paper) p-2">{children}</div>
  </div>
);

export type CardFace = { app: string; side: "buy" | "sell"; symbol: string; address?: string; image?: string; amount: string; candle?: string | null; title: string; reason: string };

export const TradeCard = ({ card: c, chart, big = false, stamp, corner, left, right, className = "" }: { card: CardFace; chart?: ReactNode; big?: boolean; stamp?: string; corner?: string; left?: ReactNode; right?: ReactNode; className?: string }) => (
  <Folder
    app={c.app}
    className={`relative ${className}`}
    tab={
      big ? (
        <>
          <AgentLogo app={c.app} />
          {c.app}
        </>
      ) : (
        <span className="-mx-1 flex items-center gap-1.5 text-muted-foreground">
          <AgentLogo app={c.app} className="size-4" />
          {left}
        </span>
      )
    }
  >
    <div className="relative rounded-lg bg-background p-2.5">
      <div className={big ? "flex items-center gap-2.5" : ""}>
        <span className="block text-[2.5rem] leading-none">
          <TokenIcon token={{ symbol: c.symbol, address: c.address, image: c.image }} className="size-14" />
        </span>
        <div className={`min-w-0 flex-1 ${big ? "" : "mt-2 text-[0.9em]"} leading-snug whitespace-nowrap`}>
          <div className={`fade-x overflow-hidden ${big ? "text-lg" : ""}`}>{c.symbol}</div>
          <div className="fade-x overflow-hidden">
            <span className={c.side === "buy" ? "text-good" : "text-bad"}>{c.side}</span> {c.amount}
          </div>
        </div>
      </div>
      {chart}
    </div>
    <div className="flex min-w-0 flex-1 flex-col px-1.5 pt-2">
      <div className="flex gap-2 whitespace-nowrap">
        <span className={`fade-x min-w-0 flex-1 overflow-hidden ${big ? "text-lg" : ""}`}>{c.title}</span>
        {big && c.candle ? <span className="text-muted-foreground">{c.candle}</span> : null}
      </div>
      {big ? <p className="break-words text-muted-foreground">{c.reason}</p> : null}
      <div className="mt-auto flex justify-between gap-2 pt-2 whitespace-nowrap">
        <span className="text-muted-foreground">{big ? left : c.candle}</span>
        {right}
      </div>
    </div>
    {corner ? <span className="absolute top-1 right-2 text-muted-foreground">{corner}</span> : null}
    {stamp ? (
      <span className="card-stamp absolute top-0 right-1 rounded-md border-2 border-good bg-background px-2 py-0.5 leading-5 font-display text-good uppercase">{stamp}</span>
    ) : null}
  </Folder>
);
