/* Aligning what was sent against the message, where the spaces went wrong. */

import { describe, expect, it } from "vitest";
import { compareText } from "@/timing";
import { align } from "@/timing/align";
import { tokenize } from "@/morse";

describe("a space keyed in the wrong place", () => {
  /** The characters of the message the alignment does not count as sent. */
  const missed = (expected: string, sent: string) =>
    align(tokenize(expected), tokenize(sent)).flatMap((o) => (o.op === "equal" || o.a === null ? [] : [o.a]));

  it("costs the space, and not the character beside it", () => {
    for (const [expected, sent] of [["CQ DE", "C QDE"], ["CQ DE", "CQD E"], ["AB C", "A BC"], ["THE DOGS", "THED OGS"]] as const) {
      expect(missed(expected, sent), `${sent} for ${expected}`).toEqual([" "]);
      const n = tokenize(expected).length;
      expect(compareText(expected, sent).accuracy).toBeCloseTo((n - 1) / n, 10);
    }
  });

  it("is never paired with a character", () => {
    for (const [expected, sent] of [["CQ DE", "CQXDE"], ["CQXDE", "CQ DE"]] as const) {
      const ops = align(tokenize(expected), tokenize(sent));
      expect(ops.filter((o) => o.op === "sub")).toEqual([]);
    }
  });

  it("leaves a wrong character one edit", () => {
    expect(compareText("CQ DE", "CQ NE")).toMatchObject({ substitutions: 1, insertions: 0, deletions: 0 });
  });
});
