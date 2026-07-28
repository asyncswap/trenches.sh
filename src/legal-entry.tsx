/** Entry point for /terms, /privacy and /license. */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { LegalPage } from "./LegalPage";
import { restoreTheme } from "./themes";

restoreTheme();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <LegalPage />
  </StrictMode>,
);
