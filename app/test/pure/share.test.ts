/* The share link's encoding: what a link carries, and how a link from
 * another version or a bad hand reads. */

import { describe, expect, it } from "vitest";
import type { Prefs } from "@/io/storage";
import {
  APP_PRESETS,
  PAGE_FIELDS,
  PRESET_VERSION,
  SHARED_PREFS,
  applyPreset,
  decodePreset,
  describePreset,
  encodePreset,
  hasPreset,
  linkFor,
  presetInHash,
  presetOf,
} from "@/io/share";

/** A link's data, written by hand. */
function wire(obj: unknown): string {
  return btoa(JSON.stringify(obj)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const mine: Prefs = {
  page: "copy",
  deviceId: "mic-1",
  profileId: "cal-1",
  gainDb: 6,
  user: { name: "ROB", callsign: "W7YFR" },
  friends: [],
  customDrills: [{ id: "d1", text: "CQ" }],
  copyKind: "cwt",
  copyRunQsos: 5,
  copySpeed: "mine",
  copyCharWpm: 28,
  copyFarnsworthWpm: 22,
  copyText: "W1AW DE K7ABC\nK7ABC DE W1AW",
  copyPicks: [null, 1],
  noiseDb: -20,
  styleKeys: ["bug", "straight"],
  keyStyle: "only",
  qsoGuide: "pota",
  charWpm: 20,
  farnsworthWpm: 20,
};

describe("a preset's fields", () => {
  it("never carries what is about you or this computer", () => {
    const never = ["user", "friends", "customDrills", "deviceId", "profileId", "gainDb", "currentId", "session", "presets", "vail"] as const;
    for (const k of [...never, "qsoRagChewHints"] as const) {
      expect(SHARED_PREFS).not.toContain(k);
    }
  });

  it("puts every shared field in some page's preset", () => {
    const paged = new Set<string>([...Object.values(PAGE_FIELDS).flat(), "page", "copyText", "copyPicks"]);
    expect(SHARED_PREFS.filter((k) => !paged.has(k))).toEqual([]);
  });

  it("takes only the page's fields, and the script only when asked", () => {
    const s = presetOf(mine, "copy");
    expect(s.prefs).toEqual({
      copyKind: "cwt",
      copyRunQsos: 5,
      copySpeed: "mine",
      copyCharWpm: 28,
      copyFarnsworthWpm: 22,
      noiseDb: -20,
      styleKeys: ["bug", "straight"],
      keyStyle: "only",
    });
    expect(presetOf(mine, "copy", { text: true }).prefs.copyText).toBe(mine.copyText);
    expect(presetOf(mine, "qso").prefs).toMatchObject({ qsoGuide: "pota", charWpm: 20, noiseDb: -20 });
    expect(presetOf(mine, "practice").prefs).toEqual({ charWpm: 20, farnsworthWpm: 20 });
  });
});

describe("the encoding", () => {
  it("comes back as it went, for each page", () => {
    for (const page of ["practice", "copy", "qso"] as const) {
      const s = presetOf(mine, page, { text: true });
      expect(decodePreset(encodePreset(s))).toEqual({ preset: s, skipped: 0, newer: false });
    }
  });

  it("carries text in any script, in a URL-safe hash", () => {
    const s = presetOf({ copyText: "Ünïcode ½ ✓ =+/?&#", copyPicks: [] }, "copy", { text: true });
    const data = encodePreset(s);
    expect(data).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodePreset(data)!.preset).toEqual(s);
    const link = linkFor(s, "https://www.w7yfr.com/cwt/");
    expect(presetInHash(new URL(link).hash)).toBe(data);
  });

  it("writes its version and page", () => {
    const raw = JSON.parse(atob(encodePreset({ page: "qso", prefs: { qsoGuide: "cwt" } }).replace(/-/g, "+").replace(/_/g, "/")));
    expect(raw).toEqual({ v: PRESET_VERSION, p: "qso", qk: "cwt" });
  });

  it("ignores names it does not know, and counts them", () => {
    const d = decodePreset(wire({ v: 1, p: "copy", ck: "sst", zz: 3, future: "x" }))!;
    expect(d.preset.prefs).toEqual({ copyKind: "sst" });
    expect(d.skipped).toBe(2);
  });

  it("drops bad values and keeps the rest", () => {
    const d = decodePreset(
      wire({ v: 1, p: "copy", ck: "ragchew", cn: 50, cwp: 500, cfw: 18, bo: "yes", nz: -20, sk: ["paddle"], ct: "x".repeat(5000) }),
    )!;
    expect(d.preset.prefs).toEqual({ copyFarnsworthWpm: 18, noiseDb: -20 });
    expect(d.skipped).toBe(6);
  });

  it("carries where the Copy page stops, and says so", () => {
    const s = presetOf({ copyStopAfter: "word", copyInput: "end" }, "copy");
    expect(decodePreset(encodePreset(s))!.preset).toEqual(s);
    const lines = (prefs: Prefs) => describePreset(presetOf(prefs, "copy")).length;
    expect(lines({ copyStopAfter: "line" })).toBe(lines({}) + 1);
    // A kept Stop after each line from before Stop after.
    expect(lines({ copyWait: true })).toBe(lines({ copyStopAfter: "line" }));
    expect(lines({ copyWait: true, copyStopAfter: "nothing" })).toBe(lines({}));
  });

  it("drops an overall speed faster than the character speed", () => {
    const d = decodePreset(wire({ v: 1, p: "qso", w: 15, fw: 20 }))!;
    expect(d.preset.prefs).toEqual({ charWpm: 15 });
    expect(d.skipped).toBe(1);
  });

  it("drops a field that belongs to another page", () => {
    // A user field never has a wire name, and a QSO field is not a Copy preset's.
    const d = decodePreset(wire({ v: 1, p: "copy", qk: "cwt", user: { callsign: "X" } }))!;
    expect(d.preset.prefs).toEqual({});
    expect(d.skipped).toBe(2);
  });

  it("reads a newer version's fields it knows, and says it is newer", () => {
    const d = decodePreset(wire({ v: PRESET_VERSION + 1, p: "copy", ck: "cwt", nw: 1 }))!;
    expect(d.preset.prefs).toEqual({ copyKind: "cwt" });
    expect(d.newer).toBe(true);
  });

  it("is null for what is not a preset", () => {
    const bads = ["", "!!!", wire({ p: "copy" }), wire({ v: 0, p: "copy" }), wire({ v: 1, p: "live" }), wire([1, 2]), btoa("\xff\xfe")];
    for (const bad of bads) {
      expect(decodePreset(bad)).toBeNull();
    }
    expect(presetInHash("#other")).toBeNull();
    expect(presetInHash("#preset=")).toBeNull();
  });
});

describe("using a preset", () => {
  it("writes its fields, clears the page's others, opens its page and keeps the rest", () => {
    const s = { page: "copy" as const, prefs: { copyKind: "sst" as const } };
    const next = applyPreset({ ...mine, page: "practice" }, s);
    expect(next.page).toBe("copy");
    expect(next.copyKind).toBe("sst");
    expect(next.copyRunQsos).toBeUndefined();
    expect(next.noiseDb).toBeUndefined();
    // Not the Copy page's, or not in this preset.
    expect(next.user).toEqual(mine.user);
    expect(next.deviceId).toBe("mic-1");
    expect(next.qsoGuide).toBe("pota");
    expect(next.copyText).toBe(mine.copyText);
    expect(hasPreset(next, s)).toBe(true);
    expect(hasPreset(mine, s)).toBe(false);
  });

  it("replaces the script when the preset carries one", () => {
    const s = presetOf({ copyText: "CQ CQ" }, "copy", { text: true });
    const next = applyPreset(mine, s);
    expect(next.copyText).toBe("CQ CQ");
    expect(next.copyPicks).toBeUndefined();
  });
});

describe("the app's presets", () => {
  it("each survives the encoding whole", () => {
    for (const a of APP_PRESETS) {
      const d = decodePreset(encodePreset(a))!;
      expect(d.skipped).toBe(0);
      expect(d.preset).toEqual({ page: a.page, prefs: a.prefs });
    }
  });

  it("each has words for what it sets", () => {
    for (const a of APP_PRESETS) {
      const lines = describePreset(a);
      expect(lines.length).toBeGreaterThan(2);
      expect(lines.every((l) => l.length > 0)).toBe(true);
    }
  });
});
