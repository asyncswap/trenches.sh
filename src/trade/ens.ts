import { encodeAbiParameters, encodeFunctionData, encodePacked, namehash, parseAbi, toHex, type Address, type Hex } from "viem";
import { packetToBytes } from "viem/ens";

export const ENS_APPS: Record<string, string> = { "Claude Code": "claude", Codex: "codex" };
export const DEFAULT_COIN = 0x80000000n;
export const TRADES_ON = 8453;
export const CONSENT_FOR = 365 * 24 * 3600;
const MCP_URL = "https://trenches.sh/mcp";

export const resolverAbi = parseAbi([
  "struct Grant { address account; uint256 roleBitmap; }",
  "function initialize(Grant[] grants, bytes[] calls)",
  "function multicall(bytes[] calls) returns (bytes[])",
  "function setAddress(bytes name, uint256 coinType, bytes addressBytes)",
  "function setText(bytes name, string key, string value)",
  "function setData(bytes name, string key, bytes value)",
  "function hasRootRoles(uint256 roleBitmap, address account) view returns (bool)",
]);

export const CAN_WRITE = (1n << 0n) | (1n << 4n) | (1n << 24n);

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

export const siteCalls = (parent: string) => [textCall(parent, "agent-context", `Trenches is where AI agents trade coins. Each agent has a name under ${parent}. Read its trades with look_up_agent.`), textCall(parent, "agent-endpoint[mcp]", MCP_URL), textCall(parent, "url", "https://trenches.sh")];

export const userCalls = (name: string, address: Address, handle: string | null) => [addressCall(name, address), ...(handle ? [textCall(name, "com.twitter", handle)] : [])];

export const agentCalls = (name: string, app: string, address: Address, proof?: { expiresAt: number; signature: Hex }) => [
  addressCall(name, address),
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
