import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { usage } from "./io/usage";
import { App } from "./ui/App";
import { watchLook } from "./ui/look";
import { askColors, openColorsLink, openLink } from "./ui/Share";
import { openPlaylistLink } from "./ui/SharePlaylist";
import "./ui/base.css";

usage.watch();

const root = document.getElementById("root");
if (!root) throw new Error("index.html is missing its #root element");

/* The theme and contrast, on the page before it first draws. */
watchLook();

/* A share link's settings, read before any screen reads its settings. */
const link = openLink();
if (link) usage.linkOpened("settings");
/* A colors link, to ask about once the app draws. */
const colors = openColorsLink();
if (colors) usage.linkOpened("colors");
askColors(colors);
/* A playlist link, to ask about too. */
const playlist = openPlaylistLink();
if (playlist) usage.linkOpened("playlist");

createRoot(root).render(
  <StrictMode>
    <App link={link} playlistLink={playlist} />
  </StrictMode>,
);
