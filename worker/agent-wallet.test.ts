import { expect, test } from "bun:test";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { readFileSync } from "node:fs";
import { checkSwap } from "../agents/wallet/evm";
import { EVM } from "../src/trade/chains";
import { handleAgentWallet, newWalletKey, ownerWallet, switchWallet } from "./agent-wallet";
import { addAgent, checkIn, connections, removeAgent } from "./agents";
import { localDb } from "./sqlite";

const HOME = `0x${"11".repeat(20)}`;

const setup = async (app = "Claude Code") => {
  const db = localDb(":memory:");
  for (const u of ["u1", "u2"]) await db.prepare("INSERT INTO users (id, wallet, created_at, seen_at) VALUES (?1, ?2, 1, 1)").bind(u, u === "u1" ? HOME : null).run();
  const { id } = await addAgent(db, "u1", app);
  const call = async (key: string, path = "", body?: unknown) => {
    const res = await handleAgentWallet(new Request(`http://x/api/agent${path}`, { method: body ? "POST" : "GET", headers: { authorization: `Bearer ${key}` }, ...(body ? { body: JSON.stringify(body) } : {}) }), { DB: db }, path);
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  };
  return { db, id, call };
};

const link = async (call: Awaited<ReturnType<typeof setup>>["call"], key: string, account = privateKeyToAccount(generatePrivateKey())) => {
  const proof = { address: account.address, at: Date.now() };
  const { message } = (await call(key, "/wallet", proof)).body as { message: string };
  return { account, done: await call(key, "/wallet", { ...proof, signature: await account.signMessage({ message }) }) };
};

test("an agent links a wallet it can sign for, and the user's own wallet stays the one money goes back to", async () => {
  const { db, id, call } = await setup();
  const { key } = await newWalletKey(db, "u1", id);
  expect((await call(key)).body).toMatchObject({ app: "Claude Code", owner: HOME, wallet: null, on: true, maxEth: "0.01" });
  const stranger = privateKeyToAccount(generatePrivateKey());
  const proof = { address: stranger.address, at: Date.now() };
  expect((await call(key, "/wallet", { ...proof, signature: await privateKeyToAccount(generatePrivateKey()).signMessage({ message: "hi" }) })).status).toBe(400);
  expect((await call(key)).body.wallet).toBeNull();
  const { account, done } = await link(call, key);
  expect(done.body).toEqual({ ok: true });
  expect((await call(key)).body).toMatchObject({ wallet: account.address.toLowerCase(), owner: HOME });
  expect(await ownerWallet(db, "u1")).toBe(HOME);
  expect((await connections(db, "u1")).agents[0]).toMatchObject({ wallet: account.address.toLowerCase(), walletOn: 1 });
});

test("a wallet key works for one agent, keeps working after a new one, and stops when the agent is removed", async () => {
  const { db, id, call } = await setup();
  expect(newWalletKey(db, "u2", id)).rejects.toThrow("removed");
  const first = await newWalletKey(db, "u1", id);
  const second = await newWalletKey(db, "u1", id);
  expect((await call(first.key)).status).toBe(200);
  expect((await call(second.key)).status).toBe(200);
  await removeAgent(db, "u1", id);
  expect((await call(first.key)).status).toBe(403);
  expect((await call(second.key)).status).toBe(403);
  expect((await call("")).status).toBe(403);
});

test("only apps that run on the user's computer can have a wallet", async () => {
  const { db, id } = await setup("ChatGPT");
  expect(newWalletKey(db, "u1", id)).rejects.toThrow("Claude Code and Codex");
});

test("check in tells the agent to trade from its wallet, until the user pauses it", async () => {
  const { db, id, call } = await setup();
  const ref = { id, user: "u1", app: "Claude Code" };
  expect((await checkIn(db, ref, "hi", 8453)).instructions).toContain("propose_trade link with your reason");
  const { key } = await newWalletKey(db, "u1", id);
  const { account } = await link(call, key);
  const told = await checkIn(db, ref, "hi", 8453);
  expect(told).toMatchObject({ wallet: HOME, yourOwnWallet: { address: account.address.toLowerCase() } });
  expect(told.instructions).toContain("with trade on trenches-wallet");
  await switchWallet(db, "u2", id, false);
  expect((await call(key)).body.on).toBe(true);
  await switchWallet(db, "u1", id, false);
  expect((await call(key)).body.on).toBe(false);
  const paused = await checkIn(db, ref, "hi", 8453);
  expect(paused.yourOwnWallet?.use).toContain("paused");
  expect(paused.instructions).not.toContain("trenches-wallet");
});

test("trades need a linked wallet and real values", async () => {
  const { db, id, call } = await setup();
  const { key } = await newWalletKey(db, "u1", id);
  const trade = { hash: `0x${"ab".repeat(32)}`, pool: `0x${"cd".repeat(20)}`, token: `0x${"ef".repeat(20)}`, side: "buy", amount: "0.001", reason: "test" };
  expect((await call(key, "/trade", trade)).body.error).toBe("link the wallet first");
  await link(call, key);
  for (const bad of [{ hash: "0x1" }, { side: "send" }, { amount: "-1" }, { reason: "" }, { side: "sell", amount: "101" }]) expect((await call(key, "/trade", { ...trade, ...bad })).body.error).toBe("that trade is not valid");
  expect((await call(key, "/hedera", { ...trade, tokenId: "0.0.1", amount: 26 })).body.error).toBe("that trade is not valid");
  expect((await connections(db, "u1")).decisions.filter(d => d.action === "buy")).toEqual([]);
});

test("the wallet only signs swaps that go to Uniswap on Base for the amount it asked for", () => {
  const buy = { to: "0x6fF5693b99212Da76ad316178A184AB56D299b43", data: "0x", value: "0x64", chainId: 8453 };
  expect(() => checkSwap(buy, "buy", 100n)).not.toThrow();
  expect(() => checkSwap({ ...buy, to: HOME }, "buy", 100n)).toThrow("does not go to Uniswap");
  expect(() => checkSwap(buy, "buy", 99n)).toThrow("different amount");
  expect(() => checkSwap({ ...buy, chainId: 1 }, "buy", 100n)).toThrow("not for Base");
  expect(() => checkSwap({ ...buy, to: "0x02E5be68D46DAc0B524905bfF209cf47EE6dB2a9" }, "sell", 100n)).toThrow("different amount");
});

test("on Ethereum the wallet only signs swaps to the Ethereum Uniswap router", () => {
  const buy = { to: "0x66a9893cC07D91D95644AEDD05D03f95e1dBA8Af", data: "0x", value: "0x64", chainId: 1 };
  expect(() => checkSwap(buy, "buy", 100n, "ethereum")).not.toThrow();
  expect(() => checkSwap(buy, "buy", 100n)).toThrow("does not go to Uniswap");
  expect(() => checkSwap({ ...buy, chainId: 8453 }, "buy", 100n, "ethereum")).toThrow("not for Ethereum");
  expect(() => checkSwap({ ...buy, to: "0x6fF5693b99212Da76ad316178A184AB56D299b43", chainId: 1 }, "buy", 100n, "ethereum")).toThrow("does not go to Uniswap");
});

test("profits only go home when the user turned it on", async () => {
  const { db, id, call } = await setup();
  const { key } = await newWalletKey(db, "u1", id);
  const save = (plan: unknown) => db.prepare("INSERT INTO plans (user_id, plan, updated_at) VALUES ('u1', ?1, 1) ON CONFLICT (user_id) DO UPDATE SET plan = ?1").bind(JSON.stringify(plan)).run();
  expect((await call(key)).body.sendProfits).toBe(false);
  await save({ sendProfits: "yes" });
  expect((await call(key)).body.sendProfits).toBe(false);
  await save({ sendProfits: true });
  expect((await call(key)).body.sendProfits).toBe(true);
});

test("the signer knows the Uniswap routers of every chain the wallet trades on", () => {
  const policy = readFileSync(new URL("../signer/src/policy.rs", import.meta.url), "utf8").toLowerCase();
  for (const c of Object.values(EVM).filter(c => c.trades)) {
    const line = policy.split("\n").find(l => l.includes("chain {") && l.includes(`buy: "${c.buyRouter.toLowerCase()}"`));
    expect(line).toContain(`sell: "${c.sellProxy.toLowerCase()}"`);
  }
});
