import { useEffect, useState } from "react";
import { mirror } from "./topics";

export type Entry = {
  seq: number;
  consensusAt: string;
  agent: string;
  kind: string;
  at: string;
  headline?: string;
  detail?: string;
  source?: string;
  author?: string;
  calls?: { tokenId: string; side: string; conviction: number; sizeHbar: number; reason: string }[];
  signal?: number;
  tokenId?: string;
  symbol?: string;
  side?: string;
  conviction?: number;
  reason?: string;
  rule?: string;
  hbar?: number;
  expectedOut?: string;
  txId?: string;
  status?: string;
};

type MirrorMessage = { sequence_number: number; consensus_timestamp: string; message: string };

const decode = (m: MirrorMessage): Entry | null => {
  try {
    const bytes = Uint8Array.from(atob(m.message), c => c.charCodeAt(0));
    const body = JSON.parse(new TextDecoder().decode(bytes));
    return { ...body, seq: m.sequence_number, consensusAt: m.consensus_timestamp };
  } catch {
    return null;
  }
};

export const useTopic = (network: string, topicId: string, everyMs = 4000) => {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!topicId) return;
    let stopped = false;
    const load = async () => {
      try {
        const res = await fetch(`${mirror(network)}/api/v1/topics/${topicId}/messages?order=desc&limit=100`);
        if (!res.ok) throw new Error(`mirror node ${res.status}`);
        const body = (await res.json()) as { messages: MirrorMessage[] };
        if (!stopped) {
          setEntries(body.messages.map(decode).filter((e): e is Entry => e !== null));
          setError(null);
        }
      } catch (e) {
        if (!stopped) setError((e as Error).message);
      }
    };
    load();
    const id = setInterval(load, everyMs);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [network, topicId, everyMs]);

  return { entries, error };
};
