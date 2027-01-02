/* The graded line a screen reader reads under a graded copy. It says how
 * many characters are right and which words are wrong or missed, by their
 * place, and never what was sent. */

import { describe, expect, it } from "vitest";
import { gradeWords, wordsSaid } from "@/ui/Graded";

const SENT = "W7YFR DE K1ABC 599 TOM";
/** The places a line names, as 2nd. */
const places = (said: string) => said.match(/\d+(st|nd|rd|th)/g) ?? [];

describe("the graded line", () => {
  it("never holds what was sent", () => {
    for (const typed of ["W7YFR", "W7YFR DE K1ABD 599", "TOM", "XXXXX DE"]) {
      const said = gradeWords(SENT, typed);
      for (const word of SENT.split(" ")) expect(said, `${typed}: ${word}`).not.toContain(word);
    }
  });

  it("counts the characters right of the characters sent", () => {
    expect(gradeWords(SENT, "W7YFR DE")).toMatch(/\b7 of 18\b/);
  });

  it("names the wrong and missed words by their place, and none when all is right", () => {
    expect(places(wordsSaid(5, 5, ["right", "right"]))).toEqual([]);
    const one = wordsSaid(3, 8, ["right", "wrong", "missed"]);
    expect(places(one)).toEqual(["2nd", "3rd"]);
    expect(one).not.toBe(wordsSaid(3, 8, ["wrong", "right", "missed"]));
  });

  it("joins the words missed to the end into one run", () => {
    expect(places(wordsSaid(2, 10, ["right", "missed", "missed", "missed"]))).toHaveLength(1);
    expect(places(wordsSaid(2, 10, ["missed", "right", "missed", "right"]))).toHaveLength(2);
  });

  it("reads a copy of every word with a mistake in each as wrong, not missed", () => {
    expect(gradeWords("CQ CQ", "CA CA")).toBe(wordsSaid(2, 4, ["wrong", "wrong"]));
    expect(gradeWords("ES AXES", "ES AX ES"), "a word split by a space").toBe(wordsSaid(6, 6, ["right", "wrong"]));
    expect(gradeWords("CQ ES ES", "CQ ESES"), "two words run together").toBe(wordsSaid(6, 6, ["right", "wrong", "wrong"]));
    expect(gradeWords("CQ TEST", "CQ")).toBe(wordsSaid(2, 6, ["right", "missed"]));
  });
});
