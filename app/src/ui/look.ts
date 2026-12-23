/* How the app looks: dark or light, standard or high contrast. Theme and
 * Contrast in Settings, under System, pick them. Each follows the system until
 * one is picked.
 *
 * The stylesheet holds every colour (base.css). A theme picked is a
 * `data-theme` on the page, which sets its `color-scheme`; with none, the
 * page follows the system's. High contrast is a `data-contrast` on the page,
 * set while picked or, with no pick, while the system asks for more contrast.
 * The chart redraws on `LOOK_EVENT`, as its colours are the stylesheet's. */

import { loadPrefs, savePrefs, type Prefs } from "@/io/storage";

export type Theme = NonNullable<Prefs["theme"]>;
export type Contrast = NonNullable<Prefs["contrast"]>;

/** Sent on the window each time the look changes. */
export const LOOK_EVENT = "cwt:look";

const MORE_CONTRAST = "(prefers-contrast: more)";

/** Whether the page is in high contrast now: picked, or asked for by the
 *  system with no pick. */
function highContrast(contrast: Prefs["contrast"]): boolean {
  if (contrast) return contrast === "high";
  return window.matchMedia?.(MORE_CONTRAST).matches ?? false;
}

/** Put the saved look on the page. */
export function applyLook(): void {
  const { theme, contrast } = loadPrefs();
  const root = document.documentElement;
  if (theme) root.dataset.theme = theme;
  else delete root.dataset.theme;
  if (highContrast(contrast)) root.dataset.contrast = "high";
  else delete root.dataset.contrast;
  window.dispatchEvent(new Event(LOOK_EVENT));
}

/** Put the saved look on the page, and again when the system's contrast
 *  changes. Once, at start. */
export function watchLook(): void {
  applyLook();
  window.matchMedia?.(MORE_CONTRAST).addEventListener?.("change", applyLook);
}

/** Save `patch`, where `undefined` is the system's, and show it. */
export function setLook(patch: { theme?: Theme | undefined; contrast?: Contrast | undefined }): void {
  const { theme: _t, contrast: _c, ...rest } = loadPrefs();
  const next: Prefs = { ...rest };
  const theme = "theme" in patch ? patch.theme : _t;
  const contrast = "contrast" in patch ? patch.contrast : _c;
  if (theme) next.theme = theme;
  if (contrast) next.contrast = contrast;
  savePrefs(next);
  applyLook();
}
