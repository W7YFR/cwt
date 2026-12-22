import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./ui/App";
import { openLink } from "./ui/Share";
import "./ui/base.css";

const root = document.getElementById("root");
if (!root) throw new Error("index.html is missing its #root element");

/* A share link's settings, read before any screen reads its settings. */
const link = openLink();

createRoot(root).render(
  <StrictMode>
    <App link={link} />
  </StrictMode>,
);
