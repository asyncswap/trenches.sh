import { parseAbi, type PublicClient } from "viem";

const WETH_USDC = "0xd0b53d9277642d899df5c87a3966a349a798f224";
const abi = parseAbi(["function slot0() view returns (uint160 sqrtPriceX96, int24, uint16, uint16, uint16, uint8, bool)"]);

export const usdFromSqrt = (sqrtPriceX96: bigint) => (Number(sqrtPriceX96) / 2 ** 96) ** 2 * 1e12;

export const ethPriceUsd = async (client: Pick<PublicClient, "readContract">, blockNumber?: bigint) => {
  const [sqrtPriceX96] = await client.readContract({ address: WETH_USDC, abi, functionName: "slot0", blockNumber });
  const price = usdFromSqrt(sqrtPriceX96);
  if (!(price > 0)) throw new Error("no ETH price");
  return price;
};
