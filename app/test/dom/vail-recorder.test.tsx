/* Recording from the Vail adapter: a page that grades your sending records
 * from the adapter while it is connected, with no microphone, and the take
 * reads back as what was keyed.
 */

import { act, renderHook, waitFor } from "@testing-library/react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { installMockVail } from "@/capture/mockVail";

const vail = installMockVail();

const { connectAdapter, disconnectAdapter } = await import("@/capture/adapter");
const { useRecorder } = await import("@/ui/useRecorder");
const { saveSpeed } = await import("@/io/storage");
const { segmentsFrom } = await import("@/dsp");
const { decodeSegments } = await import("@/timing");
const { ADAPTER_SOURCE } = await import("@/types");

/** Let the device list the hook reads on mount come back. */
const settle = () => act(() => new Promise((r) => setTimeout(r, 0)));

beforeAll(async () => {
  localStorage.clear();
  saveSpeed(25, 25);
  await connectAdapter();
});

afterAll(() => {
  disconnectAdapter();
  vail.remove();
});

describe("a page that grades your sending", () => {
  it("records from the adapter, with nothing to ask", async () => {
    const { result } = renderHook(() => useRecorder({ deviceId: undefined, adapter: true, onClip: () => {}, onError: () => {} }));
    await settle();
    expect(result.current.keyed).toBe(true);
    expect(result.current.needAccess).toBe(false);
    expect(result.current.blocked).toBe(false);
    expect(result.current.probing).toBe(false);
  });

  it("hands back a take of what was keyed, from the adapter", async () => {
    const onClip = vi.fn();
    const onError = vi.fn();
    const { result } = renderHook(() => useRecorder({ deviceId: undefined, adapter: true, onClip, onError }));
    await act(() => result.current.start());
    await waitFor(() => expect(result.current.recorder).not.toBeNull());
    expect(result.current.recorder!.rate).toBe(8000);
    await act(() => vail.key("PARIS"));
    // Past the render's hold, so the last mark is in.
    await act(() => new Promise((r) => setTimeout(r, 150)));
    await act(() => result.current.finish());
    expect(onError).not.toHaveBeenCalled();
    expect(onClip).toHaveBeenCalledTimes(1);
    const [clip, source] = onClip.mock.calls[0]!;
    expect(source).toBe(ADAPTER_SOURCE);
    const { segments } = segmentsFrom(clip.samples, clip.rate);
    expect(decodeSegments(segments, { targetWpm: 25 }).text).toBe("PARIS");
  });

  it("follows the take while it runs, and starts it over", async () => {
    const { result } = renderHook(() => useRecorder({ deviceId: undefined, adapter: true, onClip: () => {}, onError: () => {} }));
    await act(() => result.current.start());
    await waitFor(() => expect(result.current.recorder).not.toBeNull());
    await act(() => new Promise((r) => setTimeout(r, 200)));
    const rec = result.current.recorder!;
    expect(rec.elapsed()).toBeGreaterThan(0);
    expect(rec.since(0).length).toBe(Math.round(rec.elapsed() * rec.rate));
    act(() => result.current.restart());
    expect(rec.restarts()).toBe(1);
    expect(rec.elapsed()).toBe(0);
    await act(() => result.current.discard());
    expect(result.current.recorder).toBeNull();
  });
});

describe("a page that listens to the air", () => {
  it("does not record from the adapter", async () => {
    const { result } = renderHook(() => useRecorder({ deviceId: undefined, onClip: () => {}, onError: () => {} }));
    await settle();
    expect(result.current.keyed).toBe(false);
  });
});
