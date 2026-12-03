import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { WalletProvider } from "./trade/privy";
import { Trade } from "./trade/Trade";
import { restoreTheme } from "./themes";

restoreTheme();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WalletProvider>
      <Trade />
    </WalletProvider>
  </StrictMode>,
);
