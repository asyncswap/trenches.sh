import { createPublicClient, createWalletClient, decodeAbiParameters, decodeFunctionResult, encodeFunctionData, fallback, hexToBigInt, http, keccak256, namehash, parseAbi, parseGwei, recoverTypedDataAddress, size, slice, toHex, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { mainnet } from "viem/chains";
import { normalize, packetToBytes, toCoinType } from "viem/ens";
import { accountsKey, agentCalls, CONSENT_FOR, consentFor, ENS_APPS, labelOf, proofKey, resolverAbi, TRADES_ON, userCalls } from "../src/trade/ens";
import { tradeScores, traderDetail, traderKey, scoreKey } from "./agents";
import { chainOf, type Db, type StoreEnv } from "./store";

export type NamesEnv = StoreEnv & { ENS_PARENT?: string; ENS_RESOLVER?: string; ENS_KEY?: string; ETH_RPC_URL?: string };

const PER_DAY = 20;
const PER_TX = 5;
const MOST_GWEI = "15";
const MOVE_EVERY = 6 * 60 * 60_000;
const STUCK_AFTER = 15 * 60_000;
const RENEW_BEFORE = 30 * 24 * 3600;
const SIGNATURE = /^0x[0-9a-f]{130}$/i;
const READS = ["https://ethereum-rpc.publicnode.com", "https://eth.drpc.org", "https://gateway.tenderly.co/public/mainnet"];

const transport = (env: NamesEnv) => (env.ETH_RPC_URL ? http(env.ETH_RPC_URL) : fallback(READS.map(url => http(url, { timeout: 8_000, retryCount: 0 }))));
const ethereum = (env: NamesEnv) => createPublicClient({ chain: mainnet, transport: transport(env) });

type Row = { name: string; user_id: string; app: string; address: string; handle: string | null; expires_at: number | null; consent: string | null; status: "new" | "sent" | "live"; tx: string | null; sent_at: number | null };
export type Named = { name: string; live: boolean };

const rowOf = (db: Db, user: string, app: string) => db.prepare("SELECT * FROM names WHERE user_id = ?1 AND app = ?2").bind(user, app).first<Row>();

const save = async (db: Db, user: string, app: string, name: string, address: string, handle: string | null, now: number) =>
  !!(await db.prepare("INSERT INTO names (name, user_id, app, address, handle, status, created_at) VALUES (?1, ?2, ?3, ?4, ?5, 'new', ?6) ON CONFLICT DO NOTHING RETURNING name").bind(name, user, app, address, handle, now).first());

const move = (db: Db, name: string, address: string) => db.prepare("UPDATE names SET address = ?2, expires_at = NULL, consent = NULL, status = 'new' WHERE name = ?1 AND address <> ?2").bind(name, address).run();

const userName = async (db: Db, parent: string, user: string, address: string, now: number) => {
  const known = await rowOf(db, user, "");
  if (known) return (await move(db, known.name, address), known.name);
  const handle = (await db.prepare("SELECT x_handle FROM users WHERE id = ?1").bind(user).first<{ x_handle: string | null }>())?.x_handle ?? null;
  const key = await traderKey(user, null);
  const label = handle ? labelOf(handle) : "";
  const picks = [...(label ? [label, `${label}-${key.slice(0, 4)}`] : []), `trader-${key.slice(0, 8)}`];
  for (const pick of picks) if (await save(db, user, "", `${pick}.${parent}`, address, handle, now)) return `${pick}.${parent}`;
  return (await rowOf(db, user, ""))?.name;
};

export const nameAgent = async (env: NamesEnv, agent: { user: string; app: string; wallet: string }, owner: string, now = Date.now()) => {
  const { DB: db, ENS_PARENT: parent } = env;
  const label = ENS_APPS[agent.app];
  if (!db || !parent || !label) return undefined;
  const above = await userName(db, parent, agent.user, owner, now);
  if (!above) return undefined;
  const name = `${label}.${above}`;
  await save(db, agent.user, agent.app, name, agent.wallet, null, now);
  await move(db, name, agent.wallet);
  const row = await rowOf(db, agent.user, agent.app);
  if (!row) return undefined;
  const signed = !!row.consent && (row.expires_at ?? 0) > now / 1000 + RENEW_BEFORE;
  return { name: row.name, live: row.status === "live", ...(signed ? {} : { signUntil: Math.floor(now / 1000) + CONSENT_FOR }) };
};

export const saveConsent = async (env: NamesEnv, agent: { user: string; app: string; wallet: string }, p: { expiresAt?: unknown; signature?: unknown }, now = Date.now()) => {
  const row = await rowOf(env.DB!, agent.user, agent.app);
  const expiresAt = Number(p.expiresAt);
  const late = expiresAt - now / 1000;
  if (!row || row.address !== agent.wallet) throw new Error("this wallet has no name yet");
  if (!Number.isSafeInteger(expiresAt) || late < RENEW_BEFORE || late > CONSENT_FOR + 3600 || typeof p.signature !== "string" || !SIGNATURE.test(p.signature)) throw new Error("that signature is not valid");
  const signer = await recoverTypedDataAddress({ ...consentFor(row.name, agent.wallet as Address, expiresAt), signature: p.signature as Hex }).catch(() => "");
  if (signer.toLowerCase() !== agent.wallet) throw new Error("that signature is not from this wallet");
  await env.DB!.prepare("UPDATE names SET expires_at = ?2, consent = ?3, status = 'new' WHERE name = ?1").bind(row.name, expiresAt, p.signature).run();
};

export const namesOf = async (db: Db, user: string): Promise<Record<string, Named>> => {
  const { results } = await db.prepare("SELECT app, name, status FROM names WHERE user_id = ?1").bind(user).all<{ app: string; name: string; status: string }>();
  return Object.fromEntries(results.map(r => [r.app, { name: r.name, live: r.status === "live" }]));
};

const callsFor = (r: Row) => (r.app ? agentCalls(r.name, r.app, r.address as Address, r.consent && r.expires_at ? { expiresAt: r.expires_at, signature: r.consent as Hex } : undefined) : userCalls(r.name, r.address as Address, r.handle));

const settle = async (env: NamesEnv, db: Db, now: number) => {
  const sent = await db.prepare("SELECT DISTINCT tx, sent_at FROM names WHERE status = 'sent'").all<{ tx: Hex; sent_at: number }>();
  for (const { tx, sent_at } of sent.results) {
    const receipt = await ethereum(env).getTransactionReceipt({ hash: tx }).catch(() => undefined);
    if (receipt?.status === "success") await db.prepare("UPDATE names SET status = 'live' WHERE tx = ?1 AND status = 'sent'").bind(tx).run();
    else if (receipt || now - sent_at > STUCK_AFTER) await db.prepare("UPDATE names SET status = 'new' WHERE tx = ?1 AND status = 'sent'").bind(tx).run();
    else return false;
  }
  return true;
};

export const issueNames = async (env: NamesEnv, now = Date.now()) => {
  const { DB: db, ENS_KEY: key, ENS_RESOLVER: resolver } = env;
  if (!db || !key || !resolver || !(await settle(env, db, now))) return 0;
  const today = await db.prepare("SELECT COUNT(*) AS n FROM names WHERE sent_at > ?1").bind(now - 86_400_000).first<{ n: number }>();
  const room = Math.min(PER_TX, PER_DAY - (today?.n ?? 0));
  if (room <= 0) return 0;
  const { results: rows } = await db.prepare("SELECT * FROM names WHERE status = 'new' AND (app = '' OR consent IS NOT NULL OR created_at < ?1) AND (sent_at IS NULL OR sent_at < ?2) ORDER BY created_at, app LIMIT ?3").bind(now - 5 * 60_000, now - MOVE_EVERY, room).all<Row>();
  if (!rows.length) return 0;
  const account = privateKeyToAccount(key as Hex);
  const client = ethereum(env);
  const fees = await client.estimateFeesPerGas();
  if (fees.maxFeePerGas > parseGwei(MOST_GWEI)) return 0;
  const request = await createWalletClient({ account, chain: mainnet, transport: transport(env) }).prepareTransactionRequest({
    to: resolver as Address,
    data: encodeFunctionData({ abi: resolverAbi, functionName: "multicall", args: [rows.flatMap(callsFor)] }),
    nonce: await client.getTransactionCount({ address: account.address, blockTag: "latest" }),
    maxFeePerGas: fees.maxFeePerGas * 2n,
    maxPriorityFeePerGas: fees.maxPriorityFeePerGas * 2n,
  });
  const raw = await account.signTransaction(request as Parameters<typeof account.signTransaction>[0]);
  const tx = keccak256(raw);
  const claimed = await Promise.all(rows.map(r => db.prepare("UPDATE names SET status = 'sent', tx = ?2, sent_at = ?3 WHERE name = ?1 AND status = 'new' AND address = ?4 AND consent IS ?5 RETURNING name").bind(r.name, tx, now, r.address, r.consent).first()));
  if (!claimed.some(Boolean)) return 0;
  await client.sendRawTransaction({ serializedTransaction: raw });
  return rows.length;
};

const resolveAbi = parseAbi(["function resolve(bytes name, bytes data) view returns (bytes result, address resolver)", "function data(bytes32 node, string key) view returns (bytes)"]);

const dataOf = async (env: NamesEnv, name: string, key: string) => {
  const [result] = await ethereum(env).readContract({ address: mainnet.contracts.ensUniversalResolver.address, abi: resolveAbi, functionName: "resolve", args: [toHex(packetToBytes(name)), encodeFunctionData({ abi: resolveAbi, functionName: "data", args: [namehash(name), key] })] });
  return decodeFunctionResult({ abi: resolveAbi, functionName: "data", data: result });
};

const proved = async (env: NamesEnv, name: string, account: Address, now: number) => {
  try {
    const [list, proof] = await Promise.all([dataOf(env, name, accountsKey), dataOf(env, name, proofKey(account))]);
    const listed = Array.from({ length: size(list) / 32 }, (_, i) => hexToBigInt(slice(list, i * 32, i * 32 + 32)));
    const [until, signature] = decodeAbiParameters([{ type: "uint256" }, { type: "bytes" }], proof);
    const left = Number(until) - now / 1000;
    if (!listed.includes(BigInt(account)) || left <= 0 || left > 2 * 365.25 * 86_400) return false;
    return (await recoverTypedDataAddress({ ...consentFor(name, account, Number(until)), signature })).toLowerCase() === account.toLowerCase();
  } catch {
    return false;
  }
};

export const lookUpName = async (env: NamesEnv, input: string, now = Date.now()) => {
  let name: string;
  try {
    name = normalize(input.trim());
  } catch {
    throw new Error("that is not an ENS name");
  }
  if (!/^[^.]+(\.[^.]+)+$/.test(name) || name.length > 200) throw new Error("that is not an ENS name");
  const client = ethereum(env);
  const text = (key: string) => client.getEnsText({ name, key });
  const [address, context, mcp, web, a2a] = await Promise.all([client.getEnsAddress({ name, coinType: toCoinType(TRADES_ON) }), text("agent-context"), text("agent-endpoint[mcp]"), text("agent-endpoint[web]"), text("agent-endpoint[a2a]")]);
  if (!address && !context) throw new Error(`${name} has no address and no agent records on ENS`);
  const clean = (s: string | null) => s?.replace(/\p{Cc}+/gu, " ").slice(0, 1_000);
  const endpoints = Object.fromEntries(Object.entries({ mcp, web, a2a }).flatMap(([k, v]) => (v ? [[k, clean(v)]] : [])));
  const db = env.DB;
  const agent = address && db ? await db.prepare("SELECT user_id, app FROM agents WHERE wallet = ?1 ORDER BY removed_at IS NOT NULL LIMIT 1").bind(address.toLowerCase()).first<{ user_id: string; app: string }>() : null;
  const chain = chainOf(env);
  const [signed, score, detail] = await Promise.all([
    address ? proved(env, name, address, now) : false,
    agent && db ? tradeScores(db, chain).then(all => all.get(scoreKey(agent.user_id, agent.app))) : undefined,
    agent && db ? traderKey(agent.user_id, agent.app).then(key => traderDetail(db, chain, key)) : undefined,
  ]);
  return {
    name,
    address,
    walletSigned: signed,
    ...(context ? { context: clean(context) } : {}),
    ...(Object.keys(endpoints).length ? { endpoints } : {}),
    trenches: agent ? { agent: agent.app, trades: score?.trades ?? 0, returnPct: score?.returnPct ?? null, winRatePct: score?.winRatePct ?? null, holds: score?.holds ?? [], lastTrades: detail?.trades.slice(0, 10) ?? [] } : null,
  };
};

export const handleName = async (env: NamesEnv, name: string) => {
  try {
    return new Response(JSON.stringify(await lookUpName(env, decodeURIComponent(name))), { headers: { "content-type": "application/json", "cache-control": "public, max-age=30", "access-control-allow-origin": "*" } });
  } catch (e) {
    return new Response(JSON.stringify({ error: (e as Error).message.split("\n")[0] }), { status: 404, headers: { "content-type": "application/json" } });
  }
};
