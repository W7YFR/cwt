/* A playlist on the Send page, end to end: keyed on a stand-in Vail adapter,
 * kept in the browser's own database, and read back from it. In real time.
 */

import { page } from "vitest/browser";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { connectAdapter, disconnectAdapter } from "@/capture/adapter";
import { installMockVail } from "@/capture/mockVail";
import { clearAllData, loadPrefs, recallTakes, rememberTake, savePrefs, type Prefs } from "@/io/storage";
import { newRun, type Playlist } from "@/playlist/playlist";
import { encodePlaylist } from "@/playlist/link";
import { App } from "@/ui/App";
import { reloader } from "@/ui/Share";
import { PlaylistConfirm, openPlaylistLink } from "@/ui/SharePlaylist";
import { LANDING_VERSION } from "@/ui/Landing";
import { caseNamed, takeFrom, CLEAN } from "../fixture";
import "@/ui/base.css";

const vail = installMockVail();

const LIST: Playlist = {
  id: "t/short",
  name: "Short",
  goal: { accurate: 100 },
  skip: true,
  drills: [{ text: "TEA" }, { text: "TEN" }, { text: "NET" }],
};

const LONG_MS = 40_000;

let container: HTMLDivElement;
let root: Root | null = null;

const $ = (id: string) => container.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const wait = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
async function until(what: string, ready: () => boolean) {
  for (let i = 0; i < 400; i++) {
    if (ready()) return;
    await wait(25);
  }
  throw new Error(`waited too long for ${what}`);
}
async function click(id: string) {
  await until(id, () => $(id) !== null);
  await act(async () => $(id)!.click());
}
const text = () => $("playlist-text")?.textContent;
const kept = () => loadPrefs().playlistRun!;
/** The session holds a recording to read. */
const hasRun = () => $("drop-run") !== null;

async function mount() {
  root = createRoot(container);
  const r = root;
  await act(async () => r.render(createElement(App)));
  await until("the page", () => $("playlist") !== null);
}
function unmount() {
  const r = root;
  root = null;
  if (r) act(() => r.unmount());
}

async function open(prefs: Partial<Prefs> = {}) {
  savePrefs({
    ...loadPrefs(),
    page: "practice",
    landingSeen: LANDING_VERSION,
    practicing: true,
    charWpm: 25,
    farnsworthWpm: 25,
    playlistRun: newRun(LIST),
    ...prefs,
  });
  await act(() => connectAdapter());
  await mount();
}

/** Key `message` into the recording under way, and wait for it to be read. */
async function key(message: string) {
  await wait(150);
  await act(() => vail.key(message));
}

beforeEach(async () => {
  await page.viewport(1280, 900);
  await clearAllData();
  localStorage.clear();
  container = document.createElement("div");
  document.body.appendChild(container);
});

afterEach(async () => {
  unmount();
  act(() => disconnectAdapter());
  container.remove();
  await new Promise((r) => setTimeout(r, 50));
  localStorage.clear();
});

afterAll(() => vail.remove());

describe("a playlist", () => {
  it("records the next drill by itself, and keeps every run through a reload", async () => {
    await open({ playlistAtGoal: "record" });
    expect(text()).toBe("TEA");
    await click("record-another");
    await key("TEA");
    await until("the count", () => $("playlist-count") !== null);
    await until("the next recording", () => text() === "TEN" && $("reclight") !== null);

    // A miss: the same drill records again, until it is told not to.
    await key("TEE");
    await until("the count to another go", () => $("playlist-again-now") !== null);
    await until("the same drill again", () => $("reclight") !== null);
    expect(text()).toBe("TEN");
    const cancel = [...container.querySelectorAll<HTMLElement>(".recbtns button")].at(-1)!;
    await act(async () => cancel.click());
    await until("the recording to go", () => $("reclight") === null && hasRun());
    expect(kept().steps.map((s) => s.ids.length)).toEqual([1, 1, 0]);

    unmount();
    await mount();
    expect(text()).toBe("TEN");
    await until("its run", () => hasRun());

    await click("playlist-drill-1");
    await until("the first drill's run", () => text() === "TEA" && hasRun());
    expect($("playlist-next")).not.toBeNull();
  }, LONG_MS);

  it("keeps Zen mode up between two drills", async () => {
    await open({ playlistAtGoal: "record", zenMode: true, zenProgress: true });
    await click("record-another");
    const zen = () => document.querySelector("[data-testid='zen']");
    await until("Zen mode", () => zen() !== null);
    const first = zen();
    await key("TEA");
    await until("the next drill", () => document.querySelector("[data-testid='zen-next']") !== null);
    expect(zen()!.getAttribute("data-between")).toBe("true");
    await until("its recording", () => zen()?.getAttribute("data-between") === "false");
    expect(zen()).toBe(first);
    expect(kept().at).toBe(1);
  }, LONG_MS);

  it("goes on from a link with its recordings, or starts over without them", async () => {
    const reload = reloader.reload;
    let reloads = 0;
    reloader.reload = () => void reloads++;
    /** Open a link to the playlist, and answer its sheet with `button`. */
    const follow = async (button: string) => {
      const was = reloads;
      history.replaceState(null, "", `?playlist=${encodePlaylist(LIST)}`);
      const link = openPlaylistLink()!;
      root = createRoot(container);
      const r = root;
      await act(async () => r.render(createElement(PlaylistConfirm, { link, onClose: () => {} })));
      // The sheet is drawn on the body, outside the container.
      await act(async () => document.querySelector<HTMLElement>(`[data-testid="${button}"]`)!.click());
      await until("the reload", () => reloads > was);
      unmount();
      await mount();
    };
    const address = location.href;
    try {
      const run = newRun(LIST);
      const held = { ...takeFrom(caseNamed(CLEAN)), id: "held" };
      await rememberTake({ take: held, audio: new Blob([new Uint8Array(8)]) });
      savePrefs({
        ...loadPrefs(),
        landingSeen: LANDING_VERSION,
        playlistRun: {
          ...run,
          open: false,
          steps: run.steps.map((s, i) => (i === 0 ? { ...s, ids: ["held"], scores: [{ accurate: 90, consistent: 90 }] } : s)),
        },
      });
      await follow("playlist-link-continue");
      await until("its run", () => hasRun());
      expect(kept().steps[0]!.ids).toEqual(["held"]);
      unmount();
      await follow("playlist-link-over");
      expect(text()).toBe("TEA");
      expect(kept().steps.map((s) => s.ids.length)).toEqual([0, 0, 0]);
      expect(hasRun()).toBe(false);
      expect(await recallTakes(["held"])).toEqual([]);
    } finally {
      reloader.reload = reload;
      history.replaceState(null, "", address);
    }
  });

  it("keeps its recordings when newer ones push the old ones out", async () => {
    const take = (id: string, day: number) => ({
      take: { ...takeFrom(caseNamed(CLEAN)), id, recordedAt: `2026-01-${String(day).padStart(2, "0")}T10:00:00+00:00` },
      audio: new Blob([new Uint8Array(8)]),
    });
    await rememberTake(take("old", 1));
    const run = newRun(LIST);
    const score = { accurate: 90, consistent: 90 };
    savePrefs({
      ...loadPrefs(),
      playlistRun: { ...run, steps: run.steps.map((s, i) => (i === 0 ? { ...s, ids: ["held"], scores: [score] } : s)) },
    });
    await rememberTake(take("held", 2));
    for (let day = 3; day < 14; day++) await rememberTake(take(`new-${day}`, day));
    expect((await recallTakes(["old", "held", "new-13"])).map((t) => t.take.id)).toEqual(["held", "new-13"]);
  });
});
