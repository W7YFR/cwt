/* Color math for custom colors: contrast, OKLCH, and a whole set of colors
 * made from one.
 *
 * OKLCH is lightness, chroma (how colorful) and hue, spaced so that equal
 * steps look equal. So a hue can change while a color keeps its lightness,
 * and its contrast with what is under it barely moves.
 *
 * Pure: no page, no storage. The theme a set is made from is passed in, read
 * off the stylesheet by the caller, so the theme's colors live only there.
 */

import { COLOR_TOKENS, type ColorToken } from "@/io/storage";

export type Hex = string;
export type ColorSet = Record<ColorToken, Hex>;

/* ---- contrast ---------------------------------------------------------- */

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function rgbOf(hex: Hex): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
}

function hexOf(rgb: readonly number[]): Hex {
  return `#${rgb.map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, "0")).join("")}`;
}

/** How bright a color looks, from 0 for black to 1 for white (WCAG). */
function luminance(hex: Hex): number {
  const [r, g, b] = rgbOf(hex).map(toLinear) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The contrast of two colors, from 1 (the same) to 21 (black on white).
 *  Text needs 4.5 to be easy to read. */
export function contrastRatio(a: Hex, b: Hex): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/* ---- OKLCH ------------------------------------------------------------- */

export interface Lch {
  /** 0 black to 1 white. */
  l: number;
  /** 0 gray, to about 0.37 at the most colorful. */
  c: number;
  /** Degrees, 0 to 360. */
  h: number;
}

export function toLch(hex: Hex): Lch {
  const [r, g, b] = rgbOf(hex).map(toLinear) as [number, number, number];
  const l_ = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m_ = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s_ = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const A = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const B = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;
  const h = (Math.atan2(B, A) * 180) / Math.PI;
  return { l: L, c: Math.hypot(A, B), h: h < 0 ? h + 360 : h };
}

/** Linear sRGB, which may fall outside 0 to 1. */
function linearOf({ l, c, h }: Lch): [number, number, number] {
  const A = c * Math.cos((h * Math.PI) / 180);
  const B = c * Math.sin((h * Math.PI) / 180);
  const l_ = (l + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m_ = (l - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s_ = (l - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
}

const inGamut = (rgb: readonly number[]) => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4);

/** The color, as `#rrggbb`. A color a screen cannot show loses chroma until
 *  it can, and keeps its lightness and hue. */
export function fromLch(lch: Lch): Hex {
  const l = Math.min(1, Math.max(0, lch.l));
  let rgb = linearOf({ ...lch, l });
  if (!inGamut(rgb)) {
    let lo = 0;
    let hi = lch.c;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(linearOf({ l, c: mid, h: lch.h }))) lo = mid;
      else hi = mid;
    }
    rgb = linearOf({ l, c: lo, h: lch.h });
  }
  return hexOf(rgb.map(fromLinear));
}

/** How far apart two hues are around the wheel, 0 to 180. */
export function hueGap(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

/** `from`, turned up to `most` degrees toward `to`. */
function leanHue(from: number, to: number, most: number): number {
  let d = (to - from) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  const step = Math.max(-most, Math.min(most, d));
  return (from + step + 360) % 360;
}

/* ---- a set from one color ---------------------------------------------- */

/** The colors that grade: their hues keep their meaning. */
const GRADES = ["ok", "warn", "bad"] as const;

/** Under this chroma a color reads as gray, and has no hue to speak of. */
const GRAY = 0.04;

/** A gray tinted by this much at most, in chroma, for a fully colorful pick.
 *  Text stays nearly neutral, and grounds take a little more. */
const TINT: Partial<Record<ColorToken, number>> = {
  bg: 0.02,
  panel: 0.022,
  "panel-2": 0.026,
  line: 0.03,
  ink: 0.01,
  "ink-dim": 0.03,
  "ink-faint": 0.03,
  tgt: 0.035,
  ghost: 0.03,
};

/** The contrast each text color is made to reach, a touch over 4.5, so
 *  rounding never shows it under. */
const AIM = 4.6;

/** The colors drawn as text, and what each must stand out on. */
const TEXT: ReadonlyArray<[ColorToken, readonly ColorToken[]]> = [
  ["ink", ["bg", "panel", "panel-2"]],
  ["ink-dim", ["bg", "panel", "panel-2"]],
  ["ink-faint", ["bg", "panel"]],
  ["you", ["bg", "panel"]],
  ["tgt", ["bg", "panel"]],
  ["ok", ["bg", "panel"]],
  ["warn", ["bg", "panel"]],
  ["bad", ["bg", "panel"]],
  ["rest", ["bg", "panel"]],
];

/** `lch`, made lighter or darker, whichever moves it away from the grounds,
 *  until it reaches `AIM` on every one of them. */
function fitContrast(lch: Lch, grounds: readonly Hex[], dark: boolean): Hex {
  let l = lch.l;
  let hex = fromLch(lch);
  for (let i = 0; i < 100 && Math.min(...grounds.map((g) => contrastRatio(hex, g))) < AIM; i++) {
    l += dark ? 0.01 : -0.01;
    if (l < 0 || l > 1) break;
    hex = fromLch({ ...lch, l });
  }
  return hex;
}

/** A whole set of colors from one, for the theme `theme` (the theme's own
 *  colors, as the page shows them).
 *
 * - Your sending is the color picked, made to reach 4.5 on the panels.
 * - The grays keep the theme's lightness and take a faint tint of its hue.
 * - Right, Near and Wrong keep their hues, turned a few degrees toward it.
 * - Rests take a hue across the wheel from it, clear of the grade colors.
 * - Every text color is then made to reach 4.5 on what it sits on. */
export function colorsFrom(seed: Hex, theme: ColorSet): ColorSet {
  const s = toLch(seed);
  const dark = luminance(theme.bg) < luminance(theme.ink);
  // How strongly the grays are tinted: none for a gray pick.
  const strength = s.c < GRAY ? 0 : Math.min(1, s.c / 0.15);
  const out = {} as Record<ColorToken, Lch>;
  for (const t of COLOR_TOKENS) out[t] = toLch(theme[t]);

  for (const [t, most] of Object.entries(TINT) as [ColorToken, number][]) {
    out[t] = { l: out[t].l, c: most * strength, h: s.h };
  }
  out.you = { ...s };
  for (const g of GRADES) {
    const base = out[g];
    out[g] = { ...base, h: s.c < GRAY ? base.h : leanHue(base.h, s.h, 8) };
  }
  const gradeHues = GRADES.map((g) => out[g].h);
  const across = [180, 150, 210, 120, 240].map((d) => (s.h + d) % 360);
  const restHue = s.c < GRAY ? out.rest.h : (across.find((h) => gradeHues.every((g) => hueGap(h, g) >= 35)) ?? out.rest.h);
  out.rest = { ...out.rest, h: restHue };

  const hex = {} as ColorSet;
  for (const t of COLOR_TOKENS) hex[t] = fromLch(out[t]);
  for (const [t, on] of TEXT) hex[t] = fitContrast(out[t], on.map((g) => hex[g]), dark);
  return hex;
}
