/* Your copy of a line, marked and graded. The QSO page and the Copy page both
 * draw these. */

import { gradeCopy, type Column, type Mark } from "@/qso/show";

/** Attributes for the `k`th character sent, counted from 0, so a page can say
 *  where each one is in its audio. */
export type SentAttrs = (k: number) => Record<string, string | number>;

function markClass(m: Mark, dot: (ok: boolean) => boolean, missed: boolean): string | undefined {
  if (m.extra || m.missed) return dot(false) ? (m.missed ? "cwrong cmissed" : "cwrong") : undefined;
  if (m.ok === null || !dot(m.ok)) return undefined;
  return m.ok ? "cright" : missed ? "cwrong cmissed" : "cwrong";
}

/** Marked characters: a mark under each one `dot` picks, a blue dot if
 *  right, a red bar if wrong, and a red ring if `missed` says it was missed.
 *  A space typed inside a word has a red bar, and a space left out between
 *  two words has a red ring. Other spaces, gaps and the
 *  characters it does not pick have none. `attrs` takes
 *  each character's place in the line, from `first`, or with `at`, the place
 *  of the character sent that each mark lines up with. */
export function Marked({
  marks,
  dot,
  missed,
  attrs,
  first = 0,
  at,
}: {
  marks: readonly Mark[];
  dot(ok: boolean): boolean;
  missed?: (i: number) => boolean;
  attrs?: SentAttrs | undefined;
  first?: number;
  at?: readonly (number | null)[] | undefined;
}): React.ReactElement {
  let k = first;
  const attrsOf = (m: Mark, i: number) => {
    if (!attrs) return {};
    if (at) return at[i] == null ? {} : attrs(at[i]!);
    return m.ok !== null ? attrs(k++) : {};
  };
  return (
    <>
      {marks.map((m, i) => (
        <span
          key={i}
          className={markClass(m, dot, missed?.(i) ?? false)}
          {...attrsOf(m, i)}
        >
          {m.text}
        </span>
      ))}
    </>
  );
}

/** Your copy, with a blue dot under each character you got right and a red
 *  bar under each you got wrong. A character you left out is a blank with a
 *  red ring, so a copy short of the line does not look whole. A word space
 *  beside one is a space here too, so a missed word stands apart. A space
 *  left out between two words is a blank with a ring as well. The sent
 *  characters are not shown, so nothing says what you missed. */
export function RightOnly({
  sent,
  typed,
  attrs,
  testId = "qso-right-only",
}: {
  sent: string;
  typed: string;
  attrs?: SentAttrs | undefined;
  testId?: string;
}): React.ReactElement {
  const grade = gradeCopy(sent, typed);
  if (!typed.trim()) {
    return (
      <span className="text rightonly" data-testid={testId}>
        (nothing copied)
      </span>
    );
  }
  const places = columnPlaces(grade.columns);
  const marks: Mark[] = [];
  const at: (number | null)[] = [];
  const isSpace = (side: readonly Mark[]) => side[0]?.text === " ";
  const isMissed = (col: Column | undefined) => !!col && col.yours.length === 0 && col.sent.some((m) => m.ok === false);
  // A space sent shows since the last character you typed. The space you
  // typed for it is then left out.
  let shown = false;
  grade.columns.forEach((col, c) => {
    if (col.yours.length === 0 && isSpace(col.sent)) {
      // Two words you ran together: a ring where the space was.
      if (col.sent[0]!.missed) {
        marks.push(col.sent[0]!);
        at.push(null);
        return;
      }
      if (!isMissed(grade.columns[c - 1]) && !isMissed(grade.columns[c + 1])) return;
      shown = true;
      marks.push({ text: " ", ok: null });
      at.push(null);
      return;
    }
    if (col.sent.length === 0 && isSpace(col.yours) && shown) return;
    if (col.yours.some((m) => m.ok !== null)) shown = false;
    const more =
      col.yours.length > 0
        ? col.yours
        : col.sent.filter((m) => m.ok === false).map((): Mark => ({ text: " ", ok: false }));
    for (const m of more) {
      marks.push(m);
      at.push(m.text === " " && m.ok === null ? null : places[c]!);
    }
  });
  return (
    <span className="text rightonly" data-testid={testId}>
      <Marked marks={marks} dot={() => true} missed={(i) => marks[i]!.text === " " && marks[i]!.ok === false} attrs={attrs} at={at} />
      <GradeWords sent={sent} typed={typed} />
    </span>
  );
}

/** Your copy exactly as you typed it, a mark under each character: a blue
 *  dot if right, a red bar if not. Nothing is added for what you missed, so it lines up
 *  with the same copy in a box. */
export function YourMarks({
  sent,
  typed,
  attrs,
  testId,
}: {
  sent: string;
  typed: string;
  attrs?: SentAttrs | undefined;
  testId?: string;
}): React.ReactElement {
  if (!typed.trim()) {
    return (
      <span className="text yourmarks" data-testid={testId}>
        (nothing copied)
      </span>
    );
  }
  const grade = gradeCopy(sent, typed);
  return (
    <span className="text yourmarks" data-testid={testId}>
      <Marked marks={grade.yours} dot={() => true} attrs={attrs} at={grade.yourSent} />
      <GradeWords sent={sent} typed={typed} />
    </span>
  );
}

/** Your copy exactly as you typed it, with no marks. */
export function YourCopy({
  sent,
  typed,
  attrs,
  testId,
}: {
  sent: string;
  typed: string;
  attrs?: SentAttrs | undefined;
  testId?: string;
}): React.ReactElement {
  if (!typed.trim()) {
    return (
      <span className="text locked" data-testid={testId}>
        (nothing copied)
      </span>
    );
  }
  const grade = gradeCopy(sent, typed);
  return (
    <span className="text locked" data-testid={testId}>
      <Marked marks={grade.yours} dot={() => false} attrs={attrs} at={grade.yourSent} />
    </span>
  );
}

/** What was sent, a red mark under each character your copy did not get: a
 *  bar where you typed another, a ring where you typed none. A row of its
 *  own, under your copy as it already shows. */
export function SentMarks({
  sent,
  typed,
  attrs,
}: {
  sent: string;
  typed: string;
  attrs?: SentAttrs | undefined;
}): React.ReactElement {
  const grade = gradeCopy(sent, typed);
  const gone = sentMissed(grade.columns);
  return (
    <span className="text sentmarks" data-testid="copy-answer">
      <Marked marks={grade.sent} dot={(ok) => !ok} missed={(i) => gone[i] ?? false} attrs={attrs} />
    </span>
  );
}

/** Columns split at the spaces between the words sent: a word keeps its
 *  columns on one line, and a long line breaks between words. A space you
 *  typed inside a word keeps its column, for its red bar. A space you left
 *  out is the last column of the word before it, for its ring. Any other space
 *  you typed where none was sent is left out. */
function wordsOf(columns: readonly Column[]): Column[][] {
  const words: Column[][] = [[]];
  for (const col of columns) {
    if (col.sent[0]?.text === " ") {
      if (col.sent[0].missed) words[words.length - 1]!.push(col);
      words.push([]);
    }
    else if (col.sent.length === 0 && col.yours.every((m) => m.text === " " && !m.extra)) continue;
    else words[words.length - 1]!.push(col);
  }
  return words.filter((w) => w.length > 0);
}

/** How many of `marks` are characters rather than spaces or gaps. */
function count(marks: readonly Mark[]): number {
  return marks.filter((m) => m.ok !== null).length;
}

/** For each character sent, in order, whether your copy has nothing over it:
 *  missed, not copied wrong. */
function sentMissed(columns: readonly Column[]): boolean[] {
  return columns.flatMap((col) => {
    const none = !col.yours.some((m) => m.ok !== null);
    return col.sent.map(() => none);
  });
}

/** For each column, the place of the character sent that it lines up with,
 *  counted from 0. A column with nothing sent takes the place before it, or
 *  the first. A space between words has none. */
function columnPlaces(columns: readonly Column[]): (number | null)[] {
  let k = 0;
  return columns.map((col) => {
    const n = count(col.sent);
    if (n === 0 && col.yours.every((m) => m.text === " ")) return null;
    const place = n > 0 ? k : Math.max(0, k - 1);
    k += n;
    return place;
  });
}

/** 1st, 2nd, 3rd, 4th, 11th, 21st. */
function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const end = teen ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${end}`;
}

/** Runs of word numbers, such as 2nd word, 4th to 6th words, or from the
 *  7th word when the run goes to the last word. */
function wordRuns(at: readonly number[], words: number): string {
  const runs: [number, number][] = [];
  for (const n of at) {
    const last = runs[runs.length - 1];
    if (last && last[1] === n - 1) last[1] = n;
    else runs.push([n, n]);
  }
  return runs
    .map(([a, b]) =>
      b === words && b > a ? `from the ${ordinal(a)} word` : a === b ? `${ordinal(a)} word` : `${ordinal(a)} to ${ordinal(b)} words`,
    )
    .join(", ");
}

/** A graded copy in words, for a screen reader: how many characters are
 *  right, and which words are wrong or missed, by their place. It never says
 *  what was sent, so it gives nothing away while the line is still a test. */
export function gradeWords(sent: string, typed: string): string {
  const grade = gradeCopy(sent, typed);
  const words = wordsOf(grade.columns).filter((w) => w.some((col) => count(col.sent) > 0));
  return wordsSaid(
    grade.right,
    grade.total,
    words.map((word, w) => {
      const yours = word.flatMap((col) => col.yours).filter((m) => m.ok !== null);
      const sentMarks = word.flatMap((col) => col.sent).filter((m) => m.ok !== null);
      const split = word.some((col) => col.yours.some((m) => m.extra));
      // Two words run together are both wrong.
      const joined = [word, words[w - 1]].some((x) => x?.at(-1)?.sent[0]?.missed);
      if (!split && !joined && yours.every((m) => m.ok) && sentMarks.every((m) => m.ok)) return "right";
      return yours.some((m) => m.ok) ? "wrong" : "missed";
    }),
  );
}

/** How each word sent was copied. */
export type WordGrade = "right" | "wrong" | "missed";

/** The count, then the words wrong and the words missed, by their place. */
export function wordsSaid(right: number, total: number, words: readonly WordGrade[]): string {
  const at = (g: WordGrade) => words.flatMap((w, i) => (w === g ? [i + 1] : []));
  const wrong = at("wrong");
  const missed = at("missed");
  return [
    `${right} of ${total} characters right.`,
    wrong.length ? `Wrong: ${wordRuns(wrong, words.length)}.` : "",
    missed.length ? `Missed: ${wordRuns(missed, words.length)}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** A graded copy in words, read by a screen reader and not seen: `text`, or
 *  `gradeWords` of `sent` and `typed`. */
export function GradeWords({ sent = "", typed = "", text }: { sent?: string; typed?: string; text?: string }): React.ReactElement {
  return (
    <span className="visually-hidden" data-testid="grade-words">
      {text ?? gradeWords(sent, typed)}
    </span>
  );
}

/** Your copy, graded: what you typed over what was sent, lined up character
 *  by character. A blue dot under each character you got right, a red bar
 *  under each you got wrong, and a red ring under each you missed. Then the
 *  count. */
export function Graded({
  sent,
  typed,
  attrs,
  showCount = true,
}: {
  sent: string;
  typed: string;
  attrs?: SentAttrs | undefined;
  /** The count under it. Off where the page shows the score itself. */
  showCount?: boolean;
}): React.ReactElement {
  const grade = gradeCopy(sent, typed);
  // Nothing copied: the sent line alone, every character missed.
  if (!typed.trim()) {
    return (
      <span className="text graded">
        <span className="sentcopy" data-testid="qso-aligned">
          <Marked marks={grade.sent} dot={(ok) => !ok} missed={() => true} attrs={attrs} />
        </span>
        {showCount && (
          <span className="copied">
            Nothing copied. {grade.right} of {grade.total} copied
          </span>
        )}
      </span>
    );
  }
  let k = 0;
  const placeList = columnPlaces(grade.columns);
  const places = new Map(grade.columns.map((col, c) => [col, placeList[c]!]));
  return (
    <span className="text graded">
      <span className="aligned" data-testid="qso-aligned">
        {wordsOf(grade.columns).map((word, w) => (
          <span key={w} className="cword">
            {word.map((col, c) => {
              const first = k;
              k += count(col.sent);
              return (
                <span key={c} className={col.sent[0]?.missed ? "ccol cjoin" : "ccol"}>
                  <span className="yourcopy">
                    <Marked
                      marks={col.yours}
                      dot={() => true}
                      attrs={attrs}
                      at={col.yours.map(() => places.get(col) ?? null)}
                    />
                  </span>
                  <span className="sentcopy">
                    <Marked
                      marks={col.sent}
                      dot={(ok) => !ok}
                      missed={() => !col.yours.some((m) => m.ok !== null)}
                      attrs={attrs}
                      first={first}
                    />
                  </span>
                </span>
              );
            })}
          </span>
        ))}
      </span>
      {/* The count is in the line a screen reader reads. */}
      {showCount && (
        <span className="copied" aria-hidden="true">
          {grade.right} of {grade.total} copied
        </span>
      )}
      <GradeWords sent={sent} typed={typed} />
    </span>
  );
}
