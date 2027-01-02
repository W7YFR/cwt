/* Playlist links: a link asks before it starts anything, changes none of your
 * settings, and goes on with a playlist you left part way. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { encodeShared } from "@/io/share";
import { loadPrefs, savePrefs, type Prefs } from "@/io/storage";
import { BUILT_IN } from "@/playlist/builtin";
import { LINK_ID, decodePlaylist, encodePlaylist, playlistInQuery } from "@/playlist/link";
import { newRun, type Playlist, type PlaylistRun } from "@/playlist/playlist";
import { App } from "@/ui/App";
import { openLink, reloader } from "@/ui/Share";
import { PlaylistConfirm, SharePlaylistDialog, openPlaylistLink } from "@/ui/SharePlaylist";

const WARM_UP = BUILT_IN[0]!;
const MINE: Playlist = {
  id: LINK_ID,
  name: "Intermediate",
  subtitle: "Day 2",
  goal: { accurate: 90 },
  skip: true,
  drills: [{ text: "PARIS" }, { text: "CQ DE {callsign}" }],
};
const prefs: Prefs = { page: "qso", charWpm: 18, farnsworthWpm: 12, expected: "MY OWN", settingsOpen: true, tolerance: 0.2 };

/** `list` left on its second drill, with one run of the first. */
const partWay = (list: Playlist): PlaylistRun => {
  const run = newRun(list);
  return {
    ...run,
    open: false,
    at: 1,
    steps: run.steps.map((s, i) => (i === 0 ? { ids: ["a"], selected: 0, scores: [{ accurate: 100, consistent: 90 }] } : s)),
  };
};

const arrive = (list: Playlist) => history.replaceState(null, "", `/?q=1&playlist=${encodePlaylist(list)}#top`);
/** The sheet for a link to `list`. */
function sheet(list: Playlist) {
  arrive(list);
  return render(<PlaylistConfirm link={openPlaylistLink()!} onClose={() => {}} />);
}
const get = (id: string) => screen.getByTestId(id);
const gone = (id: string) => screen.queryByTestId(id) === null;

let reload: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  reload = vi.spyOn(reloader, "reload").mockImplementation(() => {});
});
afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  history.replaceState(null, "", "/");
  reload.mockRestore();
});

describe("a playlist link opened", () => {
  it("comes off the address, and is nothing when it is not a playlist", () => {
    arrive(WARM_UP);
    expect(openPlaylistLink()?.list).toBe(WARM_UP);
    expect(location.search + location.hash).toBe("?q=1#top");
    expect(openPlaylistLink()).toBeNull();
    history.replaceState(null, "", "/?playlist=abc");
    expect(openPlaylistLink()).toBeNull();
    expect(location.search).toBe("");
  });

  it("starts the playlist on the Send page, and changes no setting", async () => {
    savePrefs({ ...prefs, currentId: "x", session: { ids: ["x"], selected: 0 } });
    sheet(WARM_UP);
    expect(get("playlist-rows").children).toHaveLength(WARM_UP.drills.length + 2);
    expect(loadPrefs().playlistRun).toBeUndefined();
    await userEvent.click(get("playlist-link-start"));
    expect(reload).toHaveBeenCalledOnce();
    const now = loadPrefs();
    expect(now.playlistRun).toEqual(newRun(WARM_UP));
    // The session on the page goes, and Settings does not open over the playlist.
    expect(now).toEqual({ ...prefs, page: "practice", practicing: true, settingsOpen: false, playlistRun: now.playlistRun });
  });

  it("goes on with the same playlist where you left it", async () => {
    savePrefs({ ...prefs, playlistRun: partWay(WARM_UP) });
    sheet(WARM_UP);
    expect(get("playlist-link-continue")).toHaveFocus();
    expect(gone("playlist-link-start")).toBe(true);
    await userEvent.click(get("playlist-link-continue"));
    expect(loadPrefs().playlistRun).toEqual({ ...partWay(WARM_UP), open: true });
  });

  it("starts the same playlist over", async () => {
    savePrefs({ ...prefs, playlistRun: partWay(MINE) });
    sheet(MINE);
    await userEvent.click(get("playlist-link-over"));
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(loadPrefs().playlistRun).toEqual(newRun(MINE));
  });

  it("only starts one that is finished, or has nothing in it yet", () => {
    for (const run of [{ ...partWay(WARM_UP), at: WARM_UP.drills.length }, newRun(WARM_UP)]) {
      savePrefs({ ...prefs, playlistRun: run });
      const view = sheet(WARM_UP);
      expect(get("playlist-link-start")).toBeInTheDocument();
      expect(gone("playlist-loses")).toBe(true);
      view.unmount();
    }
  });

  it("says when starting it ends another playlist", async () => {
    savePrefs({ ...prefs, playlistRun: partWay(WARM_UP) });
    sheet(MINE);
    expect(get("playlist-loses")).toBeInTheDocument();
    await userEvent.click(get("playlist-link-start"));
    expect(loadPrefs().playlistRun).toEqual(newRun(MINE));
  });

  it("takes another day's link as another playlist", () => {
    savePrefs({ ...prefs, playlistRun: partWay(MINE) });
    sheet({ ...MINE, subtitle: "Day 3" });
    expect(get("playlist-confirm")).toHaveAttribute("data-same", "false");
    expect(get("playlist-confirm-subtitle")).toHaveTextContent("Day 3");
  });

  it("names your details that a drill sends, while they are not filled in", () => {
    const view = sheet(MINE);
    expect(get("playlist-blank")).toBeInTheDocument();
    view.unmount();
    savePrefs({ user: { callsign: "W7YFR" } });
    sheet(MINE);
    expect(gone("playlist-blank")).toBe(true);
    expect(get("playlist-rows")).toHaveTextContent("CQ DE W7YFR");
  });

  it("says when part of the link is left out", () => {
    const link = { list: MINE, skipped: 0, partly: false, newer: false };
    for (const [bad, shown] of [[{}, false], [{ skipped: 1 }, true], [{ partly: true }, true], [{ newer: true }, true]] as const) {
      const view = render(<PlaylistConfirm link={{ ...link, ...bad }} onClose={() => {}} />);
      expect(gone("playlist-left-out")).toBe(!shown);
      view.unmount();
    }
  });
});

describe("a playlist link in the app", () => {
  beforeEach(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { enumerateDevices: vi.fn().mockResolvedValue([]), getUserMedia: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() },
    });
    savePrefs(prefs);
  });

  it("asks without Settings over it, and Not now changes nothing", async () => {
    arrive(MINE);
    render(<App playlistLink={openPlaylistLink()} />);
    expect(get("playlist-confirm")).toBeInTheDocument();
    expect(gone("settings")).toBe(true);
    await userEvent.click(get("playlist-not-now"));
    expect(gone("playlist-confirm")).toBe(true);
    expect(await screen.findByTestId("settings")).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
    expect(loadPrefs()).toMatchObject(prefs);
    expect(loadPrefs().playlistRun).toBeUndefined();
  });

  it("asks after a settings link in the same address", async () => {
    history.replaceState(null, "", `/?settings=${encodeShared({ page: "copy", prefs: { copyKind: "pota" } })}&playlist=${encodePlaylist(MINE)}`);
    render(<App link={openLink()} playlistLink={openPlaylistLink()} />);
    expect(gone("playlist-confirm")).toBe(true);
    await userEvent.click(get("share-keep"));
    expect(get("playlist-confirm")).toBeInTheDocument();
    expect(gone("settings")).toBe(true);
  });
});

describe("Share playlist", () => {
  const shared = () => decodePlaylist(playlistInQuery(new URL((get("share-link") as HTMLTextAreaElement).value).search)!)!.list;

  it("links to one of the app's own by its own name", () => {
    render(<SharePlaylistDialog list={WARM_UP} onClose={() => {}} />);
    expect(gone("share-title")).toBe(true);
    expect(shared()).toBe(WARM_UP);
  });

  it("takes a title and a subtitle for any other, and the link follows", async () => {
    const copied = vi.spyOn(navigator.clipboard ?? Object.assign(navigator, { clipboard: { writeText: async () => {} } }).clipboard, "writeText");
    copied.mockResolvedValue();
    render(<SharePlaylistDialog list={MINE} onClose={() => {}} />);
    expect(shared()).toEqual(MINE);
    fireEvent.click(get("share-copy"));
    await waitFor(() => expect(get("share-copy")).toHaveAttribute("data-copied", "true"));
    fireEvent.change(get("share-title"), { target: { value: "Fundamentals" } });
    fireEvent.change(get("share-subtitle"), { target: { value: "" } });
    // The link copied before is not this one.
    expect(get("share-copy")).toHaveAttribute("data-copied", "false");
    const { subtitle: _gone, ...rest } = MINE;
    expect(shared()).toEqual({ ...rest, name: "Fundamentals" });
    copied.mockRestore();
  });
});
