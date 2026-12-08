import { parseAbi, type PublicClient } from "viem";
import { EVM, evmById } from "./chains";

const abi = parseAbi(["function slot0() view returns (uint160 sqrtPriceX96, int24, uint16, uint16, uint16, uint8, bool)"]);

export const usdFromSqrt = (sqrtPriceX96: bigint) => (Number(sqrtPriceX96) / 2 ** 96) ** 2 * 1e12;

export const ethPriceUsd = async (client: Pick<PublicClient, "readContract"> & { chain?: { id: number } }, blockNumber?: bigint) => {
  const { pool, wethFirst } = (evmById(client.chain?.id) ?? EVM.base).ethUsdc;
  const [sqrtPriceX96] = await client.readContract({ address: pool as `0x${string}`, abi, functionName: "slot0", blockNumber });
  const raw = usdFromSqrt(sqrtPriceX96);
  const price = wethFirst ? raw : 1e24 / raw;
  if (!(price > 0)) throw new Error("no ETH price");
  return price;
};
