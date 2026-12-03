import { config } from "./config";

export type Post = {
  id: string;
  author: string;
  text: string;
  url: string;
  createdAt: string;
};

let sinceId: string | undefined;
let fileCursor = 0;

type XResponse = {
  data?: { id: string; text: string; author_id: string; created_at: string }[];
  includes?: { users?: { id: string; username: string }[] };
  meta?: { newest_id?: string };
};

const fromX = async (): Promise<Post[]> => {
  if (!config.xBearerToken || config.xAccounts.length === 0) return [];
  const query = config.xAccounts.map(a => `from:${a}`).join(" OR ") + " -is:retweet";
  const params = new URLSearchParams({
    query,
    max_results: "25",
    "tweet.fields": "created_at,author_id",
    expansions: "author_id",
    "user.fields": "username",
  });
  if (sinceId) params.set("since_id", sinceId);
  const res = await fetch(`https://api.x.com/2/tweets/search/recent?${params}`, {
    headers: { authorization: `Bearer ${config.xBearerToken}` },
  });
  if (!res.ok) throw new Error(`X search ${res.status}: ${await res.text()}`);
  const body = (await res.json()) as XResponse;
  if (body.meta?.newest_id) sinceId = body.meta.newest_id;
  const users = new Map(body.includes?.users?.map(u => [u.id, u.username]));
  return (body.data ?? []).reverse().map(t => {
    const author = users.get(t.author_id) ?? t.author_id;
    return { id: t.id, author, text: t.text, url: `https://x.com/${author}/status/${t.id}`, createdAt: t.created_at };
  });
};

const fromFile = async (): Promise<Post[]> => {
  if (!config.signalFile) return [];
  const all = (await Bun.file(config.signalFile).json()) as Post[];
  const next = all.slice(fileCursor, fileCursor + 1);
  fileCursor += next.length;
  return next;
};

export const nextPosts = async () => [...(await fromX()), ...(await fromFile())];
