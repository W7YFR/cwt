/* How the app looks: dark or light, standard or high contrast. Theme and
 * Contrast in Settings, under System, pick them. Each follows the system until
 * one is picked.
 *
 * The stylesheet holds every colour (base.css). A theme picked is a
 * `data-theme` on the page, which sets its `color-scheme`; with none, the
 * page follows the system's. High contrast is a `data-contrast` on the page,
 * set while picked or, with no pick, while the system asks for more contrast.
 * The chart redraws on `LOOK_EVENT`, as its colours are the stylesheet's.
 *
 * Custom colors are one set, for dark and light. Each pick is written on the
 * page's own style, over the theme's token. Two tokens follow from the picks:
 * the warning band takes the yellow picked, and the text on a blue button is
 * black or white, whichever reads better on the blue picked. */

import { COLOR_TOKENS, loadPrefs, savePrefs, type ColorToken, type Palette, type Prefs } from "@/io/storage";
import { contrastRatio } from "./colorMath";

export { contrastRatio };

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
  const { theme, contrast, customColors, colors } = loadPrefs();
  const root = document.documentElement;
  if (theme) root.dataset.theme = theme;
  else delete root.dataset.theme;
  if (highContrast(contrast)) root.dataset.contrast = "high";
  else delete root.dataset.contrast;
  writeColors(root, customColors ? (colors ?? {}) : {});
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

export type Colors = Partial<Record<ColorToken, string>>;

/** The tokens the picks set on the page, as `--name` to a color. */
export function colorVars(colors: Colors): Record<string, string> {
  const out: Record<string, string> = {};
  for (const t of COLOR_TOKENS) {
    const c = colors[t];
    if (c) out[`--${t}`] = c;
  }
  if (colors.warn) out["--warn-band"] = colors.warn;
  if (colors.you) out["--on-you"] = contrastRatio("#ffffff", colors.you) >= contrastRatio("#000000", colors.you) ? "#ffffff" : "#000000";
  return out;
}

/** Every token a pick can set, derived ones too. */
const WRITTEN = [...COLOR_TOKENS.map((t) => `--${t}`), "--warn-band", "--on-you"];

function writeColors(root: HTMLElement, colors: Colors): void {
  const vars = colorVars(colors);
  for (const name of WRITTEN) {
    const v = vars[name];
    if (v) root.style.setProperty(name, v);
    else root.style.removeProperty(name);
  }
}

/** Turn the custom colors on or off. The picks stay saved either way. */
export function setCustomColors(on: boolean): void {
  const { customColors: _, ...rest } = loadPrefs();
  savePrefs(on ? { ...rest, customColors: true } : rest);
  applyLook();
}

/** Pick `color` for `token`, or `undefined` to take the theme's again. */
export function setColor(token: ColorToken, color: string | undefined): void {
  const prefs = loadPrefs();
  const colors: Colors = { ...prefs.colors };
  if (color) colors[token] = color.toLowerCase();
  else delete colors[token];
  const { colors: _, ...rest } = prefs;
  savePrefs(Object.keys(colors).length > 0 ? { ...rest, colors } : rest);
  applyLook();
}

/** Take the theme's color for every token. */
export function clearColors(): void {
  const { colors: _, ...rest } = loadPrefs();
  savePrefs(rest);
  applyLook();
}

/** Whether two sets of colors pick the same color for every token. */
export function sameColors(a: Colors, b: Colors): boolean {
  return COLOR_TOKENS.every((t) => (a[t] ?? "") === (b[t] ?? ""));
}

/** Put `colors` on the page in place of the picks, with Custom colors on. */
export function setColors(colors: Colors): void {
  writePicks(colors);
}

function writePicks(colors: Colors): void {
  const { colors: _, ...rest } = loadPrefs();
  savePrefs({ ...rest, customColors: true, ...(Object.keys(colors).length > 0 ? { colors: { ...colors } } : {}) });
  applyLook();
}

/* ---- saved colors ------------------------------------------------------ */

/** The sets of colors saved by name. */
export function loadPalettes(): Palette[] {
  return loadPrefs().palettes ?? [];
}

/** A name not yet saved: `name`, or `name 2`, `name 3` and on. */
export function freeName(name: string): string {
  const taken = new Set(loadPalettes().map((p) => p.name));
  if (!taken.has(name)) return name;
  let n = 2;
  while (taken.has(`${name} ${n}`)) n++;
  return `${name} ${n}`;
}

/** Save `colors` as `name`, in place of a set saved with that name. */
export function savePalette(name: string, colors: Colors): void {
  const prefs = loadPrefs();
  const kept = (prefs.palettes ?? []).filter((p) => p.name !== name);
  savePrefs({ ...prefs, palettes: [...kept, { name, colors: { ...colors } }] });
  window.dispatchEvent(new Event(LOOK_EVENT));
}

/** Forget the set saved as `name`. */
export function removePalette(name: string): void {
  const { palettes, ...rest } = loadPrefs();
  const kept = (palettes ?? []).filter((p) => p.name !== name);
  savePrefs(kept.length > 0 ? { ...rest, palettes: kept } : rest);
  window.dispatchEvent(new Event(LOOK_EVENT));
}

/** Put a saved set on the page. */
export function applyPalette(name: string): void {
  const p = loadPalettes().find((x) => x.name === name);
  if (p) writePicks(p.colors);
}

/* ---- colors from a link ------------------------------------------------ */

/** Your colors before a link's were used: whether Custom colors was on, and
 *  the picks. */
interface ColorsBefore {
  customColors: boolean;
  colors: Colors;
}

const COLORS_BEFORE_KEY = "cwt:colors-before";

export function loadColorsBefore(): ColorsBefore | null {
  try {
    const raw = localStorage.getItem(COLORS_BEFORE_KEY);
    if (!raw) return null;
    const b = JSON.parse(raw) as ColorsBefore;
    return typeof b === "object" && b !== null && typeof b.customColors === "boolean" && typeof b.colors === "object" ? b : null;
  } catch {
    return null;
  }
}

function saveColorsBefore(before: ColorsBefore | null): void {
  try {
    if (before) localStorage.setItem(COLORS_BEFORE_KEY, JSON.stringify(before));
    else localStorage.removeItem(COLORS_BEFORE_KEY);
  } catch {
    /* no local storage: no way back */
  }
}

/** Use a link's colors, keeping yours first. A second link used meanwhile
 *  keeps the same copy, so the copy stays your own colors. */
export function takeColors(colors: Colors): void {
  if (!loadColorsBefore()) {
    const prefs = loadPrefs();
    saveColorsBefore({ customColors: prefs.customColors === true, colors: { ...prefs.colors } });
  }
  writePicks(colors);
}

/** Back to your colors, as they were before a link's. */
export function backToMyColors(): void {
  const before = loadColorsBefore();
  if (!before) return;
  saveColorsBefore(null);
  const { colors: _, customColors: __, ...rest } = loadPrefs();
  savePrefs({
    ...rest,
    ...(before.customColors ? { customColors: true } : {}),
    ...(Object.keys(before.colors).length > 0 ? { colors: before.colors } : {}),
  });
  applyLook();
}

/** Keep the link's colors: the way back goes. */
export function keepColors(): void {
  saveColorsBefore(null);
  window.dispatchEvent(new Event(LOOK_EVENT));
}

/** `#rrggbb` from a color the browser computed, as `rgb(1, 2, 3)`. Undefined
 *  when it is in any other form. */
export function toHex(css: string): string | undefined {
  const s = css.trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
  const m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(s);
  if (!m) return undefined;
  return `#${[m[1], m[2], m[3]].map((n) => Math.min(255, Number(n)).toString(16).padStart(2, "0")).join("")}`;
}

/** The contrast text needs to be easy to read. */
export const READABLE = 4.5;

/** The theme's own colors, as the page would show them with no picks: the
 *  theme and contrast on screen. The picks come off the page while they are
 *  read, and go back before anything draws. */
export function themeColors(): Record<ColorToken, string> {
  const root = document.documentElement;
  const kept = WRITTEN.map((name) => [name, root.style.getPropertyValue(name)] as const);
  for (const [name] of kept) root.style.removeProperty(name);
  const out = pageColors();
  for (const [name, v] of kept) if (v) root.style.setProperty(name, v);
  return out;
}

/** Each token's color on the page now, as `#rrggbb`: the pick, or the theme's.
 *  Read through a probe's `color`, since a token holds `light-dark()`. */
export function pageColors(): Record<ColorToken, string> {
  const out = {} as Record<ColorToken, string>;
  const probe = document.createElement("span");
  probe.hidden = true;
  document.body.appendChild(probe);
  for (const t of COLOR_TOKENS) {
    probe.style.color = `var(--${t})`;
    out[t] = toHex(getComputedStyle(probe).color) ?? "#000000";
  }
  probe.remove();
  return out;
}
