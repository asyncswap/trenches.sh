import { PrivyProvider, useLogout, usePrivy, useWallets } from "@privy-io/react-auth";
import { useEffect, type ReactNode } from "react";
import type { Address, EIP1193Provider } from "viem";
import { base } from "viem/chains";
import { setPrivy, setWallet } from "./wallet";

const APP_ID = process.env.BUN_PUBLIC_PRIVY_APP_ID ?? "";

const Bridge = () => {
  const { ready, authenticated, login } = usePrivy();
  const { logout } = useLogout();
  const { wallets } = useWallets();
  useEffect(() => setPrivy({ login, logout }), [login, logout]);
  useEffect(() => {
    if (!ready) return;
    const w = authenticated ? wallets[0] : undefined;
    if (!w) return setWallet(undefined);
    let stopped = false;
    w.getEthereumProvider().then(provider => {
      if (!stopped) setWallet({ info: { uuid: w.address, name: w.walletClientType, icon: "", rdns: "" }, provider: provider as EIP1193Provider }, w.address as Address);
    });
    return () => {
      stopped = true;
    };
  }, [ready, authenticated, wallets]);
  return null;
};

export const WalletProvider = ({ children }: { children: ReactNode }) =>
  APP_ID ? (
    <PrivyProvider
      appId={APP_ID}
      config={{
        defaultChain: base,
        supportedChains: [base],
        loginMethods: ["wallet", "email", "twitter"],
        appearance: { theme: "dark", walletChainType: "ethereum-only" },
        embeddedWallets: { ethereum: { createOnLogin: "users-without-wallets" } },
      }}
    >
      <Bridge />
      {children}
    </PrivyProvider>
  ) : (
    <>{children}</>
  );
