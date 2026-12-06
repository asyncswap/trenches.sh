import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./alt/alt.css";
import { App } from "./alt/App";
import { setMarketNetwork } from "./trade/market";
import { WalletProvider } from "./trade/privy";

setMarketNetwork("base");
document.documentElement.classList.toggle("dark", localStorage.getItem("trenches.alt.theme") === "dark");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WalletProvider>
      <App />
    </WalletProvider>
  </StrictMode>,
);
