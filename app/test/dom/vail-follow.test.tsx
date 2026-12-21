/* The Vail adapter connected or gone during a take: a page that asks to
 * follow it moves the take to the input in use now, with no stop between.
 * A page that does not ask keeps the take where it began.
 */

import { act, renderHook, waitFor } from "@testing-library/react";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { installMockVail } from "@/capture/mockVail";

vi.mock("@/capture/mic", async (real) => (await import("../qso-fakes")).fakeMic(await real()));

const vail = installMockVail();

const { connectAdapter, disconnectAdapter } = await import("@/capture/adapter");
const { useRecorder } = await import("@/ui/useRecorder");
const { saveSpeed } = await import("@/io/storage");

beforeEach(() => {
  localStorage.clear();
  saveSpeed(25, 25);
  disconnectAdapter();
});

afterAll(() => {
  disconnectAdapter();
  vail.remove();
});

describe("a take that follows the adapter", () => {
  it("moves to the adapter when it connects, and back when it goes", async () => {
    const onError = vi.fn();
    const { result } = renderHook(() =>
      useRecorder({ deviceId: undefined, adapter: true, follow: true, onClip: () => {}, onError }),
    );
    await act(() => result.current.start());
    await waitFor(() => expect(result.current.recorder).not.toBeNull());
    const mic = result.current.recorder!;
    expect(result.current.keyed).toBe(false);

    await act(() => connectAdapter());
    await waitFor(() => expect(result.current.keyed).toBe(true));
    const keyed = result.current.recorder;
    expect(keyed).not.toBeNull();
    expect(keyed).not.toBe(mic);

    act(() => disconnectAdapter());
    await waitFor(() => expect(result.current.keyed).toBe(false));
    expect(result.current.recorder).not.toBeNull();
    expect(result.current.recorder).not.toBe(keyed);
    expect(onError).not.toHaveBeenCalled();

    await act(() => result.current.discard());
  });

  it("does not come back after the take stops", async () => {
    const { result } = renderHook(() =>
      useRecorder({ deviceId: undefined, adapter: true, follow: true, onClip: () => {}, onError: () => {} }),
    );
    await act(() => result.current.start());
    await waitFor(() => expect(result.current.recorder).not.toBeNull());
    await act(async () => {
      const connecting = connectAdapter();
      await result.current.discard();
      await connecting;
    });
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(result.current.recorder).toBeNull();
  });
});

describe("a take that does not follow the adapter", () => {
  it("stays on the microphone", async () => {
    const { result } = renderHook(() => useRecorder({ deviceId: undefined, adapter: true, onClip: () => {}, onError: () => {} }));
    await act(() => result.current.start());
    await waitFor(() => expect(result.current.recorder).not.toBeNull());
    const mic = result.current.recorder!;
    await act(() => connectAdapter());
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(result.current.recorder).toBe(mic);
    expect(result.current.keyed).toBe(false);
    await act(() => result.current.discard());
  });
});
