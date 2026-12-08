import { encodeFunctionData, erc20Abi, formatUnits, getAddress, isAddress, parseUnits, type Address, type Hex } from "viem";
import { MIRROR, longZero, rpc as hederaRpc } from "./saucer";
import { FORK, hederaWalletClient, publicClient, walletClient } from "./wallet";
import { chainClient } from "../../worker/rpc";
import type { EvmKey } from "./chains";

export const evmClient = (n: EvmKey) => (n === "base" && FORK ? publicClient : chainClient(n));
const ZERO = /^0x0{40}$/;
const HEDERA_ID = /^0\.0\.\d{1,12}$/;
const WEIBAR_PER_TINYBAR = 10n ** 10n;
const MIN_ETH_RESERVE = 10n ** 14n;
const HBAR_RESERVE = 2n * 10n ** 8n;

export type Network = EvmKey | "hedera";
export type Asset = { token: string | null; symbol: string; decimals: number; balance: bigint; reserve: bigint };
export type Move = { network: Network; from: Address; asset: Asset; to: Address; amount: bigint; warning?: string };

export const spendable = (a: Asset) => (a.balance > a.reserve ? a.balance - a.reserve : 0n);

export const readAmount = (text: string, a: Asset) => {
  if (!/^(\d+\.?\d*|\.\d+)$/.test(text)) throw new Error("Enter an amount, like 0.05.");
  const decimals = text.split(".")[1] ?? "";
  if (decimals.length > a.decimals) throw new Error(`${a.symbol} has ${a.decimals} decimals at most.`);
  const amount = parseUnits(text, a.decimals);
  if (amount <= 0n) throw new Error("Enter an amount above 0.");
  if (amount > spendable(a)) {
    const most = formatUnits(spendable(a), a.decimals);
    throw new Error(a.reserve && amount <= a.balance ? `Keep some ${a.symbol} for network fees. You can send up to ${most}.` : `You can send up to ${most} ${a.symbol}.`);
  }
  return amount;
};

export const readRecipient = (text: string, from: string, token?: string | null) => {
  if (!isAddress(text)) throw new Error("That is not a wallet address.");
  if (ZERO.test(text)) throw new Error("Coins sent to the zero address are lost.");
  if (text.toLowerCase() === from.toLowerCase()) throw new Error("That is the wallet you are sending from.");
  if (token && text.toLowerCase() === token.toLowerCase()) throw new Error("That is a coin's contract, not a wallet. Coins sent there are lost.");
  return getAddress(text);
};

const evmAssets = async (network: EvmKey, account: Address, tokens: string[]): Promise<Asset[]> => {
  const client = evmClient(network);
  const [eth, gasPrice, held] = await Promise.all([
    client.getBalance({ address: account }),
    client.getGasPrice(),
    client.multicall({
      allowFailure: true,
      contracts: tokens.flatMap(t => [
        { address: t as Address, abi: erc20Abi, functionName: "balanceOf", args: [account] } as const,
        { address: t as Address, abi: erc20Abi, functionName: "decimals" } as const,
        { address: t as Address, abi: erc20Abi, functionName: "symbol" } as const,
      ]),
    }),
  ]);
  const gas = gasPrice * 600_000n;
  const coins = tokens.flatMap((token, i) => {
    const [balance, decimals, symbol] = held.slice(i * 3, i * 3 + 3);
    return balance?.status === "success" && decimals?.status === "success" && balance.result
      ? [{ token, symbol: symbol?.status === "success" ? String(symbol.result) : token.slice(0, 6), decimals: decimals.result as number, balance: balance.result as bigint, reserve: 0n }]
      : [];
  });
  return [{ token: null, symbol: "ETH", decimals: 18, balance: eth, reserve: gas > MIN_ETH_RESERVE ? gas : MIN_ETH_RESERVE }, ...coins];
};

type MirrorAccount = { account: string; evm_address: string | null; deleted: boolean; max_automatic_token_associations: number; balance: { balance: number; tokens: { token_id: string; balance: number }[] } };

const mirror = async <T>(path: string): Promise<T | undefined> => {
  const res = await fetch(`${MIRROR}${path}`);
  if (res.status === 404) return undefined;
  if (!res.ok) throw new Error(`Hedera did not answer (${res.status}). Try again.`);
  return (await res.json()) as T;
};

const hederaAssets = async (account: Address): Promise<Asset[]> => {
  const a = await mirror<MirrorAccount>(`/accounts/${account}`);
  if (!a) throw new Error("Your Hedera account is still opening. Try again in a few seconds.");
  const coins = await Promise.all(
    a.balance.tokens
      .filter(t => t.balance > 0)
      .map(async t => {
        const info = await mirror<{ symbol: string; decimals: string; type: string }>(`/tokens/${t.token_id}`);
        return info?.type === "FUNGIBLE_COMMON" ? { token: t.token_id, symbol: info.symbol, decimals: Number(info.decimals), balance: BigInt(t.balance), reserve: 0n } : undefined;
      }),
  );
  return [{ token: null, symbol: "HBAR", decimals: 8, balance: BigInt(a.balance.balance), reserve: HBAR_RESERVE }, ...coins.filter(c => !!c)];
};

export const loadAssets = (network: Network, account: Address, tokens: string[]) => (network === "hedera" ? hederaAssets(account) : evmAssets(network, account, tokens));

const CONTRACT = "This address is a contract. Only send if you know it can send coins back out.";

const isContract = async (network: Network, to: Address) => {
  const code = await (network === "hedera" ? hederaRpc : evmClient(network)).getCode({ address: to });
  return !!code && code !== "0x" && !code.startsWith("0xef0100");
};

const hederaRecipient = async (text: string, from: Address, token: string | null) => {
  if (token && text === token) throw new Error("That is a coin's contract, not a wallet. Coins sent there are lost.");
  if (!HEDERA_ID.test(text)) readRecipient(text, from, token && longZero(token));
  const found = await mirror<MirrorAccount>(`/accounts/${text}`);
  if (found?.deleted) throw new Error("That Hedera account was deleted.");
  if (!found) {
    if (HEDERA_ID.test(text)) throw new Error("There is no Hedera testnet account with that ID.");
    if (token) throw new Error("That address has no Hedera account yet. Send it HBAR first.");
  }
  const to = readRecipient(found?.evm_address ?? (found ? longZero(found.account) : text), from, token && longZero(token));
  if (found && token && found.max_automatic_token_associations === 0) {
    const held = await mirror<{ tokens: unknown[] }>(`/accounts/${found.account}/tokens?token.id=${token}`);
    if (!held?.tokens.length) throw new Error("That account has not added this coin yet, so it cannot receive it.");
  }
  return { to, warning: found ? undefined : "This address has no Hedera account yet. Sending HBAR opens one." };
};

export const review = async (network: Network, from: Address, asset: Asset, recipient: string, amountText: string, tokens: string[]): Promise<Move> => {
  const text = recipient.trim();
  const { to, warning } = network === "hedera" ? await hederaRecipient(text, from, asset.token) : { to: readRecipient(text, from, asset.token), warning: undefined };
  if (tokens.includes(to.toLowerCase())) throw new Error("That is a coin's contract, not a wallet. Coins sent there are lost.");
  const [fresh, contract] = await Promise.all([loadAssets(network, from, tokens), isContract(network, to)]);
  const now = fresh.find(a => a.token === asset.token);
  if (!now) throw new Error(`You hold no ${asset.symbol}.`);
  return { network, from, asset: now, to, amount: readAmount(amountText.trim(), now), warning: contract ? CONTRACT : warning };
};

export const callOf = (m: Move) =>
  m.asset.token
    ? { to: (m.network === "hedera" ? longZero(m.asset.token) : m.asset.token) as Address, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [m.to, m.amount] }), value: 0n }
    : { to: m.to, data: undefined, value: m.network === "hedera" ? m.amount * WEIBAR_PER_TINYBAR : m.amount };

const sameWallet = (connected: Address, from: Address) => {
  if (connected.toLowerCase() !== from.toLowerCase()) throw new Error("Your wallet changed. Check the transfer again.");
};

export const sendMove = async (m: Move) => {
  const call = callOf(m);
  if (m.asset.token) {
    const { data } = await (m.network === "hedera" ? hederaRpc : evmClient(m.network)).call({ account: m.from, to: call.to, data: call.data });
    if (data && /^0x0{64}$/.test(data)) throw new Error(`${m.asset.symbol} refused the transfer.`);
  }
  if (m.network === "hedera") {
    const wallet = await hederaWalletClient();
    sameWallet(wallet.account.address, m.from);
    return wallet.sendTransaction(call);
  }
  const wallet = await walletClient(m.network);
  sameWallet(wallet.account.address, m.from);
  return wallet.sendTransaction(call);
};

export const landed = async (network: Network, hash: Hex) => (await (network === "hedera" ? hederaRpc : evmClient(network)).waitForTransactionReceipt({ hash })).status === "success";
