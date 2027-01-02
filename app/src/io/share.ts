/* Shared settings: the settings that set up one kind of practice on one page,
 * as a share link carries them.
 *
 * A link is the app's address with the settings in its query,
 * `?settings=<data>`. The data is base64url of JSON: `v`, the encoding's
 * version, `p`, the page, and each setting set away from its default under a
 * short wire name. Absent is default, as in `cwt:prefs`. `n` and `s` are the
 * link's title and subtitle, as in a playlist link.
 *
 * Pure: nothing here reads or writes storage. See docs/share-links.md.
 */

import { COLOR_TOKENS, checkPref, type ColorToken, type Prefs } from "./storage";
import { TIMES_MAX, TIMES_MIN } from "@/timing";
import { WAIT_MAX_SEC, WAIT_MIN_SEC } from "@/qso/caller";
import { DEFAULT_SETTINGS as ECHO_DEFAULTS, settingsOf as echoSettingsOf, type EchoSettings } from "@/echo/echo";

/** The encoding's version. Raise it only when a wire name's value changes
 *  meaning, and map the old meaning in `decodeShared`. */
export const SHARE_VERSION = 1;

/** What a link is for, as the person who made it calls it: a class, and the
 *  day's exercise under it. */
export interface LinkTitle {
  title?: string;
  subtitle?: string;
}

/** The longest title, subtitle or name a link carries, in characters. */
export const TITLE_MAX = 60;

const cleanTitle = (v: unknown): string => (typeof v === "string" ? v.trim().slice(0, TITLE_MAX).trim() : "");

/** A title as every link holds it: `n`, and `s` under it. No field of `WIRE`
 *  takes these names. */
export function titleWire({ title, subtitle }: LinkTitle): { n?: string; s?: string } {
  const n = cleanTitle(title);
  const s = cleanTitle(subtitle);
  return { ...(n ? { n } : {}), ...(s ? { s } : {}) };
}

/** The title in a link's JSON. */
export function titleIn(r: { n?: unknown; s?: unknown }): LinkTitle {
  const title = cleanTitle(r.n);
  const subtitle = cleanTitle(r.s);
  return { ...(title ? { title } : {}), ...(subtitle ? { subtitle } : {}) };
}

/** The pages a link opens. Live has no practice settings to share. */
export type SharePage = "practice" | "copy" | "qso" | "echo";

export interface Shared extends LinkTitle {
  page: SharePage;
  /** The page's settings, and the band for Copy, QSO and Echo. Only fields
   *  set away from default. */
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
  // How you use the keyboard: yours, not the page's.
  oneKeys: null,
  theme: null,
  contrast: null,
  customColors: null,
  colors: null,
  palettes: null,
  settingsOpen: null,
  settingsTab: null,
  keyerWpm: null,
  gainDb: null,
  ppu: null,
  showDownloads: null,
  showChartControls: null,
  runSort: null,
  openDrillGroups: null,
  // The playlist under way is yours, and so is how it goes on.
  playlistRun: null,
  playlistAtGoal: null,
  playlistSlim: null,
  playlistZenMin: null,
  copyShowDownload: null,
  qsoShowDownload: null,
  qsoSideGuide: null,
  vail: null,
  morserino: null,
  // About you.
  user: null,
  friends: null,
  customDrills: null,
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
  qsoNextCallSec: "qns",
  qsoNextCallRange: "qnr",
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
  // Echo: its choices in one field. `ECHO_YOURS` stay out.
  echo: "e",
  // The sound and the band, on Copy, QSO and Echo.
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

const SPEED: (keyof Prefs)[] = ["charWpm", "farnsworthWpm"];
const BAND: (keyof Prefs)[] = ["qsbDb", "noiseDb", "qrn", "qrmDb", "bandOn", "agc", "stationPitch", "keyStyle", "styleKeys"];
const SEND: (keyof Prefs)[] = [
  ...SPEED, "expected", "times", "tolerance", "view", "collapseRests", "paceCursor", "paceLeadSec", "breakSec",
  "paceAbsolute", "charMarkers", "runScores", "advancedGrading", "ignoreConstruction", "showHints", "showRuns", "captionAll",
  "letterSize", "zenMode", "plainFollow", "plainGrading", "zenProgress", "zenGrading",
];
/** The Copy page's script. In a link only when the page showed a script. */
const COPY_TEXT: (keyof Prefs)[] = ["copyText", "copyPicks"];
const COPY: (keyof Prefs)[] = [
  ...SHARED_PREFS.filter((k) => k.startsWith("copy") && !COPY_TEXT.includes(k)),
  ...BAND,
];
const QSO: (keyof Prefs)[] = [...SHARED_PREFS.filter((k) => k.startsWith("qso")), ...SPEED, ...BAND];
const ECHO: (keyof Prefs)[] = ["echo", ...SPEED, ...BAND];

/** The fields each page's link is about, script aside. */
export const PAGE_FIELDS: Readonly<Record<SharePage, readonly (keyof Prefs)[]>> = { practice: SEND, copy: COPY, qso: QSO, echo: ECHO };

/* ---- Echo's choices ------------------------------------------------------ */

/** Echo's choices that are yours, not the practice's: the list My list sends
 *  is one of your own, and Sync Vail speed is about your adapter. They never
 *  go in a link, and a link never changes them. */
const ECHO_YOURS: readonly (keyof EchoSettings)[] = ["listId", "adapterFollows"];

/** Echo's choices in `raw` that a link carries: each one set away from its
 *  default, as Echo reads it, but yours. My list stays out with the list it
 *  sends. Undefined when none is. */
export function echoShared(raw: unknown): Partial<EchoSettings> | undefined {
  const all = echoSettingsOf(raw);
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(ECHO_DEFAULTS) as (keyof EchoSettings)[]) {
    if (ECHO_YOURS.includes(k) || (k === "practice" && all.practice === "list")) continue;
    if (JSON.stringify(all[k]) !== JSON.stringify(ECHO_DEFAULTS[k])) out[k] = all[k];
  }
  return Object.keys(out).length ? (out as Partial<EchoSettings>) : undefined;
}

/** Echo's choices in a link, one by one: each that Echo reads as it is
 *  written, but yours and My list. `skipped` counts the rest. */
function echoFrom(raw: unknown): { echo: Partial<EchoSettings>; skipped: number } {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return { echo: {}, skipped: 1 };
  const echo: Record<string, unknown> = {};
  let skipped = 0;
  for (const [k, v] of Object.entries(raw)) {
    const key = k as keyof EchoSettings;
    const known = key in ECHO_DEFAULTS && !ECHO_YOURS.includes(key) && !(key === "practice" && v === "list");
    if (known && JSON.stringify(echoSettingsOf({ [key]: v })[key]) === JSON.stringify(v)) echo[key] = v;
    else skipped++;
  }
  return { echo: echo as Partial<EchoSettings>, skipped };
}

/* ---- using shared settings ----------------------------------------------- */

/** The fields `shared` writes when it is used: its page's, and the Copy
 *  page's script when it carries one. Those it does not set go back to
 *  their default. */
export function fieldsOf(shared: Shared): (keyof Prefs)[] {
  const text = shared.page === "copy" && shared.prefs.copyText !== undefined;
  return [...PAGE_FIELDS[shared.page], ...(text ? COPY_TEXT : [])];
}

/** The settings in `prefs` for `page`. `text`: the Copy page shows a script,
 *  so the link carries it. */
export function sharedOf(prefs: Prefs, page: SharePage, { text = false } = {}): Shared {
  const fields = [...PAGE_FIELDS[page], ...(page === "copy" && text ? COPY_TEXT : [])];
  const out: Record<string, unknown> = {};
  for (const k of fields) {
    const v = k === "echo" ? echoShared(prefs.echo) : prefs[k];
    if (v !== undefined) out[k] = v;
  }
  return { page, prefs: out as Partial<Prefs> };
}

/** `prefs` with `shared` used: its fields written, the ones it leaves out
 *  back to default, and its page open. Echo's choices that are yours stay. */
export function applyShared(prefs: Prefs, shared: Shared): Prefs {
  const out: Prefs = { ...prefs };
  for (const k of fieldsOf(shared)) delete out[k];
  const next: Prefs = { ...out, ...shared.prefs, page: shared.page };
  if (shared.page === "echo") {
    const mine = echoSettingsOf(prefs.echo);
    const yours = Object.fromEntries(ECHO_YOURS.map((k) => [k, mine[k]]));
    next.echo = { ...yours, ...shared.prefs.echo };
  }
  return next;
}

/** Whether `prefs` already has `shared`: the same page and the same fields. */
export function hasShared(prefs: Prefs, shared: Shared): boolean {
  if ((prefs.page ?? "practice") !== shared.page) return false;
  const mine = sharedOf(prefs, shared.page, { text: shared.prefs.copyText !== undefined });
  return fieldsOf(shared).every((k) => JSON.stringify(mine.prefs[k]) === JSON.stringify(shared.prefs[k]));
}

/* ---- the encoding ------------------------------------------------------ */

export function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64Url(data: string): string {
  const bin = atob(data.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/** `shared` as a link's query holds it, after `?settings=`. */
export function encodeShared(shared: Shared): string {
  const out: Record<string, unknown> = { v: SHARE_VERSION, p: shared.page, ...titleWire(shared) };
  for (const k of fieldsOf(shared)) {
    const v = shared.prefs[k];
    if (v !== undefined) out[WIRE[k]!] = v;
  }
  return toBase64Url(JSON.stringify(out));
}

/** The longest message or script a link carries, in characters. */
export const TEXT_MAX = 4000;

const SPEEDS: (keyof Prefs)[] = ["charWpm", "farnsworthWpm", "copyCharWpm", "copyFarnsworthWpm"];

const isWait = (v: unknown) => typeof v === "number" && v >= WAIT_MIN_SEC && v <= WAIT_MAX_SEC;

/** A value a link may carry for `key`, beyond its type. */
function inRange(key: keyof Prefs, v: unknown): boolean {
  if (SPEEDS.includes(key)) return typeof v === "number" && v >= 5 && v <= 60;
  if (key === "copyRunQsos") return Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 10;
  if (key === "times") return Number.isInteger(v) && (v as number) >= TIMES_MIN && (v as number) <= TIMES_MAX;
  if (key === "expected" || key === "copyText") return (v as string).length <= TEXT_MAX;
  if (key === "qsoNextCallSec") return isWait(v);
  if (key === "qsoNextCallRange") {
    const r = v as { lowSec: number; highSec: number };
    return isWait(r.lowSec) && isWait(r.highSec);
  }
  return true;
}

export interface Decoded {
  shared: Shared;
  /** How many settings in the link were not understood or not good, and
   *  were left out. */
  skipped: number;
  /** The link is from a newer app. */
  newer: boolean;
}

const PAGES: readonly SharePage[] = ["practice", "copy", "qso", "echo"];

/** The settings in `data`, the text after `?settings=`. Null when it is not
 *  shared settings at all. Field by field, as `loadPrefs` reads: an unknown
 *  name or a bad value is left out, and that setting takes its default. */
export function decodeShared(data: string): Decoded | null {
  let raw: unknown;
  try {
    raw = JSON.parse(fromBase64Url(data));
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.v !== "number" || !Number.isInteger(r.v) || r.v < 1) return null;
  if (!PAGES.includes(r.p as SharePage)) return null;
  const page = r.p as SharePage;
  const allowed = new Set<keyof Prefs>([...PAGE_FIELDS[page], ...(page === "copy" ? COPY_TEXT : [])]);
  const prefs: Record<string, unknown> = {};
  let skipped = 0;
  for (const [name, value] of Object.entries(r)) {
    if (["v", "p", "n", "s"].includes(name)) continue;
    const key = FROM_WIRE.get(name);
    if (key === "echo" && allowed.has(key)) {
      const e = echoFrom(value);
      skipped += e.skipped;
      if (Object.keys(e.echo).length) prefs.echo = e.echo;
    } else if (!key || !allowed.has(key) || !checkPref(key, value) || !inRange(key, value)) skipped++;
    else prefs[key] = value;
  }
  // Overall speed no faster than character speed: a bad pair drops the overall.
  for (const [c, f] of [["charWpm", "farnsworthWpm"], ["copyCharWpm", "copyFarnsworthWpm"]] as const) {
    if (prefs[f] !== undefined && (prefs[f] as number) > ((prefs[c] as number | undefined) ?? 60)) {
      delete prefs[f];
      skipped++;
    }
  }
  return { shared: { page, ...titleIn(r), prefs: prefs as Partial<Prefs> }, skipped, newer: r.v > SHARE_VERSION };
}

/** What a link carries under `name`, from the address's query string, or null. */
export function dataInQuery(search: string, name: string): string | null {
  const data = new URLSearchParams(search).get(name);
  return data && /^[A-Za-z0-9_-]+$/.test(data) ? data : null;
}

/** A share link's data, from the address's query string, or null. */
export const sharedInQuery = (search: string): string | null => dataInQuery(search, "settings");

/** The link to `shared` from the app at `base`. */
export function linkFor(shared: Shared, base: string): string {
  return `${base}?settings=${encodeShared(shared)}`;
}

/** Chat apps, SMS and email can cut a link longer than this. */
export const LINK_WARN = 2000;

/* ---- colors ------------------------------------------------------------ */

/* A colors link carries a set of custom colors, and nothing else: they are
   the same on every page. `?colors=<data>`, the data base64url of JSON: `v`,
   `n` the set's name if it has one, and `c` each token picked to its color
   with no #. A token not in `c` takes the theme's color. */

/** A set of custom colors, as a link carries it. */
export interface SharedColors {
  name?: string;
  colors: Partial<Record<ColorToken, string>>;
}

export interface DecodedColors {
  shared: SharedColors;
  /** How many colors in the link were not understood, and were left out. */
  skipped: number;
  /** The link is from a newer app. */
  newer: boolean;
}

/** `shared` as a link's query holds it, after `?colors=`. */
export function encodeColors(shared: SharedColors): string {
  const c: Record<string, string> = {};
  for (const t of COLOR_TOKENS) {
    const v = shared.colors[t];
    if (v) c[t] = v.slice(1).toLowerCase();
  }
  return toBase64Url(JSON.stringify({ v: SHARE_VERSION, ...titleWire(shared.name ? { title: shared.name } : {}), c }));
}

/** The colors in `data`, the text after `?colors=`. Null when it is not a
 *  colors link, or it has no color that can be read. */
export function decodeColors(data: string): DecodedColors | null {
  let raw: unknown;
  try {
    raw = JSON.parse(fromBase64Url(data));
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.v !== "number" || !Number.isInteger(r.v) || r.v < 1) return null;
  if (typeof r.c !== "object" || r.c === null || Array.isArray(r.c)) return null;
  const colors: Partial<Record<ColorToken, string>> = {};
  let skipped = 0;
  for (const [token, value] of Object.entries(r.c as Record<string, unknown>)) {
    if ((COLOR_TOKENS as readonly string[]).includes(token) && typeof value === "string" && /^[0-9a-f]{6}$/i.test(value)) {
      colors[token as ColorToken] = `#${value.toLowerCase()}`;
    } else skipped++;
  }
  if (Object.keys(colors).length === 0) return null;
  const { title: name } = titleIn({ n: r.n });
  return { shared: { ...(name ? { name } : {}), colors }, skipped, newer: r.v > SHARE_VERSION };
}

/** A colors link's data, from the address's query string, or null. */
export const colorsInQuery = (search: string): string | null => dataInQuery(search, "colors");

/** The link to `shared` from the app at `base`. */
export function colorsLinkFor(shared: SharedColors, base: string): string {
  return `${base}?colors=${encodeColors(shared)}`;
}
