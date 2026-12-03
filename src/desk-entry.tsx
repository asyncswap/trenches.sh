import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { Desk } from "./desk/Desk";
import { restoreTheme } from "./themes";

restoreTheme();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Desk />
  </StrictMode>,
);
