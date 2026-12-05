import { erc20Abi, toFunctionSelector, type Address, type Hex, type PublicClient, type Transport } from "viem";
import type { base } from "viem/chains";

type Reader = Pick<PublicClient<Transport, typeof base>, "getCode" | "getStorageAt" | "call" | "simulateContract">;

const STANDARD = [
  "name()",
  "symbol()",
  "decimals()",
  "totalSupply()",
  "balanceOf(address)",
  "transfer(address,uint256)",
  "transferFrom(address,address,uint256)",
  "approve(address,uint256)",
  "allowance(address,address)",
  "increaseAllowance(address,uint256)",
  "decreaseAllowance(address,uint256)",
  "permit(address,address,uint256,uint256,uint8,bytes32,bytes32)",
  "nonces(address)",
  "DOMAIN_SEPARATOR()",
  "eip712Domain()",
  "version()",
  "owner()",
  "renounceOwnership()",
  "transferOwnership(address)",
  "pendingOwner()",
  "acceptOwnership()",
  "burn(uint256)",
  "burnFrom(address,uint256)",
  "supportsInterface(bytes4)",
  "delegate(address)",
  "delegateBySig(address,uint256,uint256,uint8,bytes32,bytes32)",
  "delegates(address)",
  "getVotes(address)",
  "getPastVotes(address,uint256)",
  "getPastTotalSupply(uint256)",
  "checkpoints(address,uint32)",
  "numCheckpoints(address)",
  "clock()",
  "CLOCK_MODE()",
  "crosschainMint(address,uint256)",
  "crosschainBurn(address,uint256)",
  "admin()",
  "originalAdmin()",
  "updateAdmin(address)",
  "imageUrl()",
  "updateImage(string)",
  "metadata()",
  "updateMetadata(string)",
  "context()",
  "allData()",
  "verify()",
  "isVerified()",
].map(signature => toFunctionSelector(`function ${signature}`));
const KNOWN = new Set<string>(STANDARD);
const IMPLEMENTATION = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc" as Hex;
const STRANGER = "0x000000000000000000000000000000000000dEaD" as Address;
const PROBE = "0xdeadbeef" as Hex;

export const selectorsOf = (code: Hex) => {
  const bytes = code.startsWith("0x") ? code.slice(2) : code;
  const found = new Set<string>();
  for (let i = 0; i < bytes.length; ) {
    const op = parseInt(bytes.slice(i, i + 2), 16);
    if (op === 0x63) {
      const next = bytes.slice(i + 10, i + 12);
      const after = bytes.slice(i + 12, i + 14);
      if (next === "14" || (next === "81" && after === "14")) found.add(`0x${bytes.slice(i + 2, i + 10)}`);
    }
    i += op >= 0x60 && op <= 0x7f ? 2 + (op - 0x5f) * 2 : 2;
  }
  return [...found];
};

export const unknownSelectors = (code: Hex) => selectorsOf(code).filter(s => !KNOWN.has(s));

export type ContractRisk = { hidden: string[]; acceptsAnyCall: boolean };

export const contractRisk = async (client: Reader, token: Address): Promise<ContractRisk> => {
  const [code, slot, probe] = await Promise.all([
    client.getCode({ address: token }),
    client.getStorageAt({ address: token, slot: IMPLEMENTATION }),
    client.call({ account: STRANGER, to: token, data: PROBE }).then(
      () => true,
      () => false,
    ),
  ]);
  const implementation = slot && BigInt(slot) ? (`0x${slot.slice(-40)}` as Address) : undefined;
  const logic = implementation ? await client.getCode({ address: implementation }) : code;
  return { hidden: logic ? unknownSelectors(logic) : [], acceptsAnyCall: probe };
};

export const canSendAll = async (client: Reader, token: Address, holder: Address, balance: bigint) =>
  client.simulateContract({ account: holder, address: token, abi: erc20Abi, functionName: "transfer", args: [holder, balance] }).then(
    () => true,
    () => false,
  );
