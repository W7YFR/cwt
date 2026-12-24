/* Visit counts, sent to GoatCounter.
 *
 * This module only sends. usage.ts names every event and calls `count`.
 *
 * A count is the name of a page or of an event, and the browser window's
 * width. The first page count of a load also names the site that sent the
 * visit. The width says what windows the layout has to fit. A count never
 * carries a recording, what you key, a setting, a share link or a callsign.
 * GoatCounter sets no cookie and keeps nothing in the browser. The page's CSP
 * in index.html lets a count go to COUNT_URL and nowhere else.
 *
 * One GoatCounter site counts every W7YFR site. Each count of this app starts
 * with "cwt": a page as /cwt/qso, an event as cwt/rag-chew-on.
 *
 * A page is counted once per load, so a count says that a page was used, not
 * how often you switched to it. An event is counted each time it happens, so
 * GoatCounter's visit ID shows how often one visit did it.
 *
 * No count goes out from the dev server, a test, a local address, a browser
 * that a program drives, or a browser that asks sites not to track it
 * (Global Privacy Control or Do Not Track). The dev server writes each count
 * to the console instead, as it would go out.
 */

/** Where counts go. The site code is the name before goatcounter.com. The
 *  CSP in index.html names the same address. */
export const COUNT_URL = "https://w7yfr.goatcounter.com/count";

/** What starts each count of this app, apart from the other sites on the same counter. */
const APP = "cwt";

/** The hosts count.js treats as local: this computer and the private networks. */
const LOCAL = /(localhost$|^127\.|^10\.|^172\.(1[6-9]|2[0-9]|3[0-1])\.|^192\.168\.|^0\.0\.0\.0$|^\[::1\]$)/;

/** What decides whether this browser counts. Its own argument, so a test can set each part. */
export interface Where {
  readonly dev: boolean;
  readonly host: string;
  readonly webdriver: boolean;
  readonly gpc: boolean;
  readonly dnt: string | null;
}

function here(): Where {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  return {
    dev: import.meta.env.DEV,
    host: location.hostname,
    webdriver: nav.webdriver === true,
    gpc: nav.globalPrivacyControl === true,
    dnt: nav.doNotTrack ?? (window as Window & { doNotTrack?: string }).doNotTrack ?? null,
  };
}

/** Whether this browser sends counts. */
export function counts(where: Where = here()): boolean {
  if (where.dev || where.webdriver || where.gpc || where.dnt === "1") return false;
  return where.host !== "" && !LOCAL.test(where.host);
}

/** The pages counted since the page loaded. */
const sent = new Set<string>();

/** The site that sent this visit, as its origin only, or "" for none or this site. */
function from(): string {
  try {
    const ref = new URL(document.referrer);
    return ref.origin === location.origin ? "" : ref.origin;
  } catch {
    return "";
  }
}

/** The address of one count. */
export function countAddress(path: string, event: boolean, referrer: string, width: number): string {
  const q = new URLSearchParams({ p: path });
  if (event) q.set("e", "true");
  if (referrer) q.set("r", referrer);
  if (width > 0) q.set("s", String(width));
  q.set("rnd", Math.random().toString(36).slice(2));
  return `${COUNT_URL}?${q}`;
}

/** Whether a page count of this load went out. Only the first page count says where the visit came from. */
let referred = false;

function send(path: string, event: boolean): void {
  if (!event && sent.has(path)) return;
  const dev = import.meta.env.DEV && import.meta.env.MODE !== "test";
  if (!dev && !counts()) return;
  if (!event) sent.add(path);
  const referrer = event || referred ? "" : from();
  if (!event) referred = true;
  if (dev) {
    console.info(`[count] ${event ? "event" : "page"} ${path}, ${window.innerWidth}px wide${referrer ? `, from ${referrer}` : ""}`);
    return;
  }
  try {
    navigator.sendBeacon(countAddress(path, event, referrer, window.innerWidth));
  } catch {
    // A count that cannot go is no count. The app does not depend on it.
  }
}

/** The events counted once per load, so far. */
const onceSent = new Set<string>();

/** Send one count of this app: `name` with the app's prefix. A page counts
 *  once per load, an event each time, and a "once" event once per load. Only
 *  usage.ts calls this. */
export function count(name: string, kind: "page" | "event" | "once"): void {
  if (kind === "once") {
    if (onceSent.has(name)) return;
    onceSent.add(name);
  }
  if (kind === "page") send(`/${APP}/${name}`, false);
  else send(`${APP}/${name}`, true);
}
