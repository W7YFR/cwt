/* A word you typed right stays in one word sent, and the score stays as the
 * fewest edits make it. */

import { describe, expect, it } from "vitest";
import { seeded } from "@/audio/qsb";
import { gradeCopy } from "@/qso/show";

/** The word sent that each character typed lines up with, from 0. */
function wordsAt(sent: string, typed: string): string {
  const word = [...sent].reduce<number[]>((at, c, i) => (c === " " ? at : [...at, sent.slice(0, i).split(" ").length - 1]), []);
  return gradeCopy(sent, typed)
    .yourSent.map((k) => (k === null ? " " : word[k]))
    .join("");
}

describe("a word that shares letters with one you missed", () => {
  it("stays whole", () => {
    expect(wordsAt("US IF IT", "US IT")).toBe("00 22");
    expect(wordsAt("IF IT", "IT")).toBe("11");
    expect(wordsAt("IT TO ON", "TO")).toBe("11");
    expect(wordsAt("IF IT IT TO", "IF IT TO")).toBe("00 11 33");
  });

  it("goes to the same word, before a longer one that holds it", () => {
    expect(wordsAt("IN TIN IT", "IT")).toBe("22");
    expect(wordsAt("IN SIT IT", "IT")).toBe("22");
  });

  it("takes its place between the words around it", () => {
    expect(wordsAt("IT IF IS IT", "IT IS IT")).toBe("00 22 33");
    expect(wordsAt("IF IT IT", "IF ... IT")).toMatch(/^00 .*22$/);
  });
});

describe("what does not change", () => {
  it("keeps the earlier of two words the same", () => {
    expect(wordsAt("IT IT", "IT")).toBe("00");
  });

  it("leaves words you ran together, and a word with a mistake in it", () => {
    expect(wordsAt("IF IT", "IFIT")).toBe("0011");
    expect(gradeCopy("IF IT", "IX").right).toBe(1);
  });

  it("scores as the fewest edits do, with every character in its order", () => {
    const rand = seeded(7);
    const words = ["IF", "IT", "IS", "TO", "TOO", "IN", "TIN", "SIT", "AS", "A"];
    for (let k = 0; k < 3000; k++) {
      const line = Array.from({ length: 1 + Math.floor(rand() * 7) }, () => words[Math.floor(rand() * words.length)]!);
      const typed = line.filter(() => rand() > 0.35);
      const sent = line.join(" ");
      const text = typed.join(" ");
      const g = gradeCopy(sent, text);
      // Only words left out: every character typed is right.
      expect(g.right, `${sent} / ${text}`).toBe(typed.join("").length);
      expect(g.yours.filter((m) => m.ok === false)).toEqual([]);
      const at = g.yourSent.filter((i): i is number => i !== null);
      expect(at.every((i, x) => x === 0 || i > at[x - 1]!)).toBe(true);
      // The columns hold both lines, whole.
      const of = (side: "yours" | "sent") => g.columns.flatMap((c) => c[side]).filter((m) => m.ok !== null).map((m) => m.text).join("");
      expect(of("sent")).toBe(line.join(""));
      expect(of("yours")).toBe(typed.join(""));
    }
  });
});
