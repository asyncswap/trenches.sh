import { expect, test } from "bun:test";
import { verifyStripe } from "./billing";

const sign = async (payload: string, secret: string, t: number) => {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${payload}`));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, "0")).join("");
};

test("accepts a fresh Stripe signature", async () => {
  const t = 1_800_000_000;
  const header = `t=${t},v1=${await sign("{}", "whsec_test", t)}`;
  expect(await verifyStripe("{}", header, "whsec_test", t + 10)).toBe(true);
});

test("rejects a wrong secret, a changed body and an old timestamp", async () => {
  const t = 1_800_000_000;
  const header = `t=${t},v1=${await sign("{}", "whsec_test", t)}`;
  expect(await verifyStripe("{}", header, "whsec_other", t)).toBe(false);
  expect(await verifyStripe('{"a":1}', header, "whsec_test", t)).toBe(false);
  expect(await verifyStripe("{}", header, "whsec_test", t + 301)).toBe(false);
  expect(await verifyStripe("{}", "", "whsec_test", t)).toBe(false);
});
