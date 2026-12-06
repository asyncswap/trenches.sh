import { userOf, type StoreEnv } from "./store";

export type BillingEnv = StoreEnv & {
  STRIPE_SECRET_KEY?: string;
  STRIPE_PRICE_ID?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  PRO_ORIGIN?: string;
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const ACTIVE = new Set(["active", "trialing", "past_due"]);
const TOLERANCE = 300;

const stripe = async (env: BillingEnv, path: string, form: Record<string, string>) => {
  const res = await fetch(`https://api.stripe.com/v1${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form),
  });
  const body = (await res.json()) as { url?: string; error?: { message?: string } };
  if (!res.ok) throw new Error(body.error?.message ?? `Stripe answered ${res.status}`);
  return body;
};

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");

export const verifyStripe = async (payload: string, header: string, secret: string, now = Date.now() / 1000) => {
  const parts = header.split(",").map(p => p.split("=") as [string, string]);
  const t = Number(parts.find(([k]) => k === "t")?.[1]);
  const sigs = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!Number.isFinite(t) || !sigs.length || Math.abs(now - t) > TOLERANCE) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const want = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${payload}`)));
  return sigs.some(s => s.length === want.length && [...s].reduce((d, c, i) => d | (c.charCodeAt(0) ^ want.charCodeAt(i)), 0) === 0);
};

type Sub = { id: string; customer: string; status: string; current_period_end?: number; items?: { data?: { current_period_end?: number }[] }; metadata?: Record<string, string> };
type Session = { client_reference_id?: string; customer?: string; subscription?: string; metadata?: Record<string, string> };

const periodEnd = (s: Sub) => s.current_period_end ?? s.items?.data?.[0]?.current_period_end ?? null;

const webhook = async (request: Request, env: BillingEnv) => {
  if (!env.STRIPE_WEBHOOK_SECRET || !env.DB) return json({ error: "Billing is not set up." }, 503);
  const payload = await request.text();
  if (!(await verifyStripe(payload, request.headers.get("stripe-signature") ?? "", env.STRIPE_WEBHOOK_SECRET))) return json({ error: "Bad signature." }, 400);
  const event = JSON.parse(payload) as { type: string; data: { object: unknown } };
  const now = Date.now();
  if (event.type === "checkout.session.completed") {
    const s = event.data.object as Session;
    const user = s.client_reference_id ?? s.metadata?.user;
    if (user && s.customer && s.subscription)
      await env.DB.prepare(
        "INSERT INTO pro (user_id, customer, subscription, status, updated_at) VALUES (?1, ?2, ?3, 'active', ?4) ON CONFLICT (user_id) DO UPDATE SET customer = ?2, subscription = ?3, status = 'active', updated_at = ?4",
      )
        .bind(user, s.customer, s.subscription, now)
        .run();
  } else if (event.type.startsWith("customer.subscription.")) {
    const s = event.data.object as Sub;
    const status = event.type === "customer.subscription.deleted" ? "canceled" : s.status;
    await env.DB.prepare("UPDATE pro SET status = ?2, period_end = ?3, updated_at = ?4 WHERE subscription = ?1").bind(s.id, status, periodEnd(s), now).run();
    if (s.metadata?.user)
      await env.DB.prepare(
        "INSERT INTO pro (user_id, customer, subscription, status, period_end, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT (user_id) DO UPDATE SET customer = ?2, subscription = ?3, status = ?4, period_end = ?5, updated_at = ?6",
      )
        .bind(s.metadata.user, s.customer, s.id, status, periodEnd(s), now)
        .run();
  }
  return json({ received: true });
};

const proOf = async (env: BillingEnv, user: string) =>
  env.DB ? await env.DB.prepare("SELECT customer, status, period_end FROM pro WHERE user_id = ?1").bind(user).first<{ customer: string; status: string; period_end: number | null }>() : null;

export const handlePro = async (request: Request, env: BillingEnv, path: string) => {
  if (path === "/webhook" && request.method === "POST") return webhook(request, env);
  const ready = !!(env.STRIPE_SECRET_KEY && env.STRIPE_PRICE_ID);
  const user = await userOf(request, env);
  if (path === "" && request.method === "GET") {
    const row = user ? await proOf(env, user) : null;
    return json({ ready, pro: !!row && ACTIVE.has(row.status), status: row?.status ?? null, periodEnd: row?.period_end ?? null });
  }
  if (request.method !== "POST") return json({ error: "Not found." }, 404);
  if (!user) return json({ error: "Log in first." }, 401);
  if (!ready) return json({ error: "Pro checkout is not open yet." }, 503);
  const origin = env.PRO_ORIGIN ?? new URL(request.url).origin;
  try {
    if (path === "/checkout") {
      const row = await proOf(env, user);
      if (row && ACTIVE.has(row.status)) return json({ error: "You already have Pro." }, 409);
      const session = await stripe(env, "/checkout/sessions", {
        mode: "subscription",
        "line_items[0][price]": env.STRIPE_PRICE_ID!,
        "line_items[0][quantity]": "1",
        client_reference_id: user,
        "metadata[user]": user,
        "subscription_data[metadata][user]": user,
        ...(row?.customer ? { customer: row.customer } : {}),
        success_url: `${origin}/alt/plans?pro=welcome`,
        cancel_url: `${origin}/alt/plans`,
      });
      return json({ url: session.url });
    }
    if (path === "/portal") {
      const row = await proOf(env, user);
      if (!row) return json({ error: "No Pro plan to manage." }, 404);
      const session = await stripe(env, "/billing_portal/sessions", { customer: row.customer, return_url: `${origin}/alt/plans` });
      return json({ url: session.url });
    }
  } catch (e) {
    return json({ error: (e as Error).message }, 502);
  }
  return json({ error: "Not found." }, 404);
};
