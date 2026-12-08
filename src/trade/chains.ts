import { base, mainnet, robinhood, type Chain } from "viem/chains";

export type EvmKey = "base" | "ethereum" | "robinhood";

export type EvmChain = {
  key: EvmKey;
  id: number;
  name: string;
  viem: Chain;
  gecko: string;
  dexes: string[];
  explorer: string;
  explorerName: string;
  reads: string[];
  sockets: string[];
  weth: string;
  usdc: string;
  blockSeconds: number;
  ethUsdc: { pool: string; wethFirst: boolean };
  buyRouter: string;
  sellProxy: string;
  routerVersion: string;
  rpcEnv: string;
  gasReserve: string;
  l1Fee: string;
  fund: { note: string; picks: string[] };
  trades: boolean;
};

export const EVM: Record<EvmKey, EvmChain> = {
  base: {
    key: "base",
    id: 8453,
    name: "Base",
    viem: base,
    gecko: "base",
    dexes: ["uniswap-v4-base", "uniswap-v3-base", "uniswap-v2-base"],
    explorer: "https://basescan.org",
    explorerName: "basescan",
    reads: ["https://mainnet.base.org", "https://base-rpc.publicnode.com", "https://gateway.tenderly.co/public/base", "https://base.drpc.org"],
    sockets: ["wss://base.drpc.org", "wss://base.gateway.tenderly.co", "wss://base-rpc.publicnode.com"],
    weth: "0x4200000000000000000000000000000000000006",
    usdc: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    blockSeconds: 2,
    ethUsdc: { pool: "0xd0b53d9277642d899df5c87a3966a349a798f224", wethFirst: true },
    buyRouter: "0x6fF5693b99212Da76ad316178A184AB56D299b43",
    sellProxy: "0x02E5be68D46DAc0B524905bfF209cf47EE6dB2a9",
    routerVersion: "2.0",
    rpcEnv: "BASE_RPC_URL",
    gasReserve: "0.0001",
    l1Fee: "0.000002",
    fund: { note: "Real money. Only put in what you can lose.", picks: ["0.002", "0.005", "0.01"] },
    trades: true,
  },
  ethereum: {
    key: "ethereum",
    id: 1,
    name: "Ethereum",
    viem: mainnet,
    gecko: "eth",
    dexes: ["uniswap-v4-ethereum", "uniswap_v3", "uniswap_v2"],
    explorer: "https://etherscan.io",
    explorerName: "etherscan",
    reads: ["https://ethereum-rpc.publicnode.com", "https://eth.drpc.org", "https://gateway.tenderly.co/public/mainnet"],
    sockets: ["wss://ethereum-rpc.publicnode.com", "wss://eth.drpc.org"],
    weth: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
    usdc: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
    blockSeconds: 12,
    ethUsdc: { pool: "0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640", wethFirst: false },
    buyRouter: "0x66a9893cC07D91D95644AEDD05D03f95e1dBA8Af",
    sellProxy: "0x02E5be68D46DAc0B524905bfF209cf47EE6dB2a9",
    routerVersion: "2.0",
    rpcEnv: "ETH_RPC_URL",
    gasReserve: "0.002",
    l1Fee: "0",
    fund: { note: "Real money, and each trade pays Ethereum gas. Only put in what you can lose.", picks: ["0.01", "0.02", "0.05"] },
    trades: true,
  },
  robinhood: {
    key: "robinhood",
    id: 4663,
    name: "Robinhood",
    viem: robinhood,
    gecko: "robinhood",
    dexes: ["uniswap-v4-robinhood", "uniswap-v3-robinhood", "uniswap-v2-robinhood"],
    explorer: "https://robinhoodchain.blockscout.com",
    explorerName: "blockscout",
    reads: ["https://rpc.mainnet.chain.robinhood.com"],
    sockets: [],
    weth: "0x0bd7d308f8e1639fab988df18a8011f41eacad73",
    usdc: "0x5fc5360d0400a0fd4f2af552add042d716f1d168",
    blockSeconds: 0.1,
    ethUsdc: { pool: "0x52e65b17fb6e5ba00ed806f37afcd2daa50271ca", wethFirst: true },
    buyRouter: "0x204FAca1764B154221e35c0d20aBb3c525710498",
    sellProxy: "0x02E5be68D46DAc0B524905bfF209cf47EE6dB2a9",
    routerVersion: "",
    rpcEnv: "ROBINHOOD_RPC_URL",
    gasReserve: "0.0001",
    l1Fee: "0",
    fund: { note: "Real money. Only put in what you can lose.", picks: ["0.002", "0.005", "0.01"] },
    trades: true,
  },
};

export const EVM_KEYS = Object.keys(EVM) as EvmKey[];
export const TRADE_KEYS = EVM_KEYS.filter(k => EVM[k].trades);
export const evmById = (id: number | undefined) => Object.values(EVM).find(c => c.id === id);
export const txUrl = (hash: string, chain?: number) => `${(evmById(chain) ?? EVM.base).explorer}/tx/${hash}`;
export const isEvmKey = (k: unknown): k is EvmKey => typeof k === "string" && k in EVM;
