/* A playlist as a link carries it.
 *
 * `?playlist=<data>`, the data base64url of JSON: `v`, the encoding's version,
 * `n` the name, `s` a line under it, `w` and `fw` the speeds, `g` the goal,
 * `k` 0 when no drill can be skipped, and `d` the drills. A drill is `i`, a
 * catalog drill's id, or `t`, its text, with anything it sets of its own.
 * Absent is the playlist's value, or yours.
 *
 * It is not a settings link: it changes none of your settings. A link to a
 * playlist the app has is that playlist, under the app's own name for it.
 *
 * Pure: nothing here writes storage. See docs/playlists.md.
 */

import { DRILLS, drillProblems, normalizeDrill } from "@/drills";
import { SHARE_VERSION, TEXT_MAX, dataInQuery, fromBase64Url, titleIn, titleWire, toBase64Url } from "@/io/share";
import { TIMES_MAX, TIMES_MIN } from "@/timing";
import { BUILT_IN } from "./builtin";
import type { Goal, Playlist, PlaylistDrill } from "./playlist";

/** The most drills a link carries. */
export const DRILLS_MAX = 50;
/** The most runs a goal can ask for. */
const RUNS_MAX = 20;

/** The id of a playlist from a link that is not one of the app's. */
export const LINK_ID = "link";
/** What such a playlist is called when its link gives no name. */
export const UNNAMED = "Shared playlist";

type Bag = Record<string, unknown>;
const isBag = (v: unknown): v is Bag => typeof v === "object" && v !== null && !Array.isArray(v);

/** `bag` without what is undefined. */
const given = (bag: Bag): Bag => Object.fromEntries(Object.entries(bag).filter(([, v]) => v !== undefined));

/* ---- writing ------------------------------------------------------------- */

const goalWire = (g: Goal | null | undefined): unknown =>
  g ? given({ a: g.accurate, c: g.consistent, r: g.runs }) : g;

/** All of a playlist but its name and the line under it. */
function wireOf(list: Playlist): Bag {
  return given({
    w: list.charWpm,
    fw: list.farnsworthWpm,
    g: goalWire(list.goal) ?? undefined,
    k: list.skip ? undefined : 0,
    d: list.drills.map((d) =>
      given({
        i: d.id,
        t: d.id === undefined ? d.text : undefined,
        x: d.times,
        g: goalWire(d.goal),
        w: d.charWpm,
        fw: d.farnsworthWpm,
      }),
    ),
  });
}

/** Both send the same drills with the same goal, at the same speed. */
const sameDrills = (a: Playlist, b: Playlist): boolean => JSON.stringify(wireOf(a)) === JSON.stringify(wireOf(b));

/** The app's own playlist that `list` is, or null. */
export const builtInOf = (list: Playlist): Playlist | null => BUILT_IN.find((b) => sameDrills(b, list)) ?? null;

/** You would go on with `b` by going on with `a`. Two links with the same
 *  drills and two names are two playlists. */
export const samePlaylist = (a: Playlist, b: Playlist): boolean =>
  sameDrills(a, b) && a.name === b.name && a.subtitle === b.subtitle;

/** `list` as a link's query holds it, after `?playlist=`. */
export function encodePlaylist(list: Playlist): string {
  return toBase64Url(
    JSON.stringify({ v: SHARE_VERSION, ...titleWire({ title: list.name, ...(list.subtitle ? { subtitle: list.subtitle } : {}) }), ...wireOf(list) }),
  );
}

/** The link to `list` from the app at `base`. */
export const playlistLinkFor = (list: Playlist, base: string): string => `${base}?playlist=${encodePlaylist(list)}`;

/* ---- reading ------------------------------------------------------------- */

export interface DecodedPlaylist {
  list: Playlist;
  /** How many of its drills were not understood, and were left out. */
  skipped: number;
  /** A goal, a speed or a number of times was not good, and was left out. */
  partly: boolean;
  /** The link is from a newer app. */
  newer: boolean;
}

const within = (v: unknown, low: number, high: number): v is number => typeof v === "number" && v >= low && v <= high;

/** The playlist in `data`, the text after `?playlist=`. Null when it is not a
 *  playlist, or it has no drill that can be read. A bad value is left out. */
export function decodePlaylist(data: string): DecodedPlaylist | null {
  let r: unknown;
  try {
    r = JSON.parse(fromBase64Url(data));
  } catch {
    return null;
  }
  if (!isBag(r) || !Number.isInteger(r.v) || (r.v as number) < 1 || !Array.isArray(r.d)) return null;
  let partly = false;

  /** `v` when it is good. Absent is good, and anything else is noted. */
  const number = (v: unknown, low: number, high: number, whole = false): number | undefined => {
    if (v === undefined) return undefined;
    if (within(v, low, high) && (!whole || Number.isInteger(v))) return v;
    partly = true;
    return undefined;
  };
  /** The character speed, and an overall speed no faster than it. */
  const speeds = (b: Bag): { charWpm?: number; farnsworthWpm?: number } => {
    const charWpm = number(b.w, 5, 60);
    if (charWpm === undefined) {
      if (b.fw !== undefined) partly = true;
      return {};
    }
    const farnsworthWpm = number(b.fw, 5, charWpm);
    return { charWpm, ...(farnsworthWpm === undefined ? {} : { farnsworthWpm }) };
  };
  /** Undefined when it is not a goal at all. */
  const goal = (v: unknown): Goal | undefined => {
    if (v === undefined) return undefined;
    const b = isBag(v) ? v : {};
    const accurate = number(b.a, 1, 100);
    const consistent = number(b.c, 1, 100);
    const runs = number(b.r, 1, RUNS_MAX, true);
    if (accurate === undefined && consistent === undefined) {
      partly = true;
      return undefined;
    }
    return given({ accurate, consistent, runs }) as Goal;
  };

  const drills: PlaylistDrill[] = [];
  let length = 0;
  for (const d of r.d as unknown[]) {
    if (!isBag(d) || drills.length >= DRILLS_MAX) continue;
    let what: PlaylistDrill;
    if (d.i !== undefined) {
      if (!DRILLS.some((c) => c.id === d.i)) continue;
      what = { id: d.i as string };
    } else {
      const text = typeof d.t === "string" && length + d.t.length <= TEXT_MAX ? normalizeDrill(d.t) : "";
      if (!text || drillProblems(text).length) continue;
      length += text.length;
      what = { text };
    }
    const times = number(d.x, TIMES_MIN, TIMES_MAX, true);
    const own = d.g === null ? null : goal(d.g);
    drills.push({ ...what, ...(times === undefined ? {} : { times }), ...(own === undefined ? {} : { goal: own }), ...speeds(d) });
  }
  if (!drills.length) return null;

  const { title, subtitle } = titleIn(r);
  const list: Playlist = {
    id: LINK_ID,
    name: title ?? UNNAMED,
    ...(subtitle ? { subtitle } : {}),
    goal: goal(r.g) ?? null,
    skip: r.k !== 0,
    ...speeds(r),
    drills,
  };
  return {
    list: builtInOf(list) ?? list,
    skipped: r.d.length - drills.length,
    partly,
    newer: (r.v as number) > SHARE_VERSION,
  };
}

/** A playlist link's data, from the address's query string, or null. */
export const playlistInQuery = (search: string): string | null => dataInQuery(search, "playlist");
