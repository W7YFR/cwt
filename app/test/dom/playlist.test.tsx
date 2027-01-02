/* A playlist on the Send page: what a run does to it, what starts and stops
 * the count, and where you are after you leave, go back, or reload.
 *
 * The session is the real one. jsdom has no IndexedDB, so a run lives only as
 * long as the page, and a reload here brings back scores without recordings.
 * test/browser/playlist.browser.test.ts has the recordings.
 */

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { synthesize } from "@/audio/synth";
import { loadPrefs, savePrefs, saveSpeed, type Prefs } from "@/io/storage";
import { MIC_SOURCE, isBlankTake } from "@/io/take";
import { newRun, type Playlist } from "@/playlist/playlist";
import { targetTiming } from "@/timing";
import { PlaylistDialog, PlaylistMenu, SendPlaylist, ZenPlaylist, type PlaylistAsk } from "@/ui/SendPlaylist";
import { usePlaylist, type PlaylistHandle } from "@/ui/usePlaylist";
import { useTake, type TakeState } from "@/ui/useTake";

const LIST: Playlist = {
  id: "t/one",
  name: "One",
  goal: { accurate: 100 },
  skip: true,
  drills: [{ text: "PARIS" }, { text: "TEST", times: 2 }, { text: "CQ" }],
};

let take: TakeState;
let playlist: PlaylistHandle;

function Page({ recording = false }: { recording?: boolean }) {
  take = useTake();
  playlist = usePlaylist(take, () => ({ expected: "MINE" }));
  const [ask, setAsk] = useState<PlaylistAsk | null>(null);
  const runs = playlist.open ? 0 : take.runs.filter((r) => !isBlankTake(r.take)).length;
  return (
    <>
      <PlaylistMenu playlist={playlist} runs={runs} onAsk={setAsk} />
      <SendPlaylist playlist={playlist} recording={recording} onAsk={setAsk} />
      {ask && <PlaylistDialog playlist={playlist} ask={ask} onClose={() => setAsk(null)} onClear={playlist.clear} />}
    </>
  );
}

const get = (id: string) => screen.getByTestId(id);
const gone = (id: string) => screen.queryByTestId(id) === null;
const click = (id: string) => act(async () => void fireEvent.click(get(id)));
const at = () => playlist.run?.at;
const stored = () => loadPrefs().playlistRun;
const ids = () => take.runs.filter((r) => !isBlankTake(r.take)).map((r) => r.take.id);

let nextId = 0;
/** Record `text` into the open drill, as the app does. */
async function send(text: string): Promise<string> {
  const id = `run-${nextId++}`;
  const { samples } = synthesize(text, targetTiming(25, 25), { rate: 8000 });
  await act(async () => {
    await take.load({ samples, rate: 8000, peak: 1 }, { source: MIC_SOURCE, id });
    playlist.landed();
  });
  return id;
}

/** The page with `LIST` open on it. */
async function opened(prefs: Partial<Prefs> = {}, list: Playlist = LIST) {
  savePrefs({ ...loadPrefs(), playlistRun: newRun(list), ...prefs });
  const view = render(<Page />);
  await act(async () => void (await playlist.restore()));
  return view;
}

beforeEach(() => {
  localStorage.clear();
  saveSpeed(25, 25);
});
afterEach(() => vi.useRealTimers());

describe("a playlist's drills", () => {
  it("open one at a time, each with its own message and passes", async () => {
    await opened();
    expect(take.settings).toMatchObject({ expected: "PARIS", times: 1 });
    await click("playlist-skip");
    expect(take.settings).toMatchObject({ expected: "TEST", times: 2 });
    // The passes stay the drill's: yours are as they were.
    expect(loadPrefs().times ?? 1).toBe(1);
    expect(get("playlist-drill-2")).toHaveAttribute("aria-current", "step");
  });

  it("offer to skip before the goal, and to go on once it is reached", async () => {
    await opened();
    await send("PARTS");
    expect(gone("playlist-next")).toBe(true);
    await send("PARIS");
    expect(gone("playlist-skip")).toBe(true);
    expect(get("playlist-drill-1").closest("li")).toHaveAttribute("data-state", "done");
    await click("playlist-next");
    expect(at()).toBe(1);
  });

  it("come back with every run when you go back", async () => {
    await opened();
    const first = await send("PARTS");
    const second = await send("PARIS");
    await click("playlist-next");
    expect(ids()).toEqual([]);
    await click("playlist-drill-1");
    await waitFor(() => expect(ids()).toEqual([first, second]));
    expect(take.settings.expected).toBe("PARIS");
    expect(take.selected).toBe(1);
  });

  it("lose the goal with the run that reached it", async () => {
    await opened();
    await send("PARTS");
    await send("PARIS");
    await act(async () => take.dropRun(1));
    expect(gone("playlist-skip")).toBe(false);
  });

  it("lock while you record", async () => {
    const view = await opened();
    view.rerender(<Page recording />);
    for (const id of ["playlist-drill-2", "playlist-leave", "playlist-skip"]) expect(get(id)).toBeDisabled();
    expect(gone("playlist-more")).toBe(true);
  });

  it("wait for the goal when the playlist does not let you skip", async () => {
    await opened({}, { ...LIST, skip: false });
    expect(gone("playlist-skip")).toBe(true);
    expect(get("playlist-next")).toBeDisabled();
    expect(get("playlist-drill-2")).toBeDisabled();
    await send("PARIS");
    expect(get("playlist-next")).toBeEnabled();
  });
});

describe("at the goal", () => {
  const sec = () => act(async () => void (await vi.advanceTimersByTimeAsync(1000)));
  /** A run at the goal, on a clock the test moves. */
  async function reached(atGoal: NonNullable<Prefs["playlistAtGoal"]>) {
    await opened({ playlistAtGoal: atGoal });
    vi.useFakeTimers();
    await send("PARIS");
  }

  it("waits, unless told to go on", async () => {
    await reached("wait");
    for (let i = 0; i < 5; i++) await sec();
    expect([at(), playlist.left]).toEqual([0, null]);
  });

  it("counts on the button, then opens the next drill", async () => {
    await reached("next");
    expect(get("playlist-count")).toHaveTextContent("3");
    await sec();
    expect(get("playlist-count")).toHaveTextContent("2");
    await sec();
    await sec();
    expect([at(), playlist.wantsRecord]).toEqual([1, false]);
  });

  it("records the next drill when told to, by the count or by its button", async () => {
    await reached("record");
    expect(playlist.onward).toBe(true);
    await click("playlist-next");
    expect([at(), playlist.wantsRecord]).toEqual([1, true]);
  });

  it("only opens the next drill from the button once the count is stopped", async () => {
    await reached("record");
    await click("playlist-stay");
    for (let i = 0; i < 4; i++) await sec();
    expect([at(), playlist.onward]).toEqual([0, false]);
    await click("playlist-next");
    expect([at(), playlist.wantsRecord]).toEqual([1, false]);
  });

  it("waits after a miss when it does not record by itself", async () => {
    await reached("next");
    await click("playlist-stay");
    await send("PARTS");
    expect([playlist.left, playlist.againLeft]).toEqual([null, null]);
  });

  /** A run that misses, in a playlist that records by itself. */
  async function missed() {
    await opened({ playlistAtGoal: "record" });
    vi.useFakeTimers();
    await send("PARTS");
  }

  it("records the same drill again after a miss, when it records by itself", async () => {
    await missed();
    expect([playlist.left, playlist.againLeft, playlist.onward]).toEqual([null, 3, true]);
    for (let i = 0; i < 3; i++) await sec();
    expect([at(), playlist.wantsRecord]).toEqual([0, true]);
  });

  it("records it again after a miss that follows a run at the goal", async () => {
    await reached("record");
    await click("playlist-stay");
    await send("PARTS");
    expect([playlist.left, playlist.againLeft]).toEqual([null, 3]);
    await click("playlist-again-now");
    expect([at(), playlist.wantsRecord]).toEqual([0, true]);
  });

  it("stops going again for a look at the run, and for a skip", async () => {
    await missed();
    await click("playlist-stay");
    for (let i = 0; i < 4; i++) await sec();
    expect([playlist.wantsRecord, playlist.onward]).toEqual([false, false]);
    await send("PARTS");
    await click("playlist-skip");
    expect([at(), playlist.wantsRecord, playlist.againLeft]).toEqual([1, false, null]);
  });

  it("goes again on the last drill too", async () => {
    await opened({ playlistAtGoal: "record" });
    await click("playlist-skip");
    await click("playlist-skip");
    vi.useFakeTimers();
    await send("CC");
    expect(playlist.onward).toBe(true);
    for (let i = 0; i < 3; i++) await sec();
    expect([at(), playlist.wantsRecord]).toEqual([2, true]);
  });

  it("stops the count when the run at the goal is deleted", async () => {
    await reached("next");
    await act(async () => take.dropRun(0));
    for (let i = 0; i < 4; i++) await sec();
    expect([at(), playlist.left]).toEqual([0, null]);
  });

  it("ends after the last drill, and records nothing there", async () => {
    await opened({ playlistAtGoal: "record" });
    await click("playlist-skip");
    await click("playlist-skip");
    vi.useFakeTimers();
    await send("CQ");
    // No next drill for Zen mode to stay up for.
    expect(playlist.onward).toBe(false);
    for (let i = 0; i < 3; i++) await sec();
    expect([playlist.done, playlist.wantsRecord]).toEqual([true, false]);
    get("playlist-end");
  });
});

describe("the end", () => {
  it("goes back through the skipped drills only", async () => {
    await opened();
    await click("playlist-skip");
    await send("TEST TEST");
    await click("playlist-next");
    await click("playlist-skip");
    expect(playlist.done).toBe(true);
    await click("playlist-skipped");
    expect(at()).toBe(0);
    await click("playlist-skip");
    expect(at()).toBe(2);
  });

  it("leaves nothing to go on with once closed", async () => {
    await opened();
    for (let i = 0; i < 3; i++) await click("playlist-skip");
    await click("playlist-close");
    expect([playlist.open, stored()]).toEqual([false, undefined]);
    expect(take.settings.expected).toBe("MINE");
  });
});

describe("leaving", () => {
  it("asks once there are runs, keeps them, and goes on from the menu", async () => {
    await opened();
    const id = await send("PARTS");
    await click("playlist-leave");
    expect(get("playlist-ask")).toHaveAttribute("data-kind", "leave");
    await click("playlist-ask-no");
    expect(playlist.open).toBe(true);
    await click("playlist-leave");
    await click("playlist-ask-yes");
    expect([playlist.open, stored()?.open, ids()]).toEqual([false, false, []]);
    expect(take.settings).toMatchObject({ expected: "MINE", times: 1 });

    await click("playlist-menu");
    await click("playlist-pick-one");
    await waitFor(() => expect(ids()).toEqual([id]));
    expect(take.settings.expected).toBe("PARIS");
  });

  it("does not ask with nothing recorded", async () => {
    await opened();
    await click("playlist-leave");
    expect(gone("playlist-ask")).toBe(true);
    expect([playlist.open, stored()]).toEqual([false, undefined]);
  });

  it("asks before another playlist takes the place of one under way", async () => {
    await opened();
    await send("PARTS");
    await click("playlist-menu");
    await click("playlist-pick-warm-up");
    expect(get("playlist-ask")).toHaveAttribute("data-kind", "start");
    expect(playlist.run!.list.id).toBe("t/one");
    await click("playlist-ask-yes");
    expect([playlist.run!.list.id, at()]).toEqual(["cwa/warm-up", 0]);
  });
});

describe("starting over, and clearing", () => {
  it("starts over from the first drill with no runs, after asking", async () => {
    await opened();
    await send("PARIS");
    await click("playlist-next");
    await click("playlist-more");
    await click("playlist-over");
    // The one that deletes is not the one Enter presses.
    expect(document.activeElement).toBe(get("playlist-ask-no"));
    await click("playlist-ask-yes");
    expect([at(), ids(), stored()?.steps.flatMap((s) => s.ids)]).toEqual([0, [], []]);
  });

  it("clears one drill and keeps the others", async () => {
    await opened();
    const id = await send("PARIS");
    await click("playlist-next");
    await send("TEST");
    await act(async () => playlist.clearDrill());
    expect([at(), ids()]).toEqual([1, []]);
    expect(stored()!.steps.map((s) => s.ids)).toEqual([[id], [], []]);
  });

  it("clears the playlist and the message", async () => {
    await opened();
    await send("PARIS");
    await act(async () => playlist.clear());
    expect([playlist.open, stored(), ids(), take.settings.expected]).toEqual([false, undefined, [], ""]);
  });
});

describe("the speed", () => {
  it("is the one a drill was sent at when you come back to it", async () => {
    await opened();
    await send("PARIS");
    await click("playlist-next");
    await act(async () => take.setSettings({ charWpm: 30, farnsworthWpm: 30 }));
    await click("playlist-drill-1");
    expect(take.settings.charWpm).toBe(25);
  });

  it("of a playlist does not become yours", async () => {
    await opened({}, { ...LIST, charWpm: 18, farnsworthWpm: 12 });
    expect(take.settings).toMatchObject({ charWpm: 18, farnsworthWpm: 12 });
    expect(playlist.takesSavedSpeed).toBe(false);
    await act(async () => {
      take.setSettings({ charWpm: 20, farnsworthWpm: 20 });
      playlist.speedSet({ charWpm: 20, farnsworthWpm: 20 });
    });
    await click("playlist-skip");
    expect(take.settings.charWpm).toBe(20);
    await click("playlist-leave");
    expect(take.settings.charWpm).toBe(25);
  });
});

describe("a reload", () => {
  it("comes back to the same drill, with the scores of runs the browser did not keep", async () => {
    const view = await opened();
    await send("PARIS");
    await click("playlist-next");
    await click("playlist-drill-1");
    view.unmount();
    render(<Page />);
    expect(playlist.open).toBe(false);
    await act(async () => void (await playlist.restore()));
    expect([playlist.open, at(), ids()]).toEqual([true, 0, []]);
    expect(gone("playlist-skip")).toBe(true);
  });
});

describe("the slim bar", () => {
  it("takes the strip's place while you record, and is remembered", async () => {
    const view = await opened();
    view.rerender(<Page recording />);
    await click("playlist-size");
    expect(gone("playlist")).toBe(true);
    expect(within(get("playlist-bar")).getAllByRole("listitem", { hidden: true })).toHaveLength(3);
    // The run ends, and the way on is back.
    view.rerender(<Page />);
    get("playlist");
    view.rerender(<Page recording />);
    expect(gone("playlist")).toBe(true);
    expect(loadPrefs().playlistSlim).toBe(true);
  });

  it("is a thin line in Zen mode, by its own setting", async () => {
    await opened();
    render(<ZenPlaylist playlist={playlist} at={0} />);
    expect(get("playlist-bar")).toHaveAttribute("data-thin", "false");
    await click("playlist-size");
    expect(get("playlist-bar")).toHaveAttribute("data-thin", "true");
    expect(loadPrefs()).toMatchObject({ playlistZenMin: true });
    expect(loadPrefs().playlistSlim).toBeUndefined();
  });
});
