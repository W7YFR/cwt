/* The Vail adapter's connection, against the stand-in adapter: what it sends
 * the adapter, what it hears back, and what it does when the adapter is
 * unplugged.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { adapterState, connectAdapter, disconnectAdapter, onKey, restoreAdapter, setAdapterSettings } from "@/capture/adapter";
import { installMockVail, type MockVail } from "@/capture/mockVail";
import { loadPrefs, savePrefs, saveSpeed } from "@/io/storage";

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

    it("sends nothing to a port it did not connect to before", async () => {
      granted("granted");
      savePrefs({ ...loadPrefs(), vail: { connected: true, port: "Some other device" } });
      restoreAdapter();
      await until(() => adapterState().status === "none");
      expect(vail.sent).toEqual([]);
    });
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
