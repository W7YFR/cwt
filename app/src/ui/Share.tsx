/* Share links: one page's settings, sent to someone else.
 *
 * **Share settings…** in ⋯ on Send, Copy, QSO and Echo makes a link to the
 * page's settings. A link opened asks first, in a sheet that lists what it
 * sets. Using it keeps your settings first, gets its page ready for a new
 * session and reloads the page: every screen reads its settings once, at
 * mount. A banner then offers to keep the link's settings or go back to
 * yours. See docs/share-links.md.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  LINK_WARN, PAGE_FIELDS, decodeShared, hasShared, linkFor, sharedInQuery, sharedOf, type Decoded, type Shared, type SharePage,
} from "@/io/share";
import { backToMine, keepShared, loadBefore, takeShared } from "@/io/shareBefore";
import { forgetCurrentTake, loadPrefs, rememberEchoRun, rememberPracticing, rememberQso, type Prefs } from "@/io/storage";
import type { ReviewSettings } from "@/types";
import { settingsOf as echoSettingsOf } from "@/echo/echo";
import { shareRows } from "./shareRows";
import { MenuHeading } from "./Toolbar";
import { Modal } from "./Modal";

/** The page's reload, as an object so a test can stub it. */
export const reloader = { reload: (): void => window.location.reload() };

/** Asks the Copy page, once, to put a new QSO on the page after the reload. */
const START_KEY = "cwt:share-start";

/** What the Copy page puts on the page for a link just used: a generated
 *  QSO, or the link's script. Null when no link asked. Once: asking clears
 *  it. */
export function takeStartAsk(): "generate" | "script" | null {
  try {
    const asked = sessionStorage.getItem(START_KEY);
    sessionStorage.removeItem(START_KEY);
    return asked === "generate" || asked === "script" ? asked : null;
  } catch {
    return null;
  }
}

/** Use `shared`, get its page ready for a new session, and reload. One
 *  button then starts it: Record on Send, Start on Copy, QSO and Echo. */
function use(shared: Shared): void {
  takeShared(shared);
  if (shared.page === "practice") {
    // As New session: an empty session at the link's message and speed.
    forgetCurrentTake();
    rememberPracticing(true);
  } else if (shared.page === "qso") {
    // As New QSO: the log kept from before goes.
    rememberQso(null);
  } else if (shared.page === "echo") {
    // A run left paused goes, so the next run is the link's.
    rememberEchoRun(null);
  } else {
    try {
      sessionStorage.setItem(START_KEY, shared.prefs.copyText !== undefined ? "script" : "generate");
    } catch {
      /* the QSO on the page stays, and Generate QSO makes the link's */
    }
  }
  reloader.reload();
}

/** The settings in the address, read once at start, before the screens read
 *  their settings. They come off the address, so a reload does not ask
 *  again. Null when there is nothing to ask. */
export function openLink(): Decoded | null {
  const data = sharedInQuery(window.location.search);
  if (data === null) return null;
  const query = new URLSearchParams(window.location.search);
  query.delete("settings");
  const rest = query.toString();
  history.replaceState(null, "", window.location.pathname + (rest ? `?${rest}` : "") + window.location.hash);
  const decoded = decodeShared(data);
  if (!decoded) return null;
  return hasShared(loadPrefs(), decoded.shared) ? null : decoded;
}

/* ---- the Copy page's script --------------------------------------------- */

/* Whether the Copy page shows a script: Share settings then carries it. The
   Copy page says so as its file changes. */
let script = false;
export function showsScript(on: boolean): void {
  script = on;
}

/* ---- the Send page's session --------------------------------------------- */

/* The Send page's settings as the page shows them. A session opened keeps its
   own speed and does not save it, and other changes save a moment later. So
   the saved settings can differ from the page, and the link takes the page's.
   The Send page says so as its settings change. Null off the Send page. */
let send: Partial<Prefs> | null = null;
export function showsSend(settings: ReviewSettings | null): void {
  if (!settings) {
    send = null;
    return;
  }
  send = Object.fromEntries(PAGE_FIELDS.practice.filter((k) => k in settings).map((k) => [k, settings[k as keyof ReviewSettings]]));
}

/** The settings of `page` as they are now. */
function current(page: SharePage): Shared {
  const prefs = page === "practice" && send ? { ...loadPrefs(), ...send } : loadPrefs();
  return sharedOf(prefs, page, { text: page === "copy" && script });
}

/* ---- the sheet a link opens --------------------------------------------- */

/** What Use these settings does to the page, for the sheet. */
function startOf(shared: Shared): string {
  if (shared.page === "practice") return "Using them starts a new session on the Send page.";
  if (shared.page === "qso") return "Using them clears the QSO page's log for a new QSO.";
  if (shared.page === "echo") return "Using them ends a run you left paused on the Echo page.";
  return shared.prefs.copyText !== undefined
    ? "Using them puts the script on the Copy page, in place of the QSO there."
    : "Using them generates a new QSO on the Copy page, in place of the QSO there.";
}

/** The settings of `shared`, one row each. */
function Rows({ shared }: { shared: Shared }): React.ReactElement {
  return (
    <dl className="sharerows" data-testid="share-rows">
      {shareRows(shared).map((r, i) => (
        <div key={i}>
          <dt>{r.name}</dt>
          <dd>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A sheet with the app's dialog in it, in the app's modal, closed by a
 *  click outside or Esc. `closer`: a × at the title's right closes it too. */
function Sheet({ title, id, testId, onClose, closer = false, children, ...data }: {
  title: string;
  id: string;
  testId: string;
  onClose(): void;
  closer?: boolean;
  children: React.ReactNode;
  "data-page"?: string;
}): React.ReactElement {
  return (
    <Modal onClose={onClose} labelledBy={id}>
      <div
        className="sheet"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="dialog" data-testid={testId} {...data}>
          {closer ? (
            <div className="drawerhead">
              <h2 id={id}>{title}</h2>
              <button className="iconbtn drawerclose" aria-label="Close" data-testid={`${testId}-close`} onClick={onClose}>
                ×
              </button>
            </div>
          ) : (
            <h2 id={id}>{title}</h2>
          )}
          {children}
        </div>
      </div>
    </Modal>
  );
}

/** The sheet a link opens: what it sets, and whether to use it. */
export function ShareConfirm({ link, onClose }: { link: Decoded; onClose(): void }): React.ReactElement {
  const yes = useRef<HTMLButtonElement>(null);
  useEffect(() => yes.current?.focus(), []);
  return (
    <Sheet title="Shared settings" id="share-confirm-title" testId="share-confirm" data-page={link.shared.page} onClose={onClose}>
      <p className="hint">Someone sent you a link with these settings:</p>
      <Rows shared={link.shared} />
      {(link.skipped > 0 || link.newer) && (
        <p className="hint" data-testid="share-skipped">
          {link.newer
            ? "The link is from a newer version of the app. Some of its settings are left out."
            : link.skipped === 1
              ? "1 setting in the link can't be read, so it is left out."
              : `${link.skipped} settings in the link can't be read, so they are left out.`}
        </p>
      )}
      <p className="hint">{startOf(link.shared)}</p>
      <p className="hint">Your own settings are kept. A bar at the top of the page lets you go back to them.</p>
      <div className="confirm stack">
        <button type="button" data-testid="share-keep" onClick={onClose}>
          Keep mine
        </button>
        <button type="button" className="primary" ref={yes} data-testid="share-use" onClick={() => use(link.shared)}>
          Use these settings
        </button>
      </div>
    </Sheet>
  );
}

/* ---- the banner ---------------------------------------------------------- */

/** While a link's settings are in use over yours: keep them, or go back. */
export function SharedBanner(): React.ReactElement | null {
  const [before, setBefore] = useState(loadBefore);
  if (!before) return null;
  return (
    <p className="banner info" role="status" data-testid="share-banner">
      <span>You are using settings from a link.</span>{" "}
      <button
        className="link"
        data-testid="share-keep-these"
        onClick={() => {
          keepShared();
          // The banner goes, and the focus with it: on to the page's first
          // control, not back to the top of the page.
          document.querySelector<HTMLElement>("header button:not(:disabled), header a[href]")?.focus();
          setBefore(null);
        }}
      >
        Keep these settings
      </button>{" "}
      <button
        className="link"
        data-testid="share-back"
        onClick={() => {
          backToMine();
          reloader.reload();
        }}
      >
        Back to my settings
      </button>
    </p>
  );
}

/* ---- ⋯ and the Share dialog ---------------------------------------------- */

/* ⋯ closes, and its items go, before a dialog would show. So the dialog is
   asked for here and drawn by `ShareDialogs`, which the app keeps. */
let asked: Shared | null = null;
const listeners = new Set<() => void>();
function ask(next: Shared | null): void {
  asked = next;
  for (const l of listeners) l();
}
function onAsked(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** ⋯'s item that makes a link to the page's settings. */
export function ShareItem({ page }: { page: SharePage }): React.ReactElement {
  return (
    <>
      <MenuHeading>Share</MenuHeading>
      <button type="button" data-testid="share-settings" onClick={() => ask(current(page))}>
        Share settings…
      </button>
    </>
  );
}

/** The Share dialog, when asked for. The app draws this once. */
export function ShareDialogs(): React.ReactElement | null {
  const now = useSyncExternalStore(onAsked, () => asked);
  return now ? <ShareDialog shared={now} onClose={() => ask(null)} /> : null;
}

const PAGE_NAMES: Record<SharePage, string> = { practice: "Send", copy: "Copy", qso: "QSO", echo: "Echo" };

function ShareDialog({ shared, onClose }: { shared: Shared; onClose(): void }): React.ReactElement {
  const link = linkFor(shared, window.location.origin + window.location.pathname);
  const [copied, setCopied] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => box.current?.select(), []);
  const canShare = typeof navigator.share === "function";
  const onList = shared.page === "echo" && echoSettingsOf(loadPrefs().echo).practice === "list";
  return (
    <Sheet title="Share settings" id="share-title" testId="share-dialog" closer onClose={onClose}>
      <p className="hint">
        Send this link to a friend. It opens the app with the {PAGE_NAMES[shared.page]} page&rsquo;s settings as you have
        them now. Your name, call, friends and microphone stay out of the link.
      </p>
      {onList && (
        <p className="hint" data-testid="share-no-list">
          Your word lists stay out of the link too. So the link sets Practice to Call signs.
        </p>
      )}
      <textarea ref={box} readOnly rows={3} value={link} data-testid="share-link" aria-label="Link" onFocus={(e) => e.target.select()} />
      {link.length > LINK_WARN && (
        <p className="hint warn" data-testid="share-long">
          The link is {link.length.toLocaleString()} characters long. Some chat and email apps cut a link longer than{" "}
          {LINK_WARN.toLocaleString()} characters. A shorter script makes a shorter link.
        </p>
      )}
      <div className="confirm">
        {canShare && (
          <button type="button" data-testid="share-native" onClick={() => void navigator.share({ url: link }).catch(() => {})}>
            Share…
          </button>
        )}
        <button
          type="button"
          className="primary"
          data-testid="share-copy"
          data-copied={String(copied)}
          onClick={() =>
            void navigator.clipboard
              ?.writeText(link)
              .then(() => setCopied(true))
              .catch(() => box.current?.select())
          }
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      {/* A screen reader does not always read the new name of the button it
          is on. */}
      <span className="visually-hidden" role="status" data-testid="share-copied">
        {copied ? "Link copied." : ""}
      </span>
    </Sheet>
  );
}
