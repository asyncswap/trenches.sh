import { useEffect, useMemo, useRef, useState } from "react";
import { chainClient } from "../../worker/rpc";
import { ethPriceUsd } from "./ethPrice";
import { marketChain, type Pool } from "./market";
import { isEth, readSwap, swapFilter, type Head, type RawLog, type Swap } from "./swaps";
import { usePoll } from "./ui";

const BACK = 9_000;
const KEEP = 5_000;
const PAINT = 400;
const PING = 15_000;
const SILENT = 40_000;
const MAX_WAIT = 30_000;

let node = 0;

const follow = (pool: Pool, onChange: (swaps: Swap[], on: boolean) => void) => {
  const chain = marketChain();
  const NODES = chain.sockets;
  if (!NODES.length) return () => {};
  const swaps = new Map<string, Swap>();
  let ws: WebSocket | undefined;
  let on = false;
  let stopped = false;
  let heard = 0;
  let tries = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let paint: ReturnType<typeof setTimeout> | undefined;

  const changed = () => {
    paint ??= setTimeout(() => {
      paint = undefined;
      const list = [...swaps.values()].sort((a, b) => a.order - b.order);
      for (const s of list.splice(0, Math.max(0, list.length - KEEP))) swaps.delete(s.key);
      onChange(list, on);
    }, PAINT);
  };
  const add = (log: RawLog, head: Head) => {
    if (log.removed) swaps.delete(`${log.transactionHash}:${Number(log.logIndex)}`);
    else {
      const s = readSwap(pool, log, head);
      if (s) swaps.set(s.key, s);
    }
    changed();
  };
  const fill = async () => {
    const client = chainClient(chain.key);
    const head = { block: Number(await client.getBlockNumber({ cacheTime: 0 })), ts: Date.now() / 1000 };
    const range = { fromBlock: `0x${(head.block - Math.round((BACK * 2) / chain.blockSeconds)).toString(16)}`, toBlock: "latest" };
    const logs = (await client.request({ method: "eth_getLogs", params: [{ ...swapFilter(pool), ...range }] } as never)) as RawLog[];
    if (!stopped) logs.forEach(l => add(l, head));
  };

  const fillUntilDone = (socket: WebSocket, left = 6) => {
    fill().catch(() => {
      if (left > 0) setTimeout(() => ws === socket && fillUntilDone(socket, left - 1), 1_500 * (7 - left));
    });
  };

  const close = () => {
    clearTimeout(retry);
    const old = ws;
    ws = undefined;
    old?.close();
    if (on) {
      on = false;
      changed();
    }
  };
  const again = () => {
    close();
    node = (node + 1) % NODES.length;
    if (!stopped && document.visibilityState === "visible") retry = setTimeout(open, Math.min(MAX_WAIT, 500 * 2 ** tries++));
  };
  const open = () => {
    if (stopped || ws) return;
    const socket = new WebSocket(NODES[node % NODES.length]!);
    ws = socket;
    heard = Date.now();
    socket.onopen = () => socket.send(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_subscribe", params: ["logs", swapFilter(pool)] }));
    socket.onmessage = e => {
      if (ws !== socket) return;
      heard = Date.now();
      const m = JSON.parse(String(e.data)) as { id?: number; error?: unknown; params?: { result: RawLog } };
      if (m.id === 1) {
        if (m.error) return again();
        on = true;
        tries = 0;
        changed();
        fillUntilDone(socket);
      } else if (m.params) add(m.params.result, { block: 0, ts: Date.now() / 1000 });
    };
    socket.onclose = () => ws === socket && again();
  };
  const ping = setInterval(() => {
    if (!ws) return;
    if (Date.now() - heard > SILENT) again();
    else if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "eth_blockNumber", params: [] }));
  }, PING);
  const seen = () => {
    if (document.visibilityState !== "visible") return close();
    tries = 0;
    open();
  };
  document.addEventListener("visibilitychange", seen);
  seen();
  return () => {
    stopped = true;
    close();
    clearTimeout(paint);
    clearInterval(ping);
    document.removeEventListener("visibilitychange", seen);
  };
};

const NONE: { address?: string; swaps: Swap[]; on: boolean } = { swaps: [], on: false };

export const useLive = (pool: Pool | undefined) => {
  const [state, setState] = useState(NONE);
  const latest = useRef(pool);
  latest.current = pool;
  const address = pool?.address;
  useEffect(() => {
    if (!address) return;
    return follow(latest.current!, (swaps, on) => setState({ address, swaps, on }));
  }, [address]);
  const eth = !!pool && isEth(pool.quote);
  const ethUsd = usePoll(() => (eth ? ethPriceUsd(chainClient(marketChain().key)) : Promise.resolve(0)), [eth], 15_000).value;
  const quoteUsd = (eth && ethUsd) || pool?.quoteUsd || 0;
  const { swaps, on } = address && state.address === address ? state : NONE;
  return useMemo(() => ({ swaps, on, quoteUsd }), [swaps, on, quoteUsd]);
};
