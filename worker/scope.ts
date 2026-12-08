import { AsyncLocalStorage } from "node:async_hooks";
import { EVM, isEvmKey, type EvmKey } from "../src/trade/chains";
import { scopeMarket } from "../src/trade/market";
import { chainClient, ownClient } from "./rpc";

const store = new AsyncLocalStorage<EvmKey>();
scopeMarket(() => store.getStore());

export const onChain = <T>(key: unknown, run: () => T) => store.run(isEvmKey(key) ? key : "base", run);

export const chainNow = () => EVM[store.getStore() ?? "base"];

export const readerNow = (env?: object) => (env ? ownClient(env, chainNow().key) : chainClient(chainNow().key));
