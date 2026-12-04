import type { Db } from "./store";

const X_PICTURE = /^https:\/\/(pbs|abs)\.twimg\.com\/[\w./%-]{1,300}$/;
const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_BYTES = 100_000;

type Get = (url: string) => Promise<Response>;
const download: Get = url => fetch(url, { redirect: "manual", signal: AbortSignal.timeout(5_000) });

export const pictureUrl = (v: unknown) => (typeof v === "string" && X_PICTURE.test(v) ? v : null);

export const savePicture = async (db: Db, user: string, source: string | null, get = download) => {
  if (!source) return void (await db.prepare("DELETE FROM pictures WHERE user_id = ?1").bind(user).run());
  const saved = await db.prepare("SELECT source FROM pictures WHERE user_id = ?1").bind(user).first<{ source: string }>();
  if (saved?.source === source) return;
  const res = await get(source.replace(/_normal(\.\w+)$/, "_200x200$1"));
  const type = res.headers.get("content-type")?.split(";")[0] ?? "";
  if (!res.ok || !TYPES.includes(type) || Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) return;
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!bytes.length || bytes.length > MAX_BYTES) return;
  await db
    .prepare("INSERT INTO pictures (user_id, id, source, type, data, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT (user_id) DO UPDATE SET id = ?2, source = ?3, type = ?4, data = ?5, at = ?6")
    .bind(user, crypto.randomUUID(), source, type, btoa(bytes.reduce((s, b) => s + String.fromCharCode(b), "")), Date.now())
    .run();
};

export const handlePicture = async (env: { DB?: Db }, id: string) => {
  const p = /^[0-9a-f-]{36}$/.test(id) ? await env.DB?.prepare("SELECT type, data FROM pictures WHERE id = ?1").bind(id).first<{ type: string; data: string }>() : null;
  if (!p) return new Response("not found", { status: 404 });
  return new Response(Uint8Array.from(atob(p.data), c => c.charCodeAt(0)), { headers: { "content-type": p.type, "x-content-type-options": "nosniff", "cache-control": "public, max-age=31536000, immutable" } });
};
