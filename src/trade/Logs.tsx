import type { ReactNode } from "react";
import type { AgentLine } from "./connections";
import { ago } from "./market";
import { Box, short } from "./ui";

export type Status = { tone: "info" | "good" | "bad"; text: string; hash?: string };
export type LogLine = Status & { at: number };

export const mergeLogs = (own: LogLine[], agents: AgentLine[]): LogLine[] =>
  [...own, ...agents.map((l): LogLine => ({ at: l.at, tone: l.error ? "bad" : "info", text: `${l.app} ${l.text}${l.error ? ` · ${l.error}` : ""}` }))].sort((a, b) => a.at - b.at);

const colorOf = (l: Status) => (l.tone === "bad" ? "text-bad" : l.tone === "good" ? "text-good" : "");

const Tx = ({ hash }: { hash?: string }) =>
  hash ? (
    <a href={`https://basescan.org/tx/${hash}`} target="_blank" rel="noreferrer" className="ml-2 text-sky-400 underline">
      {short(hash)}
    </a>
  ) : null;

export const LogsBox = ({ logs, right, className = "min-h-0" }: { logs: LogLine[]; right: ReactNode; className?: string }) => (
  <Box title={`Logs (${logs.length})`} right={right} className={`flex flex-1 flex-col ${className}`}>
    <ol className="min-h-0 flex-1 basis-0 overflow-auto tabular-nums">
      {logs.length === 0 ? <li className="pt-4 text-center text-muted-foreground italic">nothing logged yet</li> : null}
      {[...logs].reverse().map((l, i) => (
        <li key={`${l.at}:${logs.length - i}`} className="flex gap-3">
          <span className="shrink-0 text-muted-foreground">{new Date(l.at).toLocaleTimeString()}</span>
          <span title={l.text} className={`fade-x min-w-0 flex-1 overflow-hidden whitespace-nowrap ${colorOf(l)}`}>
            {l.text}
            <Tx hash={l.hash} />
          </span>
        </li>
      ))}
    </ol>
  </Box>
);

export const StatusRow = ({ logs, onClick }: { logs: LogLine[]; onClick: () => void }) => {
  const last = logs.at(-1);
  return (
    <button type="button" onClick={onClick} title={last?.text ?? "Open the logs"} className="grid w-full grid-cols-[5rem_minmax(0,1fr)_auto] gap-x-4 text-left sm:grid-cols-[8rem_minmax(0,1fr)_auto]">
      <span className="text-brand">Status</span>
      <span role="status" className={`fade-x min-w-0 overflow-hidden whitespace-nowrap ${last ? colorOf(last) : "text-muted-foreground"}`}>
        {last?.text ?? "Ready."}
      </span>
      <span className="text-muted-foreground">{last ? ago(new Date(last.at).toISOString()) : ""}</span>
    </button>
  );
};
