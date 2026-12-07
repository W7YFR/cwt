/* Share links and presets: a link asks before it changes anything, keeps your
 * settings first, gets its page ready for a new session, and the banner takes
 * you back to your settings. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { APP_PRESETS, encodePreset, presetOf, type Preset } from "@/io/share";
import { choosePreset, loadBefore, loadPresets } from "@/io/presets";
import { loadPrefs, recallQso, rememberQso, savePrefs, type Prefs } from "@/io/storage";
import { MoreMenu } from "@/ui/Toolbar";
import { PresetBanner, PresetItems, ShareConfirm, ShareDialogs, openLink, reloader, takeStartAsk } from "@/ui/Share";

const mine: Prefs = {
  page: "qso",
  user: { callsign: "W7YFR" },
  deviceId: "mic-1",
  copyKind: "cq",
  copyCharWpm: 18,
  copyFarnsworthWpm: 18,
  noiseDb: -30,
  qsoGuide: "pota",
};

const pota: Preset = { page: "copy", prefs: { copyKind: "pota", copyRunQsos: 5, qsbDb: 10 } };

/** The address, with `preset` in its hash. */
function arrive(preset: Preset | string): void {
  const data = typeof preset === "string" ? preset : encodePreset(preset);
  history.replaceState(null, "", `/?q=1#preset=${data}`);
}

let reload: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  reload = vi.spyOn(reloader, "reload").mockImplementation(() => {});
});

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  history.replaceState(null, "", "/");
  reload.mockRestore();
});

describe("opening a link", () => {
  it("asks, and takes the preset off the address", () => {
    savePrefs(mine);
    arrive(pota);
    const link = openLink();
    expect(link?.preset).toEqual(pota);
    expect(location.hash).toBe("");
    expect(location.search).toBe("?q=1");
    // Nothing changes until you say so.
    expect(loadPrefs()).toEqual(mine);
  });

  it("asks on a first visit too", () => {
    arrive(pota);
    expect(openLink()?.preset).toEqual(pota);
    expect(loadPrefs()).toEqual({});
  });

  it("does not ask for a preset you already have", () => {
    const { copyCharWpm: _c, copyFarnsworthWpm: _f, noiseDb: _n, ...rest } = mine;
    savePrefs({ ...rest, ...pota.prefs, page: "copy" });
    arrive(pota);
    expect(openLink()).toBeNull();
    expect(location.hash).toBe("");
  });

  it("leaves a link that is not a preset alone", () => {
    savePrefs(mine);
    arrive("bm90LWpzb24");
    expect(openLink()).toBeNull();
    expect(loadPrefs()).toEqual(mine);
  });
});

describe("the sheet a link opens", () => {
  it("uses the preset, keeping your settings first, and reloads", async () => {
    savePrefs(mine);
    arrive(pota);
    const link = openLink()!;
    const onClose = vi.fn();
    render(<ShareConfirm link={link} onClose={onClose} />);
    expect(screen.getByTestId("share-confirm").dataset.page).toBe("copy");
    await userEvent.click(screen.getByTestId("share-use"));
    expect(reload).toHaveBeenCalledOnce();
    const now = loadPrefs();
    expect(now).toMatchObject({ page: "copy", copyKind: "pota", copyRunQsos: 5, qsbDb: 10 });
    // The Copy page's fields the link leaves out go back to default. Yours stay.
    expect(now.copyCharWpm).toBeUndefined();
    expect(now.noiseDb).toBeUndefined();
    expect(now.user).toEqual(mine.user);
    expect(now.qsoGuide).toBe("pota");
    expect(loadBefore()).toMatchObject({ page: "qso", prefs: { copyKind: "cq", copyCharWpm: 18, noiseDb: -30 }, name: null });
    // The Copy page generates the preset's QSO after the reload, once.
    expect(takeStartAsk()).toBe("generate");
    expect(takeStartAsk()).toBeNull();
  });

  it("starts a new session on the Send page", async () => {
    savePrefs({ ...mine, expected: "PARIS", currentId: "take-1", session: { ids: ["take-1"], selected: 0 } });
    arrive({ page: "practice", prefs: { expected: "CQ TEST", charWpm: 22, farnsworthWpm: 18 } });
    render(<ShareConfirm link={openLink()!} onClose={() => {}} />);
    expect(screen.getByTestId("share-confirm").dataset.start).toBe("practice");
    await userEvent.click(screen.getByTestId("share-use"));
    const now = loadPrefs();
    expect(now).toMatchObject({ page: "practice", expected: "CQ TEST", charWpm: 22, farnsworthWpm: 18, practicing: true });
    expect(now.currentId).toBeUndefined();
    expect(now.session).toBeUndefined();
    expect(takeStartAsk()).toBeNull();
  });

  it("clears the QSO page's log for a new QSO", async () => {
    savePrefs(mine);
    rememberQso({ v: 1, lines: [] });
    arrive({ page: "qso", prefs: { qsoGuide: "sst" } });
    render(<ShareConfirm link={openLink()!} onClose={() => {}} />);
    await userEvent.click(screen.getByTestId("share-use"));
    expect(recallQso()).toBeNull();
    expect(loadPrefs().qsoGuide).toBe("sst");
  });

  it("changes nothing on Keep mine", async () => {
    savePrefs(mine);
    arrive(pota);
    const onClose = vi.fn();
    render(<ShareConfirm link={openLink()!} onClose={onClose} />);
    await userEvent.click(screen.getByTestId("share-keep"));
    expect(onClose).toHaveBeenCalledOnce();
    expect(reload).not.toHaveBeenCalled();
    expect(loadPrefs()).toEqual(mine);
    expect(loadBefore()).toBeNull();
  });

  it("notes settings it left out", () => {
    savePrefs(mine);
    arrive(btoa(JSON.stringify({ v: 1, p: "copy", ck: "cwt", cn: 99 })).replace(/=+$/, ""));
    render(<ShareConfirm link={openLink()!} onClose={() => {}} />);
    expect(screen.getByTestId("share-skipped")).toBeInTheDocument();
  });

  it("asks the Copy page to put the script on the page, once", async () => {
    savePrefs(mine);
    arrive(presetOf({ copyText: "CQ DE K7ABC" }, "copy", { text: true }));
    render(<ShareConfirm link={openLink()!} onClose={() => {}} />);
    expect(screen.getByTestId("share-confirm").dataset.start).toBe("script");
    await userEvent.click(screen.getByTestId("share-use"));
    expect(loadPrefs().copyText).toBe("CQ DE K7ABC");
    expect(takeStartAsk()).toBe("script");
    expect(takeStartAsk()).toBeNull();
  });
});

describe("back to my settings", () => {
  it("shows only while a preset is in use over your settings", () => {
    savePrefs(mine);
    const { container, unmount } = render(<PresetBanner />);
    expect(container).toBeEmptyDOMElement();
    unmount();
    choosePreset(pota, null);
    render(<PresetBanner />);
    expect(screen.getByTestId("preset-banner")).toBeInTheDocument();
  });

  it("writes your settings back, changes made since included, and opens your page", async () => {
    savePrefs(mine);
    choosePreset(pota, null);
    savePrefs({ ...loadPrefs(), copyKind: "sst", qsoGuide: "cwt" });
    render(<PresetBanner />);
    await userEvent.click(screen.getByTestId("preset-back"));
    expect(reload).toHaveBeenCalledOnce();
    // The Copy page's fields as they were. The QSO page's change stays.
    expect(loadPrefs()).toEqual({ ...mine, qsoGuide: "cwt" });
    expect(loadBefore()).toBeNull();
  });

  it("keeps the preset on Keep this preset", async () => {
    savePrefs(mine);
    choosePreset(pota, null);
    render(<PresetBanner />);
    await userEvent.click(screen.getByTestId("preset-keep"));
    expect(screen.queryByTestId("preset-banner")).toBeNull();
    expect(loadBefore()).toBeNull();
    expect(loadPrefs().copyKind).toBe("pota");
  });

  it("keeps your own settings across a second preset", async () => {
    savePrefs(mine);
    choosePreset(pota, null);
    choosePreset(APP_PRESETS.find((s) => s.page === "qso")!, "Work a CWT");
    expect(loadBefore()?.name).toBe("Work a CWT");
    render(<PresetBanner />);
    await userEvent.click(screen.getByTestId("preset-back"));
    expect(loadPrefs()).toEqual(mine);
  });
});

describe("presets in ⋯", () => {
  const menu = () =>
    render(
      <>
        <MoreMenu>
          <PresetItems page="copy" />
        </MoreMenu>
        <ShareDialogs />
      </>,
    );

  it("switch to an app preset in one click, with the way back and its page ready", async () => {
    savePrefs(mine);
    menu();
    await userEvent.click(screen.getByTestId("more"));
    const first = APP_PRESETS[0]!;
    await userEvent.click(screen.getAllByTestId("preset-app").find((b) => b.dataset.id === first.id)!);
    expect(reload).toHaveBeenCalledOnce();
    expect(loadPrefs()).toMatchObject({ ...first.prefs, page: first.page });
    expect(loadBefore()?.name).toBe(first.name);
    expect(takeStartAsk()).toBe("generate");
  });

  it("make a link to this preset", async () => {
    savePrefs({ ...mine, page: "copy" });
    menu();
    await userEvent.click(screen.getByTestId("more"));
    await userEvent.click(screen.getByTestId("preset-share"));
    const link = (screen.getByTestId("share-link") as HTMLTextAreaElement).value;
    history.replaceState(null, "", new URL(link).pathname + new URL(link).hash);
    expect(openLink()).toBeNull(); // the same preset: nothing to ask
    expect(location.hash).toBe("");
    expect(link).toContain(encodePreset(presetOf(mine, "copy")));
  });

  it("save this preset by name, replace it by name, and delete it", async () => {
    savePrefs({ ...mine, page: "copy" });
    menu();
    const save = async (name: string) => {
      await userEvent.click(screen.getByTestId("more"));
      await userEvent.click(screen.getByTestId("preset-save"));
      await userEvent.type(screen.getByTestId("save-preset-name"), name);
      await userEvent.click(screen.getByTestId("save-preset-yes"));
    };
    await save("Evening");
    await save("EVENING");
    expect(loadPresets()).toHaveLength(1);
    expect(loadPresets()[0]!.name).toBe("EVENING");

    await userEvent.click(screen.getByTestId("more"));
    expect(screen.getAllByTestId("preset-mine")).toHaveLength(1);
    await userEvent.click(screen.getByTestId("preset-save"));
    await userEvent.click(screen.getByTestId("preset-delete"));
    expect(loadPresets()).toEqual([]);
    expect(screen.queryByTestId("preset-list")).toBeNull();
  });

  it("switch to a saved preset", async () => {
    savePrefs({ ...mine, page: "copy" });
    menu();
    await userEvent.click(screen.getByTestId("more"));
    await userEvent.click(screen.getByTestId("preset-save"));
    await userEvent.type(screen.getByTestId("save-preset-name"), "Mine");
    await userEvent.click(screen.getByTestId("save-preset-yes"));
    savePrefs({ ...loadPrefs(), copyKind: "mst", page: "qso" });
    await userEvent.click(screen.getByTestId("more"));
    await userEvent.click(screen.getByTestId("preset-mine"));
    expect(loadPrefs()).toMatchObject({ page: "copy", copyKind: "cq", copyCharWpm: 18 });
    expect(loadBefore()?.name).toBe("Mine");
  });
});
