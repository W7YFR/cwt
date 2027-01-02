/* What the QSO page shows of an over: part of it as it is sent, and your
 * copy of it, graded.
 *
 * Pure. The page draws what these return.
 */

import { CHAR_TO_MORSE, SYMBOL_RE, canonicalChar } from "@/morse";

/** How the station's overs show. */
export type TheirText = "before" | "sent" | "hidden" | "copy" | "exchange" | "none";

/** How your own overs show. */
export type YourText = "sent" | "hidden" | "none";

/** The first `n` characters of `text` that can be keyed, with the spaces
 *  between them. A prosign counts as one. */
export function revealed(text: string, n: number): string {
  let out = "";
  let count = 0;
  for (const token of text.toUpperCase().match(SYMBOL_RE) ?? []) {
    if (!(token in CHAR_TO_MORSE)) {
      if (count > 0) out += token;
      continue;
    }
    if (count === n) break;
    out += token;
    count++;
  }
  return out.trimEnd();
}

/** What a locked copy shows before the QSO ends. */
export type LockedShows = "nothing" | "grade" | "right";

/** One part of a line as graded: a character with its verdict, or a space
 *  or a gap with none. */
export interface Mark {
  readonly text: string;
  readonly ok: boolean | null;
  /** A space you typed inside a word the station sent: `AX ES` for `AXES`.
   *  It is a mistake, but not a character, so `ok` stays null. */
  readonly extra?: boolean;
  /** A space sent between two words you ran together: `ESES` for `ES ES`.
   *  Here too, `ok` stays null. */
  readonly missed?: boolean;
}

/** One column of a copy lined up with what was sent: what you typed over
 *  what the station sent there. Either side can be empty. A gap you typed is
 *  one column, over all the characters it stands for. */
export interface Column {
  readonly yours: readonly Mark[];
  readonly sent: readonly Mark[];
}

export interface Grade {
  /** What you typed, each character right, or wrong or extra. */
  readonly yours: readonly Mark[];
  /** What the station sent, each character copied or missed. */
  readonly sent: readonly Mark[];
  /** The two lined up, column by column, for drawing one over the other. A
   *  space between words is a column of its own, with the space on each side
   *  that had one. */
  readonly columns: readonly Column[];
  /** For each of `yours`, the station's character it lines up with, counted
   *  from 0 among the characters sent. A character you added takes the one
   *  before it, or the first. Null for a space or a gap. */
  readonly yourSent: readonly (number | null)[];
  /** Characters of the station's you copied right. */
  readonly right: number;
  /** Characters the station sent. */
  readonly total: number;
}

/** A run of dots you type for a part you did not copy: two or more full
 *  stops, or an ellipsis. Kept as typed, and not graded. */
const GAP_RE = /^(\.{2,}|\u2026)$/;

interface Token {
  readonly text: string;
  /** The character it keys as, or null for a space or a gap. */
  readonly key: string | null;
  readonly gap: boolean;
}

function tokens(text: string, gaps: boolean): Token[] {
  const out: Token[] = [];
  const upper = text.toUpperCase();
  const parts = gaps ? upper.split(/(\.{2,}|\u2026)/) : [upper];
  for (const part of parts) {
    if (gaps && GAP_RE.test(part)) {
      out.push({ text: part, key: null, gap: true });
      continue;
    }
    for (const t of part.match(SYMBOL_RE) ?? []) {
      out.push({ text: t, key: t in CHAR_TO_MORSE ? canonicalChar(t) : null, gap: false });
    }
  }
  return out;
}

const SPACE: Column = { yours: [{ text: " ", ok: null }], sent: [{ text: " ", ok: null }] };

/** One step of the way two lines line up: a character sent, one typed, or
 *  one over the other, each by its place. With `under`, a gap typed over that
 *  many characters sent, from `i` on. */
interface Step {
  readonly i: number | null;
  readonly j: number | null;
  readonly under?: number;
}

/** `steps` with each word you typed kept in one word sent, where it can be.
 *
 * With `IF IT` sent and `IT` typed, the I also matches the one in `IF`. So
 * the word would lie across both. Such a word, with every character right,
 * moves to the word sent that has all its characters, between what you typed
 * before and after it. A word sent that is the same as it comes first. As
 * many characters stay right, so the score does not change. `opensSent` and
 * `opensTyped` say which characters start a word. */
function wholeWords(
  steps: readonly Step[],
  opensSent: readonly boolean[],
  opensTyped: readonly boolean[],
  same: (i: number, j: number) => boolean,
): Step[] {
  const out = [...steps];
  for (let p = 0; p < out.length; p++) {
    const from = out[p]!.j;
    if (from === null || !opensTyped[from]) continue;
    // The word's last step, and whether each character of it is right.
    let end = p;
    let right = true;
    for (let q = p; q < out.length; q++) {
      const { i, j, under } = out[q]!;
      if (j === null) continue;
      if (j > from && opensTyped[j]) break;
      end = q;
      if (i === null || under !== undefined || !same(i, j)) right = false;
    }
    const to = out[end]!.j!;
    const first = out[p]!.i;
    const last = out[end]!.i;
    if (!right || first === null || last === null || !opensSent.slice(first + 1, last + 1).includes(true)) continue;
    // With the characters missed on each side, the room it has to move in.
    let a = p;
    while (a > 0 && out[a - 1]!.j === null) a--;
    let b = end;
    while (b + 1 < out.length && out[b + 1]!.j === null) b++;
    const lo = out[a]!.i!;
    const hi = out[b]!.i!;
    let best: number[] | null = null;
    for (let s = lo; s <= hi; ) {
      let e = s + 1;
      while (e <= hi && !opensSent[e]) e++;
      const at: number[] = [];
      for (let i = s; i < e && from + at.length <= to; i++) if (same(i, from + at.length)) at.push(i);
      if (at.length === to - from + 1) {
        best ??= at;
        // The same word, whole.
        if (opensSent[s] && e - s === at.length && (e === opensSent.length || opensSent[e])) {
          best = at;
          break;
        }
      }
      s = e;
    }
    if (!best) continue;
    const typedAt = new Map(best.map((i, k) => [i, from + k]));
    const moved: Step[] = [];
    for (let i = lo; i <= hi; i++) moved.push({ i, j: typedAt.get(i) ?? null });
    out.splice(a, b - a + 1, ...moved);
    p = b;
  }
  return out;
}

/** Your copy of `sent`, graded both ways.
 *
 * The two are lined up by edit distance: the fewest characters changed,
 * dropped or added to turn one into the other. So the parts you copied are
 * found wherever they are, even with a gap or a mistake before them: from
 * `W7YFR DE N1AK ... 479 479 KN`, the calls and the reports are right, and
 * what you left out is missed. A gap you typed stands for any number of the
 * station's characters, so what it leaves out costs nothing there, and the
 * characters around it line up with the ones they were sent next to. Of two
 * equal ways to line up, the one that matches earlier wins, but a word you
 * typed right stays in one word sent: see `wholeWords`. Characters are
 * compared by their Morse, as the practice page compares them. */
export function gradeCopy(sent: string, typed: string): Grade {
  const a = tokens(sent, false);
  const b = tokens(typed, true);
  // The station's characters, and yours with your gaps among them.
  const ai = a.flatMap((t, i) => (t.key === null ? [] : [i]));
  const bi = b.flatMap((t, i) => (t.key === null && !t.gap ? [] : [i]));
  const n = ai.length;
  const m = bi.length;
  const gapAt = (j: number) => b[bi[j]!]!.gap;
  const same = (i: number, j: number) => a[ai[i]!]!.key === b[bi[j]!]!.key;

  // s[i][j]: the edits to line up the station's characters from i on with
  // yours from j on. Worked from the end, so the walk from the start can
  // take the earliest match.
  const w = m + 1;
  const s = new Int32Array((n + 1) * w);
  for (let i = n; i >= 0; i--) {
    for (let j = m; j >= 0; j--) {
      const at = i * w + j;
      if (i === n && j === m) s[at] = 0;
      else if (j === m) s[at] = n - i;
      else if (gapAt(j)) s[at] = i === n ? s[at + 1]! : Math.min(s[at + 1]!, s[at + w]!);
      else if (i === n) s[at] = s[at + 1]! + 1;
      else {
        s[at] = Math.min(
          s[at + w + 1]! + (same(i, j) ? 0 : 1),
          s[at + w]! + 1,
          s[at + 1]! + 1,
        );
      }
    }
  }

  const sentOk = new Array<boolean>(n).fill(false);
  const typedOk = new Array<boolean>(m).fill(false);
  const yourSent = new Array<number | null>(b.length).fill(null);
  const columns: Column[] = [];
  /* A space goes in before a column when either side had one before the
     characters the column takes. */
  let lastA = -1;
  let lastB = -1;
  const spaced = (toks: Token[], from: number, to: number) => {
    for (let k = from + 1; k < to; k++) if (toks[k]!.key === null && !toks[k]!.gap) return true;
    return false;
  };
  // The way the two line up, a step for each column.
  const steps: Step[] = [];
  /* The spaces you typed inside a word sent, by their place in `b`. Each is
     between two characters sent next to each other with no space. Beside a
     gap or a missed character, a space can stand for what you left out. */
  const extra = new Set<number>();
  /* The spaces sent between two characters you typed with no space, by their
     place in `a`. */
  const ranOn = new Set<number>();
  const push = (col: Column, takeA: number | null, takeB: number | null) => {
    const sentSpace = takeA !== null && lastA >= 0 && spaced(a, lastA, takeA);
    const typedSpace = takeB !== null && lastB >= 0 && spaced(b, lastB, takeB);
    const split = typedSpace && [...extra].some((k) => k > lastB && k < takeB!);
    const joined = sentSpace && [...ranOn].some((k) => k > lastA && k < takeA!);
    // A space on one side only is a column with the space on that side.
    if ((sentSpace || typedSpace) && columns.length > 0) {
      columns.push(
        sentSpace && typedSpace
          ? SPACE
          : {
              yours: split ? [{ text: " ", ok: null, extra: true }] : typedSpace ? SPACE.yours : [],
              sent: joined ? [{ text: " ", ok: null, missed: true }] : sentSpace ? SPACE.sent : [],
            },
      );
    }
    if (takeA !== null) lastA = takeA;
    if (takeB !== null) lastB = takeB;
    columns.push(col);
  };
  const sentMark = (i: number, ok: boolean): Mark => ({ text: a[ai[i]!]!.text, ok });
  const typedMark = (j: number, ok: boolean | null): Mark => ({ text: b[bi[j]!]!.text, ok });

  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    const here = s[i * w + j]!;
    if (j < m && gapAt(j)) {
      // The gap takes the station's characters until what follows lines up.
      const first = i;
      while (i < n && here !== s[i * w + j + 1]!) i++;
      steps.push({ i: first, j, under: i - first });
      j++;
    } else if (i < n && j < m && here === s[(i + 1) * w + j + 1]! + (same(i, j) ? 0 : 1)) {
      steps.push({ i, j });
      i++;
      j++;
    } else if (i < n && here === s[(i + 1) * w + j]! + 1) {
      steps.push({ i, j: null });
      i++;
    } else {
      steps.push({ i: null, j });
      j++;
    }
  }

  const opens = (toks: Token[], index: number[]) => index.map((at, k) => k === 0 || spaced(toks, index[k - 1]!, at));
  const lined = wholeWords(steps, opens(a, ai), opens(b, bi), same);
  let before: number | null = null;
  let spaces: number[] = [];
  for (const { i, j, under } of lined) {
    if (j === null) continue;
    if (under !== undefined) {
      before = null;
      spaces = [];
      continue;
    }
    for (let k = j > 0 ? bi[j - 1]! + 1 : 0; k < bi[j]!; k++) if (b[k]!.text === " ") spaces.push(k);
    if (i === null) continue;
    if (before !== null && i === before + 1) {
      const sentAt = a.findIndex((t, k) => k > ai[before!]! && k < ai[i]! && t.text === " ");
      if (sentAt < 0) for (const k of spaces) extra.add(k);
      else if (spaces.length === 0) ranOn.add(sentAt);
    }
    before = i;
    spaces = [];
  }

  let next = 0;
  for (const { i, j, under } of lined) {
    if (under !== undefined) {
      const sent: Mark[] = [];
      for (let k = i!; k < i! + under; k++) {
        if (k > i! && spaced(a, ai[k - 1]!, ai[k]!)) sent.push({ text: " ", ok: null });
        sent.push(sentMark(k, false));
      }
      push({ yours: [typedMark(j!, null)], sent }, under > 0 ? ai[i!]! : null, bi[j!]!);
      if (under > 0) lastA = ai[i! + under - 1]!;
      next = i! + under;
    } else if (i !== null && j !== null) {
      const ok = same(i, j);
      sentOk[i] = ok;
      typedOk[j] = ok;
      yourSent[bi[j]!] = i;
      push({ yours: [typedMark(j, ok)], sent: [sentMark(i, ok)] }, ai[i]!, bi[j]!);
      next = i + 1;
    } else if (i !== null) {
      push({ yours: [], sent: [sentMark(i, false)] }, ai[i]!, null);
      next = i + 1;
    } else {
      push({ yours: [typedMark(j!, false)], sent: [] }, null, bi[j!]!);
      if (n > 0) yourSent[bi[j!]!] = Math.max(0, Math.min(n - 1, next - 1));
    }
  }

  const marks = (toks: Token[], index: number[], ok: boolean[]): Mark[] => {
    const at = new Map(index.map((tokenAt, k) => [tokenAt, ok[k]!]));
    return toks.map((t, k) => ({ text: t.text, ok: t.gap || !at.has(k) ? null : at.get(k)! }));
  };
  return {
    yours: marks(b, bi, typedOk).map((m, k) => (extra.has(k) ? { ...m, extra: true } : m)),
    sent: marks(a, ai, sentOk).map((m, k) => (ranOn.has(k) ? { ...m, missed: true } : m)),
    columns,
    yourSent,
    right: sentOk.filter(Boolean).length,
    total: n,
  };
}
