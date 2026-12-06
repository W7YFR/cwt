/* The Vail adapter set to passthrough sends raw paddles, so there is no
 * keying to record. The page says so, not only Settings.
 */

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { installMockVail } from "@/capture/mockVail";

const vail = installMockVail();

const { connectAdapter, disconnectAdapter } = await import("@/capture/adapter");
const { App } = await import("@/ui/App");

beforeAll(async () => {
  localStorage.setItem("cwt:prefs", JSON.stringify({ page: "qso" }));
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      enumerateDevices: vi.fn().mockResolvedValue([]),
      getUserMedia: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    },
  });
  await connectAdapter();
});

afterEach(cleanup);

afterAll(() => {
  disconnectAdapter();
  vail.remove();
  localStorage.clear();
});

describe("the adapter in passthrough", () => {
  it("is not said for a keyer's dits and dahs", async () => {
    render(<App />);
    await waitFor(() => expect(screen.getByTestId("mic-chip").dataset.state).toBe("adapter"));
    act(() => {
      vail.paddle("dit", true);
      vail.paddle("dit", false);
      vail.paddle("dah", true);
      vail.paddle("dah", false);
    });
    expect(screen.queryByTestId("vail-passthrough-banner")).toBeNull();
  });

  it("is said on the page once both paddles are held at once", async () => {
    render(<App />);
    await waitFor(() => expect(screen.getByTestId("mic-chip").dataset.state).toBe("adapter"));
    act(() => {
      vail.paddle("dit", true);
      vail.paddle("dah", true);
      vail.paddle("dit", false);
      vail.paddle("dah", false);
    });
    expect(screen.getByTestId("vail-passthrough-banner")).toBeTruthy();
  });
});
