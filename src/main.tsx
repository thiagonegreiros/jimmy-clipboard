import React from "react";
import ReactDOM from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
import History from "./history/History";
import Capture from "./capture/Capture";
import Welcome from "./welcome/Welcome";

const label = getCurrentWindow().label;
document.body.dataset.window = label;

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>{label === "capture" ? <Capture /> : label === "welcome" ? <Welcome /> : <History />}</React.StrictMode>,
);
