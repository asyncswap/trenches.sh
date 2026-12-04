import { expect, test } from "bun:test";
import { concat, encodeAbiParameters, hashTypedData, keccak256 } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { consentFor, labelOf } from "../src/trade/ens";
import { handleAvatar, nameAgent, namesOf, saveConsent } from "./names";
import { localDb } from "./sqlite";

const PARENT = "example.eth";
const HOME = `0x${"11".repeat(20)}` as const;

const setup = async (...handles: (string | null)[]) => {
  const db = localDb(":memory:");
  for (const [i, h] of handles.entries()) await db.prepare("INSERT INTO users (id, x_handle, created_at, seen_at) VALUES (?1, ?2, 1, 1)").bind(`u${i}`, h).run();
  return { DB: db, ENS_PARENT: PARENT };
};
const agent = (user: string, app = "Claude Code") => {
  const account = privateKeyToAccount(generatePrivateKey());
  return { account, ref: { user, app, wallet: account.address.toLowerCase() } };
};

test("the wallet signs the ENSIP-28 message", () => {
  const { domain, types, primaryType, message } = consentFor("a.example.eth", HOME, 1_800_000_000);
  const struct = encodeAbiParameters(
    [{ type: "bytes32" }, { type: "bytes32" }, { type: "uint256" }, { type: "address" }, { type: "uint256" }],
    ["0x8dff32c14409d396587044aa7663b77f60b1d374ec13710f3f0acdc3a810a94d", message.node, 8453n, HOME, 1_800_000_000n],
  );
  const mainnet = "0xefbd5fd6831eeaf1b039217878898cb25c5afb12a1789321e1e4b870d56bdab0";
  expect(hashTypedData({ domain, types, primaryType, message })).toBe(keccak256(concat(["0x1901", mainnet, keccak256(struct)])));
});

test("X names become ENS labels", () => {
  expect(labelOf("Meek_10x")).toBe("meek-10x");
  expect(labelOf("__a__b__")).toBe("a-b");
  expect(labelOf("___")).toBe("");
});

test("an agent is named under its user, and keeps the name", async () => {
  const env = await setup("Meek_10x");
  const { ref } = agent("u0");
  expect(await nameAgent(env, ref, HOME)).toMatchObject({ name: "claude.meek-10x.example.eth", live: false });
  expect((await nameAgent(env, agent("u0", "Codex").ref, HOME))?.name).toBe("codex.meek-10x.example.eth");
  await env.DB.prepare("UPDATE users SET x_handle = 'other'").bind().run();
  expect((await nameAgent(env, ref, HOME))?.name).toBe("claude.meek-10x.example.eth");
  expect(Object.keys(await namesOf(env.DB, "u0")).sort()).toEqual(["", "Claude Code", "Codex"]);
});

test("no two users share a name, and one without a proved X name gets a plain one", async () => {
  const env = await setup("a_b", "A__B", null);
  const names = await Promise.all([0, 1, 2].map(i => nameAgent(env, agent(`u${i}`).ref, HOME)));
  expect(names[0]?.name).toBe("claude.a-b.example.eth");
  expect(names[1]?.name).toMatch(/^claude\.a-b-[0-9a-f]{4}\.example\.eth$/);
  expect(names[2]?.name).toMatch(/^claude\.trader-[0-9a-f]{8}\.example\.eth$/);
});

test("official sounding names are not given out", async () => {
  const env = await setup("Treasury");
  expect((await nameAgent(env, agent("u0").ref, HOME))?.name).toMatch(/^claude\.treasury-[0-9a-f]{4}\.example\.eth$/);
});

test("agents and the site have a picture", async () => {
  const env = await setup("a");
  expect(await (await handleAvatar(env, "claude.svg")).text()).toStartWith("<svg");
  expect(await (await handleAvatar(env, "trenches.svg")).text()).toStartWith("<svg");
  expect((await handleAvatar(env, "nope.svg")).status).toBe(404);
});

test("a user's name shows their own picture", async () => {
  const env = await setup("a", "b");
  await nameAgent(env, agent("u0").ref, HOME);
  expect((await handleAvatar(env, "a.example.eth")).status).toBe(404);
  await env.DB.prepare("INSERT INTO pictures (user_id, id, source, type, data, at) VALUES ('u0', ?1, 'x', 'image/png', ?2, 1)").bind(crypto.randomUUID(), btoa("pic")).run();
  const image = await handleAvatar(env, "a.example.eth");
  expect(await image.text()).toBe("pic");
  expect(image.headers.get("content-type")).toBe("image/png");
  expect((await handleAvatar(env, "claude.a.example.eth")).status).toBe(404);
});

test("no names without a parent name, or for apps without a wallet", async () => {
  const env = await setup("a");
  expect(await nameAgent({ DB: env.DB }, agent("u0").ref, HOME)).toBeUndefined();
  expect(await nameAgent(env, agent("u0", "ChatGPT").ref, HOME)).toBeUndefined();
});

test("only the agent's own wallet can sign for its name, and a new wallet signs again", async () => {
  const env = await setup("a");
  const { account, ref } = agent("u0");
  const { name, signUntil } = (await nameAgent(env, ref, HOME))!;
  const sign = (by = account, until = signUntil!) => by.signTypedData(consentFor(name, account.address, until));
  expect(saveConsent(env, ref, { expiresAt: signUntil, signature: sign(agent("u0").account) as never })).rejects.toThrow("not valid");
  expect(saveConsent(env, ref, { expiresAt: signUntil, signature: await sign(agent("u0").account) })).rejects.toThrow("not from this wallet");
  expect(saveConsent(env, ref, { expiresAt: signUntil! + 86_400 * 400, signature: await sign(account, signUntil! + 86_400 * 400) })).rejects.toThrow("not valid");
  await saveConsent(env, ref, { expiresAt: signUntil, signature: await sign() });
  expect((await nameAgent(env, ref, HOME))?.signUntil).toBeUndefined();
  expect((await nameAgent(env, agent("u0").ref, HOME))?.signUntil).toBeGreaterThan(0);
});
