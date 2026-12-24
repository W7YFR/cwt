/* Settings, the toolbar's quick settings, and Help: the shell every page
 * shares. A page's tabs come first, then the app's; a chip opens its own
 * setting and its tab; Help holds the page's guide and its keys. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MicChip, PageSettings, SettingsButton, SettingsDrawer, SettingsProvider } from "@/ui/SettingsDrawer";
import { QuickChip, Toolbar } from "@/ui/Toolbar";
import { PageHelp } from "@/ui/Help";
import { modalOpen } from "@/ui/Modal";
import { ChoiceGroup, MicrophoneGroup, Section } from "@/ui/Controls";
import { ResetSettings } from "@/ui/Settings";
import { setOneKeys } from "@/ui/oneKeys";
import { savePrefs } from "@/io/storage";

/** A page in the shell: a choice in a chip and on its own tab. */
function Page({ locked = false }: { locked?: boolean }) {
  const [v, setV] = useState("a");
  const choice = (
    <Section name="pick" title="Pick">
      <div className="panelgroups">
        <ChoiceGroup
          id="pick"
          label="Pick"
          value={v}
          options={[
            { value: "a", label: "A", note: "A short note." },
            { value: "b", label: "B", note: "A much longer note, about twice the length of the other." },
          ]}
          onChange={setV}
        />
      </div>
    </Section>
  );
  return (
    <>
      <header>
        <MicChip devices={[{ deviceId: "x", label: "Desk mic" }]} deviceId="x" profiles={[]} profileId={undefined} />
        <PageHelp
          title="Test"
          guide={<p data-testid="guide-text">How the page works.</p>}
          keys={[{ heading: "Keys", rows: [{ keys: [["R"]], does: "Record" }] }]}
        />
        <SettingsButton />
        <Toolbar
          actions={<button>Go</button>}
          chips={
            <QuickChip id="pick" label="Pick" value={v.toUpperCase()} widest="B" tab="page" locked={locked}>
              {choice}
            </QuickChip>
          }
        />
      </header>
      <PageSettings
        locked={locked}
        tabs={[
          { id: "page", label: "Test", scope: "Only on the test page.", content: choice },
          { id: "sound", label: "Sound", content: <p data-testid="sound-tab">sound</p> },
        ]}
      />
    </>
  );
}

function shell(locked = false) {
  return render(
    <SettingsProvider>
      <Page locked={locked} />
      <SettingsDrawer app={(tab) => <p data-testid="app-tab">{tab}</p>} />
    </SettingsProvider>,
  );
}

// Settings comes back open after a reload, so each test starts from none.
beforeEach(() => localStorage.clear());

const tabs = () => [...document.querySelectorAll("[data-testid='settings-tab'] [role='tab']")].map((t) => t.getAttribute("data-tab"));

describe("Settings", () => {
  it("opens a tab saved as Reset, from before it was System, as System", async () => {
    savePrefs({ settingsOpen: true, settingsTab: "reset" });
    shell();
    const selected = document.querySelector("[data-testid='settings-tab'] [aria-selected='true']");
    expect(selected?.getAttribute("data-tab")).toBe("system");
  });

  it("shows the page's tabs, then the app's, with a line between them", async () => {
    const user = userEvent.setup();
    shell();
    await user.click(screen.getByTestId("panel-toggle"));
    expect(tabs()).toEqual(["page", "sound", "microphone", "you", "friends", "drills", "system"]);
    const sep = document.querySelector("[data-testid='settings-tab'] .tabsep")!;
    expect(sep.previousElementSibling!.getAttribute("data-tab")).toBe("sound");
    expect(sep.nextElementSibling!.getAttribute("data-tab")).toBe("microphone");
  });

  it("says where each tab's settings apply", async () => {
    const user = userEvent.setup();
    shell();
    await user.click(screen.getByTestId("panel-toggle"));
    expect(document.querySelector(".drawerscope")!.textContent).toBe("Only on the test page.");
    await user.click(document.querySelector("[data-tab='you']")!);
    expect(document.querySelector(".drawerscope")!.textContent).toBe("The same on every page.");
  });

  it("dims the page's tabs while recording, and leaves the app's", async () => {
    const user = userEvent.setup();
    shell(true);
    await user.click(screen.getByTestId("panel-toggle"));
    expect(document.querySelector(".drawerslot")).toHaveAttribute("inert");
    expect(document.querySelector(".drawerlock")).not.toBeNull();
    await user.click(document.querySelector("[data-tab='drills']")!);
    expect(document.querySelector(".drawerslot")).not.toHaveAttribute("inert");
  });

  it("comes back after a reload as it was: open, at the same tab", async () => {
    const user = userEvent.setup();
    const first = shell();
    await user.click(screen.getByTestId("panel-toggle"));
    await user.click(document.querySelector("[role='tab'][data-tab='friends']")!);
    first.unmount();
    const second = shell();
    expect(screen.getByTestId("settings")).toBeTruthy();
    expect(document.querySelector("[role='tab'][aria-selected='true']")!.getAttribute("data-tab")).toBe("friends");
    await user.click(screen.getByTestId("panel-toggle"));
    second.unmount();
    shell();
    expect(screen.queryByTestId("settings")).toBeNull();
  });

  it("keeps the page's keys off while open", async () => {
    const user = userEvent.setup();
    shell();
    expect(modalOpen()).toBe(false);
    await user.click(screen.getByTestId("panel-toggle"));
    expect(modalOpen()).toBe(true);
  });

  it("closes on Esc", async () => {
    const user = userEvent.setup();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      shell();
      await user.click(screen.getByTestId("panel-toggle"));
      expect(screen.getByTestId("settings")).toBeTruthy();
      await user.keyboard("{Escape}");
      await act(async () => {
        vi.advanceTimersByTime(200);
      });
      expect(screen.queryByTestId("settings")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves Esc in a dialog over it to the dialog", async () => {
    const user = userEvent.setup();
    render(
      <SettingsProvider>
        <Page />
        <SettingsDrawer app={(tab) => (tab === "system" ? <ResetSettings /> : null)} />
      </SettingsProvider>,
    );
    await user.click(screen.getByTestId("panel-toggle"));
    await user.click(document.querySelector("[data-tab='system']")!);
    await user.click(screen.getByTestId("reset-settings"));
    expect(screen.getByTestId("reset-dialog")).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByTestId("reset-dialog")).toBeNull();
    expect(modalOpen()).toBe(true);
    expect(document.activeElement).toBe(screen.getByTestId("reset-settings"));
  });
});

describe("a quick setting", () => {
  it("opens its setting under the chip, and its tab from More in Settings", async () => {
    const user = userEvent.setup();
    shell();
    await user.click(screen.getByTestId("chip-pick"));
    const pop = screen.getByTestId("pop-pick");
    await user.click(pop.querySelector("button[aria-pressed='false']")!);
    expect(screen.getByTestId("chip-pick").textContent).toContain("B");
    await user.click(screen.getByRole("button", { name: /more in settings/i }));
    expect(screen.queryByTestId("pop-pick")).toBeNull();
    expect(screen.getByTestId("settings")).toBeTruthy();
    expect(document.querySelector("[data-tab='page']")).toHaveAttribute("aria-selected", "true");
  });

  it("is off while recording", () => {
    shell(true);
    expect(screen.getByTestId("chip-pick")).toBeDisabled();
  });

  it("keeps room for its widest value, so the chips beside it do not move", () => {
    shell();
    const value = screen.getByTestId("chip-pick").querySelector<HTMLElement>(".chipvalue")!;
    expect(value.style.minWidth).toBe("1ch");
  });
});

describe("a choice's note", () => {
  it("keeps every choice's note in one place, so the row does not change height", async () => {
    const user = userEvent.setup();
    shell();
    await user.click(screen.getByTestId("panel-toggle"));
    const notes = [...document.querySelectorAll("#pick-note > span")];
    expect(notes).toHaveLength(2);
    expect(notes.map((n) => n.getAttribute("data-on"))).toEqual(["true", "false"]);
  });
});

describe("the microphone chip", () => {
  it("names the input and opens Settings at Microphone", async () => {
    const user = userEvent.setup();
    shell();
    const chip = screen.getByTestId("mic-chip");
    expect(chip.textContent).toContain("Desk mic");
    expect(chip.getAttribute("data-state")).toBe("none");
    await user.click(chip);
    expect(screen.getByTestId("app-tab").textContent).toBe("microphone");
  });

  const chip = (devices: { deviceId: string; label: string }[], deviceId = "d1") =>
    render(
      <SettingsProvider>
        <MicChip devices={devices} deviceId={deviceId} profiles={[]} profileId={undefined} />
      </SettingsProvider>,
    );

  it("shows the input it last named until the browser lists the inputs", () => {
    const first = chip([{ deviceId: "d1", label: "Desk mic" }]);
    first.unmount();
    // A reload, or another page: the list is empty for a moment.
    const next = chip([]);
    expect(screen.getByTestId("mic-chip").textContent).toContain("Desk mic");
    next.unmount();
    // Another input picked: its name is not known yet.
    chip([], "d2");
    expect(screen.getByTestId("mic-chip").textContent).not.toContain("Desk mic");
  });

  it("keeps the input's name when the browser lists it with no name", () => {
    chip([{ deviceId: "d1", label: "Desk mic" }]).unmount();
    // No permission on this load: the browser gives a blank name, which the app calls "Input 1".
    chip([{ deviceId: "d1", label: "Input 1" }]);
    const text = screen.getByTestId("mic-chip").textContent;
    expect(text).toContain("Desk mic");
    expect(text).not.toContain("Input 1");
  });

  it("never brings back a blank name it kept before", () => {
    // Kept by an earlier version of the app, before the microphone was allowed.
    localStorage.setItem("cwt:mic-label", JSON.stringify({ deviceId: "d1", label: "Input 1" }));
    chip([]);
    expect(screen.getByTestId("mic-chip").textContent).not.toContain("Input 1");
  });

  it("names no input before the microphone is allowed, and opens Settings at Input", async () => {
    const user = userEvent.setup();
    chip([{ deviceId: "d1", label: "Desk mic" }]).unmount();
    render(
      <SettingsProvider>
        <MicChip ask devices={[{ deviceId: "", label: "Input 1" }]} deviceId="d1" profiles={[]} profileId={undefined} />
        <SettingsButton />
      </SettingsProvider>,
    );
    const chipEl = screen.getByTestId("mic-chip");
    expect(chipEl.getAttribute("data-state")).toBe("ask");
    expect(chipEl.textContent).not.toContain("Desk mic");
    expect(chipEl.textContent).not.toContain("Input 1");
    await user.click(chipEl);
    expect(screen.getByTestId("panel-toggle").getAttribute("aria-expanded")).toBe("true");
  });
});

describe("the microphone picker in Settings", () => {
  it("asks for the microphone, and lists no inputs, before it is allowed", async () => {
    const user = userEvent.setup();
    const onAllow = vi.fn();
    render(
      <MicrophoneGroup
        devices={[{ deviceId: "", label: "Input 1" }, { deviceId: "", label: "Input 2" }]}
        deviceId={undefined}
        onDeviceChange={() => {}}
        onAllow={onAllow}
      />,
    );
    expect(screen.getByRole("combobox")).toBeDisabled();
    expect(screen.getAllByRole("option")).toHaveLength(1);
    await user.click(screen.getByTestId("settings-allow-mic"));
    expect(onAllow).toHaveBeenCalled();
  });

  it("lists the inputs once it is allowed, with no button", () => {
    render(
      <MicrophoneGroup
        devices={[{ deviceId: "a", label: "Desk mic" }, { deviceId: "b", label: "Line in" }]}
        deviceId="a"
        onDeviceChange={() => {}}
      />,
    );
    expect(screen.getByRole("combobox")).toBeEnabled();
    expect(screen.getAllByRole("option")).toHaveLength(3);
    expect(screen.queryByTestId("settings-allow-mic")).toBeNull();
  });
});

describe("Help", () => {
  it("holds the page's guide and its keys, and closes Settings' way", async () => {
    const user = userEvent.setup();
    shell();
    await user.click(screen.getByTestId("help-open"));
    expect(screen.getByTestId("guide-text")).toBeTruthy();
    await user.click(document.querySelector("[data-testid='help-tab'] [data-tab='keys']")!);
    expect([...screen.getByTestId("help-keys").querySelectorAll("kbd")].map((k) => k.textContent)).toEqual(["R"]);
  });

  it("says in its keys when one-key shortcuts are off", async () => {
    const user = userEvent.setup();
    shell();
    setOneKeys(false);
    await user.click(screen.getByTestId("help-open"));
    await user.click(document.querySelector("[data-testid='help-tab'] [data-tab='keys']")!);
    expect(screen.getByTestId("help-keys-off")).toBeTruthy();
  });

  it("gives way to Settings", async () => {
    const user = userEvent.setup();
    shell();
    await user.click(screen.getByTestId("help-open"));
    expect(screen.getByTestId("help-open")).toHaveAttribute("aria-expanded", "true");
    await user.click(screen.getByTestId("mic-chip"));
    expect(screen.getByTestId("help-open")).toHaveAttribute("aria-expanded", "false");
  });
});

describe("the drawers to a keyboard and a screen reader", () => {
  it("say ⚙ opens a dialog, and point at it only while it is open", async () => {
    const user = userEvent.setup();
    shell();
    const cog = screen.getByTestId("panel-toggle");
    expect(cog).toHaveAttribute("aria-haspopup", "dialog");
    expect(cog).toHaveAttribute("aria-expanded", "false");
    expect(cog).not.toHaveAttribute("aria-controls");
    expect(cog).not.toHaveAttribute("aria-pressed");
    await user.click(cog);
    expect(cog).toHaveAttribute("aria-expanded", "true");
    expect(document.getElementById(cog.getAttribute("aria-controls")!)).not.toBeNull();
  });

  it("are real tabs: the arrows move along them, and the body is the tab's panel", async () => {
    const user = userEvent.setup();
    shell();
    await user.click(screen.getByTestId("panel-toggle"));
    const tab = (id: string) => document.querySelector<HTMLElement>(`[data-testid='settings-tab'] [data-tab='${id}']`)!;
    const panel = document.querySelector("[role='tabpanel']")!;
    expect(panel.getAttribute("aria-labelledby")).toBe(tab("page").id);
    expect(tab("page").tabIndex, "the tab on show is the one Tab stop").toBe(0);
    expect(tab("sound").tabIndex).toBe(-1);
    tab("page").focus();
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(tab("sound"));
    expect(tab("sound")).toHaveAttribute("aria-selected", "true");
    expect(panel.getAttribute("aria-labelledby")).toBe(tab("sound").id);
    await user.keyboard("{End}");
    expect(tab("system")).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowRight}");
    expect(tab("page"), "round to the first").toHaveAttribute("aria-selected", "true");
  });

  it("put focus back on a chip when Esc closes its popover, and close it when Tab leaves", async () => {
    const user = userEvent.setup();
    shell();
    const chip = screen.getByTestId("chip-pick");
    await user.click(chip);
    const pop = screen.getByTestId("pop-pick");
    pop.querySelector<HTMLButtonElement>("button")!.focus();
    await user.keyboard("{Escape}");
    expect(screen.queryByTestId("pop-pick")).toBeNull();
    expect(document.activeElement).toBe(chip);

    await user.click(chip);
    screen.getByTestId("pop-pick").querySelector<HTMLButtonElement>("button")!.focus();
    await user.tab({ shift: true });
    expect(document.activeElement, "on the chip, still inside").toBe(chip);
    expect(screen.queryByTestId("pop-pick")).not.toBeNull();
    await user.tab({ shift: true });
    expect(screen.queryByTestId("pop-pick"), "closed once focus left it").toBeNull();
  });
});

