/* Sizes in base.css come from the tokens in :root, never a px of a rule's own.
 *
 * A type size, a gap or a corner written in px drifts from the same size on
 * another page. Use a token: --fs-* for type, --sp-* for gaps, --r-* for
 * corners. The display sizes, such as the Echo ring's letters, stay in px.
 *
 * FROZEN lists the px sizes base.css had when the tokens came in, with how
 * many rules use each. A new px size fails this test. When a rule moves to a
 * token, lower its count here, or remove the line.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const CSS = readFileSync(resolve(__dirname, "../../src/ui/base.css"), "utf8");

const FROZEN: Record<string, number> = {
  "border-radius: 0 5px 5px 0": 1,
  "border-radius: 1px": 3,
  "border-radius: 2px": 1,
  "border-radius: 4px": 9,
  "column-gap: 14px": 2,
  "column-gap: 32px": 1,
  "font-size: 104px": 1,
  "font-size: 10px": 1,
  "font-size: 12.5px": 3,
  "font-size: 16px": 3,
  "font-size: 17px": 2,
  "font-size: 20px": 2,
  "font-size: 22px": 1,
  "font-size: 34px": 1,
  "font-size: 44px": 1,
  "font-size: 60px": 1,
  "font-size: 9px": 2,
  "font-size: calc(var(--brand-h, 26px) / var(--rows, 6))": 1,
  "font-size: calc(var(--callsign-h, 26px) / var(--rows, 6))": 1,
  "font-size: clamp(16px, 2.6vw, 22px)": 1,
  "font-size: clamp(17px, 2.4vw, 22px)": 1,
  "font-size: clamp(22px, 4vw, 34px)": 1,
  "gap: 10px 22px": 2,
  "gap: 10px 26px": 1,
  "gap: 12px 20px": 1,
  "gap: 14px": 4,
  "gap: 16px 20px": 3,
  "gap: 16px 32px": 1,
  "gap: 16px 40px": 1,
  "gap: 18px": 2,
  "gap: 22px": 4,
  "gap: 24px 48px": 1,
  "gap: 32px": 1,
  "gap: 3px": 3,
  "gap: 4px 18px": 1,
  "gap: 4px 20px": 1,
  "gap: 5px 12px": 1,
  "gap: 6px 14px": 1,
  "gap: 6px 20px": 1,
  "gap: 8px 20px": 2,
  "gap: 8px 22px": 2,
};

/** Each size written in px, as "property: value", with how many rules use it. */
function pxSizes(css: string): Record<string, number> {
  const out: Record<string, number> = {};
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of bare.matchAll(/(?<![-\w])(font-size|gap|row-gap|column-gap|border-radius)\s*:\s*([^;}]*)/g)) {
    const value = m[2]!.replace(/\s*!important\s*$/, "").trim();
    if (!/\dpx/.test(value)) continue;
    const key = `${m[1]}: ${value}`;
    out[key] = (out[key] ?? 0) + 1;
  }
  return out;
}

describe("the size tokens", () => {
  it("are the only new sizes in base.css", () => {
    const more: string[] = [];
    const fewer: string[] = [];
    const found = pxSizes(CSS);
    for (const [key, n] of Object.entries(found)) {
      const was = FROZEN[key] ?? 0;
      if (n > was) more.push(`${key} (${n}, was ${was}): use a token`);
    }
    for (const [key, was] of Object.entries(FROZEN)) {
      const n = found[key] ?? 0;
      if (n < was) fewer.push(`${key} (${n}, was ${was}): lower its count in FROZEN`);
    }
    expect(more).toEqual([]);
    expect(fewer).toEqual([]);
  });

  it("finds a size written in px", () => {
    // Otherwise the test above could pass on a reader that finds nothing.
    expect(pxSizes(".a { gap: 7px; font-size: var(--fs-body); }")).toEqual({ "gap: 7px": 1 });
    expect(pxSizes(".a { row-gap: 7px }")).toEqual({ "row-gap: 7px": 1 });
    expect(pxSizes(":root { --sp-0: 2px; }")).toEqual({});
  });
});
