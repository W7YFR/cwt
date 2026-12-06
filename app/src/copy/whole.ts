/* Copying at the end: you hear the whole QSO, as on the air, and then type
 * all you copied in one text area. The text is graded against every line
 * sent, in order, and split back into the lines, so each line shows and
 * scores as a box does.
 *
 * Pure.
 */

import { BREAK } from "@/morse";
import { gradeCopy } from "@/qso/show";
import type { Over } from "./decode";
import { emptyCopy, plain, sentText, type Attempt, type CopyInput, type LineCopy, type WholeCopy } from "./lines";

/** How you copy an attempt: line by line in a box or in slots, or all of it
 *  at the end. */
export type CopyWay = CopyInput | "end";

/** How `a` was copied. */
export function wayOf(a: Attempt): CopyWay {
  return a.whole ? "end" : a.input;
}

/** A fresh attempt at `overs`, copied `way`. At the end, the text area
 *  starts with `typed`. */
export function attemptIn(way: CopyWay, overs: readonly Over[], typed = ""): Attempt {
  const lines = overs.map(emptyCopy);
  return way === "end" ? { input: "text", lines, whole: { typed } } : { input: way, lines };
}

/** What you typed, a line of it for each line you typed: a / on its own
 *  between lines starts a new line. A / inside a word, as in K7AB/P, stays. */
export function wholeText(typed: string): string {
  return plain(typed)
    .replace(/(^|\s)\/(?=\s|$)/g, "$1\n")
    .split(/[\n|]/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/** What you typed, split into the lines it copies. You type a line for
 *  each turn, in order, as it went on the air, and each line you typed is
 *  graded against its turn. When your lines do not match the turns, or
 *  lining up the whole text grades better, the whole text is lined up
 *  instead (`alignWhole`). */
export function splitWhole(overs: readonly Over[], typed: string): string[] {
  const text = wholeText(typed);
  if (!text || overs.length === 0) return overs.map(() => "");
  const sents = overs.map(sentText);
  const aligned = alignWhole(sents, text);
  const byTurn = text.split("\n");
  if (byTurn.length !== overs.length) return aligned;
  const right = (parts: readonly string[]) => parts.reduce((n, t, i) => n + gradeCopy(sents[i]!, t).right, 0);
  return right(byTurn) >= right(aligned) ? byTurn : aligned;
}

/** `text`, as `wholeText` gives it, lined up against every line sent, in
 *  order, and each character typed goes to the line of the character it
 *  lines up with. A space or a gap goes with the character before it. A
 *  line you typed that spans two lines sent stays whole in one of them,
 *  unless split it grades better. */
function alignWhole(sents: readonly string[], text: string): string[] {
  // The first character of each line, counted among every character sent.
  const starts: number[] = [];
  let n = 0;
  for (const s of sents) {
    starts.push(n);
    n += gradeCopy(s, "").total;
  }
  const lineAt = (k: number) => {
    let i = 0;
    while (i + 1 < starts.length && starts[i + 1]! <= k) i++;
    return i;
  };
  // A break between the lines you typed: no Morse, so graded as a space.
  const g = gradeCopy(sents.join(" "), text.replace(/\n/g, ` ${BREAK} `));
  const at = g.yourSent.map((k) => (k === null ? null : lineAt(k)));
  // Before the first character typed, its line.
  let line = at.find((i) => i !== null) ?? 0;
  let owner = at.map((i) => (line = i ?? line));

  const textsOf = (own: readonly number[]) => {
    const out = sents.map(() => "");
    g.yours.forEach((mark, j) => {
      out[own[j]!] += mark.text === BREAK ? " " : mark.text;
    });
    return out.map((t) => t.replace(/\s+/g, " ").trim());
  };
  const rightIn = (own: readonly number[], from: number, to: number) => {
    const texts = textsOf(own);
    let right = 0;
    for (let i = from; i <= to; i++) right += gradeCopy(sents[i]!, texts[i]!).right;
    return right;
  };
  // Each line you typed: the characters between two line breaks.
  for (let p = 0; p < g.yours.length; ) {
    let q = p;
    while (q < g.yours.length && g.yours[q]!.text !== BREAK) q++;
    const touched = at.slice(p, q).filter((i): i is number => i !== null);
    const a = Math.min(...touched);
    const b = Math.max(...touched);
    if (touched.length > 0 && a < b) {
      let best = rightIn(owner, a, b);
      let pick: number[] | null = null;
      for (let c = a; c <= b; c++) {
        const whole = owner.map((i, j) => (j >= p && j < q ? c : i));
        const right = rightIn(whole, a, b);
        if (right >= best) {
          best = right;
          pick = whole;
        }
      }
      if (pick) owner = pick;
    }
    p = q + 1;
  }
  return textsOf(owner);
}

/** Your copy of each line, locked, from the whole text typed. */
export function wholeLines(overs: readonly Over[], typed: string): LineCopy[] {
  const parts = splitWhole(overs, typed);
  return overs.map((o, i) => ({ ...emptyCopy(o), typed: parts[i]!, locked: true }));
}

/** Whether `a` is copied at the end and graded. */
export function graded(a: Attempt): boolean {
  return !!a.whole && a.lines.length > 0 && a.lines.every((l) => l.locked);
}

/** `a` graded: each line takes its part of what you typed, locked. */
export function gradeWhole(a: Attempt, overs: readonly Over[]): Attempt {
  return a.whole ? { ...a, lines: wholeLines(overs, a.whole.typed) } : a;
}

/** `a`, with nothing copied yet, copied `way` from now. */
export function asWay(a: Attempt, way: CopyWay): Attempt {
  return way === "end" ? { ...a, input: "text", whole: { typed: "" } } : { ...a, input: way, whole: undefined };
}

/** Your copy at the end as kept, checked. */
export function wholeBack(w: Partial<WholeCopy> | null | undefined): WholeCopy | undefined {
  if (!w || typeof w.typed !== "string") return undefined;
  return { typed: w.typed };
}
