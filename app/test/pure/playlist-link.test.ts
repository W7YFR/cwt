/* A playlist link: what it carries, and what it leaves out of a bad one. */

import { describe, expect, it } from "vitest";
import { DRILLS } from "@/drills";
import { LINK_WARN, TEXT_MAX, TITLE_MAX, decodeShared, toBase64Url } from "@/io/share";
import { BUILT_IN } from "@/playlist/builtin";
import {
  DRILLS_MAX, LINK_ID, builtInOf, decodePlaylist, encodePlaylist, playlistInQuery, playlistLinkFor, samePlaylist,
} from "@/playlist/link";
import { isPlaylist, type Playlist } from "@/playlist/playlist";
import IDS from "../data/drill-ids.json";

const BASE = "https://example.com/cwt/";
const wire = (o: unknown) => toBase64Url(JSON.stringify(o));
const read = (o: Record<string, unknown>) => decodePlaylist(wire({ v: 1, d: [{ t: "PARIS" }], ...o }));

const MINE: Playlist = {
  id: LINK_ID,
  name: "CWops - Intermediate",
  subtitle: "Day 2 - Sending",
  goal: { accurate: 95, consistent: 80, runs: 2 },
  skip: false,
  charWpm: 20,
  farnsworthWpm: 13,
  drills: [
    { id: "daily-sending/warm-up/1" },
    { text: "CQ CQ DE {callsign} <AR>", times: 3 },
    { text: "TEST", goal: null },
    { text: "TEST", goal: { consistent: 70 }, charWpm: 25, farnsworthWpm: 18 },
  ],
};

describe("a playlist link", () => {
  it("comes back as it went, in a URL-safe query", () => {
    const url = new URL(playlistLinkFor(MINE, BASE));
    const data = playlistInQuery(url.search);
    expect(data).toMatch(/^[A-Za-z0-9_-]+$/);
    const back = decodePlaylist(data!)!;
    expect(back).toEqual({ list: MINE, skipped: 0, partly: false, newer: false });
    expect(isPlaylist(back.list)).toBe(true);
  });

  it("is the app's own playlist when it has the same drills and goal", () => {
    for (const list of BUILT_IN) {
      expect(playlistLinkFor(list, BASE).length, list.name).toBeLessThan(LINK_WARN);
      expect(decodePlaylist(encodePlaylist(list))!.list).toBe(list);
      // Under its own name, whatever the link calls it.
      expect(decodePlaylist(encodePlaylist({ ...list, name: "Other", subtitle: "Day 9" }))!.list).toBe(list);
      expect(builtInOf({ ...list, goal: { accurate: 90 } })).toBeNull();
      expect(builtInOf({ ...list, skip: false })).toBeNull();
    }
  });

  it("is another playlist under another name", () => {
    expect(samePlaylist(MINE, { ...MINE, id: "other" })).toBe(true);
    expect(samePlaylist(MINE, { ...MINE, subtitle: "Day 3" })).toBe(false);
    expect(samePlaylist(MINE, { ...MINE, drills: MINE.drills.slice(1) })).toBe(false);
  });

  it("is not a settings link, and a settings link is not a playlist", () => {
    expect(decodeShared(encodePlaylist(MINE))).toBeNull();
    expect(decodePlaylist(wire({ v: 1, p: "practice", w: 20 }))).toBeNull();
    for (const bad of ["", "!!", "abc", wire([]), wire({ v: 0, d: [{ t: "E" }] }), wire({ d: [{ t: "E" }] }), wire({ v: 1, d: [] })]) {
      expect(decodePlaylist(bad), bad).toBeNull();
    }
    expect(playlistInQuery("?playlist=a%20b")).toBeNull();
    expect(playlistInQuery("?settings=abc")).toBeNull();
  });

  it("leaves out a drill it cannot send, and counts it", () => {
    const d = [{ i: "daily-sending/warm-up/99" }, { t: "paris" }, { t: "{shoe}" }, { t: "É§" }, { t: " " }, { t: 5 }, 7, {}];
    const back = read({ d })!;
    expect(back.list.drills).toEqual([{ text: "PARIS" }]);
    expect(back.skipped).toBe(7);
    expect(read({ d: [{ i: "nope" }] })).toBeNull();
  });

  it("holds to its limits", () => {
    const many = read({ d: Array.from({ length: DRILLS_MAX + 3 }, () => ({ t: "E" })) })!;
    expect(many.list.drills).toHaveLength(DRILLS_MAX);
    expect(many.skipped).toBe(3);
    const long = read({ d: [{ t: "E".repeat(TEXT_MAX - 1) }, { t: "TEST" }, { t: "E" }] })!;
    expect(long.list.drills).toHaveLength(2);
    expect(long.skipped).toBe(1);
    expect(read({ n: "N".repeat(200), s: "S".repeat(200) })!.list).toMatchObject({
      name: "N".repeat(TITLE_MAX),
      subtitle: "S".repeat(TITLE_MAX),
    });
  });

  it("drops a bad goal, speed or times, and says so", () => {
    for (const bad of [{ g: { a: 0 } }, { g: { a: 101 } }, { g: {} }, { g: 90 }, { w: 90 }, { w: 2 }, { fw: 10 }, { w: "20" }]) {
      const back = read(bad)!;
      expect(back.partly, JSON.stringify(bad)).toBe(true);
      expect(back.list.goal).toBeNull();
      expect(back.list).not.toHaveProperty("charWpm");
      expect(back.list).not.toHaveProperty("farnsworthWpm");
    }
    // No faster overall than the characters.
    expect(read({ w: 20, fw: 25 })).toMatchObject({ partly: true, list: { charWpm: 20 } });
    expect(read({ d: [{ t: "E", x: 2.5 }] })).toMatchObject({ partly: true, list: { drills: [{ text: "E" }] } });
    expect(read({ g: { a: 90, r: 0 } })).toMatchObject({ partly: true, list: { goal: { accurate: 90 } } });
    expect(read({})).toMatchObject({ partly: false, list: { goal: null, skip: true } });
  });

  it("reads what it knows of a newer link, and says it is newer", () => {
    expect(read({ v: 9, zz: 1 })).toMatchObject({ newer: true, list: { drills: [{ text: "PARIS" }] } });
  });
});

/* Links out in the world name catalog drills by id. A new drill goes at the end
   of its section, and into the file. None changes, moves or goes. */
describe("the catalog's ids", () => {
  it("keep their text", () => {
    expect(Object.fromEntries(DRILLS.map((d) => [d.id, d.text]))).toEqual(IDS);
  });
});
