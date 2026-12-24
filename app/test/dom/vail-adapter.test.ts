/* The Vail adapter's connection, against the stand-in adapter: what it sends
 * the adapter, what it hears back, and what it does when the adapter is
 * unplugged.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { adapterState, connectAdapter, disconnectAdapter, onKey, restoreAdapter, setAdapterSettings } from "@/capture/adapter";
import { installMockVail, type MockVail } from "@/capture/mockVail";
import { loadPrefs, savePrefs, saveSpeed } from "@/io/storage";
import { useAdapterSpeed } from "@/ui/useAdapter";

const until = async (ok: () => boolean, ms = 2000) => {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 10));
  }
};

describe("the Vail adapter", () => {
  let vail: MockVail;
  beforeEach(() => {
    localStorage.clear();
    vail = installMockVail();
  });
  afterEach(() => {
    disconnectAdapter();
    vail.remove();
  });

  it("puts the adapter in MIDI mode and sends it the speed", async () => {
    saveSpeed(20, 20);
    await connectAdapter();
    expect(adapterState().status).toBe("connected");
    expect(vail.keyboard).toBe(false);
    expect(vail.ditMs).toBe(60);
  });

  it("sends the speed as it changes, and the settings as they change", async () => {
    await connectAdapter();
    saveSpeed(30, 30);
    expect(vail.ditMs).toBe(40);
    setAdapterSettings({ keyer: 1 });
    expect(vail.keyer).toBe(1);
  });

  it("sends the settings it keeps on the next connect", async () => {
    setAdapterSettings({ keyer: 2, pitch: 74 });
    await connectAdapter();
    expect(vail.keyer).toBe(2);
    expect(vail.sent).toContainEqual([0xb0, 0x02, 74]);
  });

  it("hears the key", async () => {
    await connectAdapter();
    const heard: boolean[] = [];
    const drop = onKey((down) => heard.push(down));
    vail.press(true);
    vail.press(false);
    drop();
    expect(heard).toEqual([true, false]);
  });

  it("hears a keyer's dits on note 1 and dahs on note 2, one at a time", async () => {
    await connectAdapter();
    const heard: boolean[] = [];
    const drop = onKey((down) => heard.push(down));
    vail.paddle("dit", true);
    vail.paddle("dit", false);
    vail.paddle("dah", true);
    vail.paddle("dah", false);
    drop();
    expect(heard).toEqual([true, false, true, false]);
    expect(adapterState().passthrough).toBe(false);
  });

  it("takes two notes down at once as passthrough, and keys while either is down", async () => {
    await connectAdapter();
    const heard: boolean[] = [];
    const drop = onKey((down) => heard.push(down));
    vail.paddle("dit", true);
    vail.paddle("dah", true);
    vail.paddle("dit", false);
    vail.paddle("dah", false);
    drop();
    expect(adapterState().passthrough).toBe(true);
    expect(heard).toEqual([true, false]);
  });

  it("places a key message stamped on another clock at now", async () => {
    await connectAdapter();
    const times: number[] = [];
    const drop = onKey((_down, at) => times.push(at));
    const before = performance.now();
    vail.press(true, Date.now());
    vail.press(false, Date.now());
    drop();
    expect(times).toHaveLength(2);
    for (const at of times) expect(Math.abs(at - before)).toBeLessThan(100);
  });

  it("puts the adapter back in keyboard mode on disconnect", async () => {
    await connectAdapter();
    disconnectAdapter();
    expect(vail.keyboard).toBe(true);
    expect(adapterState().status).toBe("off");
  });

  it("says so when no adapter answers", async () => {
    vail.remove();
    vail = installMockVail({ answers: false });
    await connectAdapter();
    expect(adapterState().status).toBe("none");
  });

  describe("after a reload", () => {
    const granted = (state: string) =>
      Object.defineProperty(navigator, "permissions", {
        configurable: true,
        value: { query: vi.fn().mockResolvedValue({ state }) },
      });
    afterEach(() => {
      Object.defineProperty(navigator, "permissions", { configurable: true, value: undefined });
    });

    it("connects again to the port it had, with MIDI already allowed", async () => {
      granted("granted");
      savePrefs({ ...loadPrefs(), vail: { connected: true, port: "Seeed XIAO M0 (mock Vail adapter)" } });
      restoreAdapter();
      await until(() => adapterState().status === "connected");
    });

    it("asks for nothing when MIDI is not already allowed", async () => {
      granted("prompt");
      savePrefs({ ...loadPrefs(), vail: { connected: true, port: "Seeed XIAO M0 (mock Vail adapter)" } });
      restoreAdapter();
      await until(() => adapterState().status === "off");
      expect(vail.sent).toEqual([]);
    });

    it("draws the adapter while it connects only when the last connect found it", async () => {
      granted("granted");
      savePrefs({ ...loadPrefs(), vail: { connected: true, port: "Seeed XIAO M0 (mock Vail adapter)" } });
      restoreAdapter();
      expect(adapterState().status).toBe("looking");
      await until(() => adapterState().status === "connected");

      // The adapter is unplugged, and the next load does not find it.
      disconnectAdapter();
      savePrefs({ ...loadPrefs(), vail: { connected: true, port: "Some other device" } });
      restoreAdapter();
      await until(() => adapterState().status === "none");

      // The load after that shows the microphone until the adapter answers.
      disconnectAdapter();
      savePrefs({ ...loadPrefs(), vail: { connected: true, port: "Seeed XIAO M0 (mock Vail adapter)" } });
      restoreAdapter();
      expect(adapterState().status).toBe("off");
      await until(() => adapterState().status === "connected");
    });

    it("sends nothing to a port it did not connect to before", async () => {
      granted("granted");
      savePrefs({ ...loadPrefs(), vail: { connected: true, port: "Some other device" } });
      restoreAdapter();
      await until(() => adapterState().status === "none");
      expect(vail.sent).toEqual([]);
    });
  });

  it("keys at a page's own speed while the page is open, and at the saved speed after", async () => {
    saveSpeed(20, 20);
    // A session on the Send page at 25 wpm, which keeps its speed unsaved.
    const page = renderHook(({ wpm }) => useAdapterSpeed(wpm), { initialProps: { wpm: 25 } });
    await act(() => connectAdapter());
    expect(vail.ditMs).toBe(48);
    page.rerender({ wpm: 30 });
    expect(vail.ditMs).toBe(40);
    page.unmount();
    expect(vail.ditMs).toBe(60);
  });

  it("connects again when the adapter is plugged in again", async () => {
    await connectAdapter();
    vail.unplug();
    expect(adapterState().status).toBe("lost");
    vail.plug();
    await until(() => adapterState().status === "connected");
    expect(vail.keyboard).toBe(false);
  });
});
