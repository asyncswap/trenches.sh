import { useRef, useState } from "react";
import type { Card } from "../../worker/cards";
import { tokenImages } from "./market";
import { signedUsd } from "./pop";
import { meApi } from "./sync";
import { AgentLogo, Folder, TradeCard } from "./TradeCard";
import { Action, tone, usePoll } from "./ui";

const number = (n: number) => String(n).padStart(3, "0");
const link = (c: Card) => (c.network === "base" ? `https://basescan.org/tx/${c.hash}` : `https://hashscan.io/testnet/transaction/${c.hash}`);
const rowSize = () => (innerWidth < 640 ? 5 : 8);

const face = (c: Card, image?: string) => ({ ...c, address: c.token, image, title: c.strategy ?? (c.network === "base" ? "AI picks" : "Hedera") });

const Outcome = ({ card: c }: { card: Card }) =>
  c.profitUsd === null ? <span className={c.result === "holding" ? "text-brand" : "text-muted-foreground"}>{c.result}</span> : <span className={tone(c.profitUsd)}>{signedUsd(c.profitUsd)}</span>;

const MainCard = ({ card: c, image }: { card: Card; image?: string }) => (
  <div className="min-w-0">
    <TradeCard
      key={c.id}
      big
      card={face(c, image)}
      corner={number(c.no)}
      left={new Date(c.ts).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
      right={<Outcome card={c} />}
      className="card-show"
    />
    {c.hash ? (
      <a href={link(c)} target="_blank" rel="noreferrer" className="mt-2 inline-block text-brand hover:text-foreground">
        see the trade
      </a>
    ) : null}
  </div>
);

const Stack = ({ cards, images, picked, onPick }: { cards: Card[]; images?: Record<string, string>; picked: string; onPick: (id: string) => void }) => (
  <div className="flex h-60 pt-3">
    {cards.map(c => (
      <div key={c.id} className="group relative min-w-0 shrink basis-12 last:w-38 last:shrink-0 last:basis-38 focus-within:z-10 hover:z-20">
        <div className={`card-lift pointer-events-none absolute inset-y-0 left-0 w-38 group-focus-within:-translate-y-2 group-hover:-translate-y-2 ${c.id === picked ? "-translate-y-2" : ""}`}>
          <TradeCard card={face(c, images?.[c.token])} left={number(c.no)} right={<Outcome card={c} />} className="h-full" />
        </div>
        <button type="button" onClick={() => onPick(c.id)} aria-pressed={c.id === picked} aria-label={`Card ${c.no}: ${c.app}, ${c.side} ${c.symbol}`} className="absolute inset-0 outline-none" />
      </div>
    ))}
  </div>
);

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
  const [id, setId] = useState<string>();
  const main = useRef<HTMLDivElement>(null);
  const tokens = [...new Set(cards?.filter(c => c.network === "base").map(c => c.token))].sort();
  const images = usePoll(() => (tokens.length ? tokenImages(tokens) : Promise.resolve<Record<string, string>>({})), [tokens.join()], 600_000).value;
  const picked = cards?.find(c => c.id === id) ?? cards?.[0];
  const size = rowSize();
  const rows = (list: Card[]) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size).reverse());
  const pick = (next: string) => {
    setId(next);
    main.current?.scrollIntoView({ block: "nearest" });
  };
  return (
    <section aria-label="Cards" className="mt-5 border-t border-brand/70 pt-3 pb-2">
      <div className="flex justify-between">
        <h2 className="text-brand">Cards</h2>
        {cards?.length ? <span className="text-muted-foreground">{cards[0]!.no} collected</span> : null}
      </div>
      {!cards ? (
        <p className={error ? "text-bad" : "text-muted-foreground italic"}>{error === "log in first" ? "Log in to see your cards." : (error ?? "loading")}</p>
      ) : picked ? (
        <div className="mt-3 grid gap-x-6 gap-y-5 sm:grid-cols-[17rem_1fr]">
          <div ref={main} className="min-w-0 scroll-my-4">
            <div className="sm:sticky sm:top-2">
              <MainCard card={picked} image={images?.[picked.token]} />
            </div>
          </div>
          <div className="min-w-0 space-y-4">
            {[...Map.groupBy(cards, c => c.app)].map(([app, list]) => (
              <div key={app}>
                <div className="flex items-center gap-2">
                  <AgentLogo app={app} />
                  {app}
                  <span className="text-muted-foreground">{list.length}</span>
                  {list.length > size ? (
                    <button type="button" onClick={() => setOpen(open.includes(app) ? open.filter(a => a !== app) : [...open, app])} className="ml-auto text-brand hover:text-foreground">
                      {open.includes(app) ? "show less" : "show all"}
                    </button>
                  ) : null}
                </div>
                {rows(open.includes(app) ? list : list.slice(0, size)).map(row => (
                  <Stack key={row[0]!.id} cards={row} images={images} picked={picked.id} onPick={pick} />
                ))}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <Empty onAgents={onAgents} />
      )}
    </section>
  );
};
