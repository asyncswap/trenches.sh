import { createWalletClient, encodeFunctionData, erc20Abi, formatUnits, http, type Address, type Hex, type PrivateKeyAccount } from "viem";
import { hederaTestnet } from "viem/chains";
import { MIRROR, buyToken, longZero, rpc, sellToken } from "../../src/trade/saucer";
import type { HederaPool } from "../../worker/hedera";

const TINYBAR = 10n ** 10n;
const GAS_HBAR = 2;

export const hederaWallet = (account: PrivateKeyAccount, site: string) => {
  const wallet = createWalletClient({ account, chain: hederaTestnet, transport: http() });

  const pool = async (tokenId: string) => {
    const res = await fetch(`${site}/api/hedera/pools`);
    if (!res.ok) throw new Error("SaucerSwap did not answer. Try again");
    const found = ((await res.json()) as HederaPool[]).find(p => p.tokenId === tokenId);
    if (!found) throw new Error("No SaucerSwap pool with HBAR for that token. Pick one from hedera_pools");
    return found;
  };

  const tokens = async () => {
    const res = await fetch(`${MIRROR}/accounts/${account.address}`);
    if (res.status === 404) return undefined;
    if (!res.ok) throw new Error("Hedera did not answer. Try again");
    const a = (await res.json()) as { account: string; balance: { tokens: { token_id: string; balance: number }[] } };
    return { id: a.account, tokens: a.balance.tokens.filter(t => t.balance > 0).map(t => ({ tokenId: t.token_id, balance: BigInt(t.balance) })) };
  };

  const hbar = async () => Number((await rpc.getBalance({ address: account.address })) / TINYBAR) / 1e8;
  const balanceOf = (tokenId: string) => rpc.readContract({ address: longZero(tokenId), abi: erc20Abi, functionName: "balanceOf", args: [account.address] });
  const send = async (tx: { to: Address; data?: Hex; value?: bigint }) => {
    const hash = await wallet.sendTransaction(tx);
    if ((await rpc.waitForTransactionReceipt({ hash })).status !== "success") throw new Error(`The transaction failed: ${hash}`);
    return hash;
  };

  return {
    hbar,
    tokens,
    buy: async (tokenId: string, amount: number) => {
      const [p, held] = await Promise.all([pool(tokenId), hbar()]);
      if (held < amount + GAS_HBAR) throw new Error(`This wallet holds ${held} HBAR, which does not cover the buy and ${GAS_HBAR} HBAR for fees. The user can top it up on trenches`);
      const before = (await tokens())?.tokens.find(t => t.tokenId === tokenId)?.balance ?? 0n;
      const { hash } = await buyToken(wallet, tokenId, p.fee, amount, () => {});
      const received = formatUnits((await balanceOf(tokenId)) - before, p.decimals);
      return { hash, symbol: p.symbol, received, got: `${received} ${p.symbol}` };
    },
    sell: async (tokenId: string, percent: number) => {
      const p = await pool(tokenId);
      const held = (await tokens())?.tokens.find(t => t.tokenId === tokenId)?.balance ?? 0n;
      const amount = (held * BigInt(percent)) / 100n;
      if (amount <= 0n) throw new Error(`This wallet holds no ${p.symbol}`);
      const { hash, expected } = await sellToken(wallet, tokenId, p.fee, amount, () => {});
      const received = formatUnits(expected, 8);
      return { hash, symbol: p.symbol, received, got: `about ${received} HBAR` };
    },
    sendBack: async (to: Address, tokenId?: string) => {
      if (tokenId) {
        const held = await balanceOf(tokenId);
        if (!held) throw new Error("This wallet holds none of that token");
        return { hash: await send({ to: longZero(tokenId), data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to, held] }) }), sent: `all of ${tokenId}` };
      }
      const value = (await rpc.getBalance({ address: account.address })) - 10n ** 18n;
      if (value <= 0n) throw new Error("There is no HBAR to send back");
      const whole = (value / TINYBAR) * TINYBAR;
      return { hash: await send({ to, value: whole }), sent: `${formatUnits(whole, 18)} HBAR` };
    },
  };
};
