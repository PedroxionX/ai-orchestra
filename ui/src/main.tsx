import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { Entrance } from "./views/Entrance";
import "./style.css";
import "./phone/phone.css";

const root = document.getElementById("root");
if (root) createRoot(root).render(<StrictMode><Entrance><App /></Entrance></StrictMode>);
