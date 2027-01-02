/* Share links: a link asks before it changes anything, keeps your settings
 * first, gets its page ready for a new session, and the banner keeps the
 * link's settings or takes you back to yours. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { decodeShared, encodeShared, sharedOf, type DecodedColors, type Shared } from "@/io/share";
import { loadBefore, takeShared } from "@/io/shareBefore";
import { loadPrefs, recallEchoRun, recallQso, rememberEchoRun, rememberQso, savePrefs, type Prefs } from "@/io/storage";
import { BUILT_IN } from "@/playlist/builtin";
import { newRun } from "@/playlist/playlist";
import { App } from "@/ui/App";
import { MoreMenu } from "@/ui/Toolbar";
import { ShareConfirm, ShareDialogs, ShareItem, SharedBanner, askColors, openLink, reloader, showsScript, showsSend, takeStartAsk } from "@/ui/Share";
import type { ReviewSettings } from "@/types";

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

const pota: Shared = { page: "copy", prefs: { copyKind: "pota", copyRunQsos: 5, qsbDb: 10 } };

/** The address, with `shared` in its query. */
function arrive(shared: Shared | string): void {
  const data = typeof shared === "string" ? shared : encodeShared(shared);
  history.replaceState(null, "", `/?q=1&settings=${data}#top`);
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
  showsScript(false);
  showsSend(null);
});

describe("opening a link", () => {
  it("asks, and takes the settings off the address", () => {
    savePrefs(mine);
    arrive(pota);
    const link = openLink();
    expect(link?.shared).toEqual(pota);
    expect(location.search).toBe("?q=1");
    expect(location.hash).toBe("#top");
    // Nothing changes until you say so.
    expect(loadPrefs()).toEqual(mine);
  });

  it("asks on a first visit too", () => {
    arrive(pota);
    expect(openLink()?.shared).toEqual(pota);
    expect(loadPrefs()).toEqual({});
  });

  it("does not ask for settings you already have", () => {
    const { copyCharWpm: _c, copyFarnsworthWpm: _f, noiseDb: _n, ...rest } = mine;
    savePrefs({ ...rest, ...pota.prefs, page: "copy" });
    arrive(pota);
    expect(openLink()).toBeNull();
    expect(location.search).toBe("?q=1");
  });

  it("leaves a link that is not shared settings alone", () => {
    savePrefs(mine);
    arrive("bm90LWpzb24");
    expect(openLink()).toBeNull();
    expect(loadPrefs()).toEqual(mine);
  });
});

describe("the sheet a link opens", () => {
  it("lists what the link sets", () => {
    arrive(pota);
    render(<ShareConfirm link={openLink()!} onClose={() => {}} />);
    const rows = screen.getByTestId("share-rows").querySelectorAll("dd");
    // The page, the kind and number of QSOs, and QSB.
    expect(rows).toHaveLength(3);
  });

  it("uses the settings, keeping yours first, and reloads", async () => {
    savePrefs(mine);
    arrive(pota);
    const onClose = vi.fn();
    render(<ShareConfirm link={openLink()!} onClose={onClose} />);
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
    expect(loadBefore()).toMatchObject({ page: "qso", prefs: { copyKind: "cq", copyCharWpm: 18, noiseDb: -30 } });
    // The Copy page generates the link's QSO after the reload, once.
    expect(takeStartAsk()).toBe("generate");
    expect(takeStartAsk()).toBeNull();
  });

  it("starts a new session on the Send page", async () => {
    savePrefs({ ...mine, expected: "PARIS", currentId: "take-1", session: { ids: ["take-1"], selected: 0 } });
    arrive({ page: "practice", prefs: { expected: "CQ TEST", charWpm: 22, farnsworthWpm: 18 } });
    render(<ShareConfirm link={openLink()!} onClose={() => {}} />);
    await userEvent.click(screen.getByTestId("share-use"));
    const now = loadPrefs();
    expect(now).toMatchObject({ page: "practice", expected: "CQ TEST", charWpm: 22, farnsworthWpm: 18, practicing: true });
    expect(now.currentId).toBeUndefined();
    expect(now.session).toBeUndefined();
    expect(takeStartAsk()).toBeNull();
  });

  it("leaves the playlist on the Send page, with its place", async () => {
    savePrefs({ ...mine, playlistRun: { ...newRun(BUILT_IN[0]!), at: 2 } });
    arrive({ page: "practice", prefs: { expected: "CQ TEST" } });
    render(<ShareConfirm link={openLink()!} onClose={() => {}} />);
    await userEvent.click(screen.getByTestId("share-use"));
    expect(loadPrefs().playlistRun).toMatchObject({ open: false, at: 2 });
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

  it("ends a paused Echo run, and keeps your list", async () => {
    savePrefs({ ...mine, echo: { practice: "list", listId: "l1" } });
    rememberEchoRun({ words: [] });
    arrive({ page: "echo", prefs: { echo: { view: "log", tries: 0 } } });
    render(<ShareConfirm link={openLink()!} onClose={() => {}} />);
    await userEvent.click(screen.getByTestId("share-use"));
    expect(recallEchoRun()).toBeNull();
    expect(loadPrefs()).toMatchObject({ page: "echo", echo: { view: "log", tries: 0, listId: "l1" } });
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
    arrive(sharedOf({ copyText: "CQ DE K7ABC" }, "copy", { text: true }));
    render(<ShareConfirm link={openLink()!} onClose={() => {}} />);
    await userEvent.click(screen.getByTestId("share-use"));
    expect(loadPrefs().copyText).toBe("CQ DE K7ABC");
    expect(takeStartAsk()).toBe("script");
    expect(takeStartAsk()).toBeNull();
  });
});

describe("a link opened with Settings left open", () => {
  const colors = { shared: { colors: { "--accent": "#112233" } }, skipped: 0, newer: false } as unknown as DecodedColors;
  beforeEach(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { enumerateDevices: vi.fn().mockResolvedValue([]), getUserMedia: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() },
    });
    savePrefs({ ...mine, settingsOpen: true, settingsTab: "you" });
  });
  afterEach(() => askColors(null));

  it("shows the sheet alone, and Settings again on Keep mine", async () => {
    arrive(pota);
    render(<App link={openLink()} />);
    expect(screen.getByTestId("share-confirm")).toBeInTheDocument();
    expect(screen.queryByTestId("settings")).toBeNull();
    // A reload before an answer still finds Settings as it was.
    expect(loadPrefs().settingsOpen).toBe(true);
    await userEvent.click(screen.getByTestId("share-keep"));
    expect(await screen.findByTestId("settings")).toBeInTheDocument();
  });

  it("leaves Settings closed after the reload when the link's settings are used", async () => {
    arrive(pota);
    const first = render(<App link={openLink()} />);
    await userEvent.click(screen.getByTestId("share-use"));
    expect(reload).toHaveBeenCalledOnce();
    first.unmount();
    expect(loadPrefs().settingsOpen).toBe(false);
  });

  it("waits for a colors link too, after Keep mine", async () => {
    arrive(pota);
    askColors(colors);
    render(<App link={openLink()} />);
    await userEvent.click(screen.getByTestId("share-keep"));
    expect(screen.getByTestId("colors-confirm")).toBeInTheDocument();
    expect(screen.queryByTestId("settings")).toBeNull();
    await userEvent.click(screen.getByTestId("colors-keep"));
    expect(await screen.findByTestId("settings")).toBeInTheDocument();
  });

  it("leaves Settings closed when a link's colors are used", async () => {
    askColors(colors);
    render(<App />);
    expect(screen.queryByTestId("settings")).toBeNull();
    await userEvent.click(screen.getByTestId("colors-use"));
    expect(screen.queryByTestId("colors-confirm")).toBeNull();
    expect(screen.queryByTestId("settings")).toBeNull();
    expect(loadPrefs().settingsOpen).toBe(false);
  });
});

describe("the banner", () => {
  it("shows only while a link's settings are in use over yours", () => {
    savePrefs(mine);
    const { container, unmount } = render(<SharedBanner />);
    expect(container).toBeEmptyDOMElement();
    unmount();
    takeShared(pota);
    render(<SharedBanner />);
    expect(screen.getByTestId("share-banner")).toBeInTheDocument();
  });

  it("writes your settings back, changes made since included, and opens your page", async () => {
    savePrefs(mine);
    takeShared(pota);
    savePrefs({ ...loadPrefs(), copyKind: "sst", qsoGuide: "cwt" });
    render(<SharedBanner />);
    await userEvent.click(screen.getByTestId("share-back"));
    expect(reload).toHaveBeenCalledOnce();
    // The Copy page's fields as they were. The QSO page's change stays.
    expect(loadPrefs()).toEqual({ ...mine, qsoGuide: "cwt" });
    expect(loadBefore()).toBeNull();
  });

  it("keeps the link's settings on Keep these settings", async () => {
    savePrefs(mine);
    takeShared(pota);
    render(<SharedBanner />);
    await userEvent.click(screen.getByTestId("share-keep-these"));
    expect(screen.queryByTestId("share-banner")).toBeNull();
    expect(loadBefore()).toBeNull();
    expect(reload).not.toHaveBeenCalled();
    expect(loadPrefs().copyKind).toBe("pota");
  });

  it("moves focus on to the page as it goes", async () => {
    savePrefs(mine);
    takeShared(pota);
    render(
      <>
        <SharedBanner />
        <header>
          <button data-testid="first">Home</button>
        </header>
      </>,
    );
    await userEvent.click(screen.getByTestId("share-keep-these"));
    expect(document.activeElement).toBe(screen.getByTestId("first"));
  });

  it("keeps your own settings across a second link", async () => {
    savePrefs(mine);
    takeShared(pota);
    takeShared({ page: "qso", prefs: { qsoGuide: "cwt", noiseDb: -10 } });
    render(<SharedBanner />);
    await userEvent.click(screen.getByTestId("share-back"));
    expect(loadPrefs()).toEqual(mine);
  });
});

describe("a link with a title", () => {
  const titled: Shared = { ...pota, title: "Intermediate", subtitle: "Day 2" };
  const named = () => (screen.queryByTestId("share-banner-title") ?? screen.queryByTestId("share-named-title"))?.textContent ?? null;

  it("shows it on the sheet, then in the banner while its settings are in use", async () => {
    savePrefs(mine);
    arrive(titled);
    render(<ShareConfirm link={openLink()!} onClose={() => {}} />);
    expect(screen.getByRole("dialog", { name: "Intermediate" })).toBeInTheDocument();
    expect(screen.getByTestId("share-confirm-subtitle")).toHaveTextContent("Day 2");
    await userEvent.click(screen.getByTestId("share-use"));
    const banner = render(<SharedBanner />);
    expect(named()).toContain("Intermediate");
    expect(named()).toContain("Day 2");
    banner.unmount();
    // The next link's is its own, or none.
    takeShared({ page: "qso", prefs: { qsoGuide: "cwt" } });
    render(<SharedBanner />);
    expect(screen.getByTestId("share-banner")).toBeInTheDocument();
    expect(named()).toBeNull();
  });

  it("keeps the way back when the next day's link has the same settings", () => {
    savePrefs(mine);
    takeShared(titled);
    arrive({ ...titled, subtitle: "Day 3" });
    expect(openLink()).toBeNull();
    render(<SharedBanner />);
    expect(named()).toContain("Day 3");
    expect(screen.getByTestId("share-back")).toBeInTheDocument();
    // Its buttons, and no words between them and the title.
    expect(screen.getByTestId("share-banner").children).toHaveLength(2);
  });

  it("is only named, and can be dismissed, when its settings are yours already", async () => {
    savePrefs({ page: "copy", ...pota.prefs });
    arrive(pota);
    expect(openLink()).toBeNull();
    const plain = render(<SharedBanner />);
    expect(plain.container).toBeEmptyDOMElement();
    plain.unmount();
    arrive(titled);
    expect(openLink()).toBeNull();
    const first = render(<SharedBanner />);
    expect(named()).toContain("Intermediate");
    expect(screen.queryByTestId("share-back")).toBeNull();
    await userEvent.click(screen.getByTestId("share-named-dismiss"));
    expect(first.container).toBeEmptyDOMElement();
    first.unmount();
    expect(render(<SharedBanner />).container).toBeEmptyDOMElement();
  });
});

describe("Share settings in ⋯", () => {
  const menu = (page: "copy" | "echo" | "practice" = "copy") =>
    render(
      <>
        <MoreMenu>
          <ShareItem page={page} />
        </MoreMenu>
        <ShareDialogs />
      </>,
    );

  it("makes a link to the page's settings that opens to them", async () => {
    savePrefs({ ...mine, page: "copy" });
    menu();
    await userEvent.click(screen.getByTestId("more"));
    await userEvent.click(screen.getByTestId("share-settings"));
    const link = new URL((screen.getByTestId("share-link") as HTMLTextAreaElement).value);
    expect(link.search).toBe(`?settings=${encodeShared(sharedOf(mine, "copy"))}`);
    // Opened where the settings are already: nothing to ask.
    history.replaceState(null, "", link.pathname + link.search);
    expect(openLink()).toBeNull();
    expect(location.search).toBe("");
    await userEvent.click(screen.getByTestId("share-dialog-close"));
    expect(screen.queryByTestId("share-dialog")).toBeNull();
  });

  it("puts a title and a subtitle in the link as you type them", async () => {
    savePrefs({ ...mine, page: "copy" });
    menu();
    await userEvent.click(screen.getByTestId("more"));
    await userEvent.click(screen.getByTestId("share-settings"));
    await userEvent.type(screen.getByTestId("share-title"), "Intermediate");
    await userEvent.type(screen.getByTestId("share-subtitle"), "Day 2");
    const link = new URL((screen.getByTestId("share-link") as HTMLTextAreaElement).value);
    expect(decodeShared(link.searchParams.get("settings")!)!.shared).toEqual({ ...sharedOf(mine, "copy"), title: "Intermediate", subtitle: "Day 2" });
  });

  it("carries the Copy page's script only while it is on the page", async () => {
    savePrefs({ ...mine, page: "copy", copyText: "CQ DE K7ABC" });
    showsScript(true);
    menu();
    await userEvent.click(screen.getByTestId("more"));
    await userEvent.click(screen.getByTestId("share-settings"));
    const link = new URL((screen.getByTestId("share-link") as HTMLTextAreaElement).value);
    expect(link.search).toBe(`?settings=${encodeShared(sharedOf(loadPrefs(), "copy", { text: true }))}`);
  });

  it("carries the Send page's settings as the page shows them", async () => {
    // A session opened at 25 wpm keeps its speed without saving it.
    savePrefs({ ...mine, page: "practice", charWpm: 20, farnsworthWpm: 20, times: 1 });
    showsSend({ charWpm: 25, farnsworthWpm: 25, times: 3 } as ReviewSettings);
    menu("practice");
    await userEvent.click(screen.getByTestId("more"));
    await userEvent.click(screen.getByTestId("share-settings"));
    const link = new URL((screen.getByTestId("share-link") as HTMLTextAreaElement).value);
    const shared = decodeShared(link.searchParams.get("settings")!)!.shared;
    expect(shared.prefs).toMatchObject({ charWpm: 25, farnsworthWpm: 25, times: 3 });
  });

  it("says when your word list stays out of an Echo link", async () => {
    savePrefs({ ...mine, page: "echo", echo: { practice: "list", listId: "l1" } });
    menu("echo");
    await userEvent.click(screen.getByTestId("more"));
    await userEvent.click(screen.getByTestId("share-settings"));
    expect(screen.getByTestId("share-no-list")).toBeInTheDocument();
  });

  it("says Link copied in a status line, and gives focus back to ⋯ when it closes", async () => {
    savePrefs({ ...mine, page: "copy" });
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn().mockResolvedValue(undefined) } });
    menu();
    // A test before may have left its dialog asked for.
    const left = screen.queryByTestId("share-dialog-close");
    if (left) await userEvent.click(left);
    await userEvent.click(screen.getByTestId("more"));
    await userEvent.click(screen.getByTestId("share-settings"));
    const said = screen.getByTestId("share-copied");
    expect(said).toHaveAttribute("role", "status");
    expect(said.textContent).toBe("");
    await userEvent.click(screen.getByTestId("share-copy"));
    expect(screen.getByTestId("share-copy")).toHaveAttribute("data-copied", "true");
    expect(said.textContent).not.toBe("");
    await userEvent.click(screen.getByTestId("share-dialog-close"));
    expect(document.activeElement).toBe(screen.getByTestId("more"));
  });

  it("keeps ⋯ a button that shows a list, with no menu roles", async () => {
    menu();
    const more = screen.getByTestId("more");
    expect(more).not.toHaveAttribute("aria-haspopup");
    await userEvent.click(more);
    expect(more).toHaveAttribute("aria-expanded", "true");
    expect(document.querySelector('[role="menu"], [role="menuitem"]')).toBeNull();
  });
});
