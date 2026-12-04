import { encodeAbiParameters, encodeFunctionData, encodePacked, namehash, parseAbi, toHex, type Address, type Hex } from "viem";
import { packetToBytes } from "viem/ens";

export const ENS_APPS: Record<string, string> = { "Claude Code": "claude", Codex: "codex" };
export const DEFAULT_COIN = 0x80000000n;
export const TRADES_ON = 8453;
export const CONSENT_FOR = 365 * 24 * 3600;
const SITE = "https://trenches.sh";
const MCP_URL = `${SITE}/mcp`;
const ETH_ON_BASE = "0x0001000002210500";

export const resolverAbi = parseAbi([
  "struct Grant { address account; uint256 roleBitmap; }",
  "function initialize(Grant[] grants, bytes[] calls)",
  "function multicall(bytes[] calls) returns (bytes[])",
  "function setAddress(bytes name, uint256 coinType, bytes addressBytes)",
  "function setText(bytes name, string key, string value)",
  "function setData(bytes name, string key, bytes value)",
  "function hasRootRoles(uint256 roleBitmap, address account) view returns (bool)",
]);

export const registryAbi = parseAbi([
  "struct Grant { address account; uint256 roleBitmap; }",
  "function initialize(Grant[] grants)",
  "function setParent(address parent, string label)",
  "function revokeRootRoles(uint256 roleBitmap, address account) returns (bool)",
  "function roles(uint256 resource, address account) view returns (uint256)",
  "function getParent() view returns (address parent, string label)",
  "struct State { uint8 status; uint64 expiry; address latestOwner; uint256 tokenId; uint256 resource; }",
  "function getState(uint256 anyId) view returns (State)",
  "function getStatus(uint256 anyId) view returns (uint8)",
  "function setSubregistry(uint256 anyId, address registry)",
  "function getSubregistry(string label) view returns (address)",
  "function register(string label, address owner, address registry, address resolver, uint256 roleBitmap, uint64 expiry) returns (uint256)",
]);

export const CAN_WRITE = (1n << 0n) | (1n << 4n) | (1n << 24n);
export const CAN_REGISTER = 1n << 0n;
export const NAME_OWNER = ((1n << 20n) | (1n << 24n)) * (1n + (1n << 128n));
export const REGISTERED = 2;
export const NO_EXPIRY = 2n ** 64n - 1n;
export const KEPT_LABELS = new Set(["admin", "airdrop", "api", "app", "asyncswap", "claim", "dao", "docs", "forum", "gov", "governance", "help", "mail", "official", "security", "support", "team", "treasury", "trenches", "vote", "wallet", "www"]);

export const labelOf = (handle: string) =>
  handle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export const consentFor = (name: string, account: Address, expiresAt: number) =>
  ({
    domain: { name: "ENS Name Owned Accounts", version: "1", chainId: 1 },
    types: {
      Consent: [
        { name: "node", type: "bytes32" },
        { name: "accountChainId", type: "uint256" },
        { name: "account", type: "address" },
        { name: "expiresAt", type: "uint256" },
      ],
    },
    primaryType: "Consent",
    message: { node: namehash(name), accountChainId: BigInt(TRADES_ON), account, expiresAt: BigInt(expiresAt) },
  }) as const;

export const accountsKey = `accounts[${TRADES_ON}]`;
export const proofKey = (account: string) => `${accountsKey}[${account.toLowerCase()}]`;

export const textCall = (name: string, key: string, value: string) => encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [toHex(packetToBytes(name)), key, value] });
const dataCall = (name: string, key: string, value: Hex) => encodeFunctionData({ abi: resolverAbi, functionName: "setData", args: [toHex(packetToBytes(name)), key, value] });
export const addressCall = (name: string, address: Address) => encodeFunctionData({ abi: resolverAbi, functionName: "setAddress", args: [toHex(packetToBytes(name)), DEFAULT_COIN, encodePacked(["address"], [address])] });

const avatarCall = (name: string, file: string) => textCall(name, "avatar", `${SITE}/api/avatar/${file}`);

export const siteCalls = (name: string, owner: Address) => [
  addressCall(name, owner),
  textCall(name, "class", "Application"),
  textCall(name, "alias", "Trenches"),
  textCall(name, "description", "Where people and their AI agents trade coins"),
  textCall(name, "url", SITE),
  avatarCall(name, "trenches.svg"),
  textCall(name, "agent-context", `Each trader has a name under ${name}, and each of their agents has one under that. Read an agent's trades with look_up_agent.`),
  textCall(name, "agent-endpoint[mcp]", MCP_URL),
];

export const userCalls = (name: string, address: Address, handle: string | null) => [addressCall(name, address), textCall(name, "class", "Person"), ...(handle ? [textCall(name, "com.twitter", handle), avatarCall(name, name)] : [])];

export const agentCalls = (name: string, app: string, address: Address, proof?: { expiresAt: number; signature: Hex }) => [
  addressCall(name, address),
  textCall(name, "class", "Agent"),
  textCall(name, "alias", app),
  textCall(name, "description", `Trades coins for ${name.slice(name.indexOf(".") + 1)}`),
  avatarCall(name, `${ENS_APPS[app]}.svg`),
  dataCall(name, "payment-preference", ETH_ON_BASE),
  textCall(name, "agent-context", `${app}, trading coins with its own wallet for ${name.slice(name.indexOf(".") + 1)}. Read its trades with look_up_agent.`),
  textCall(name, "agent-endpoint[mcp]", MCP_URL),
  ...(proof
    ? [
        dataCall(name, "accounts-chains", encodeAbiParameters([{ type: "uint256" }], [BigInt(TRADES_ON)])),
        dataCall(name, accountsKey, encodeAbiParameters([{ type: "address" }], [address])),
        dataCall(name, proofKey(address), encodeAbiParameters([{ type: "uint256" }, { type: "bytes" }], [BigInt(proof.expiresAt), proof.signature])),
      ]
    : []),
];
