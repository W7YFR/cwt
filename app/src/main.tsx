import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./ui/App";
import { watchLook } from "./ui/look";
import { askColors, openColorsLink, openLink } from "./ui/Share";
import "./ui/base.css";

const root = document.getElementById("root");
if (!root) throw new Error("index.html is missing its #root element");

/* The theme and contrast, on the page before it first draws. */
watchLook();

/* A share link's settings, read before any screen reads its settings. */
const link = openLink();
/* A colors link, to ask about once the app draws. */
askColors(openColorsLink());

createRoot(root).render(
  <StrictMode>
    <App link={link} />
  </StrictMode>,
);
