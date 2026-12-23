/* Custom colors made from one: contrast, OKLCH, and the set it makes. */

import { describe, expect, it } from "vitest";
import { colorsFrom, contrastRatio, fromLch, hueGap, toLch, type ColorSet } from "@/ui/colorMath";

/* The standard themes, as base.css has them. */
const DARK: ColorSet = {
  bg: "#12151a", panel: "#1a1f27", "panel-2": "#222937", line: "#2e3644", ink: "#e6eaf0", "ink-dim": "#97a3b6",
  "ink-faint": "#808ba3", you: "#6aa9ff", tgt: "#8b95a7", ok: "#2fc8c0", warn: "#e8c547", bad: "#f6565a",
  rest: "#a371f7", ghost: "#4b5566",
};
const LIGHT: ColorSet = {
  bg: "#f6f7f9", panel: "#ffffff", "panel-2": "#eef1f5", line: "#d5dae2", ink: "#1a1f27", "ink-dim": "#5a6577",
  "ink-faint": "#667085", you: "#1a5fd0", tgt: "#5f6b80", ok: "#00766f", warn: "#866500", bad: "#cc1f37",
  rest: "#8250df", ghost: "#c2c9d4",
};

const TEXT = ["ink", "ink-dim", "ink-faint", "you", "tgt", "ok", "warn", "bad", "rest"] as const;

/** Seeds around the wheel, light and dark, bright and dull, and grays. */
const SEEDS: string[] = [];
for (let h = 0; h < 360; h += 15) for (const l of [0.3, 0.55, 0.8]) for (const c of [0.05, 0.12, 0.25]) SEEDS.push(fromLch({ l, c, h }));
SEEDS.push("#000000", "#ffffff", "#808080", "#ff0000", "#00ff00", "#0000ff", "#ffff00");

describe("color math", () => {
  it("measures contrast as WCAG does", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21);
    expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
  });

  it("goes to OKLCH and back", () => {
    for (const hex of ["#6aa9ff", "#12151a", "#f6565a", "#ffffff", "#000000"]) expect(fromLch(toLch(hex))).toBe(hex);
  });

  it("keeps a color a screen cannot show in range, by its chroma", () => {
    const hex = fromLch({ l: 0.7, c: 0.5, h: 150 });
    expect(hex).toMatch(/^#[0-9a-f]{6}$/);
    expect(toLch(hex).l).toBeCloseTo(0.7, 1);
  });

  it("measures hue gaps the short way round", () => {
    expect(hueGap(350, 10)).toBe(20);
    expect(hueGap(10, 190)).toBe(180);
  });
});

describe("colors from one", () => {
  for (const [name, theme] of [["dark", DARK], ["light", LIGHT]] as const) {
    it(`makes every text color reach 4.5 on what it sits on, in the ${name} theme`, () => {
      for (const seed of SEEDS) {
        const set = colorsFrom(seed, theme);
        for (const t of TEXT) {
          const on = t === "ink" || t === "ink-dim" ? [set.bg, set.panel, set["panel-2"]] : [set.bg, set.panel];
          for (const g of on) expect(contrastRatio(set[t], g), `${t} for ${seed}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    });

    it(`keeps the grounds at the ${name} theme's lightness, tinted with the pick`, () => {
      const set = colorsFrom("#ff8800", theme);
      for (const t of ["bg", "panel", "panel-2", "line"] as const) {
        expect(toLch(set[t]).l, t).toBeCloseTo(toLch(theme[t]).l, 1);
        expect(toLch(set[t]).c, t).toBeLessThan(0.04);
      }
      // Panels in the light theme is white, which can hold no tint, so the hue is read off Buttons and rows.
      expect(hueGap(toLch(set["panel-2"]).h, toLch("#ff8800").h)).toBeLessThan(15);
    });
  }

  it("keeps the grade hues, turned a few degrees at most, and puts rests clear of them", () => {
    for (const seed of SEEDS) {
      const set = colorsFrom(seed, DARK);
      for (const g of ["ok", "warn", "bad"] as const) {
        expect(hueGap(toLch(set[g]).h, toLch(DARK[g]).h), `${g} for ${seed}`).toBeLessThanOrEqual(10);
      }
    }
    const set = colorsFrom("#3366ff", DARK);
    for (const g of ["ok", "warn", "bad"] as const) expect(hueGap(toLch(set.rest).h, toLch(set[g]).h)).toBeGreaterThanOrEqual(30);
  });

  it("makes plain grays from a gray", () => {
    const set = colorsFrom("#808080", DARK);
    for (const t of ["bg", "panel", "line", "ink"] as const) expect(toLch(set[t]).c, t).toBeLessThan(0.005);
  });
});
