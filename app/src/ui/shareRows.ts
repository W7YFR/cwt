/* Shared settings as rows to read at a glance: each setting by the name the
 * page gives it, and its value as the page shows it. The sheet a share link
 * opens lists these, so you see what a link changes before you use it.
 *
 * The choices' names are copied from the pages' own lists, which are local
 * to each page. A field with no row here still applies: the test of this
 * file checks that every field a link carries has one.
 */

import type { Shared, SharePage } from "@/io/share";
import type { Prefs } from "@/io/storage";
import type { EchoSettings } from "@/echo/echo";
import { NOISE_OFF_DB, QRN_LEVELS } from "@/audio/qsb";
import { qrmOn } from "@/copy/band";
import { DEFAULT_WAIT } from "@/qso/caller";
import { paddleLabel } from "./Controls";
import { fmtSpeed, fmtTolerance } from "./format";
import { RECORD_MODES, modeOf } from "./mode";

export interface ShareRow {
  name: string;
  value: string;
}

type Choices = Readonly<Record<string, string>>;
type Row = { name: string; value?: (v: unknown) => string };

/** A row with no `value` of its own: On or Off for a switch, the value as it is for a number. */
const AS_IS = (v: unknown): string => (typeof v === "boolean" ? (v ? "On" : "Off") : String(v));
const choice = (names: Choices) => (v: unknown): string => names[String(v)] ?? String(v);
const seconds = (v: unknown): string => `${String(v)}s`;
/** A range as "3-5", shown as 3–5. */
const span = (v: unknown): string => String(v).replace("-", "–");

const KINDS: Choices = { cq: "CQ", pota: "POTA", sst: "SST", mst: "MST", cwt: "CWT" };
const STATION_LENGTHS: Choices = { full: "Full", short: "Short", pieces: "Piece by piece", mixed: "Mixed" };
const COPY_LOCKED_SHOWS: Choices = { nothing: "My copy", right: "What I got right", grade: "Graded result" };
const COPY_INPUTS: Choices = { text: "Box", slots: "Slots", end: "At the end" };

/** Each field's row: its name, and how its value reads. Fields shown
 *  together, such as the two speeds, are in `JOINED` instead. */
const ROWS: Partial<Record<keyof Prefs, Row>> = {
  // Send.
  expected: { name: "Message", value: (v) => (String(v).length > 60 ? `${String(v).slice(0, 60)}…` : String(v)) },
  times: { name: "Times" },
  tolerance: { name: "Tolerance", value: (v) => fmtTolerance(Number(v)).trim() },
  view: { name: "View", value: choice({ "per-char": "Per character", absolute: "Absolute time", overlay: "Overlay" }) },
  showRuns: { name: "Show", value: choice({ all: "All runs", last5: "Last 5 runs", last3: "Last 3 runs", last: "Last run" }) },
  paceLeadSec: { name: "Count-in", value: seconds },
  breakSec: { name: "Rest at each break", value: seconds },
  paceAbsolute: { name: "Show Absolute time while recording" },
  plainFollow: { name: "Plain: scroll the chart with me" },
  plainGrading: { name: "Plain: grade each character as I key it" },
  zenProgress: { name: "Zen: show where I am in the message" },
  zenGrading: { name: "Zen: grade each character as I key it" },
  ignoreConstruction: { name: "Grade only the spacing, for a keyer" },
  collapseRests: { name: "Shrink long pauses" },
  charMarkers: { name: "Collapse character construction" },
  runScores: { name: "Show each run's scores" },
  captionAll: { name: "Caption every run" },
  letterSize: { name: "Letter size", value: choice({ small: "Small", medium: "Medium", large: "Large" }) },
  showHints: { name: "Show hints" },
  advancedGrading: { name: "Show the detailed grading tables" },
  // Copy.
  copyChatLength: { name: "Station", value: choice(STATION_LENGTHS) },
  copyGap: { name: "Between lines", value: choice({ "1": "1s", "2": "2s", "3": "3s", "5": "5s", wait: "1s" }) },
  copyLines: { name: "Lines", value: choice({ copy: "Copy", sent: "As sent", before: "Whole" }) },
  copyHideCalls: { name: "Hide the station's call until I copy it" },
  copyShowSpeed: { name: "Show the station's speed on each line" },
  copyInput: { name: "Copy in", value: choice(COPY_INPUTS) },
  copyFollow: { name: "Highlight the active slot" },
  copyGradeTyping: { name: "Grade slots as I type" },
  copySeekSlot: { name: "When paused, move to the slot I select" },
  copyLock: { name: "Lock my copy when the next line starts" },
  copyLockedShows: { name: "My locked copy shows", value: choice(COPY_LOCKED_SHOWS) },
  copyAllowEdits: { name: "Allow edits" },
  copyEarlier: { name: "When I copy again, show", value: choice({ last: "Last", all: "All", none: "None" }) },
  copyRecordingAtMine: { name: "Play an opened recording at my speeds" },
  // QSO.
  qsoGuide: { name: "Preferred mode", value: choice(KINDS) },
  qsoLength: { name: "Station", value: choice(STATION_LENGTHS) },
  qsoTheirText: {
    name: "Lines",
    value: choice({ before: "Whole", sent: "As sent", hidden: "Blurred", copy: "Copy", exchange: "Exchange", none: "Off" }),
  },
  qsoHints: { name: "Reply hint", value: choice({ off: "Off", always: "Always", copied: "Once copied" }) },
  qsoBlurCall: { name: "Hide the station's call until I copy it" },
  qsoShowTheirSpeed: { name: "Show the station's speed on each line" },
  qsoCopy: { name: "The station reads my sending", value: choice({ lenient: "Lenient", strict: "Strict" }) },
  qsoYourText: { name: "My lines show", value: choice({ sent: "As sent", hidden: "Blurred", none: "Off" }) },
  qsoShowSpeed: { name: "Show my speed on each line" },
  qsoPlayback: { name: "Play buttons", value: choice({ never: "Never", always: "Always", end: "At end" }) },
  qsoScriptReport: { name: "Show a report after a script" },
  qsoReplay: { name: "Continue plays the station's last line again" },
  qsoCopyInput: { name: "Copy in", value: choice({ text: "Box", slots: "Slots" }) },
  qsoGradeTyping: { name: "Grade slots as I type" },
  qsoLockCopy: { name: "Lock my copy when I start sending" },
  qsoLockedShows: { name: "My locked copy shows", value: choice(COPY_LOCKED_SHOWS) },
  qsoAllowEdits: { name: "Allow edits" },
  qsoBandNoise: { name: "Play the band between the station's lines" },
  qsoBreakInMs: { name: "Break-in delay", value: (v) => (Number(v) > 0 ? `${String(v)} ms` : "Full") },
  // The band, on Copy, QSO and Echo.
  bandOn: { name: "Band" },
  noiseDb: { name: "Noise", value: (v) => (Number(v) > NOISE_OFF_DB ? `${String(v)} dB` : "Off") },
  qsbDb: { name: "QSB", value: (v) => (Number(v) > 0 ? `${String(v)} dB` : "Off") },
  qrn: { name: "QRN", value: (v) => QRN_LEVELS[Number(v)] ?? String(v) },
  qrmDb: { name: "QRM", value: (v) => (qrmOn(Number(v)) ? `${String(v)} dB` : "Off") },
  agc: { name: "AGC", value: choice({ off: "Off", slow: "Slow", fast: "Fast" }) },
  stationPitch: {
    name: "Station pitch",
    value: (v) => {
      const p = v as { lowHz: number; highHz: number };
      return p.lowHz === p.highHz ? `${p.lowHz} Hz` : `${p.lowHz}–${p.highHz} Hz`;
    },
  },
};

/** Each of Echo's choices a link carries, as the Echo page names it. */
const ECHO_ROWS: Readonly<Record<Exclude<keyof EchoSettings, "listId" | "adapterFollows">, Row>> = {
  practice: { name: "Practice", value: choice({ calls: "Call signs", words: "Words", progression: "Progression", list: "My list" }) },
  step: { name: "Step" },
  stepOnly: { name: "Stay on this step" },
  calls: { name: "Call signs", value: choice({ any: "Any", us: "US", dx: "DX" }) },
  callLength: { name: "Characters", value: span },
  portable: { name: "Sometimes add /P or /M" },
  wordList: { name: "Word list", value: choice({ ham: "Ham words", common: "Common words", both: "Both" }) },
  letters: { name: "Letters", value: span },
  shuffled: { name: "Order", value: (v) => (v ? "Shuffled" : "As listed") },
  length: { name: "Run length", value: choice({ words: "Words", time: "Time", endless: "Endless" }) },
  words: { name: "Words" },
  minutes: { name: "Minutes" },
  tries: { name: "Tries", value: (v) => (Number(v) === 0 ? "∞" : String(v)) },
  speedUp: { name: "Speed up", value: (v) => (Number(v) === 0 ? "Off" : `Every ${String(v)}`) },
  view: { name: "View", value: choice({ stage: "Stage", log: "Log" }) },
  check: { name: "Check", value: choice({ lenient: "Lenient", strict: "Strict" }) },
  showSending: { name: "My sending", value: (v) => (v ? "Shown" : "Hidden") },
  marks: { name: "Grade each letter in the Log view" },
  replay: { name: "Replay word", value: choice({ always: "Always", wrong: "When Wrong", right: "When Right", never: "Never" }) },
};

/** Every Echo choice with a row. */
export const ECHO_ROW_FIELDS = Object.keys(ECHO_ROWS) as (keyof EchoSettings)[];

/** Fields read together into one row, by `joined`, or, for Echo, by
 *  `ECHO_ROWS`. */
export const JOINED: readonly (keyof Prefs)[] = [
  "charWpm",
  "farnsworthWpm",
  "zenMode",
  "paceCursor",
  "copyText",
  "copyPicks",
  "copyKind",
  "copyRunQsos",
  "copySpeed",
  "copyCharWpm",
  "copyFarnsworthWpm",
  "copyStopAfter",
  "copyWait",
  "qsoNextCall",
  "qsoNextCallSec",
  "qsoNextCallRange",
  "keyStyle",
  "styleKeys",
  "echo",
];

/** Every field with a row of its own. */
export const ROW_FIELDS = Object.keys(ROWS) as (keyof Prefs)[];

const PAGE_NAMES: Record<SharePage, string> = { practice: "Send", copy: "Copy", qso: "QSO", echo: "Echo" };

const NEXT_CALLERS: Choices = { consistent: "Consistent", varied: "Varied", uncertain: "Uncertain" };

/** The rows read from fields together, first, in the order the page's chips
 *  show them. */
function joined(p: Partial<Prefs>, page: SharePage): ShareRow[] {
  const rows: ShareRow[] = [];
  const has = (...keys: (keyof Prefs)[]) => keys.some((k) => p[k] !== undefined);
  if (page === "copy") {
    if (p.copyText !== undefined) {
      const n = p.copyText.split("\n").filter((l) => l.trim()).length;
      rows.push({ name: "Script", value: `${n} ${n === 1 ? "line" : "lines"}` });
    }
    if (has("copyKind", "copyRunQsos")) rows.push({ name: "Generate", value: `${KINDS[p.copyKind ?? "cq"]} ×${p.copyRunQsos ?? 3}` });
    if (has("copySpeed", "copyCharWpm", "copyFarnsworthWpm")) {
      const c = p.copyCharWpm;
      const mine = p.copySpeed === "mine" || p.copyText !== undefined;
      const value = !mine ? "Format" : c === undefined ? "Mine" : fmtSpeed({ charWpm: c, farnsworthWpm: p.copyFarnsworthWpm ?? c });
      rows.push({ name: "Speed", value });
    }
    if (has("copyStopAfter", "copyWait")) {
      const stop = p.copyStopAfter ?? (p.copyWait ? "line" : "nothing");
      rows.push({ name: "Stop after", value: { nothing: "Nothing", line: "Each line", word: "Each word" }[stop] });
    }
  } else if (has("charWpm", "farnsworthWpm")) {
    const c = p.charWpm ?? p.farnsworthWpm!;
    rows.push({ name: "Speed", value: fmtSpeed({ charWpm: c, farnsworthWpm: p.farnsworthWpm ?? c }) });
  }
  if (page === "practice" && has("zenMode", "paceCursor")) {
    const mode = modeOf({ zenMode: !!p.zenMode, paceCursor: !!p.paceCursor });
    rows.push({ name: "Mode", value: RECORD_MODES.find((m) => m.value === mode)!.label });
  }
  if (page === "qso" && has("qsoNextCall", "qsoNextCallSec", "qsoNextCallRange")) {
    const when = p.qsoNextCall ?? "consistent";
    rows.push({ name: "When the next station calls", value: NEXT_CALLERS[when]! });
    const wait =
      when === "consistent"
        ? seconds(p.qsoNextCallSec ?? DEFAULT_WAIT.sec)
        : (({ lowSec, highSec }) => (lowSec === highSec ? seconds(lowSec) : `${lowSec}–${highSec}s`))(
            p.qsoNextCallRange ?? DEFAULT_WAIT,
          );
    rows.push({ name: "Wait", value: wait });
  }
  if (page === "echo" && p.echo) {
    for (const k of ECHO_ROW_FIELDS) {
      const v = p.echo[k];
      if (v === undefined) continue;
      const row = ECHO_ROWS[k as keyof typeof ECHO_ROWS];
      rows.push({ name: row.name, value: (row.value ?? AS_IS)(v) });
    }
  }
  if (has("keyStyle", "styleKeys")) {
    const value = p.keyStyle === "only" ? paddleLabel({ keys: p.styleKeys ?? ["keyer"] }) : p.keyStyle === "mixed" ? "Mixed" : "Keyer";
    rows.push({ name: "Paddle", value });
  }
  return rows;
}

/** What `shared` sets, as rows: its page, then each setting. */
export function shareRows(shared: Shared): ShareRow[] {
  const p = shared.prefs;
  const rows: ShareRow[] = [{ name: "Page", value: PAGE_NAMES[shared.page] }, ...joined(p, shared.page)];
  for (const key of ROW_FIELDS) {
    if (p[key] === undefined) continue;
    const row = ROWS[key]!;
    rows.push({ name: row.name, value: (row.value ?? AS_IS)(p[key]) });
  }
  return rows;
}
