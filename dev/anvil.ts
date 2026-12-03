import { createTestClient, http, publicActions, walletActions, type Hex } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { base } from "viem/chains";

export const FORK_RPC = "http://127.0.0.1:8545";
const MNEMONIC = "test test test test test test test test test test test junk";

export const anvilAccount = (index: number) => mnemonicToAccount(MNEMONIC, { addressIndex: index });
export const anvilKey = (index: number) => `0x${Buffer.from(anvilAccount(index).getHdKey().privateKey!).toString("hex")}` as Hex;

export const fork = createTestClient({ mode: "anvil", chain: base, transport: http(FORK_RPC, { timeout: 60_000 }) }).extend(publicActions).extend(walletActions);

export const prepareAccounts = async (indexes = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) => {
  for (const i of indexes) {
    const { address } = anvilAccount(i);
    await fork.setCode({ address, bytecode: "0x" });
    await fork.setBalance({ address, value: 10n ** 19n });
  }
  const { timestamp } = await fork.getBlock();
  const now = BigInt(Math.floor(Date.now() / 1000));
  if (now > timestamp) await fork.setNextBlockTimestamp({ timestamp: now });
  await fork.mine({ blocks: 1 });
};
