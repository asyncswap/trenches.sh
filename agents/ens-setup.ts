import { appendFileSync, chmodSync, existsSync, readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, encodeFunctionData, formatEther, getAddress, http, isAddressEqual, parseAbi, parseEther, parseEventLogs, zeroAddress, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { mainnet } from "viem/chains";
import { labelhash } from "viem/ens";
import { CAN_REGISTER, CAN_WRITE, labelOf, NAME_OWNER, NO_EXPIRY, REGISTERED, registryAbi, resolverAbi, siteCalls } from "../src/trade/ens";

const ETH_REGISTRY = "0xf60aba43E1f7F3DAB1186Ff03B561401C9Df85E2";
const RESOLVER_FACTORY = "0x77510ba162dfeA3d8989E3f0928a691B345730D2";
const RESOLVER = "0x565b0F456a04Ac9b48758190e90030623Cff57C5";
const REGISTRY_FACTORY = "0x6B9BCAAd92b05ED24D3e01950048B73E8633053F";
const REGISTRY = "0x3269b830b61b3186Dc6d2f57Cab118E2FBC3E2df";
const ALL_ROLES = 0x1111111111111111111111111111111111111111111111111111111111111111n;
const SET_PARENT = 1n << 8n;
const ENV_FILE = `${import.meta.dir}/.env`;
const LEAST_ETH = parseEther("0.004");

const factoryAbi = parseAbi(["function deployProxy(address implementation, uint256 salt, bytes data) returns (address)", "event ProxyDeployed(address indexed sender, address indexed proxyAddress, uint256 salt, address implementation)"]);

const name = process.argv[2] ?? "";
const [sub = "", label = "", tld] = name.split(".");
if (tld !== "eth" || name !== `${sub}.${label}.eth` || !sub || sub !== labelOf(sub) || !label || label !== labelOf(label)) {
  console.error("Usage: bun run ens:setup <a new name under a .eth name you own, such as trenches.example.eth>");
  process.exit(1);
}
const parent = `${label}.eth`;
const id = BigInt(labelhash(label));

const read = () => (existsSync(ENV_FILE) ? readFileSync(ENV_FILE, "utf8") : "");
const saved = (name: string) => process.env[name] || read().match(new RegExp(`^${name}=(.+)$`, "m"))?.[1]?.trim();
const keep = (name: string, value: string) => {
  const now = read();
  appendFileSync(ENV_FILE, `${now && !now.endsWith("\n") ? "\n" : ""}${name}=${value}\n`, { mode: 0o600 });
  chmodSync(ENV_FILE, 0o600);
  return value;
};

const rpc = saved("ETH_RPC_URL") || "https://ethereum-rpc.publicnode.com";
const account = privateKeyToAccount((saved("ENS_KEY") || keep("ENS_KEY", generatePrivateKey())) as Hex);
const client = createPublicClient({ chain: mainnet, transport: http(rpc) });
const wallet = createWalletClient({ account, chain: mainnet, transport: http(rpc) });

const eth = { address: ETH_REGISTRY, abi: registryAbi } as const;
const { status, latestOwner: owner } = await client.readContract({ ...eth, functionName: "getState", args: [id] });
if (status !== REGISTERED) throw new Error(`${parent} is not on ENSv2 yet. Move it at app.ens.domains, then run this again`);
const under = await client.readContract({ ...eth, functionName: "getSubregistry", args: [label] });
const ours = saved("ENS_PARENT_REGISTRY");
if (under !== zeroAddress && !(ours && isAddressEqual(under, ours as Address))) throw new Error(`${parent} already has its own registry for names under it: ${under}`);

if (!ours) {
  const balance = await client.getBalance({ address: account.address });
  if (balance < LEAST_ETH) {
    console.log(`Send ${formatEther(LEAST_ETH - balance)} ETH on Ethereum to ${account.address}, then run this again. It pays for the setup and the first names.`);
    process.exit(0);
  }
}

const done = async (hash: Hex) => {
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`Failed: https://etherscan.io/tx/${hash}`);
  return receipt;
};
const deploy = async (as: string, factory: Address, implementation: Address, data: Hex) => {
  if (saved(as)) return getAddress(saved(as)!);
  const receipt = await done(await wallet.writeContract({ address: factory, abi: factoryAbi, functionName: "deployProxy", args: [implementation, BigInt(Date.now()), data] }));
  const { proxyAddress } = parseEventLogs({ abi: factoryAbi, eventName: "ProxyDeployed", logs: receipt.logs })[0]!.args;
  console.log(`${as} ${proxyAddress}`);
  return keep(as, proxyAddress) as Address;
};
const all = { account: owner, roleBitmap: ALL_ROLES };
const mine = (roleBitmap: bigint) => ({ account: account.address, roleBitmap });
const registryFor = (roleBitmap: bigint) => encodeFunctionData({ abi: registryAbi, functionName: "initialize", args: [[all, mine(roleBitmap)]] });

const above = await deploy("ENS_PARENT_REGISTRY", REGISTRY_FACTORY, REGISTRY, registryFor(ALL_ROLES));
const registry = await deploy("ENS_REGISTRY", REGISTRY_FACTORY, REGISTRY, registryFor(CAN_REGISTER | SET_PARENT));
const resolver = await deploy("ENS_RESOLVER", RESOLVER_FACTORY, RESOLVER, encodeFunctionData({ abi: resolverAbi, functionName: "initialize", args: [[all, mine(CAN_WRITE)], siteCalls(name, owner)] }));

const link = async (at: Address, to: Address, as: string) => {
  const [now] = await client.readContract({ address: at, abi: registryAbi, functionName: "getParent" });
  if (!isAddressEqual(now, to)) await done(await wallet.writeContract({ address: at, abi: registryAbi, functionName: "setParent", args: [to, as] }));
};
await link(above, ETH_REGISTRY, label);
await link(registry, above, sub);
const there = await client.readContract({ address: above, abi: registryAbi, functionName: "getStatus", args: [BigInt(labelhash(sub))] });
if (there !== REGISTERED) await done(await wallet.writeContract({ address: above, abi: registryAbi, functionName: "register", args: [sub, owner, registry, resolver, NAME_OWNER, NO_EXPIRY] }));
const held = () => client.readContract({ address: above, abi: registryAbi, functionName: "roles", args: [0n, account.address] });
if (await held()) await done(await wallet.writeContract({ address: above, abi: registryAbi, functionName: "revokeRootRoles", args: [ALL_ROLES, account.address] }));
if (await held()) throw new Error(`The site's key still has roles on ${parent}`);

if (isAddressEqual(under, above)) {
  console.log(`${name} is ready. Put these in the vars of wrangler.jsonc:\n\n"ENS_PARENT": "${name}", "ENS_REGISTRY": "${registry}", "ENS_RESOLVER": "${resolver}"\n\nThen save ENS_KEY from agents/.env as a secret:\n\nbunx wrangler secret put ENS_KEY`);
  process.exit(0);
}

await client.simulateContract({ ...eth, functionName: "setSubregistry", args: [id, above], account: owner });
console.log(`\nSend this from ${owner}, the owner of ${parent}, then run this again to check.\n`);
console.log(`cast send ${ETH_REGISTRY} "setSubregistry(uint256,address)" ${id} ${above} --rpc-url ${rpc}`);
