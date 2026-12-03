import { useEffect, useRef, useState } from "react";
import { createPublicClient, fallback, http, type Hex } from "viem";
import { base } from "viem/chains";
import { BACKUP_RPC, LOGS_RPC } from "../../worker/rpc";
import { short } from "./ui";

const KEEP = 5_000;
const batch = { batchSize: 40, wait: 150 };
const client = createPublicClient({ chain: base, transport: fallback([LOGS_RPC, BACKUP_RPC].map(url => http(url, { batch, timeout: 8_000, retryCount: 0 })), { retryCount: 3, retryDelay: 600 }) });
const senders = new Map<string, Promise<string>>();

const senderOf = (hash: string) => {
  const known = senders.get(hash);
  if (known) return known;
  const found = client.getTransaction({ hash: hash as Hex }).then(t => t.from as string);
  senders.set(hash, found);
  found.catch(() => senders.delete(hash));
  if (senders.size > KEEP) senders.delete(senders.keys().next().value!);
  return found;
};

export const Trader = ({ hash, from, mine }: { hash: string; from: string; mine: boolean }) => {
  const cell = useRef<HTMLSpanElement>(null);
  const [sender, setSender] = useState("");
  const address = from || sender;
  useEffect(() => {
    if (address || !cell.current) return;
    let gone = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const look = (tries: number) =>
      senderOf(hash).then(
        s => gone || setSender(s),
        () => {
          if (!gone && tries > 0) retry = setTimeout(look, 2_000, tries - 1);
        },
      );
    const seen = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      seen.disconnect();
      look(3);
    });
    seen.observe(cell.current);
    return () => {
      gone = true;
      clearTimeout(retry);
      seen.disconnect();
    };
  }, [hash, address]);
  return (
    <span ref={cell} className="whitespace-nowrap">
      {address ? (
        <a href={`https://basescan.org/address/${address}`} target="_blank" rel="noreferrer" className="hover:text-foreground">
          {short(address)}
        </a>
      ) : (
        <span className="text-muted-foreground">—</span>
      )}
      {mine ? " ⭐" : null}
    </span>
  );
};
