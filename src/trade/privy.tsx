import { getIdentityToken, PrivyProvider, useCreateWallet, useLogout, usePrivy, useWallets } from "@privy-io/react-auth";
import { useEffect, type ReactNode } from "react";
import type { Address, EIP1193Provider } from "viem";
import { base, hederaTestnet } from "viem/chains";
import { EVM, EVM_KEYS } from "./chains";
import { FORK, setLoginBlocked, setPrivy, setProfile, setWallet } from "./wallet";

const APP_ID = (() => {
  try {
    return process.env.BUN_PUBLIC_PRIVY_APP_ID ?? "";
  } catch {
    return "";
  }
})();

const STUCK_MS = 10_000;

const Bridge = () => {
  const { ready, authenticated, user, login, linkTwitter, getAccessToken } = usePrivy();
  const { logout } = useLogout();
  const { wallets } = useWallets();
  const { createWallet } = useCreateWallet();
  const address = user?.wallet?.address as Address | undefined;
  const missing = ready && authenticated && !!user && !address;
  useEffect(() => {
    if (missing) createWallet().catch(e => console.error((e as Error).message));
  }, [missing]);
  useEffect(() => {
    if (ready) return void setLoginBlocked(false);
    const id = setTimeout(() => setLoginBlocked(true), STUCK_MS);
    return () => clearTimeout(id);
  }, [ready]);
  useEffect(() => setPrivy({ ready, login, loginSocial: () => (authenticated ? linkTwitter() : login({ loginMethods: ["twitter", "email"] })), logout, token: getAccessToken, identity: getIdentityToken }), [ready, login, linkTwitter, logout, authenticated, getAccessToken]);
  useEffect(() => {
    if (!ready || location.hash !== "#login") return;
    history.replaceState(null, "", location.pathname + location.search);
    if (!authenticated) login();
  }, [ready]);
  const x = user?.twitter;
  const email = user?.email?.address;
  useEffect(() => {
    setProfile(ready && authenticated ? { name: x?.name ?? email, handle: x?.username ?? undefined, image: x?.profilePictureUrl ?? undefined, address } : undefined);
  }, [ready, authenticated, x?.name, x?.username, x?.profilePictureUrl, email, address]);
  useEffect(() => {
    if (!ready || FORK) return;
    const w = authenticated ? (wallets.find(v => v.address.toLowerCase() === address?.toLowerCase()) ?? wallets[0]) : undefined;
    if (!w) return setWallet(undefined);
    let stopped = false;
    w.getEthereumProvider().then(provider => {
      if (!stopped) setWallet({ info: { uuid: w.address, name: w.walletClientType, icon: "", rdns: "" }, provider: provider as EIP1193Provider }, w.address as Address);
    });
    return () => {
      stopped = true;
    };
  }, [ready, authenticated, wallets, address]);
  return null;
};

export const WalletProvider = ({ children }: { children: ReactNode }) =>
  APP_ID ? (
    <PrivyProvider
      appId={APP_ID}
      config={{
        defaultChain: base,
        supportedChains: [...EVM_KEYS.map(k => EVM[k].viem), hederaTestnet],
        loginMethods: ["wallet", "email", "twitter"],
        appearance: { theme: document.documentElement.classList.contains("dark") ? "dark" : "light", walletChainType: "ethereum-only" },
        embeddedWallets: { ethereum: { createOnLogin: "users-without-wallets" } },
      }}
    >
      <Bridge />
      {children}
    </PrivyProvider>
  ) : (
    <>{children}</>
  );
