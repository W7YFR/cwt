/* The colors a person can pick, as Settings and a colors link's sheet name
 * them: each one's name, what it colors, and what its contrast is measured
 * against, if anything. */

import type { ColorToken } from "@/io/storage";

/** What a contrast number compares, for the colors that have one. */
const ON_GROUND = "The number is how well dim text stands out on this color.";
const AS_TEXT = "The number is how well this color stands out on a panel or the page, whichever is lower.";

/** Each color a person can pick: its name, what it colors, and what its
 *  contrast is measured against, if anything. */
export const COLOR_ROWS: ReadonlyArray<{ token: ColorToken; name: string; help: string; measure?: "ground" | "text" }> = [
  { token: "bg", name: "Page", help: `The page behind the panels. ${ON_GROUND}`, measure: "ground" },
  { token: "panel", name: "Panels", help: `Panels, drawers and dialogs, such as Settings. ${ON_GROUND}`, measure: "ground" },
  { token: "panel-2", name: "Buttons and rows", help: `Buttons, chips and list rows. ${ON_GROUND}`, measure: "ground" },
  { token: "line", name: "Borders", help: "The lines around panels, buttons and boxes." },
  { token: "ink", name: "Text", help: `Most text. ${AS_TEXT}`, measure: "text" },
  { token: "ink-dim", name: "Dim text", help: `The names of settings, notes and other quiet text. ${AS_TEXT}`, measure: "text" },
  { token: "ink-faint", name: "Faint text", help: `Hints and the quietest text. ${AS_TEXT}`, measure: "text" },
  {
    token: "you",
    name: "Your sending",
    help: `Your sending on the Send chart. Also links, pressed buttons and the focus ring. ${AS_TEXT}`,
    measure: "text",
  },
  { token: "tgt", name: "The target", help: `The target's timing on the Send chart. ${AS_TEXT}`, measure: "text" },
  { token: "ok", name: "Right", help: `Right copy and good timing. ${AS_TEXT}`, measure: "text" },
  { token: "warn", name: "Near", help: `Timing that is close, and warnings. ${AS_TEXT}`, measure: "text" },
  { token: "bad", name: "Wrong", help: `Wrong copy and timing that is far off. ${AS_TEXT}`, measure: "text" },
  { token: "rest", name: "Rests", help: `Rests on the Send chart, and the second station's lines on the Copy page. ${AS_TEXT}`, measure: "text" },
  { token: "ghost", name: "Missing", help: "Missing letters on the Send chart, and empty marks." },
];
