import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/inter";
import "./styles/tokens.css";
import "./styles/global.css";
import "./styles/features.css";
import { App } from "./app/App";
import { appearanceService } from "./services/appearance";

// Colours apply before the first paint (local copy), then from the stored setting.
appearanceService.init().catch(() => {});

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
