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
import { usage } from "@/io/usage";
import {
  LINK_WARN, PAGE_FIELDS, colorsInQuery, colorsLinkFor, decodeColors, decodeShared, hasShared, linkFor, sharedInQuery, sharedOf,
  type Decoded, type DecodedColors, type Shared, type SharedColors, type SharePage,
} from "@/io/share";
import { backToMine, keepShared, loadBefore, takeShared } from "@/io/shareBefore";
import { forgetCurrentTake, loadPrefs, rememberEchoRun, rememberPracticing, rememberQso, type Prefs } from "@/io/storage";
import type { ReviewSettings } from "@/types";
import { settingsOf as echoSettingsOf } from "@/echo/echo";
import { shareRows } from "./shareRows";
import { MenuHeading } from "./Toolbar";
import { Modal } from "./Modal";
import { COLOR_ROWS } from "./colorRows";
import {
  LOOK_EVENT, backToMyColors, freeName, keepColors, loadColorsBefore, loadPalettes, sameColors, savePalette, takeColors,
} from "./look";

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
function Sheet({ title, id, testId, onClose, closer = false, overdrawer = false, children, ...data }: {
  title: string;
  id: string;
  testId: string;
  onClose(): void;
  closer?: boolean;
  /** Opened over the Settings drawer. */
  overdrawer?: boolean;
  children: React.ReactNode;
  "data-page"?: string;
}): React.ReactElement {
  return (
    <Modal onClose={onClose} labelledBy={id}>
      <div
        className={overdrawer ? "sheet overdrawer" : "sheet"}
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
  const onList = shared.page === "echo" && echoSettingsOf(loadPrefs().echo).practice === "list";
  return (
    <LinkDialog
      title="Share settings"
      testId="share-dialog"
      count={shared.page}
      link={linkFor(shared, window.location.origin + window.location.pathname)}
      tooLong="A shorter script makes a shorter link."
      onClose={onClose}
    >
      <p className="hint">
        Send this link to a friend. It opens the app with the {PAGE_NAMES[shared.page]} page&rsquo;s settings as you have
        them now. Your name, call, friends and microphone stay out of the link.
      </p>
      {onList && (
        <p className="hint" data-testid="share-no-list">
          Your word lists stay out of the link too. So the link sets Practice to Call signs.
        </p>
      )}
    </LinkDialog>
  );
}

/** A link to send, in a box, with Copy and the system's Share…. `children`
 *  say what the link is. */
function LinkDialog({ title, testId, count, link, tooLong, overdrawer = false, onClose, children }: {
  title: string;
  testId: string;
  /** What the link carries: one page's settings, or the colors. */
  count: SharePage | "colors";
  link: string;
  /** What makes the link shorter, after the warning for a long one. */
  tooLong?: string;
  overdrawer?: boolean;
  onClose(): void;
  children: React.ReactNode;
}): React.ReactElement {
  const [copied, setCopied] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => box.current?.select(), []);
  const canShare = typeof navigator.share === "function";
  return (
    <Sheet title={title} id={`${testId}-title`} testId={testId} closer overdrawer={overdrawer} onClose={onClose}>
      {children}
      <textarea ref={box} readOnly rows={3} value={link} data-testid="share-link" aria-label="Link" onFocus={(e) => e.target.select()} />
      {link.length > LINK_WARN && (
        <p className="hint warn" data-testid="share-long">
          The link is {link.length.toLocaleString()} characters long. Some chat and email apps cut a link longer than{" "}
          {LINK_WARN.toLocaleString()} characters.{tooLong ? ` ${tooLong}` : ""}
        </p>
      )}
      <div className="confirm">
        {canShare && (
          <button
            type="button"
            data-testid="share-native"
            onClick={() =>
              void navigator
                .share({ url: link })
                .then(() => usage.shared(count, "share"))
                .catch(() => {})
            }
          >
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
              .then(() => {
                setCopied(true);
                usage.shared(count, "copy");
              })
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

/* ---- colors -------------------------------------------------------------- */

/** The link to a set of colors, over Settings, where Share opens it. */
export function ColorsShareDialog({ shared, onClose }: { shared: SharedColors; onClose(): void }): React.ReactElement {
  return (
    <LinkDialog
      title="Share colors"
      testId="colors-share-dialog"
      count="colors"
      link={colorsLinkFor(shared, window.location.origin + window.location.pathname)}
      overdrawer
      onClose={onClose}
    >
      <p className="hint">
        Send this link to a friend, or open it in another browser. It offers the colors
        {shared.name ? <> saved as <b>{shared.name}</b></> : " you have picked"}. The link carries no other settings.
      </p>
    </LinkDialog>
  );
}

/** The colors in the address, read once at start. They come off the
 *  address, so a reload does not ask again. Null when there is nothing to
 *  ask: no link, or the colors in use already. */
export function openColorsLink(): DecodedColors | null {
  const data = colorsInQuery(window.location.search);
  if (data === null) return null;
  const query = new URLSearchParams(window.location.search);
  query.delete("colors");
  const rest = query.toString();
  history.replaceState(null, "", window.location.pathname + (rest ? `?${rest}` : "") + window.location.hash);
  const decoded = decodeColors(data);
  if (!decoded) return null;
  const prefs = loadPrefs();
  return prefs.customColors && sameColors(prefs.colors ?? {}, decoded.shared.colors) ? null : decoded;
}

/** The colors of `shared`, one row each: the name, a swatch and the color. */
function ColorRows({ shared }: { shared: SharedColors }): React.ReactElement {
  return (
    <dl className="sharerows colorrows" data-testid="colors-rows">
      {COLOR_ROWS.filter((r) => shared.colors[r.token]).map((r) => (
        <div key={r.token}>
          <dt>{r.name}</dt>
          <dd>
            <span className="swatch" aria-hidden="true" style={{ background: shared.colors[r.token] }} />
            {shared.colors[r.token]}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The sheet a colors link opens: the colors, and whether to save or use
 *  them. */
export function ColorsConfirm({ link, onClose }: { link: DecodedColors; onClose(): void }): React.ReactElement {
  const yes = useRef<HTMLButtonElement>(null);
  useEffect(() => yes.current?.focus(), []);
  const { shared } = link;
  const [saved, setSaved] = useState<string | null>(() => loadPalettes().find((p) => sameColors(p.colors, shared.colors))?.name ?? null);
  const all = COLOR_ROWS.every((r) => shared.colors[r.token]);
  return (
    <Sheet title="Shared colors" id="colors-confirm-title" testId="colors-confirm" onClose={onClose}>
      <p className="hint">
        Someone sent you a link with {shared.name ? <>the colors <b>{shared.name}</b></> : "these colors"}:
      </p>
      <ColorRows shared={shared} />
      {!all && <p className="hint">Every other color stays the theme&rsquo;s.</p>}
      {(link.skipped > 0 || link.newer) && (
        <p className="hint" data-testid="colors-skipped">
          {link.newer
            ? "The link is from a newer version of the app. Some of its colors are left out."
            : link.skipped === 1
              ? "1 color in the link can't be read, so it is left out."
              : `${link.skipped} colors in the link can't be read, so they are left out.`}
        </p>
      )}
      <p className="hint">
        Save these colors keeps them in My colors, on the System tab of Settings. Your own colors are kept when you
        use these. A bar at the top of the page lets you go back to them.
      </p>
      <div className="confirm stack">
        <button type="button" data-testid="colors-keep" onClick={onClose}>
          Keep mine
        </button>
        <button
          type="button"
          data-testid="colors-save"
          disabled={saved !== null}
          onClick={() => {
            const name = freeName(shared.name ?? "Colors from a link");
            savePalette(name, shared.colors);
            setSaved(name);
          }}
        >
          {saved ? "Saved" : "Save these colors"}
        </button>
        <button
          type="button"
          className="primary"
          ref={yes}
          data-testid="colors-use"
          onClick={() => {
            takeColors(shared.colors);
            onClose();
          }}
        >
          Use these colors
        </button>
      </div>
      <span className="visually-hidden" role="status">
        {saved ? `Saved as ${saved}.` : ""}
      </span>
    </Sheet>
  );
}

/** The colors link opened at start, if any. Set once, by `main.tsx`. */
let colorsLink: DecodedColors | null = null;
export function askColors(link: DecodedColors | null): void {
  colorsLink = link;
}

/** The sheet for a colors link opened at start. The app draws this once. */
export function ColorsLinkSheet(): React.ReactElement | null {
  const [link, setLink] = useState(() => colorsLink);
  if (!link) return null;
  return (
    <ColorsConfirm
      link={link}
      onClose={() => {
        colorsLink = null;
        setLink(null);
      }}
    />
  );
}

/** While a link's colors are in use over yours: keep them, or go back. */
export function ColorsBanner(): React.ReactElement | null {
  const [before, setBefore] = useState(loadColorsBefore);
  useEffect(() => {
    const reread = () => setBefore(loadColorsBefore());
    window.addEventListener(LOOK_EVENT, reread);
    return () => window.removeEventListener(LOOK_EVENT, reread);
  }, []);
  if (!before) return null;
  return (
    <p className="banner info" role="status" data-testid="colors-banner">
      <span>You are using colors from a link.</span>{" "}
      <button
        className="link"
        data-testid="colors-keep-these"
        onClick={() => {
          document.querySelector<HTMLElement>("header button:not(:disabled), header a[href]")?.focus();
          keepColors();
        }}
      >
        Keep these colors
      </button>{" "}
      <button className="link" data-testid="colors-back" onClick={backToMyColors}>
        Back to my colors
      </button>
    </p>
  );
}
