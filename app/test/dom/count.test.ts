// @vitest-environment-options {"url":"https://w7yfr.github.io/cwt/?settings=abc"}
/* What visit counts go out in one load, and what each names. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The paths, events and referrers of the counts sent. */
function sentCounts(beacon: ReturnType<typeof vi.fn>): Array<{ p: string | null; e: string | null; r: string | null }> {
  return beacon.mock.calls.map(([u]) => {
    const q = new URL(u as string).searchParams;
    return { p: q.get("p"), e: q.get("e"), r: q.get("r") };
  });
}

/** The paths of the counts sent. */
const paths = (beacon: ReturnType<typeof vi.fn>) => sentCounts(beacon).map((c) => c.p);

/** A fresh load of the module, so nothing counted before carries over. */
const fresh = async () => (await import("@/io/usage")).usage;

describe("visit counts", () => {
  let beacon: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("DEV", false);
    beacon = vi.fn(() => true);
    Object.defineProperty(navigator, "sendBeacon", { value: beacon, configurable: true });
    Object.defineProperty(document, "referrer", { value: "https://www.youtube.com/watch?v=x", configurable: true });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("count each page once per load and each event each time, under cwt", async () => {
    const usage = await fresh();
    usage.linkOpened("settings");
    usage.page("practice");
    usage.page("qso");
    usage.page("practice");
    usage.linkOpened("settings");
    usage.ragChewOn();
    expect(sentCounts(beacon)).toEqual([
      { p: "cwt/settings-link", e: "true", r: null },
      { p: "/cwt/send", e: null, r: "https://www.youtube.com" },
      { p: "/cwt/qso", e: null, r: null },
      { p: "cwt/settings-link", e: "true", r: null },
      { p: "cwt/rag-chew-on", e: "true", r: null },
    ]);
  });

  it("count the input and the adapter's key once per load", async () => {
    const usage = await fresh();
    usage.recording("mic");
    usage.recording("mic");
    usage.recording("vail", 1);
    usage.recording("vail", 1);
    usage.graded("take.wav");
    usage.graded("take.wav");
    expect(paths(beacon)).toEqual(["cwt/input-mic", "cwt/input-vail", "cwt/key-straight", "cwt/send-graded", "cwt/input-file", "cwt/send-graded"]);
  });

  it("name what happened: a QSO, a share, the adapter and the model", async () => {
    const usage = await fresh();
    usage.qsoDone(true);
    usage.shared("practice", "copy");
    usage.shared("colors", "share");
    usage.shared("playlist", "copy");
    usage.linkOpened("playlist");
    usage.adapter("looking", "vail");
    usage.adapter("refused", "vail");
    usage.model({ kind: "no-gpu" });
    usage.model({ kind: "no-gpu" });
    usage.model({ kind: "failed", why: "space", error: "" });
    expect(paths(beacon)).toEqual([
      "cwt/qso-done",
      "cwt/rag-chew-done",
      "cwt/share-settings-send-copy",
      "cwt/share-colors-share",
      "cwt/share-playlist-copy",
      "cwt/playlist-link",
      "cwt/vail-failed",
      "cwt/rag-chew-no-gpu",
      "cwt/rag-chew-failed-space",
    ]);
  });

  it("count Zen mode turned on, not a page that opens with it on", async () => {
    const usage = await fresh();
    usage.zen(true);
    usage.zen(false);
    usage.zen(true);
    usage.zen(true);
    expect(paths(beacon)).toEqual(["cwt/zen-on"]);
  });

  it("never send the page's own address or its share link", async () => {
    const usage = await fresh();
    usage.page("copy");
    expect(beacon.mock.calls[0]![0]).not.toMatch(/settings|abc|github\.io/);
  });

  it("give the window's width", async () => {
    Object.defineProperty(window, "innerWidth", { value: 390, configurable: true });
    const usage = await fresh();
    usage.page("echo");
    expect(new URL(beacon.mock.calls[0]![0] as string).searchParams.get("s")).toBe("390");
  });

  it("send nothing on the dev server", async () => {
    vi.stubEnv("DEV", true);
    const usage = await fresh();
    usage.page("echo");
    expect(beacon).not.toHaveBeenCalled();
  });
});
