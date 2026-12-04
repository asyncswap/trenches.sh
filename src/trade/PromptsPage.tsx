import { useState } from "react";
import { ClientPicker } from "./Agents";
import { useConnections } from "./connections";
import { CopyRow } from "./CopyRow";
import { CLIENTS, everyFor, everyText, LOOPS, loopMessage, type ClientName } from "./loops";

export const PromptsPage = () => {
  const { agents } = useConnections();
  const [picked, setPicked] = useState<ClientName>();
  const client = picked ?? CLIENTS.find(c => agents.some(a => a.app === c)) ?? "Claude Code";
  return (
    <article className="legal docs max-w-[76ch] py-2">
      <h1>PROMPTS</h1>
      <p>
        Messages your agent repeats by itself. <a href="?docs=agents">Connect your agent</a> first, then pick your app, copy a prompt and paste it in the chat. It asks you before each trade.
      </p>
      <div className="my-4">
        <ClientPicker value={client} onPick={setPicked} />
      </div>
      {LOOPS.map(l => (
        <CopyRow key={l.slug} slug={l.slug} name={l.name} kind={l.kind} note={`every ${everyText(everyFor(client, l.minutes))}`} about={l.about} text={loopMessage(client, l.minutes, l.prompt)} />
      ))}
      <section className="border-t border-brand/40 pt-4">
        <h2 className="mt-0!">Before you start</h2>
        <p>Your most per buy, take profit and stop loss still count. Set them with e on the a tab. Run one trading prompt at a time, so two do not argue over the same coins.</p>
        <p>Claude and ChatGPT repeat once an hour at most, so the fast prompts fit Claude Code and Codex better. Each look uses some of your plan with that app.</p>
        <p>Your agent follows the rules in the prompt, but rules can lose money. Start with Hedera practice or a small limit, and change any message to fit you.</p>
      </section>
    </article>
  );
};
