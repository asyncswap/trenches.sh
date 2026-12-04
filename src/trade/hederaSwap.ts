import type { Address } from "viem";
import { buyToken, sellToken, type HederaStep } from "./saucer";
import { hederaWalletClient } from "./wallet";

const signer = async (account: Address) => {
  const wallet = await hederaWalletClient();
  if (wallet.account.address.toLowerCase() !== account.toLowerCase()) throw new Error("Your wallet changed. Try again.");
  return wallet;
};

export const buyOnHedera = async (account: Address, tokenId: string, fee: number, hbar: number, onStep: HederaStep) => buyToken(await signer(account), tokenId, fee, hbar, onStep);
export const sellOnHedera = async (account: Address, tokenId: string, fee: number, amountIn: bigint, onStep: HederaStep) => sellToken(await signer(account), tokenId, fee, amountIn, onStep);
