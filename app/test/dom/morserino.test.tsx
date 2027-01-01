/* The Morserino, against the stand-in: offered only once it is turned on, the
 * setup steps before the first connect, a take keyed on it, and what happens
 * as it leaves CW Keyer and comes back.
 */

import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installMockMorserino, type MockMorserino } from "@/capture/mockMorserino";

// In before the adapter's module reads whether the browser has MIDI.
let m: MockMorserino = installMockMorserino();

const { adapterState, connectAdapter, disconnectAdapter, onKey, restoreAdapter } = await import("@/capture/adapter");
const { setMorserino } = await import("@/devtools");
const { segmentsFrom } = await import("@/dsp");
const { loadPrefs, savePrefs, saveSpeed } = await import("@/io/storage");
const { decodeSegments } = await import("@/timing");
const { MORSERINO_SOURCE } = await import("@/types");
const { SettingsForm } = await import("@/ui/Controls");
const { MorserinoGroups } = await import("@/ui/Morserino");
const { VailAdapterGroups } = await import("@/ui/VailAdapter");
const { useRecorder } = await import("@/ui/useRecorder");

const panel = () =>
  render(
    <SettingsForm>
      <VailAdapterGroups />
      <MorserinoGroups />
    </SettingsForm>,
  );
const status = () => screen.getByTestId("morserino-status").dataset.status;
const connected = () => waitFor(() => expect(adapterState().status).toBe("connected"));

beforeEach(() => {
  localStorage.clear();
  m.remove();
  m = installMockMorserino();
  setMorserino(true);
});

afterEach(() => {
  act(() => disconnectAdapter());
  cleanup();
});

describe("the switch", () => {
  it("leaves the Morserino out of Settings until it is turned on", () => {
    act(() => setMorserino(false));
    panel();
    expect(screen.queryByTestId("morserino")).toBeNull();
    act(() => setMorserino(true));
    expect(screen.getByTestId("morserino")).toBeTruthy();
  });

  it("does not connect again on load once it is turned off", () => {
    savePrefs({ morserino: { connected: true } });
    act(() => setMorserino(false));
    restoreAdapter();
    expect(adapterState().status).toBe("off");
  });
});

describe("connecting", () => {
  it("shows the setup steps until it has connected once", async () => {
    panel();
    fireEvent.click(screen.getByTestId("morserino-connect"));
    fireEvent.click(screen.getByTestId("morserino-setup-cancel"));
    expect(adapterState().status).toBe("off");
    fireEvent.click(screen.getByTestId("morserino-connect"));
    fireEvent.click(screen.getByTestId("morserino-setup-connect"));
    await connected();
    fireEvent.click(screen.getByTestId("morserino-disconnect"));
    expect(screen.getByTestId("morserino-steps")).toBeTruthy();
    fireEvent.click(screen.getByTestId("morserino-connect"));
    expect(screen.queryByTestId("morserino-setup")).toBeNull();
    await connected();
  });

  it("sends the Morserino nothing, and bars the Vail adapter's Connect", async () => {
    panel();
    await act(() => connectAdapter(false, "morserino"));
    act(() => saveSpeed(30, 30));
    expect(screen.getByTestId("morserino-speed").dataset.wpm).toBe("30");
    expect(screen.getByTestId<HTMLButtonElement>("vail-connect").disabled).toBe(true);
    act(() => disconnectAdapter());
    expect(m.sent).toEqual([]);
  });

  it("finishes when CW Keyer starts, if it was not running", async () => {
    m.remove();
    m = installMockMorserino({ inKeyer: false });
    panel();
    await act(() => connectAdapter(false, "morserino"));
    expect(status()).toBe("none");
    act(() => m.startKeyer());
    await connected();
  });

  it("connects again after it leaves CW Keyer and comes back", async () => {
    panel();
    await act(() => connectAdapter(false, "morserino"));
    act(() => m.leaveKeyer());
    expect(status()).toBe("lost");
    act(() => m.startKeyer());
    await connected();
  });

  it("connects again on load, and only one of the two devices is kept", async () => {
    savePrefs({ vail: { connected: true } });
    await connectAdapter(false, "morserino");
    expect(loadPrefs().vail?.connected).toBe(false);
    expect(loadPrefs().morserino?.connected).toBe(true);
  });
});

describe("keying", () => {
  it("is one key-down and one key-up for the two notes it sends", async () => {
    await connectAdapter(false, "morserino");
    const heard: boolean[] = [];
    const drop = onKey((down) => heard.push(down));
    m.press(true);
    m.press(false);
    drop();
    expect(heard).toEqual([true, false]);
    expect(adapterState().passthrough).toBe(false);
  });

  it("says so when it sends paddles, and keys nothing", async () => {
    panel();
    await act(() => connectAdapter(false, "morserino"));
    const heard = vi.fn();
    const drop = onKey(heard);
    act(() => m.paddle("dit", true));
    drop();
    expect(heard).not.toHaveBeenCalled();
    expect(screen.getByTestId("morserino-paddles")).toBeTruthy();
  });

  it("reads back as what was keyed, in a take from the Morserino", async () => {
    await connectAdapter(false, "morserino");
    const onClip = vi.fn();
    const { result } = renderHook(() => useRecorder({ deviceId: undefined, adapter: true, onClip, onError: () => {} }));
    await act(() => result.current.start());
    await waitFor(() => expect(result.current.recorder).not.toBeNull());
    await act(() => m.key("PARIS", 25));
    await act(() => new Promise((r) => setTimeout(r, 150)));
    await act(() => result.current.finish());
    const [clip, source] = onClip.mock.calls[0]!;
    expect(source).toBe(MORSERINO_SOURCE);
    const { segments } = segmentsFrom(clip.samples, clip.rate);
    expect(decodeSegments(segments, { targetWpm: 25 }).text).toBe("PARIS");
  });
});
