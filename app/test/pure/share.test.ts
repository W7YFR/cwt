/* The share link's encoding: what a link carries, and how a link from
 * another version or a bad hand reads. */

import { describe, expect, it } from "vitest";
import type { Prefs } from "@/io/storage";
import {
  PAGE_FIELDS,
  SHARE_VERSION,
  SHARED_PREFS,
  TITLE_MAX,
  applyShared,
  colorsInQuery,
  colorsLinkFor,
  decodeColors,
  encodeColors,
  decodeShared,
  encodeShared,
  hasShared,
  linkFor,
  sharedInQuery,
  sharedOf,
  type Shared,
} from "@/io/share";
import { DEFAULT_SETTINGS as ECHO_DEFAULTS } from "@/echo/echo";
import { ECHO_ROW_FIELDS, JOINED, ROW_FIELDS, shareRows } from "@/ui/shareRows";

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
  qsoNextCall: "varied",
  qsoNextCallRange: { lowSec: 1.5, highSec: 3 },
  charWpm: 20,
  farnsworthWpm: 20,
  echo: { ...ECHO_DEFAULTS, practice: "words", letters: "4-6", tries: 0, listId: "l1", adapterFollows: false },
};

describe("a link's fields", () => {
  it("never carries what is about you or this computer", () => {
    const never = ["user", "friends", "customDrills", "deviceId", "profileId", "gainDb", "currentId", "session", "vail", "morserino", "playlistRun", "playlistAtGoal", "playlistSlim", "playlistZenMin"] as const;
    for (const k of [...never, "qsoRagChewHints"] as const) {
      expect(SHARED_PREFS).not.toContain(k);
    }
  });

  it("puts every shared field in some page's link", () => {
    const paged = new Set<string>([...Object.values(PAGE_FIELDS).flat(), "page", "copyText", "copyPicks"]);
    expect(SHARED_PREFS.filter((k) => !paged.has(k))).toEqual([]);
  });

  it("takes only the page's fields, and the script only when asked", () => {
    const s = sharedOf(mine, "copy");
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
    expect(sharedOf(mine, "copy", { text: true }).prefs.copyText).toBe(mine.copyText);
    expect(sharedOf(mine, "qso").prefs).toMatchObject({ qsoGuide: "pota", charWpm: 20, noiseDb: -20 });
    expect(sharedOf(mine, "practice").prefs).toEqual({ charWpm: 20, farnsworthWpm: 20 });
  });

  it("carries when the next station calls, and its wait", () => {
    expect(sharedOf(mine, "qso").prefs).toMatchObject({ qsoNextCall: "varied", qsoNextCallRange: { lowSec: 1.5, highSec: 3 } });
    const d = decodeShared(wire({ v: 1, p: "qso", qn: "consistent", qns: 2.5, qnr: { lowSec: 0.1, highSec: 9 } }))!;
    expect(d.shared.prefs).toEqual({ qsoNextCall: "consistent", qsoNextCallSec: 2.5 });
    expect(d.skipped).toBe(1);
    // Immediate, from before Consistent, is no longer a choice.
    expect(decodeShared(wire({ v: 1, p: "qso", qn: "immediate" }))!.skipped).toBe(1);
  });
});

describe("Echo's choices", () => {
  it("carries only those set away from default, without your list or your adapter", () => {
    const s = sharedOf(mine, "echo");
    expect(s.prefs).toEqual({
      charWpm: 20,
      farnsworthWpm: 20,
      noiseDb: -20,
      styleKeys: ["bug", "straight"],
      keyStyle: "only",
      echo: { practice: "words", letters: "4-6", tries: 0 },
    });
    expect(sharedOf({}, "echo").prefs).toEqual({});
  });

  it("leaves My list out with the list it sends", () => {
    const s = sharedOf({ echo: { practice: "list", listId: "l1", tries: 1 } }, "echo");
    expect(s.prefs).toEqual({ echo: { tries: 1 } });
    const d = decodeShared(wire({ v: 1, p: "echo", e: { practice: "list", listId: "l9", adapterFollows: false, view: "log" } }))!;
    expect(d.shared.prefs).toEqual({ echo: { view: "log" } });
    expect(d.skipped).toBe(3);
  });

  it("drops a choice Echo would not read, and keeps the rest", () => {
    const d = decodeShared(wire({ v: 1, p: "echo", e: { tries: 7, letters: "1-9", view: "log", zz: 1 } }))!;
    expect(d.shared.prefs).toEqual({ echo: { view: "log" } });
    expect(d.skipped).toBe(3);
    expect(decodeShared(wire({ v: 1, p: "echo", e: "log" }))!.skipped).toBe(1);
  });

  it("keeps your list and your adapter when it is used", () => {
    const next = applyShared(mine, { page: "echo", prefs: { echo: { view: "log" } } });
    expect(next.echo).toEqual({ listId: "l1", adapterFollows: false, view: "log" });
    expect(next.page).toBe("echo");
    expect(next.charWpm).toBeUndefined();
    expect(hasShared(next, { page: "echo", prefs: { echo: { view: "log" } } })).toBe(true);
  });
});

describe("the encoding", () => {
  it("comes back as it went, for each page", () => {
    for (const page of ["practice", "copy", "qso", "echo"] as const) {
      const s = sharedOf(mine, page, { text: true });
      expect(decodeShared(encodeShared(s))).toEqual({ shared: s, skipped: 0, newer: false });
    }
  });

  it("carries text in any script, in a URL-safe query", () => {
    const s = sharedOf({ copyText: "Ünïcode ½ ✓ =+/?&#", copyPicks: [] }, "copy", { text: true });
    const data = encodeShared(s);
    expect(data).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeShared(data)!.shared).toEqual(s);
    const link = linkFor(s, "https://www.w7yfr.com/cwt/");
    expect(sharedInQuery(new URL(link).search)).toBe(data);
  });

  it("carries a title and a subtitle beside the settings", () => {
    const s = { ...sharedOf(mine, "copy"), title: "CWops - Intermediate", subtitle: "Day 2 - Copy - ES4" };
    expect(decodeShared(encodeShared(s))).toEqual({ shared: s, skipped: 0, newer: false });
    // A bad one is no title, and no setting of the link's is lost to it.
    const long = decodeShared(wire({ v: 1, p: "copy", n: ` ${"N".repeat(200)}`, s: 5, ck: "sst" }))!;
    expect(long).toEqual({ shared: { page: "copy", title: "N".repeat(TITLE_MAX), prefs: { copyKind: "sst" } }, skipped: 0, newer: false });
    expect(encodeShared({ ...s, title: " ", subtitle: "" })).toBe(encodeShared(sharedOf(mine, "copy")));
  });

  it("has no setting under the title's names", () => {
    for (const page of ["practice", "copy", "qso", "echo"] as const) {
      const every = Object.fromEntries(PAGE_FIELDS[page].map((k) => [k, 1])) as Partial<Prefs>;
      const raw = JSON.parse(atob(encodeShared({ page, prefs: every }).replace(/-/g, "+").replace(/_/g, "/")));
      expect(raw).not.toHaveProperty("n");
      expect(raw).not.toHaveProperty("s");
    }
  });

  it("writes its version and page", () => {
    const raw = JSON.parse(atob(encodeShared({ page: "qso", prefs: { qsoGuide: "cwt" } }).replace(/-/g, "+").replace(/_/g, "/")));
    expect(raw).toEqual({ v: SHARE_VERSION, p: "qso", qk: "cwt" });
  });

  it("ignores names it does not know, and counts them", () => {
    const d = decodeShared(wire({ v: 1, p: "copy", ck: "sst", zz: 3, future: "x" }))!;
    expect(d.shared.prefs).toEqual({ copyKind: "sst" });
    expect(d.skipped).toBe(2);
  });

  it("drops bad values and keeps the rest", () => {
    const d = decodeShared(
      wire({ v: 1, p: "copy", ck: "ragchew", cn: 50, cwp: 500, cfw: 18, bo: "yes", nz: -20, sk: ["paddle"], ct: "x".repeat(5000) }),
    )!;
    expect(d.shared.prefs).toEqual({ copyFarnsworthWpm: 18, noiseDb: -20 });
    expect(d.skipped).toBe(6);
  });

  it("carries where the Copy page stops", () => {
    const s = sharedOf({ copyStopAfter: "word", copyInput: "end" }, "copy");
    expect(decodeShared(encodeShared(s))!.shared).toEqual(s);
  });

  it("drops an overall speed faster than the character speed", () => {
    const d = decodeShared(wire({ v: 1, p: "qso", w: 15, fw: 20 }))!;
    expect(d.shared.prefs).toEqual({ charWpm: 15 });
    expect(d.skipped).toBe(1);
  });

  it("drops a field that belongs to another page", () => {
    // A user field never has a wire name, and a QSO field is not a Copy link's.
    const d = decodeShared(wire({ v: 1, p: "copy", qk: "cwt", e: { view: "log" }, user: { callsign: "X" } }))!;
    expect(d.shared.prefs).toEqual({});
    expect(d.skipped).toBe(3);
  });

  it("reads a newer version's fields it knows, and says it is newer", () => {
    const d = decodeShared(wire({ v: SHARE_VERSION + 1, p: "copy", ck: "cwt", nw: 1 }))!;
    expect(d.shared.prefs).toEqual({ copyKind: "cwt" });
    expect(d.newer).toBe(true);
  });

  it("is null for what is not shared settings", () => {
    const bads = ["", "!!!", wire({ p: "copy" }), wire({ v: 0, p: "copy" }), wire({ v: 1, p: "live" }), wire([1, 2]), btoa("\xff\xfe")];
    for (const bad of bads) {
      expect(decodeShared(bad)).toBeNull();
    }
    expect(sharedInQuery("?other=1")).toBeNull();
    expect(sharedInQuery("?settings=")).toBeNull();
    expect(sharedInQuery("?settings=a+b")).toBeNull();
  });
});

describe("using shared settings", () => {
  it("writes its fields, clears the page's others, opens its page and keeps the rest", () => {
    const s: Shared = { page: "copy", prefs: { copyKind: "sst" } };
    const next = applyShared({ ...mine, page: "practice" }, s);
    expect(next.page).toBe("copy");
    expect(next.copyKind).toBe("sst");
    expect(next.copyRunQsos).toBeUndefined();
    expect(next.noiseDb).toBeUndefined();
    // Not the Copy page's, or not in this link.
    expect(next.user).toEqual(mine.user);
    expect(next.deviceId).toBe("mic-1");
    expect(next.qsoGuide).toBe("pota");
    expect(next.copyText).toBe(mine.copyText);
    expect(hasShared(next, s)).toBe(true);
    expect(hasShared(mine, s)).toBe(false);
  });

  it("replaces the script when the link carries one", () => {
    const s = sharedOf({ copyText: "CQ CQ" }, "copy", { text: true });
    const next = applyShared(mine, s);
    expect(next.copyText).toBe("CQ CQ");
    expect(next.copyPicks).toBeUndefined();
  });
});

describe("the sheet's rows", () => {
  it("has a row for every field a link carries", () => {
    const rowed = new Set<string>([...ROW_FIELDS, ...JOINED, "page"]);
    expect(SHARED_PREFS.filter((k) => !rowed.has(k))).toEqual([]);
    const yours = ["listId", "adapterFollows"];
    expect(Object.keys(ECHO_DEFAULTS).filter((k) => !yours.includes(k) && !ECHO_ROW_FIELDS.includes(k as never))).toEqual([]);
  });

  it("names the page, then each setting the link sets", () => {
    const rows = shareRows(sharedOf(mine, "echo"));
    expect(rows[0]).toEqual({ name: "Page", value: "Echo" });
    expect(rows.map((r) => r.value)).toEqual(expect.arrayContaining(["Words", "4–6", "∞"]));
    expect(shareRows({ page: "qso", prefs: {} })).toHaveLength(1);
  });

  it("shows a number as the number, and a switch as On or Off", () => {
    const rows = shareRows({ page: "practice", prefs: { times: 3, collapseRests: false } });
    expect(rows.map((r) => r.value)).toEqual(expect.arrayContaining(["3", "Off"]));
    const echo = shareRows({ page: "echo", prefs: { echo: { length: "words", words: 25 } } });
    expect(echo.map((r) => r.value)).toContain("25");
  });

  it("reads a kept Stop after each line from before Stop after", () => {
    const stops = (prefs: Prefs) => shareRows(sharedOf(prefs, "copy")).filter((r) => r.name === "Stop after");
    expect(stops({ copyWait: true })).toEqual(stops({ copyStopAfter: "line" }));
    expect(stops({})).toEqual([]);
  });
});

describe("colors links", () => {
  const ocean = { bg: "#0d1b2a", you: "#7bdff2" } as const;

  it("carries a set of colors and its name there and back", () => {
    const data = encodeColors({ name: "Ocean", colors: ocean });
    expect(colorsInQuery(`?colors=${data}`)).toBe(data);
    expect(decodeColors(data)).toEqual({ shared: { name: "Ocean", colors: ocean }, skipped: 0, newer: false });
    expect(colorsLinkFor({ colors: ocean }, "https://x/")).toMatch(/^https:\/\/x\/\?colors=[A-Za-z0-9_-]+$/);
  });

  it("leaves out a color it cannot read, and reads nothing from a link with none", () => {
    const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const d = decodeColors(enc({ v: 1, c: { bg: "0d1b2a", nope: "ffffff", you: "blue" } }));
    expect(d?.shared.colors).toEqual({ bg: "#0d1b2a" });
    expect(d?.skipped).toBe(2);
    expect(decodeColors(enc({ v: 1, c: { you: "blue" } }))).toBeNull();
    expect(decodeColors(enc({ v: 1, p: "copy" }))).toBeNull();
    expect(decodeColors("not base64 json")).toBeNull();
    expect(decodeColors(enc({ v: 2, c: { bg: "000000" } }))?.newer).toBe(true);
  });

  it("is not a settings link, and a settings link is not a colors link", () => {
    const data = encodeColors({ colors: ocean });
    expect(decodeShared(data)).toBeNull();
    expect(decodeColors(encodeShared({ page: "copy", prefs: {} }))).toBeNull();
  });
});
