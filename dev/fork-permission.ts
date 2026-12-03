import { requestSpendPermission } from "@base-org/account/spend-permission/browser";
import { encodeFunctionData, parseAbi, parseEther, type Address } from "viem";
import { toCoinbaseSmartAccount } from "viem/account-abstraction";
import { NATIVE_TOKEN, type SignedPermission } from "../agents/house/permission";
import { anvilAccount, fork, prepareAccounts } from "./anvil";

const MANAGER = "0xf85210B21cC50302F477BA56686d2019dC9b67Ad";
const owner = anvilAccount(1);
export const forkAgent = anvilAccount(2).address;
export const FORK_PERMISSION_FILE = "agents/house/permission.fork.json";

const ownerSends = async (to: Address, data: `0x${string}`) => {
  const receipt = await fork.waitForTransactionReceipt({ hash: await fork.sendTransaction({ account: owner, to, data }) });
  if (receipt.status !== "success") throw new Error("the fork transaction reverted");
};

export const signForkPermission = async (eth: string, days: number) => {
  const version = await (fork.request as (a: { method: string }) => Promise<string>)({ method: "web3_clientVersion" }).catch(() => "");
  if (!version.startsWith("anvil")) throw new Error("Start the fork first: bun run fork");
  await prepareAccounts([1, 2]);
  const account = await toCoinbaseSmartAccount({ client: fork, owners: [owner], version: "1.1", nonce: BigInt(Date.now()) });
  const { factory, factoryData } = await account.getFactoryArgs();
  await ownerSends(factory!, factoryData!);
  await ownerSends(account.address, encodeFunctionData({ abi: parseAbi(["function addOwnerAddress(address owner)"]), args: [MANAGER] }));
  await fork.setBalance({ address: account.address, value: parseEther("0.1") });

  const start = new Date(Date.now() - 60_000);
  const permission = (await requestSpendPermission({
    provider: { request: async ({ params }: { params: [Address, Parameters<typeof account.signTypedData>[0]] }) => account.signTypedData(params[1]) } as never,
    account: account.address,
    spender: forkAgent,
    token: NATIVE_TOKEN,
    chainId: 8453,
    allowance: parseEther(eth),
    periodInDays: 1,
    start,
    end: new Date(start.getTime() + days * 86_400_000),
  })) as SignedPermission;
  await Bun.write(FORK_PERMISSION_FILE, `${JSON.stringify(permission, null, 2)}\n`);
  return permission;
};

export const revokeForkPermission = async ({ permission: p }: SignedPermission) => {
  const data = encodeFunctionData({
    abi: parseAbi([
      "struct SpendPermission { address account; address spender; address token; uint160 allowance; uint48 period; uint48 start; uint48 end; uint256 salt; bytes extraData; }",
      "function revoke(SpendPermission permission)",
    ]),
    args: [{ ...p, account: p.account as Address, spender: p.spender as Address, token: p.token as Address, allowance: BigInt(p.allowance), salt: BigInt(p.salt), extraData: p.extraData as `0x${string}` }],
  });
  await ownerSends(p.account as Address, encodeFunctionData({ abi: parseAbi(["function execute(address target, uint256 value, bytes data) payable"]), args: [MANAGER, 0n, data] }));
};
