import { useState } from "react";
import type { Card } from "../../worker/cards";
import { tokenImages } from "./market";
import { signedUsd } from "./pop";
import { meApi } from "./sync";
import { AgentLogo, Folder, TradeCard } from "./TradeCard";
import { Action, tone, usePoll } from "./ui";

const FIRST = 6;
const GRID = "mt-3 grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3 sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]";
const number = (n: number) => String(n).padStart(3, "0");
const link = (c: Card) => (c.network === "base" ? `https://basescan.org/tx/${c.hash}` : `https://hashscan.io/testnet/transaction/${c.hash}`);

const Collectible = ({ card: c, image }: { card: Card; image?: string }) => {
  const [turned, setTurned] = useState(false);
  const day = new Date(c.ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const turn = () => setTurned(t => !t);
  return (
    <div className="relative [perspective:900px] hover:-translate-y-1 motion-safe:transition-transform">
      <div className="card-turn relative h-full" data-turned={turned}>
        <div className="relative h-full" inert={turned}>
          <TradeCard
            card={{ ...c, address: c.token, image, day, title: c.strategy ?? (c.network === "base" ? "AI picks" : "Hedera") }}
            left={number(c.no)}
            right={c.profitUsd === null ? <span className={c.result === "holding" ? "text-brand" : "text-muted-foreground"}>{c.result}</span> : <span className={tone(c.profitUsd)}>{signedUsd(c.profitUsd)}</span>}
            className="h-full"
          />
          <button type="button" onClick={turn} aria-label={`Card ${c.no}: ${c.app}, ${c.side} ${c.symbol}. Turn it over`} className="absolute inset-0 rounded-xl" />
        </div>
        <div className="card-back absolute inset-0" inert={!turned}>
          <Folder app={c.app} className="h-full" tab={
              <>
                <AgentLogo app={c.app} className="size-4" />
                <span className="text-muted-foreground">{number(c.no)}</span>
              </>
            }>
            <div className="relative flex min-h-0 flex-1 flex-col px-1 text-[0.85em] leading-normal">
              <button type="button" onClick={turn} aria-label="Turn it back" className="absolute inset-0" />
              <p className="min-h-0 flex-1 overflow-y-auto break-words" onClick={turn}>
                {c.reason}
              </p>
              <div className="relative flex justify-between gap-2 pt-2 whitespace-nowrap">
                <span className="text-muted-foreground">{day}</span>
                {c.hash ? (
                  <a href={link(c)} target="_blank" rel="noreferrer" className="text-brand hover:text-foreground">
                    see trade
                  </a>
                ) : null}
              </div>
            </div>
          </Folder>
        </div>
      </div>
    </div>
  );
};

const Empty = ({ onAgents }: { onAgents: () => void }) => (
  <div className="mt-3 flex flex-wrap items-center gap-6">
    <div aria-hidden className="relative h-36 w-52 shrink-0">
      {["Codex", "ChatGPT", "Claude Code"].map((app, i) => (
        <div key={app} className="absolute" style={{ left: 20 + i * 34, top: i * 6, rotate: `${(i - 1) * 7}deg` }}>
          <Folder app={app} tab={<AgentLogo app={app} className="size-4" />} className="h-32 w-28">
            <div className="flex-1 rounded-lg border border-dashed border-muted-foreground/40 bg-background" />
          </Folder>
        </div>
      ))}
    </div>
    <div className="min-w-52 flex-1">
      <p>No cards yet</p>
      <p className="mb-3 text-muted-foreground">Approve a trade from your agent and its card lands here.</p>
      <Action onClick={onAgents}>Go to Agents</Action>
    </div>
  </div>
);

export const CardCollection = ({ onAgents }: { onAgents: () => void }) => {
  const { value: cards, error } = usePoll(() => meApi<Card[]>("/cards"), [], 30_000);
  const [open, setOpen] = useState<string[]>([]);
  const tokens = [...new Set(cards?.filter(c => c.network === "base").map(c => c.token))].sort();
  const images = usePoll(() => (tokens.length ? tokenImages(tokens) : Promise.resolve<Record<string, string>>({})), [tokens.join()], 600_000).value;
  const groups = Map.groupBy(cards ?? [], c => c.app);
  return (
    <section aria-label="Cards" className="mt-5 border-t border-brand/70 pt-3 pb-2">
      <div className="flex justify-between">
        <h2 className="text-brand">Cards</h2>
        {cards?.length ? <span className="text-muted-foreground">{cards[0]!.no} collected</span> : null}
      </div>
      {!cards ? (
        <p className={error ? "text-bad" : "text-muted-foreground italic"}>{error === "log in first" ? "Log in to see your cards." : (error ?? "loading")}</p>
      ) : cards.length ? (
        [...groups].map(([app, list]) => (
          <div key={app} className="mt-3">
            <div className="flex items-center gap-2">
              <AgentLogo app={app} />
              {app}
              <span className="text-muted-foreground">{list.length}</span>
            </div>
            <div className={GRID}>
              {(open.includes(app) ? list : list.slice(0, FIRST)).map(c => (
                <Collectible key={c.id} card={c} image={images?.[c.token]} />
              ))}
            </div>
            {list.length > FIRST && !open.includes(app) ? (
              <button type="button" onClick={() => setOpen([...open, app])} className="mt-3 text-brand hover:text-foreground">
                show all {list.length}
              </button>
            ) : null}
          </div>
        ))
      ) : (
        <Empty onAgents={onAgents} />
      )}
    </section>
  );
};
