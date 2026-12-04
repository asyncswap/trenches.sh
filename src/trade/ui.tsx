import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Profile } from "./wallet";

export const usePoll = <T,>(load: () => Promise<T>, deps: unknown[], everyMs: number) => {
  const [value, setValue] = useState<T>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    let live = true;
    const run = () =>
      load()
        .then(v => live && (setValue(v), setError(undefined)))
        .catch(e => live && setError((e as Error).message));
    setValue(undefined);
    run();
    const id = setInterval(run, everyMs);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, deps);
  return { value, error };
};

export const useStored = (key: string, initial: string) => {
  const [v, setV] = useState<string>(() => localStorage.getItem(key) ?? initial);
  useEffect(() => localStorage.setItem(key, v), [key, v]);
  return [v, setV] as const;
};

export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
export const num = (n: number, digits = 6) => n.toLocaleString(undefined, { maximumSignificantDigits: digits });
export const pct = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(Math.abs(n) >= 100 ? 0 : 1)}%`;
export const tone = (n: number) => (n >= 0 ? "text-good" : "text-bad");
export const Key = ({ k, onClick, children, color = "text-brand" }: { k: string; onClick?: () => void; children?: ReactNode; color?: string }) => (
  <button type="button" onClick={onClick} className="whitespace-nowrap text-left hover:text-foreground">
    <span className={color}>[{k}]</span>
    {children ? <span className="ml-1.5">{children}</span> : null}
  </button>
);

export const Box = ({ title, right, className = "", children }: { title: ReactNode; right?: ReactNode; className?: string; children: ReactNode }) => (
  <section className={`relative min-w-0 border border-brand/70 px-3 pt-4 pb-2 ${className}`}>
    <div className="absolute -top-3 left-3 flex max-w-[calc(100%-1.5rem)] bg-background px-1.5 text-brand">{title}</div>
    {right ? <div className="absolute -top-3 right-3 flex gap-2 bg-background px-1.5 empty:hidden">{right}</div> : null}
    {children}
  </section>
);

export const Field = ({ label, children, className = "", fade = false }: { label: string; children: ReactNode; className?: string; fade?: boolean }) => (
  <div className="grid grid-cols-[7.5rem_1fr] gap-2">
    <span className="text-brand">{label}</span>
    <span className={`min-w-0 whitespace-nowrap ${fade ? "fade-x overflow-hidden" : ""} ${className}`}>{children}</span>
  </div>
);

export const useKeys = (handler: (e: KeyboardEvent) => boolean | void, deps: unknown[]) => {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA") {
        if (e.key === "Escape") t.blur();
        return;
      }
      if (document.querySelector('[role="dialog"]')) return;
      if (ref.current(e) !== false) e.preventDefault();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, deps);
};

export const Modal = ({ title, wide = false, onClose, children }: { title: string; wide?: boolean; onClose: () => void; children: ReactNode }) => {
  const close = useRef(onClose);
  close.current = onClose;
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    addEventListener("keydown", onKey);
    return () => {
      removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, []);
  return (
    <div role="dialog" aria-modal="true" aria-label={title} onClick={onClose} className="fixed inset-0 z-50 flex items-center justify-center bg-background/60 p-4 backdrop-blur-[2px]">
      <div ref={panel} tabIndex={-1} onClick={e => e.stopPropagation()} className={`max-h-[85vh] w-full ${wide ? "max-w-3xl" : "max-w-2xl"} overflow-y-auto bg-background pt-3 outline-none`}>
        <Box title={title} right={<Key k="Esc" onClick={onClose}>close</Key>}>
          {children}
        </Box>
      </div>
    </div>
  );
};

export const Action = ({ onClick, disabled, yes = false, children }: { onClick?: () => void; disabled?: boolean; yes?: boolean; children: string }) => (
  <button type={onClick ? "button" : "submit"} onClick={onClick} disabled={disabled} className={`border px-3 py-1 disabled:opacity-40 ${yes ? "border-good bg-good text-background hover:opacity-85" : "border-brand/70 text-brand hover:bg-brand/15"}`}>
    {children}
  </button>
);

export const INPUT = "w-24 border-b border-brand/70 bg-transparent outline-none focus:border-foreground";

export const Avatar = ({ profile, className }: { profile?: Pick<Profile, "handle" | "image">; className: string }) => {
  const [failed, setFailed] = useState<string>();
  return (
    <span className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-brand/70 text-brand ${className}`}>
      {profile?.image && profile.image !== failed ? (
        <img src={profile.image} alt="" referrerPolicy="no-referrer" onError={() => setFailed(profile.image)} className="size-full object-cover" />
      ) : profile?.handle ? (
        profile.handle[0]!.toUpperCase()
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden className="size-3/5">
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" />
        </svg>
      )}
    </span>
  );
};

const hue = (seed: string) => {
  let h = 0;
  for (const c of seed.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
};

export const TokenIcon = ({ token, className = "size-4" }: { token: { symbol: string; address?: string; image?: string }; className?: string }) => {
  const [broken, setBroken] = useState(false);
  return token.image && !broken ? (
    <img src={token.image} alt="" loading="lazy" onError={() => setBroken(true)} className={`${className} shrink-0 rounded-full object-cover`} />
  ) : (
    <span
      aria-hidden
      style={{ background: `oklch(0.62 0.13 ${hue(token.address ?? token.symbol)})` }}
      className={`${className} inline-flex shrink-0 items-center justify-center rounded-full text-[0.6em] text-white uppercase`}
    >
      {token.symbol.slice(0, 1)}
    </span>
  );
};
