/* A preset: the settings that set up one kind of practice on one page, as a
 * share link carries it and a saved preset keeps it.
 *
 * A link is the app's address with the preset in its hash, `#preset=<data>`.
 * The data is base64url of JSON: `v`, the encoding's version, `p`, the page,
 * and each setting set away from its default under a short wire name. Absent
 * is default, as in `cwt:prefs`.
 *
 * Pure: nothing here reads or writes storage. See docs/share-links.md.
 */

import { checkPref, type Prefs } from "./storage";
import { NOISE_OFF_DB } from "@/audio/qsb";
import { QRM_OFF_DB } from "@/copy/band";
import { TIMES_MAX, TIMES_MIN } from "@/timing";
import type { KeyKind } from "@/timing/fist";

/** The encoding's version. Raise it only when a wire name's value changes
 *  meaning, and map the old meaning in `decodePreset`. */
export const PRESET_VERSION = 1;

/** The pages a preset opens. Live has no practice settings to share. */
export type PresetPage = "practice" | "copy" | "qso";

export interface Preset {
  page: PresetPage;
  /** The page's settings, and the band for Copy and QSO. Only fields set
   *  away from default. */
  prefs: Partial<Prefs>;
}

/** Each preference's name in a link, or null for one that never goes in a
 *  link. Every field is here, so a new one does not compile until someone
 *  decides. A wire name stays when its field is renamed, so old links still
 *  work. */
const WIRE: Readonly<Record<keyof Prefs, string | null>> = {
  page: "p",
  // About this computer, what you were doing, or the screen.
  deviceId: null,
  profileId: null,
  currentId: null,
  session: null,
  practicing: null,
  landingSeen: null,
  settingsOpen: null,
  settingsTab: null,
  keyerWpm: null,
  gainDb: null,
  ppu: null,
  showDownloads: null,
  showChartControls: null,
  runSort: null,
  openDrillGroups: null,
  copyShowDownload: null,
  qsoShowDownload: null,
  qsoSideGuide: null,
  vail: null,
  // About you.
  user: null,
  friends: null,
  customDrills: null,
  presets: null,
  // Needs a download and the terms accepted, or holds your own call.
  qsoRagChew: null,
  qsoRagChewModel: null,
  qsoRagChewHints: null,
  qsoScript: null,
  qsoScriptPicks: null,
  qsoScriptYou: null,
  // Send.
  charWpm: "w",
  farnsworthWpm: "fw",
  expected: "m",
  times: "x",
  tolerance: "tol",
  view: "vw",
  collapseRests: "cr",
  paceCursor: "pc",
  paceLeadSec: "pl",
  breakSec: "bs",
  paceAbsolute: "pa",
  charMarkers: "cm",
  runScores: "rs",
  advancedGrading: "ag",
  ignoreConstruction: "ic",
  showHints: "sh",
  showRuns: "sr",
  captionAll: "ca",
  letterSize: "ls",
  zenMode: "zm",
  plainFollow: "pf",
  plainGrading: "pg",
  zenProgress: "zp",
  zenGrading: "zg",
  // Copy.
  copyInput: "ci",
  copyLines: "cl",
  copyLock: "clk",
  copyLockedShows: "cls",
  copyHideCalls: "chc",
  copyFollow: "cf",
  copyGradeTyping: "cg",
  copySeekSlot: "css",
  copyAllowEdits: "ce",
  copyShowSpeed: "csp",
  copyRecordingAtMine: "cam",
  copyEarlier: "cer",
  copyKind: "ck",
  copyRunQsos: "cn",
  copyChatLength: "cln",
  copyGap: "cgp",
  copyWait: "cw",
  copyStopAfter: "csa",
  copySpeed: "cs",
  copyCharWpm: "cwp",
  copyFarnsworthWpm: "cfw",
  copyText: "ct",
  copyPicks: "cpk",
  // QSO.
  qsoCopy: "qc",
  qsoLength: "ql",
  qsoTheirText: "qt",
  qsoCopyInput: "qi",
  qsoGuide: "qk",
  qsoBlurCall: "qb",
  qsoReplay: "qr",
  qsoYourText: "qy",
  qsoHints: "qh",
  qsoNextCall: "qn",
  qsoGradeTyping: "qg",
  qsoAllowEdits: "qe",
  qsoBandNoise: "qbn",
  qsoBreakInMs: "qbi",
  qsoPlayback: "qp",
  qsoScriptReport: "qsr",
  qsoLockCopy: "qlc",
  qsoLockedShows: "qls",
  qsoShowSpeed: "qss",
  qsoShowTheirSpeed: "qts",
  // The sound and the band, on Copy and QSO.
  qsbDb: "qsb",
  noiseDb: "nz",
  qrn: "qrn",
  qrmDb: "qrm",
  bandOn: "bo",
  agc: "agc",
  stationPitch: "sp",
  keyStyle: "ks",
  styleKeys: "sk",
};

const keys = Object.keys(WIRE) as (keyof Prefs)[];

/** Every preference a link can carry. */
export const SHARED_PREFS: (keyof Prefs)[] = keys.filter((k) => WIRE[k] !== null);

/** The preference for each wire name. */
const FROM_WIRE = new Map(SHARED_PREFS.map((k) => [WIRE[k]!, k]));

const BAND: (keyof Prefs)[] = ["qsbDb", "noiseDb", "qrn", "qrmDb", "bandOn", "agc", "stationPitch", "keyStyle", "styleKeys"];
const SEND: (keyof Prefs)[] = [
  "charWpm", "farnsworthWpm", "expected", "times", "tolerance", "view", "collapseRests", "paceCursor", "paceLeadSec", "breakSec",
  "paceAbsolute", "charMarkers", "runScores", "advancedGrading", "ignoreConstruction", "showHints", "showRuns", "captionAll",
  "letterSize", "zenMode", "plainFollow", "plainGrading", "zenProgress", "zenGrading",
];
/** The Copy page's script. In a preset only when the page showed a script. */
const COPY_TEXT: (keyof Prefs)[] = ["copyText", "copyPicks"];
const COPY: (keyof Prefs)[] = [
  ...SHARED_PREFS.filter((k) => k.startsWith("copy") && !COPY_TEXT.includes(k)),
  ...BAND,
];
const QSO: (keyof Prefs)[] = [...SHARED_PREFS.filter((k) => k.startsWith("qso")), "charWpm", "farnsworthWpm", ...BAND];

/** The fields each page's preset is about, script aside. */
export const PAGE_FIELDS: Readonly<Record<PresetPage, readonly (keyof Prefs)[]>> = { practice: SEND, copy: COPY, qso: QSO };

/** The fields `preset` writes when it is used: its page's, and the Copy
 *  page's script when it carries one. Those it does not set go back to
 *  their default. */
export function fieldsOf(preset: Preset): (keyof Prefs)[] {
  const text = preset.page === "copy" && preset.prefs.copyText !== undefined;
  return [...PAGE_FIELDS[preset.page], ...(text ? COPY_TEXT : [])];
}

/** The preset in `prefs` for `page`. `text`: the Copy page shows a script,
 *  so the preset carries it. */
export function presetOf(prefs: Prefs, page: PresetPage, { text = false } = {}): Preset {
  const fields = [...PAGE_FIELDS[page], ...(page === "copy" && text ? COPY_TEXT : [])];
  const out: Record<string, unknown> = {};
  for (const k of fields) if (prefs[k] !== undefined) out[k] = prefs[k];
  return { page, prefs: out as Partial<Prefs> };
}

/** `prefs` with `preset` used: its fields written, the ones it leaves out
 *  back to default, and its page open. */
export function applyPreset(prefs: Prefs, preset: Preset): Prefs {
  const out: Prefs = { ...prefs };
  for (const k of fieldsOf(preset)) delete out[k];
  return { ...out, ...preset.prefs, page: preset.page };
}

/** Whether `prefs` already has `preset`: the same page and the same fields. */
export function hasPreset(prefs: Prefs, preset: Preset): boolean {
  if ((prefs.page ?? "practice") !== preset.page) return false;
  return fieldsOf(preset).every((k) => JSON.stringify(prefs[k]) === JSON.stringify(preset.prefs[k]));
}

/* ---- the encoding ------------------------------------------------------ */

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(data: string): string {
  const bin = atob(data.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/** `preset` as a link's hash holds it, after `#preset=`. */
export function encodePreset(preset: Preset): string {
  const out: Record<string, unknown> = { v: PRESET_VERSION, p: preset.page };
  for (const k of fieldsOf(preset)) {
    const v = preset.prefs[k];
    if (v !== undefined) out[WIRE[k]!] = v;
  }
  return toBase64Url(JSON.stringify(out));
}

/** The longest message or script a link carries, in characters. */
export const TEXT_MAX = 4000;

const SPEEDS: (keyof Prefs)[] = ["charWpm", "farnsworthWpm", "copyCharWpm", "copyFarnsworthWpm"];

/** A value a link may carry for `key`, beyond its type. */
function inRange(key: keyof Prefs, v: unknown): boolean {
  if (SPEEDS.includes(key)) return typeof v === "number" && v >= 5 && v <= 60;
  if (key === "copyRunQsos") return Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 10;
  if (key === "times") return Number.isInteger(v) && (v as number) >= TIMES_MIN && (v as number) <= TIMES_MAX;
  if (key === "expected" || key === "copyText") return (v as string).length <= TEXT_MAX;
  return true;
}

export interface Decoded {
  preset: Preset;
  /** How many settings in the link were not understood or not good, and
   *  were left out. */
  skipped: number;
  /** The link is from a newer app. */
  newer: boolean;
}

/** The preset in `data`, the text after `#preset=`. Null when it is not a
 *  preset at all. Field by field, as `loadPrefs` reads: an unknown name or a
 *  bad value is left out, and that setting takes its default. */
export function decodePreset(data: string): Decoded | null {
  let raw: unknown;
  try {
    raw = JSON.parse(fromBase64Url(data));
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.v !== "number" || !Number.isInteger(r.v) || r.v < 1) return null;
  if (r.p !== "practice" && r.p !== "copy" && r.p !== "qso") return null;
  const page: PresetPage = r.p;
  const allowed = new Set<keyof Prefs>([...PAGE_FIELDS[page], ...(page === "copy" ? COPY_TEXT : [])]);
  const prefs: Record<string, unknown> = {};
  let skipped = 0;
  for (const [name, value] of Object.entries(r)) {
    if (name === "v" || name === "p") continue;
    const key = FROM_WIRE.get(name);
    if (!key || !allowed.has(key) || !checkPref(key, value) || !inRange(key, value)) skipped++;
    else prefs[key] = value;
  }
  // Overall speed no faster than character speed: a bad pair drops the overall.
  for (const [c, f] of [["charWpm", "farnsworthWpm"], ["copyCharWpm", "copyFarnsworthWpm"]] as const) {
    if (prefs[f] !== undefined && (prefs[f] as number) > ((prefs[c] as number | undefined) ?? 60)) {
      delete prefs[f];
      skipped++;
    }
  }
  return { preset: { page, prefs: prefs as Partial<Prefs> }, skipped, newer: r.v > PRESET_VERSION };
}

/** What follows `#preset=` in `hash`, or null when it holds no preset. */
export function presetInHash(hash: string): string | null {
  const m = /^#preset=([A-Za-z0-9_-]+)$/.exec(hash);
  return m ? m[1]! : null;
}

/** The share link for `preset`, at the app's address `base` (no hash). */
export function linkFor(preset: Preset, base: string): string {
  return `${base}#preset=${encodePreset(preset)}`;
}

/** Chat apps, SMS and email can cut a link longer than this. */
export const LINK_WARN = 2000;

/* ---- in plain words ---------------------------------------------------- */

const PAGE_NAMES: Record<PresetPage, string> = { practice: "Send", copy: "Copy", qso: "QSO" };
const KIND_NAMES: Record<string, string> = { cq: "CQ", pota: "POTA", sst: "SST", mst: "MST", cwt: "CWT" };
const KEY_NAMES: Record<KeyKind, string> = { keyer: "a keyer", bug: "a bug", straight: "a straight key" };

function speedText(charWpm: number, farnsworthWpm: number): string {
  return charWpm === farnsworthWpm ? `${charWpm} wpm` : `${charWpm}/${farnsworthWpm} wpm`;
}

/** What `preset` sets, as short sentences for the sheets. The rest is
 *  counted, not listed. */
export function describePreset(preset: Preset): string[] {
  const p = preset.prefs;
  const lines = [`Opens the ${PAGE_NAMES[preset.page]} page.`];
  const told = new Set<keyof Prefs>();
  const tell = (line: string, ...fields: (keyof Prefs)[]) => {
    lines.push(line);
    for (const f of fields) told.add(f);
  };
  if (preset.page === "practice") {
    if (p.expected) {
      const text = p.expected.replace(/\s+/g, " ").trim();
      tell(`The message to send is "${text.length > 40 ? `${text.slice(0, 40)}…` : text}".`, "expected");
    }
    if (p.charWpm) tell(`Your speed is ${speedText(p.charWpm, p.farnsworthWpm ?? p.charWpm)}.`, "charWpm", "farnsworthWpm");
    if (p.times && p.times > 1) tell(`The message is sent ${p.times} times in a row.`, "times");
  }
  if (preset.page === "copy") {
    if (p.copyText !== undefined) {
      const n = p.copyText.split("\n").filter((l) => l.trim()).length;
      tell(`The Copy page gets a script of ${n} ${n === 1 ? "line" : "lines"}, ready to play.`, "copyText", "copyPicks");
    }
    const kind = KIND_NAMES[p.copyKind ?? "cq"]!;
    const runs = p.copyRunQsos ?? 3;
    // With a script, Generate QSO is for later: said only when the preset sets it.
    if (p.copyText === undefined || p.copyKind !== undefined) {
      tell(
        (p.copyKind ?? "cq") === "cq"
          ? `Generate QSO makes a ${kind} QSO.`
          : `Generate QSO makes a ${kind} run of ${runs} ${runs === 1 ? "QSO" : "QSOs"}.`,
        "copyKind",
        "copyRunQsos",
      );
    }
    const c = p.copyCharWpm;
    if ((p.copySpeed === "mine" || p.copyText !== undefined) && c !== undefined) {
      tell(`The stations send at ${speedText(c, p.copyFarnsworthWpm ?? c)}.`, "copySpeed", "copyCharWpm", "copyFarnsworthWpm");
    } else if (p.copyText === undefined && p.copySpeed !== "mine") {
      tell(`The stations send at the usual speeds for a ${kind} QSO.`, "copySpeed");
    }
    const stop = p.copyStopAfter ?? (p.copyWait || p.copyGap === "wait" ? "line" : "nothing");
    if (stop === "nothing") told.add("copyStopAfter").add("copyWait");
    else tell(`The QSO stops after each ${stop} so you can type.`, "copyStopAfter", "copyWait");
  }
  if (preset.page === "qso") {
    tell(`Your preferred mode is ${KIND_NAMES[p.qsoGuide ?? "cq"]}.`, "qsoGuide");
    if (p.qsoNextCall === "immediate") told.add("qsoNextCall");
    if (p.qsoNextCall === "varied") tell("In a run, the next station calls at once or after a longer wait.", "qsoNextCall");
    if (p.qsoNextCall === "uncertain") {
      const line = "In a run, the next station calls at once or after a longer wait. Now and then nobody calls until you call CQ again.";
      tell(line, "qsoNextCall");
    }
    if (p.charWpm) tell(`Your speed is ${speedText(p.charWpm, p.farnsworthWpm ?? p.charWpm)}.`, "charWpm", "farnsworthWpm");
  }
  if (preset.page !== "practice") {
    const added = [
      (p.noiseDb ?? NOISE_OFF_DB) > NOISE_OFF_DB && "noise",
      (p.qsbDb ?? 0) > 0 && "QSB",
      (p.qrn ?? 0) > 0 && "QRN",
      (p.qrmDb ?? QRM_OFF_DB) > QRM_OFF_DB && "QRM",
    ].filter((a): a is string => !!a);
    tell(
      p.bandOn === false || added.length === 0
        ? "The band is clean."
        : `The band has ${added.length === 1 ? added[0] : `${added.slice(0, -1).join(", ")} and ${added.at(-1)}`}.`,
      "bandOn",
      "noiseDb",
      "qsbDb",
      "qrn",
      "qrmDb",
    );
    if (p.keyStyle === "keyer") told.add("keyStyle");
    if (p.keyStyle === "mixed") tell("Most stations send with a keyer. Now and then one sends with a bug or a straight key.", "keyStyle");
    if (p.keyStyle === "only") {
      const ks = (p.styleKeys ?? ["keyer"]).map((k) => KEY_NAMES[k]);
      const named = ks.length === 1 ? ks[0] : `${ks.slice(0, -1).join(", ")} or ${ks.at(-1)}`;
      tell(`The stations send on ${named} only.`, "keyStyle", "styleKeys");
    }
  }
  const more = (Object.keys(p) as (keyof Prefs)[]).filter((k) => !told.has(k)).length;
  if (more > 0) lines.push(`It also sets ${more} other ${more === 1 ? "setting" : "settings"} for the ${PAGE_NAMES[preset.page]} page.`);
  return lines;
}

/* ---- the app's presets -------------------------------------------------- */

export interface AppPreset extends Preset {
  id: string;
  name: string;
}

/** Presets that ship with the app, for a newcomer to explore. */
export const APP_PRESETS: readonly AppPreset[] = [
  {
    id: "cwt-25",
    name: "CWT at 25",
    page: "copy",
    prefs: { copyKind: "cwt", copyRunQsos: 5, copySpeed: "mine", copyCharWpm: 25, copyFarnsworthWpm: 25, noiseDb: -20 },
  },
  {
    id: "slow-pota",
    name: "Slow POTA copy",
    page: "copy",
    prefs: { copyKind: "pota", copyRunQsos: 3, copySpeed: "mine", copyCharWpm: 15, copyFarnsworthWpm: 10, copyStopAfter: "line" },
  },
  {
    id: "straight-cq",
    name: "CQ on a straight key",
    page: "copy",
    prefs: {
      copyKind: "cq",
      copySpeed: "mine",
      copyCharWpm: 18,
      copyFarnsworthWpm: 18,
      keyStyle: "only",
      styleKeys: ["straight"],
    },
  },
  {
    id: "work-cwt",
    name: "Work a CWT",
    page: "qso",
    prefs: { qsoGuide: "cwt", charWpm: 25, farnsworthWpm: 25, qsoNextCall: "varied", noiseDb: -20 },
  },
];
