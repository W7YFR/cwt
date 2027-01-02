/* Aligning a decode against the intended message.
 *
 * Levenshtein rather than difflib's ratcheting match, because CW practice text
 * is repetitive — a call sent five times — and a greedy matcher anchors on the
 * wrong repetition and reports a cascade of errors where there was one.
 */

import type { AlignOp, Comparison, EditOp } from "@/types";
import { canonicalChar, tokenize } from "@/morse";

/** Above this many cells the full DP matrix is not worth allocating; the
 *  banded fallback below takes over. A minute of 25 wpm sending is about 150
 *  tokens, so real input never comes close. */
const FULL_DP_LIMIT = 4_000_000;

/** What one edit costs. A space missed or added costs a little less, so where
 *  a space or a character could be the one out of place, it is the space. */
const EDIT = 256;
const SPACE_EDIT = EDIT - 1;
const editCost = (token: string | undefined) => (token === " " ? SPACE_EDIT : EDIT);
/** A space is never paired with a character: this is more than the two edits
 *  that say the same. */
const NO_PAIR = 3 * EDIT;
const pairCost = (x: string | undefined, y: string | undefined) =>
  x === y ? 0 : x === " " || y === " " ? NO_PAIR : EDIT;

/** Optimal alignment of token list `a` (expected) to `b` (decoded).
 *
 * Tokens are matched by what they SOUND like, not by how they are written.
 * A handful of patterns have two names — `-...-` is both `=` and `<BT>` — and
 * a sender keying either one sends the same dits and dahs, so calling that a
 * substitution blames somebody for sending exactly what was asked for. The ops
 * still carry the original spellings: the comparison is normalized, the report
 * is not.
 *
 * A word gap keyed one character early, C QDE for CQ DE, is one space missing
 * and one extra. The Q was sent, and is not called missing. */
export function align(a: readonly string[], b: readonly string[]): AlignOp[] {
  const n = a.length;
  const m = b.length;
  if (n === 0 && m === 0) return [];
  if (n * m > FULL_DP_LIMIT) return alignGreedy(a, b);

  const ka = a.map(canonicalChar);
  const kb = b.map(canonicalChar);

  const w = m + 1;
  const d = new Int32Array((n + 1) * w);
  for (let i = 1; i <= n; i++) d[i * w] = d[(i - 1) * w]! + editCost(ka[i - 1]);
  for (let j = 1; j <= m; j++) d[j] = d[j - 1]! + editCost(kb[j - 1]);

  for (let i = 1; i <= n; i++) {
    const ai = ka[i - 1];
    const row = i * w;
    const prev = row - w;
    for (let j = 1; j <= m; j++) {
      const sub = d[prev + j - 1]! + pairCost(ai, kb[j - 1]);
      const del = d[prev + j]! + editCost(ai);
      const ins = d[row + j - 1]! + editCost(kb[j - 1]);
      d[row + j] = Math.min(sub, del, ins);
    }
  }

  // Walk back, preferring diagonal moves so a substitution reads as one edit
  // rather than a delete next to an insert.
  const ops: AlignOp[] = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    if (
      i > 0 &&
      j > 0 &&
      d[i * w + j] === d[(i - 1) * w + j - 1]! + pairCost(ka[i - 1], kb[j - 1])
    ) {
      ops.push({
        op: ka[i - 1] === kb[j - 1] ? "equal" : "sub",
        a: a[i - 1]!,
        b: b[j - 1]!,
      });
      i--;
      j--;
    } else if (i > 0 && d[i * w + j] === d[(i - 1) * w + j]! + editCost(ka[i - 1])) {
      ops.push({ op: "del", a: a[i - 1]!, b: null });
      i--;
    } else {
      ops.push({ op: "ins", a: null, b: b[j - 1]! });
      j--;
    }
  }
  ops.reverse();
  return ops;
}

/** Linear-time fallback for pathological input. Never optimal, but it always
 *  terminates and it only runs on text far longer than any real transmission. */
function alignGreedy(a: readonly string[], b: readonly string[]): AlignOp[] {
  const ops: AlignOp[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (canonicalChar(a[i]!) === canonicalChar(b[j]!)) {
      ops.push({ op: "equal", a: a[i]!, b: b[j]! });
    }
    else ops.push({ op: "sub", a: a[i]!, b: b[j]! });
    i++;
    j++;
  }
  while (i < a.length) ops.push({ op: "del", a: a[i++]!, b: null });
  while (j < b.length) ops.push({ op: "ins", a: null, b: b[j++]! });
  return ops;
}

/** Group consecutive same-op runs, for rendering a compact diff. */
export function diffRuns(ops: readonly AlignOp[]): Array<{
  op: EditOp;
  expected: string;
  got: string;
}> {
  const runs: Array<{ op: EditOp; expected: string; got: string }> = [];
  for (const o of ops) {
    const last = runs[runs.length - 1];
    if (last && last.op === o.op) {
      last.expected += o.a ?? "";
      last.got += o.b ?? "";
    } else {
      runs.push({ op: o.op, expected: o.a ?? "", got: o.b ?? "" });
    }
  }
  return runs;
}

/** How a substitution is written, wherever one is shown.
 *
 * Intended first, then what came out — "I→E" reads as "the I became an E".
 * One function because the order is the whole of the meaning and it was once
 * decided twice: the chart wrote the character it had under the arrow and the
 * report wrote the one it wanted, so the same mistake read "E→I" in one place
 * and "I→E" in the other. It also matches how the chart is now laid out, with
 * the intended message above and what came out below. */
export function subLabel(expected: string, got: string): string {
  return `${expected}\u2192${got}`;
}

/** The inline annotated diff, e.g. `CQ DE [W7YFR→W7YFP]`. */
export function diffText(ops: readonly AlignOp[]): string {
  return diffRuns(ops)
    .map((r) => {
      switch (r.op) {
        case "equal":
          return r.expected;
        case "sub":
          return `[${subLabel(r.expected, r.got)}]`;
        case "del":
          return `[-${r.expected}]`;
        case "ins":
          return `[+${r.got}]`;
      }
    })
    .join("");
}

/** Align the decoded text against the intended text and score accuracy. */
export function compareText(expected: string, decoded: string): Comparison {
  const exp = tokenize(expected);
  const got = tokenize(decoded);
  const ops = align(exp, got);

  let matches = 0;
  let subs = 0;
  let ins = 0;
  let dels = 0;
  for (const o of ops) {
    if (o.op === "equal") matches++;
    else if (o.op === "sub") subs++;
    else if (o.op === "del") dels++;
    else ins++;
  }

  const collapse = (s: string) => s.toUpperCase().trim().split(/\s+/).join(" ");
  // A match takes the intended spelling, so a keyed <DN> reads as <DN>
  // where the intended text has <DN>, and as / where it has /.
  const spelled = ops
    .filter((o) => o.b !== null)
    .map((o) => (o.op === "equal" ? o.a! : o.b!))
    .join("");

  return {
    expected: collapse(expected),
    decoded: collapse(spelled),
    accuracy: exp.length ? matches / exp.length : 1,
    nExpected: exp.length,
    substitutions: subs,
    insertions: ins,
    deletions: dels,
    diff: diffText(ops),
    ops,
  };
}
