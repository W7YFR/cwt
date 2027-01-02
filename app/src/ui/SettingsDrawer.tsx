/* Settings: one drawer, behind one button, on every screen.
 *
 * The drawer has the same tabs in the same order everywhere. First come the
 * page's own tabs (the page, Typing, Sound, Speed), then the tabs that
 * belong to the whole app (Input, You, Friends, Drills, Reset). A page
 * fills its tabs from its own state through a portal, so nothing a page sets
 * moves out of the page. The app fills the rest.
 */

import { Fragment, createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { loadPrefs, savePrefs } from "@/io/storage";
import { usage } from "@/io/usage";
import { Drawer, DrawerTab, DrawerTabs } from "./Drawer";
import { createPortal } from "react-dom";
import { IconCog } from "./Icons";
import { SettingsForm, TipButton } from "./Controls";
import { useSoundPanel } from "./soundPanel";
import { useAdapter } from "./useAdapter";
import type { InputDevice } from "@/capture/mic";
import type { Profile } from "@/io/profiles";

/** Every tab, in the order the drawer shows them. */
export type SettingsTab = "page" | "copy" | "sound" | "speed" | "microphone" | "you" | "friends" | "drills" | "system";
const ORDER: readonly SettingsTab[] = ["page", "copy", "sound", "speed", "microphone", "you", "friends", "drills", "system"];
/** The app's own tabs, on every screen. */
const EVERY_PAGE = "The same on every page.";
const APP_TABS: readonly PageTab[] = [
  { id: "microphone", label: "Input", scope: EVERY_PAGE },
  { id: "you", label: "You", scope: EVERY_PAGE },
  { id: "friends", label: "Friends", scope: EVERY_PAGE },
  { id: "drills", label: "Drills", scope: EVERY_PAGE },
  { id: "system", label: "System", scope: EVERY_PAGE },
];
const isApp = (id: SettingsTab) => APP_TABS.some((a) => a.id === id);
/** How long the drawer, open over a reload, waits for the page's tabs. */
const PAGE_TABS_WAIT_MS = 500;
const isTab = (v: unknown): v is SettingsTab => ORDER.includes(v as SettingsTab);

interface PageTab {
  id: SettingsTab;
  label: string;
  /** Where its settings apply, said at the top of the tab. */
  scope?: string;
}

interface Host {
  open: boolean;
  tab: SettingsTab;
  /** Open the drawer at a tab, or at the one last open. With `at`, scroll
   *  to the part of the tab marked `data-settings-at` with that name. */
  show(tab?: SettingsTab, at?: string): void;
  close(): void;
  toggle(): void;
  /** The sheet a link opened is answered. The drawer comes back as the last
   *  page left it, or stays closed when the link's settings are used. */
  release(used: boolean): void;
  setTab(tab: SettingsTab): void;
  /** Where a page draws the tab on show. */
  slot: HTMLElement | null;
  setSlot(el: HTMLElement | null): void;
  pageTabs: readonly PageTab[];
  setPageTabs(tabs: readonly PageTab[] | null): void;
  /** The page's tabs are open but not to be changed: a take is recording. */
  locked: boolean;
  setLocked(locked: boolean): void;
}

const SettingsHost = createContext<Host | null>(null);

/** Outside the app, as when a test draws one screen alone: a drawer that
 *  never opens. */
const NO_HOST: Host = {
  open: false,
  tab: "page",
  show: () => {},
  close: () => {},
  toggle: () => {},
  release: () => {},
  setTab: () => {},
  slot: null,
  setSlot: () => {},
  pageTabs: [],
  setPageTabs: () => {},
  locked: false,
  setLocked: () => {},
};

export function useSettings(): Host {
  return useContext(SettingsHost) ?? NO_HOST;
}

export function SettingsProvider({
  asking = false,
  children,
}: {
  /** A link's sheet opens with the app. The drawer waits for `release`. */
  asking?: boolean;
  children: React.ReactNode;
}): React.ReactElement {
  // As the last page left it, so a reload comes back to it.
  const [wanted, setOpen] = useState(() => loadPrefs().settingsOpen === true);
  const [held, setHeld] = useState(asking);
  const open = wanted && !held;
  useEffect(() => {
    if (open) usage.settingsOpened();
  }, [open]);
  const [tab, setTabRaw] = useState<SettingsTab>(() => {
    const saved = loadPrefs().settingsTab;
    // System was Reset before it held the look and the keys.
    if (saved === "reset") return "system";
    return isTab(saved) ? saved : "page";
  });
  useEffect(() => {
    const prefs = loadPrefs();
    // `wanted`, so a reload with the sheet still open does not lose it.
    if ((prefs.settingsOpen ?? false) === wanted && (prefs.settingsTab ?? "page") === tab) return;
    savePrefs({ ...prefs, settingsOpen: wanted, settingsTab: tab });
  }, [wanted, tab]);
  useSoundPanel(open && tab === "sound");
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [pageTabs, setPageTabsRaw] = useState<readonly PageTab[]>([]);
  const [locked, setLocked] = useState(false);
  const setPageTabs = useCallback((tabs: readonly PageTab[] | null) => setPageTabsRaw(tabs ?? []), []);
  const [scrollTo, setScrollTo] = useState<{ at: string } | null>(null);
  const show = useCallback((tabAt?: SettingsTab, at?: string) => {
    if (tabAt) setTabRaw(tabAt);
    setOpen(true);
    if (at) setScrollTo({ at });
  }, []);
  // The tab draws a frame or two after the drawer opens, so look for the part
  // a few frames running.
  useEffect(() => {
    if (!scrollTo) return;
    let frame = 0;
    let tries = 0;
    const look = () => {
      const el = document.querySelector<HTMLElement>(`[data-settings-at="${scrollTo.at}"]`);
      if (el) {
        el.scrollIntoView({ block: "start" });
        setScrollTo(null);
      } else if (++tries < 30) frame = requestAnimationFrame(look);
      else setScrollTo(null);
    };
    frame = requestAnimationFrame(look);
    return () => cancelAnimationFrame(frame);
  }, [scrollTo]);
  const close = useCallback(() => setOpen(false), []);
  const toggle = useCallback(() => setOpen((o) => !o), []);
  const release = useCallback((used: boolean) => {
    if (used) setOpen(false);
    setHeld(false);
  }, []);
  const host = useMemo<Host>(
    () => ({ open, tab, show, close, toggle, release, setTab: setTabRaw, slot, setSlot, pageTabs, setPageTabs, locked, setLocked }),
    [open, tab, show, close, toggle, release, slot, pageTabs, setPageTabs, locked],
  );
  return <SettingsHost.Provider value={host}>{children}</SettingsHost.Provider>;
}

/** The tabs on show: the page's, then the app's, in the fixed order. */
function tabsOf(pageTabs: readonly PageTab[]): PageTab[] {
  const all = [
    ...pageTabs.filter((p) => !isApp(p.id)),
    ...APP_TABS,
  ];
  return ORDER.flatMap((id) => all.filter((t) => t.id === id));
}

/** The tab on show. One this screen does not have falls back to the first. */
function tabOn(host: Host): SettingsTab {
  const tabs = tabsOf(host.pageTabs);
  return tabs.some((t) => t.id === host.tab) ? host.tab : tabs[0]!.id;
}

/** The ⚙ button, at the right end of every header. */
export function SettingsButton(): React.ReactElement {
  const host = useSettings();
  return (
    <TipButton
      className="iconbtn cornerbtn"
      testId="panel-toggle"
      aria-expanded={host.open}
      aria-haspopup="dialog"
      aria-controls={host.open ? "settings-drawer" : undefined}
      label="Settings"
      tip="Settings"
      onClick={host.toggle}
    >
      <IconCog />
    </TipButton>
  );
}

/* The input's name as the chip last showed it. The browser lists the inputs
   a moment after a page mounts, so a reload or a page change would show
   "Default input" and then the name. Until the list comes, the chip shows
   the name it had for the same input. */
const LABEL_KEY = "cwt:mic-label";

/** A blank name the browser gave before permission, which `listInputs` calls "Input 1". */
const unnamed = (label: string): boolean => /^Input \d+$/.test(label);

function lastLabel(deviceId: string | undefined): string | null {
  try {
    const kept = JSON.parse(localStorage.getItem(LABEL_KEY) ?? "null") as { deviceId?: unknown; label?: unknown } | null;
    return kept && kept.deviceId === (deviceId ?? "") && typeof kept.label === "string" && !unnamed(kept.label)
      ? kept.label
      : null;
  } catch {
    return null;
  }
}

function keepLabel(deviceId: string | undefined, label: string): void {
  try {
    localStorage.setItem(LABEL_KEY, JSON.stringify({ deviceId: deviceId ?? "", label }));
  } catch {
    /* no storage: the chip shows Default input until the list comes */
  }
}

/** The microphone in use and whether it is calibrated, in the header of a
 *  page that records. The same on every page. Opens Settings at Input. */
export function MicChip({
  devices,
  deviceId,
  profiles,
  profileId,
  keyed = false,
  ask = false,
}: {
  devices: readonly InputDevice[];
  deviceId: string | undefined;
  profiles: readonly Profile[];
  profileId: string | undefined;
  /** The next take records from the Vail adapter or the Morserino. */
  keyed?: boolean;
  /** The microphone is not allowed yet, so the browser names no input. */
  ask?: boolean;
}): React.ReactElement {
  const host = useSettings();
  // Still connecting again after a reload. Drawn as it was when the page closed.
  const adapter = useAdapter();
  const connecting = adapter.status === "looking";
  const device = adapter.device === "morserino" ? "Morserino" : "Vail adapter";
  const found = devices.find((d) => d.deviceId === deviceId)?.label ?? devices[0]?.label;
  const listed = found !== undefined && unnamed(found) ? undefined : found;
  useEffect(() => {
    if (listed !== undefined) keepLabel(deviceId, listed);
  }, [deviceId, listed]);
  if (keyed) {
    return (
      <TipButton
        className="calchip micchip ok"
        testId="mic-chip"
        data-state="adapter"
        data-connecting={connecting}
        tip={`Recording from the ${device}. Change it in Settings.`}
        onClick={() => host.show("microphone")}
      >
        <span className="dot" aria-hidden="true" />
        <span className="micname">{device}</span>
        <span aria-hidden="true">·</span>
        <span>Connected</span>
      </TipButton>
    );
  }
  if (ask) {
    return (
      <TipButton
        className="calchip micchip none"
        testId="mic-chip"
        data-state="ask"
        tip="The microphone is not allowed yet. Open Settings to allow it."
        onClick={() => host.show("microphone")}
      >
        <span className="dot" aria-hidden="true" />
        <span className="micname">Microphone</span>
        <span aria-hidden="true">·</span>
        <span>Not allowed</span>
      </TipButton>
    );
  }
  const active = profiles.find((p) => p.id === profileId) ?? null;
  const input = listed ?? lastLabel(deviceId) ?? "Default input";
  return (
    <TipButton
      className={`calchip micchip ${active ? "ok" : "none"}`}
      testId="mic-chip"
      data-state={active ? "active" : "none"}
      tip={`${input} · ${active ? `calibrated as “${active.nickname}”` : "not calibrated"}. Change it in Settings.`}
      onClick={() => host.show("microphone")}
    >
      <span className="dot" aria-hidden="true" />
      <span className="micname">{input}</span>
      <span aria-hidden="true">·</span>
      <span>{active ? "Calibrated" : "Not calibrated"}</span>
    </TipButton>
  );
}

/** The drawer. `app` draws the app's tabs; a page draws its own through
 *  `PageSettings`. */
export function SettingsDrawer({
  app,
}: {
  /** The content of an app tab, by id. A page's part of the same tab, if it
   *  has one, comes first. */
  app(tab: SettingsTab): React.ReactNode;
}): React.ReactElement | null {
  const host = useSettings();
  const tabs = tabsOf(host.pageTabs);
  const tab = tabOn(host);
  const scope = tabs.find((t) => t.id === tab)?.scope;
  const pageOwns = host.pageTabs.some((t) => t.id === tab);
  const appPart = app(tab);
  // A reload that left the drawer open at a page's tab: the page mounts a
  // moment after the drawer, and until it gives its tabs the drawer would
  // show the first of the app's, then jump. So it waits for them, for up to
  // half a second, as a screen with no tabs of its own never gives any.
  // Only for the drawer the reload brought back: one you open is wanted now.
  const [reopened] = useState(() => host.open);
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setWaited(true), PAGE_TABS_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, []);
  const ready = !reopened || waited || isApp(host.tab) || host.pageTabs.length > 0;
  return (
    <Drawer
      open={host.open && ready}
      onClose={host.close}
      title="Settings"
      id="settings-drawer"
      testId="settings"
      bodyTab={tab}
      tabs={
        <DrawerTabs label="Settings section" testId="settings-tab">
          {tabs.map((t, i) => (
            <Fragment key={t.id}>
              {i > 0 && isApp(t.id) && !isApp(tabs[i - 1]!.id) && <span className="tabsep" aria-hidden="true" />}
              <DrawerTab drawer="settings-drawer" tab={t.id} selected={t.id === tab} onSelect={() => host.setTab(t.id)}>
                {t.label}
              </DrawerTab>
            </Fragment>
          ))}
        </DrawerTabs>
      }
    >
      {scope && <p className="drawerscope">{scope}</p>}
      {pageOwns && host.locked && <p className="drawerlock">Can't change these while recording.</p>}
      <div className="drawerslot" ref={host.setSlot} inert={pageOwns && host.locked} data-locked={pageOwns && host.locked} />
      {appPart}
    </Drawer>
  );
}

export interface PageSettingsTab {
  id: SettingsTab;
  label: string;
  /** Where its settings apply, said at the top of the tab. */
  scope?: string;
  content: React.ReactNode;
}

/** A page's tabs. Drawn into the drawer while one of them is on show, and
 *  nowhere otherwise. */
export function PageSettings({
  tabs,
  locked = false,
}: {
  tabs: readonly PageSettingsTab[];
  /** Shown, but not to be changed: a take is recording. */
  locked?: boolean;
}): React.ReactElement | null {
  const host = useSettings();
  const { setPageTabs, setLocked } = host;
  const key = tabs.map((t) => `${t.id}:${t.label}:${t.scope ?? ""}`).join("|");
  useLayoutEffect(() => {
    setPageTabs(tabs.map(({ id, label, scope }) => ({ id, label, ...(scope ? { scope } : {}) })));
    return () => setPageTabs(null);
    // The labels are what matter, and `key` holds them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, setPageTabs]);
  useLayoutEffect(() => {
    setLocked(locked);
    return () => setLocked(false);
  }, [locked, setLocked]);
  const active = tabs.find((t) => t.id === tabOn(host));
  // The slot is there only while the drawer is, closing included.
  if (!host.slot || !active) return null;
  return createPortal(<SettingsForm>{active.content}</SettingsForm>, host.slot);
}
