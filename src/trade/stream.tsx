import { useEffect, useRef, useState, type ReactNode } from "react";

const calm = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

const nextWord = (text: string, at: number) => {
  const space = text.indexOf(" ", at + 1);
  return space < 0 ? text.length : space;
};

export const Stream = ({ text, play, after }: { text: string; play: boolean; after?: ReactNode }) => {
  const [shown, setShown] = useState(() => (play && !calm() ? 0 : text.length));
  useEffect(() => {
    if (shown >= text.length) return;
    const id = setTimeout(() => setShown(n => nextWord(text, n)), 35);
    return () => clearTimeout(id);
  }, [shown, text]);
  if (shown < text.length) return <>{text.slice(0, shown)}</>;
  return (
    <>
      {text}
      {after}
    </>
  );
};

const SETTLE_MS = 2000;

export const useFresh = (keys: string[]) => {
  const born = useRef(Date.now());
  const seen = useRef(new Set<string>());
  const settled = Date.now() - born.current > SETTLE_MS;
  const fresh = new Set(settled ? keys.filter(k => !seen.current.has(k)) : []);
  useEffect(() => {
    keys.forEach(k => seen.current.add(k));
  });
  return fresh;
};

export const Live = ({ text }: { text: string }) => {
  const first = useRef(text);
  return <Stream key={text} text={text} play={text !== first.current} />;
};
