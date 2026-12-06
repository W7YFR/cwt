/* Copying at the end: the whole QSO typed in one go, graded and split back
 * into its lines. */

import { describe, expect, it } from "vitest";
import { gradeLine, overOfText } from "@/copy/lines";
import { asWay, attemptIn, graded, gradeWhole, splitWhole, wayOf, wholeBack, wholeLines, wholeText } from "@/copy/whole";

const SENT = ["CQ CWT K7AB K7AB", "W7YFR", "W7YFR TU ROB 1234", "TU K7AB"];
const overs = SENT.map((t) => overOfText(t, 25, 25));

describe("wholeText", () => {
  it("starts a line at a line break or a / on its own, and keeps a / in a call", () => {
    expect(wholeText("cq  cwt k7ab\nw7yfr / w7yfr/p tu\n/ 73\n\n")).toBe("CQ CWT K7AB\nW7YFR\nW7YFR/P TU\n73");
  });
});

describe("splitWhole", () => {
  it("splits an exact copy into its lines, typed with line breaks", () => {
    expect(splitWhole(overs, SENT.join("\n"))).toEqual(SENT);
  });

  it("splits an exact copy into its lines, typed with a / between lines", () => {
    expect(splitWhole(overs, SENT.join(" / ").toLowerCase())).toEqual(SENT);
  });

  it("splits a copy typed with nothing between lines", () => {
    expect(splitWhole(overs, SENT.join(" "))).toEqual(SENT);
  });

  it("leaves a line not copied empty, and keeps a wrong character on its line", () => {
    expect(splitWhole(overs, "CQ CWT K7AB / W7YFR TU RUB 1234 / TU K7AB")).toEqual([
      "CQ CWT K7AB",
      "",
      "W7YFR TU RUB 1234",
      "TU K7AB",
    ]);
  });

  it("splits a line you typed that holds two lines sent", () => {
    expect(splitWhole(overs, "CQ CWT K7AB K7AB W7YFR / W7YFR TU ROB 1234 / TU K7AB")).toEqual(SENT);
  });

  it("grades each line typed against its turn, when there is a line for each turn", () => {
    // Lined up as a whole, the TU would go to the first turn, which sent one too.
    const turns = ["R TU", "TU"].map((t) => overOfText(t, 25, 25));
    expect(splitWhole(turns, "R\nTU")).toEqual(["R", "TU"]);
    expect(splitWhole(turns, "R TU")).toEqual(["R TU", ""]);
  });

  it("lines up the whole text when that grades better than a line for each turn", () => {
    // Two turns typed on the first line, and a line for a turn that was not sent.
    expect(splitWhole(overs, "CQ CWT K7AB K7AB W7YFR\nW7YFR TU ROB 1234\nTU K7AB\nQRZ")).toEqual([
      "CQ CWT K7AB K7AB",
      "W7YFR",
      "W7YFR TU ROB 1234",
      "TU K7AB QRZ",
    ]);
  });

  it("keeps a gap with the line it is typed in", () => {
    expect(splitWhole(overs, "CQ CWT .. W7YFR / W7YFR TU ROB 1234 / TU K7AB")).toEqual([
      "CQ CWT ..",
      "W7YFR",
      "W7YFR TU ROB 1234",
      "TU K7AB",
    ]);
  });

  it("gives every line nothing when nothing is typed", () => {
    expect(splitWhole(overs, " \n / ")).toEqual(["", "", "", ""]);
  });
});

describe("wholeLines", () => {
  it("locks every line, and grades each as a box", () => {
    const lines = wholeLines(overs, "CQ CWT K7AB K7AB / W7YFR / W7YFR TU ROB 1234");
    expect(lines.every((l) => l.locked)).toBe(true);
    const grades = lines.map((l, i) => gradeLine(overs[i]!, l, "text"));
    expect(grades.map((g) => g.right)).toEqual([13, 5, 14, 0]);
    expect(grades.map((g) => g.total)).toEqual(SENT.map((t) => t.replace(/ /g, "").length));
  });
});

describe("an attempt at the end", () => {
  it("is copied at the end, and graded once its text is", () => {
    const a = attemptIn("end", overs, "CQ");
    expect(wayOf(a)).toBe("end");
    expect(a.input).toBe("text");
    expect(a.whole).toEqual({ typed: "CQ" });
    expect(graded(a)).toBe(false);
    const done = gradeWhole(a, overs);
    expect(graded(done)).toBe(true);
    expect(done.whole).toEqual(a.whole);
    expect(done.lines[0]!.typed).toBe("CQ");
  });

  it("is not at the end when copied line by line", () => {
    const a = attemptIn("slots", overs);
    expect(wayOf(a)).toBe("slots");
    expect(a.whole).toBeUndefined();
    expect(graded(a)).toBe(false);
    expect(gradeWhole(a, overs)).toBe(a);
  });

  it("changes how it is copied while nothing is copied", () => {
    const a = attemptIn("text", overs);
    expect(wayOf(asWay(a, "end"))).toBe("end");
    expect(wayOf(asWay(asWay(a, "end"), "slots"))).toBe("slots");
    expect(asWay(asWay(a, "end"), "slots").whole).toBeUndefined();
  });
});

describe("wholeBack", () => {
  it("takes a kept copy, and drops one of the wrong shape", () => {
    expect(wholeBack({ typed: "CQ" })).toEqual({ typed: "CQ" });
    // Kept before the text area showed from the start, with whether you opened it.
    expect(wholeBack({ typed: "CQ", open: true } as { typed: string })).toEqual({ typed: "CQ" });
    expect(wholeBack({})).toBeUndefined();
    expect(wholeBack(null)).toBeUndefined();
    expect(wholeBack(undefined)).toBeUndefined();
  });
});
