/* The Vail adapter's part of Settings, against the stand-in adapter: Connect,
 * the question of where the sidetone plays, the adapter's settings, and the
 * header chip while it is connected.
 */

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installMockVail, type MockVail } from "@/capture/mockVail";

// In before the adapter's module reads whether the browser has MIDI.
let vail: MockVail = installMockVail();

const { adapterState, disconnectAdapter } = await import("@/capture/adapter");
const { VailAdapterGroups } = await import("@/ui/VailAdapter");
const { SettingsForm } = await import("@/ui/Controls");
const { MicChip } = await import("@/ui/SettingsDrawer");
const { loadPrefs, saveSpeed } = await import("@/io/storage");

function panel() {
  return render(
    <SettingsForm>
      <VailAdapterGroups />
    </SettingsForm>,
  );
}

async function connect(): Promise<void> {
  fireEvent.click(screen.getByTestId("vail-connect"));
  await waitFor(() => expect(screen.getByTestId("vail-connected")).toBeTruthy());
}

beforeEach(() => {
  localStorage.clear();
  vail.remove();
  vail = installMockVail();
});

afterEach(() => {
  act(() => disconnectAdapter());
  cleanup();
});

describe("connecting", () => {
  it("connects and shows the adapter's settings", async () => {
    panel();
    await connect();
    expect(adapterState().status).toBe("connected");
    expect(vail.keyboard).toBe(false);
    expect(screen.getByTestId("vail-badge")).toBeTruthy();
    // The device's name is on the page, not in a tip only a pointer shows.
    expect(screen.getByTestId("vail-badge")).not.toHaveAttribute("tabindex");
    expect(screen.getByTestId("vail-port")).toBeTruthy();
  });

  it("says so when no adapter answers", async () => {
    vail.remove();
    vail = installMockVail({ answers: false });
    panel();
    fireEvent.click(screen.getByTestId("vail-connect"));
    await waitFor(() => expect(screen.getByTestId("vail-status").dataset.status).toBe("none"));
  });

  it("disconnects, and the adapter is back in keyboard mode", async () => {
    panel();
    await connect();
    fireEvent.click(screen.getByTestId("vail-tone-pick").querySelector("[data-value=adapter]")!);
    fireEvent.click(screen.getByTestId("vail-disconnect"));
    expect(vail.keyboard).toBe(true);
    expect(screen.getByTestId("vail-connect")).toBeTruthy();
  });
});

describe("where the sidetone plays", () => {
  it("is asked on the first connect, and the choice sets both switches", async () => {
    panel();
    await connect();
    expect(screen.getByTestId("vail-tone-dialog")).toBeTruthy();
    fireEvent.click(screen.getByTestId("vail-tone-pick").querySelector("[data-value=computer]")!);
    expect(screen.queryByTestId("vail-tone-dialog")).toBeNull();
    expect(loadPrefs().vail).toMatchObject({ buzzer: false, computerTone: true, toneChosen: true });
    expect(vail.sent).toContainEqual([0xb0, 0x05, 0x00]);
    expect((document.getElementById("vail-buzzer") as HTMLInputElement).checked).toBe(false);
    expect((document.getElementById("vail-computer-tone") as HTMLInputElement).checked).toBe(true);
  });

  it("is not asked again once chosen", async () => {
    panel();
    await connect();
    fireEvent.click(screen.getByTestId("vail-tone-pick").querySelector("[data-value=adapter]")!);
    fireEvent.click(screen.getByTestId("vail-disconnect"));
    await connect();
    expect(screen.queryByTestId("vail-tone-dialog")).toBeNull();
  });

  it("is asked again on the next connect when closed without a choice", async () => {
    panel();
    await connect();
    fireEvent.keyDown(screen.getByTestId("vail-tone-dialog"), { key: "Escape" });
    expect(screen.queryByTestId("vail-tone-dialog")).toBeNull();
    expect(loadPrefs().vail?.toneChosen).toBeUndefined();
    expect(loadPrefs().vail?.buzzer).toBeUndefined();
    fireEvent.click(screen.getByTestId("vail-disconnect"));
    await connect();
    expect(screen.getByTestId("vail-tone-dialog")).toBeTruthy();
  });
});

describe("the adapter's settings", () => {
  beforeEach(async () => {
    panel();
    await connect();
    fireEvent.click(screen.getByTestId("vail-tone-pick").querySelector("[data-value=adapter]")!);
  });

  it("sends each one as it changes", () => {
    fireEvent.change(document.getElementById("vail-keyer")!, { target: { value: "1" } });
    fireEvent.change(document.getElementById("vail-swap")!, { target: { value: "64" } });
    fireEvent.change(document.getElementById("vail-pitch")!, { target: { value: "74" } });
    expect(vail.keyer).toBe(1);
    expect(vail.sent).toContainEqual([0xb0, 0x03, 64]);
    expect(vail.sent).toContainEqual([0xb0, 0x02, 74]);
    expect(loadPrefs().vail).toMatchObject({ keyer: 1, swap: 64, pitch: 74 });
  });

  it("sends nothing for a setting left as the adapter has it", () => {
    expect(vail.sent.some(([status]) => status === 0xc0)).toBe(false);
    expect(vail.sent.some(([status, cc]) => status === 0xb0 && (cc === 2 || cc === 3))).toBe(false);
  });

  it("shows the speed the adapter keys at", () => {
    act(() => saveSpeed(35, 35));
    expect(screen.getByTestId("vail-speed").dataset.wpm).toBe("35.3");
    expect(vail.ditMs).toBe(34);
  });

  it("says so when the adapter's keyer is passthrough, until a keyer is chosen", () => {
    act(() => {
      vail.paddle("dit", true);
      vail.paddle("dah", true);
    });
    expect(screen.getByTestId("vail-passthrough")).toBeTruthy();
    fireEvent.change(document.getElementById("vail-keyer")!, { target: { value: "8" } });
    expect(screen.queryByTestId("vail-passthrough")).toBeNull();
  });
});

describe("the header chip", () => {
  it("names the adapter while the next take records from it", () => {
    render(<MicChip devices={[]} deviceId={undefined} profiles={[]} profileId={undefined} keyed />);
    expect(screen.getByTestId("mic-chip").dataset.state).toBe("adapter");
  });
});
