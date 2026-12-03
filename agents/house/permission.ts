import { getAddress, isAddress, isHex, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";

export const NATIVE_TOKEN = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
export const PERMISSION_FILE = "agents/house/permission.json";

export type SignedPermission = {
  createdAt?: number;
  permissionHash?: string;
  signature: string;
  chainId?: number;
  permission: {
    account: string;
    spender: string;
    token: string;
    allowance: string;
    period: number;
    start: number;
    end: number;
    salt: string;
    extraData: string;
  };
};

export const testAgent = (env: Record<string, string | undefined>) => {
  const key = env.SPEND_TEST_AGENT_KEY || env.CLAUDE_AGENT_KEY;
  if (!key) throw new Error("Set SPEND_TEST_AGENT_KEY or CLAUDE_AGENT_KEY in agents/.env");
  return privateKeyToAccount(key as Hex);
};

export const checkPermission = (value: unknown, spender: Address): SignedPermission => {
  const v = value as Partial<SignedPermission> | null;
  const p = v?.permission;
  if (!v || !p) throw new Error("not a signed spend permission");
  if (!isHex(v.signature) || v.signature.length < 132) throw new Error("the signature is missing");
  if (v.chainId !== 8453) throw new Error("the permission is not for Base");
  if (![p.account, p.spender, p.token].every(a => typeof a === "string" && isAddress(a))) throw new Error("the permission has a bad address");
  if (getAddress(p.spender) !== getAddress(spender)) throw new Error(`the spender is ${p.spender}, but the agent is ${spender}`);
  if (getAddress(p.token) !== getAddress(NATIVE_TOKEN)) throw new Error("the permission is not for ETH");
  if (!/^[1-9][0-9]*$/.test(String(p.allowance))) throw new Error("the allowance must be more than 0");
  if (!(p.end > p.start) || !(p.period > 0)) throw new Error("the permission has bad dates");
  return v as SignedPermission;
};
