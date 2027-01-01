/* Helpers for debugging, typed into the browser's console as `__cwt.<name>()`.
 * One object, so the console offers each name as you type `__cwt.`, and
 * `__cwt.help()` lists them. None of them shows in the app's own controls.
 */

/** What each helper does, by name, for `__cwt.help()`. */
const docs = new Map<string, string>();

/** The console's object, made on first use. Help is set each time: a hot
 *  update makes this module, and its list, again. */
function cwt(): Record<string, unknown> {
  const w = window as unknown as { __cwt?: Record<string, unknown> };
  w.__cwt ??= {};
  w.__cwt.help = help;
  return w.__cwt;
}

/** Add `fn` to `__cwt` as `name`, with `doc` for its line in help. */
export function addHelper(name: string, doc: string, fn: (...args: never[]) => unknown): void {
  docs.set(name, doc);
  if (typeof window !== "undefined") cwt()[name] = fn;
}

/** Print every helper, a line each. */
function help(): void {
  const lines = [...docs].map(([name, doc]) => `__cwt.${name}: ${doc}`);
  console.info(["__cwt.help(): this list.", ...lines].join("\n"));
}

/* ---- the suggested reply before each of your lines ----------------------- */

/** The tab's switch, so a reload keeps it. */
const REPLIES_KEY = "cwt:suggested-replies";

/** Fired on `window` when the switch changes. */
export const REPLIES_EVENT = "cwt-suggested-replies";

/** Whether the QSO page's log shows the reply suggested before each of
 *  your lines. */
export function suggestedRepliesOn(): boolean {
  try {
    return sessionStorage.getItem(REPLIES_KEY) === "1";
  } catch {
    return false;
  }
}

/** Show or hide the suggested replies in the QSO log, for this tab. */
export function setSuggestedReplies(on: boolean): void {
  try {
    if (on) sessionStorage.setItem(REPLIES_KEY, "1");
    else sessionStorage.removeItem(REPLIES_KEY);
  } catch {
    /* no session storage: nothing changes */
  }
  window.dispatchEvent(new Event(REPLIES_EVENT));
}

/** Call `changed` when the switch changes, for `useSyncExternalStore`. */
export function onSuggestedReplies(changed: () => void): () => void {
  window.addEventListener(REPLIES_EVENT, changed);
  return () => window.removeEventListener(REPLIES_EVENT, changed);
}

addHelper(
  "suggestedReplies",
  "suggestedReplies() shows, above each line you sent on the QSO page, the reply suggested before it, " +
    "for this tab. suggestedReplies(false) hides them.",
  (on = true) => {
    setSuggestedReplies(on);
    return on ? "Suggested replies show in the QSO log." : "Suggested replies hidden.";
  },
);

/* ---- the Live page, while it is being tried out ------------------------- */

/** The switch, kept across reloads and tabs until it is turned off. */
const LIVE_KEY = "cwt:live-page";

/** Fired on `window` when the switch changes. */
export const LIVE_EVENT = "cwt-live-page";

/** Whether the page switch offers the Live page. */
export function livePageOn(): boolean {
  try {
    return localStorage.getItem(LIVE_KEY) === "1";
  } catch {
    return false;
  }
}

/** Call `changed` when the switch changes, for `useSyncExternalStore`. */
export function onLivePage(changed: () => void): () => void {
  window.addEventListener(LIVE_EVENT, changed);
  return () => window.removeEventListener(LIVE_EVENT, changed);
}

/** Add the Live page to the page switch, or take it away. */
export function setLivePage(on: boolean): void {
  try {
    if (on) localStorage.setItem(LIVE_KEY, "1");
    else localStorage.removeItem(LIVE_KEY);
  } catch {
    /* no local storage: nothing changes */
  }
  window.dispatchEvent(new Event(LIVE_EVENT));
}

addHelper(
  "enableLive",
  "enableLive() adds the Live page to the page switch, kept across reloads. enableLive(false) takes it away.",
  (on = true) => {
    setLivePage(on);
    return on ? "The Live page is in the page switch." : "The Live page is gone from the page switch.";
  },
);

/* ---- the Morserino, while it is being tried out -------------------------- */

/** The switch, kept across reloads and tabs until it is turned off. */
const MORSERINO_KEY = "cwt:morserino";

/** Fired on `window` when the switch changes. */
export const MORSERINO_EVENT = "cwt-morserino";

/** Whether Settings offers the Morserino, under Input. */
export function morserinoOn(): boolean {
  try {
    return localStorage.getItem(MORSERINO_KEY) === "1";
  } catch {
    return false;
  }
}

/** Call `changed` when the switch changes, for `useSyncExternalStore`. */
export function onMorserino(changed: () => void): () => void {
  window.addEventListener(MORSERINO_EVENT, changed);
  return () => window.removeEventListener(MORSERINO_EVENT, changed);
}

/** Offer the Morserino in Settings, or take it away. */
export function setMorserino(on: boolean): void {
  try {
    if (on) localStorage.setItem(MORSERINO_KEY, "1");
    else localStorage.removeItem(MORSERINO_KEY);
  } catch {
    /* no local storage: nothing changes */
  }
  window.dispatchEvent(new Event(MORSERINO_EVENT));
}

addHelper(
  "enableMorserino",
  "enableMorserino() adds the Morserino to Settings, under Input, kept across reloads. enableMorserino(false) takes it away.",
  (on = true) => {
    setMorserino(on);
    return on ? "The Morserino is in Settings, under Input." : "The Morserino is gone from Settings.";
  },
);

/* ---- the debug panel ------------------------------------------------------ */

/** The switch, kept across reloads and tabs until it is turned off. */
const DEBUG_KEY = "cwt:debug";

/** Fired on `window` when the switch changes. */
export const DEBUG_EVENT = "cwt-debug";

/** Whether the debug panel shows: `?debug` in the address, or the switch. */
export function debugPanelOn(): boolean {
  if (typeof location === "undefined") return false;
  if (new URLSearchParams(location.search).has("debug")) return true;
  try {
    return localStorage.getItem(DEBUG_KEY) === "1";
  } catch {
    return false;
  }
}

/** Show or hide the debug panel. */
export function setDebugPanel(on: boolean): void {
  try {
    if (on) localStorage.setItem(DEBUG_KEY, "1");
    else localStorage.removeItem(DEBUG_KEY);
  } catch {
    /* no local storage: nothing changes */
  }
  window.dispatchEvent(new Event(DEBUG_EVENT));
}

/** Call `changed` when the switch changes, for `useSyncExternalStore`. */
export function onDebugPanel(changed: () => void): () => void {
  window.addEventListener(DEBUG_EVENT, changed);
  return () => window.removeEventListener(DEBUG_EVENT, changed);
}

addHelper(
  "debug",
  "debug(true) shows the debug panel on every page, kept across reloads, as ?debug does: the debug switches, " +
    "the last rag chew lines, the Save buttons and the build. debug(false) or the panel's close hides it.",
  (on = true) => {
    setDebugPanel(on);
    return on ? "The debug panel shows." : "The debug panel is hidden.";
  },
);

/* ---- a stand-in Vail adapter --------------------------------------------- */

addHelper(
  "mockVail",
  "mockVail() puts in a stand-in Vail adapter, for this tab, until a reload. Then Connect in Settings, under Microphone. " +
    "It resolves to the adapter: `v = await __cwt.mockVail()`, then `v.key(\"CQ TEST\")` keys text at the app's speed, " +
    "`v.press(true)` and `v.press(false)` key by hand, and `v.unplug()` and `v.plug()` unplug it and plug it in.",
  () => import("./capture/mockVail").then((m) => m.installMockVail()),
);

addHelper(
  "mockMorserino",
  "mockMorserino() puts in a stand-in Morserino, for this tab, until a reload, and adds the Morserino to Settings. " +
    "It resolves to the Morserino: `m = await __cwt.mockMorserino()`, then `m.key(\"CQ TEST\", 25)` keys text at 25 WPM, " +
    "`m.press(true)` and `m.press(false)` key by hand, and `m.leaveKeyer()` and `m.startKeyer()` leave CW Keyer and start it.",
  () =>
    import("./capture/mockMorserino").then((m) => {
      setMorserino(true);
      return m.installMockMorserino();
    }),
);
