import { useState } from "react";
import { useCopy } from "./Agents";
import { Action } from "./ui";

export const ITEM = "prompt";
export const itemFromUrl = () => new URLSearchParams(location.search).get(ITEM) ?? undefined;

const TONE: Record<string, string> = { Trades: "text-good", "Only sells": "text-bad" };

export const CopyRow = ({ slug, name, kind, note, about, text }: { slug: string; name: string; kind: string; note?: string; about: string; text: string }) => {
  const [open, setOpen] = useState(() => itemFromUrl() === slug);
  const message = useCopy("copy");
  const link = useCopy("share link");
  return (
    <section id={`item-${slug}`} className="scroll-mt-2 border-t border-brand/40 py-4">
      <div className="flex flex-wrap items-baseline gap-x-4">
        <h2 className="mt-0! mb-0!">{name}</h2>
        <span className={TONE[kind] ?? "text-sky-400"}>{kind}</span>
        {note ? <span className="text-muted-foreground">{note}</span> : null}
      </div>
      <p className="mt-2!">{about}</p>
      {open ? <code className="my-3 block border border-brand/40 p-3 break-words whitespace-pre-wrap text-sky-400!">{text}</code> : null}
      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2">
        <Action onClick={() => message.copy(text)}>{message.label}</Action>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="text-brand hover:text-foreground">
          {open ? "hide message" : "read message"}
        </button>
        <button type="button" onClick={() => link.copy(`${location.origin}/trade?docs=prompts&${ITEM}=${slug}`)} className="text-brand hover:text-foreground">
          {link.label}
        </button>
      </div>
    </section>
  );
};
