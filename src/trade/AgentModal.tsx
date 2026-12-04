import { useState } from "react";
import type { BoardMember } from "../../worker/store";
import { useChatPlan } from "./chat";
import { isActive, useConnections, type Pending } from "./connections";
import type { Pool } from "./market";
import { TraderModal } from "./TraderModal";
import { usePoll } from "./ui";

const board = async (): Promise<BoardMember[]> => {
  const res = await fetch("/api/users");
  const body = await res.json();
  if (!res.ok) throw new Error(body.error);
  return body;
};

export const AgentModal = ({ onCoin, onPending, onAgents, onClose }: { onCoin: (p: Pool) => void; onPending: (p: Pending) => void; onAgents: () => void; onClose: () => void }) => {
  const { agents } = useConnections();
  const plan = useChatPlan();
  const members = usePoll(board, [], 30_000).value;
  const [picked, setPicked] = useState<string>();
  const agent = agents.find(a => a.id === picked) ?? agents.find(a => isActive(a)) ?? agents.find(a => a.last) ?? agents[0];
  if (!agent) return null;
  const ranked = members?.find(m => m.id === agent.id);
  const m: BoardMember = {
    ...(ranked ?? { key: "", handle: null, image: null, wallet: null, joined: agent.created, trades: 0, holds: [], returnPct: null, winRatePct: null }),
    id: agent.id,
    agent: agent.app,
    seen: agent.seen,
    strategy: plan.strategy,
    candle: plan.candle,
  };
  return <TraderModal key={agent.id} m={m} title={agent.app} others={agents} onPick={setPicked} plan={plan} onAgents={onAgents} onCoin={onCoin} onPending={onPending} onClose={onClose} />;
};
