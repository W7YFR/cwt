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
import { usage, type ShareOf } from "@/io/usage";
import {
  LINK_WARN, PAGE_FIELDS, TITLE_MAX, colorsInQuery, colorsLinkFor, decodeColors, decodeShared, hasShared, linkFor, sharedInQuery, sharedOf,
  type Decoded, type DecodedColors, type LinkTitle, type Shared, type SharedColors, type SharePage,
} from "@/io/share";
import { backToMine, keepShared, loadBefore, retitle, takeShared } from "@/io/shareBefore";
import { forgetCurrentTake, loadPrefs, rememberEchoRun, rememberPracticing, rememberQso, savePrefs, type Prefs } from "@/io/storage";
import type { ReviewSettings } from "@/types";
import { settingsOf as echoSettingsOf } from "@/echo/echo";
import { shareRows } from "./shareRows";
import { MenuHeading } from "./Toolbar";
import { Banner } from "./kit/Banner";
import { Dialog, DialogButtons } from "./kit/Dialog";
import { Field } from "./kit/Field";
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
  // Settings left open before the link does not come back over its page.
  savePrefs({ ...loadPrefs(), settingsOpen: false });
  if (shared.page === "practice") {
    // As New session: an empty session at the link's message and speed.
    forgetCurrentTake();
    rememberPracticing(true);
    // A playlist on the page is left, with its place and its runs.
    const { playlistRun } = loadPrefs();
    if (playlistRun) savePrefs({ ...loadPrefs(), playlistRun: { ...playlistRun, open: false } });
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

/** Take `name` off the address, so a reload does not ask again. */
export function offAddress(name: string): void {
  const query = new URLSearchParams(window.location.search);
  query.delete(name);
  const rest = query.toString();
  history.replaceState(null, "", window.location.pathname + (rest ? `?${rest}` : "") + window.location.hash);
}

/** The settings in the address, read once at start, before the screens read
 *  their settings. They come off the address, so a reload does not ask
 *  again. Null when there is nothing to ask. */
export function openLink(): Decoded | null {
  const data = sharedInQuery(window.location.search);
  if (data === null) return null;
  offAddress("settings");
  const decoded = decodeShared(data);
  if (!decoded) return null;
  if (!hasShared(loadPrefs(), decoded.shared)) return decoded;
  // Nothing to ask. The banner still says what the link is for.
  const { title, subtitle } = decoded.shared;
  if ((title || subtitle) && !retitle(decoded.shared)) notice = decoded.shared;
  return null;
}

/** A link opened whose settings were yours already, for the banner to name. */
let notice: LinkTitle | null = null;

/* ---- a link's title ------------------------------------------------------ */

/** The boxes that name a link, in a Share dialog. */
export function TitleFields({ value, onChange }: { value: LinkTitle; onChange(next: LinkTitle): void }): React.ReactElement {
  const box = (key: keyof LinkTitle, label: string) => (
    <Field label={label}>
      <input
        type="text"
        value={value[key] ?? ""}
        maxLength={TITLE_MAX}
        placeholder="Optional"
        data-testid={`share-${key}`}
        onChange={(e) => onChange({ ...value, [key]: e.target.value })}
      />
    </Field>
  );
  return (
    <>
      {box("title", "Title")}
      {box("subtitle", "Subtitle")}
    </>
  );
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
export function showsSend(settings: { [K in keyof ReviewSettings]: ReviewSettings[K] | undefined } | null): void {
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

/** The sheet a link opens: what it sets, and whether to use it. */
export function ShareConfirm({ link, onClose }: { link: Decoded; onClose(): void }): React.ReactElement {
  const { title, subtitle } = link.shared;
  const yes = useRef<HTMLButtonElement>(null);
  return (
    <Dialog title={title ?? "Shared settings"} subtitle={subtitle} testId="share-confirm" data-page={link.shared.page} focus={yes} onClose={onClose}>
      {!title && !subtitle && <p className="hint">Someone sent you a link with these settings:</p>}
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
      <DialogButtons stack cancel={onClose} cancelLabel="Keep mine" cancelTestId="share-keep">
        <button type="button" className="primary" ref={yes} data-testid="share-use" onClick={() => use(link.shared)}>
          Use these settings
        </button>
      </DialogButtons>
    </Dialog>
  );
}

/* ---- the banner ---------------------------------------------------------- */

/** While a link's settings are in use over yours: keep them, or go back. For
 *  a link whose settings were yours already: only what it is for. */
export function SharedBanner(): React.ReactElement | null {
  const [before, setBefore] = useState(loadBefore);
  const [named, setNamed] = useState(() => notice);
  if (!before) {
    if (!named) return null;
    return (
      <Banner
        tone="info"
        testId="share-named"
        title={named.title}
        subtitle={named.subtitle}
        onDismiss={() => {
          notice = null;
          setNamed(null);
        }}
      />
    );
  }
  return (
    <Banner
      tone="info"
      testId="share-banner"
      title={before.link?.title}
      subtitle={before.link?.subtitle}
      actions={[
        {
          label: "Keep these settings",
          testId: "share-keep-these",
          onClick: () => {
            keepShared();
            // The banner goes, and the focus with it: on to the page's first
            // control, not back to the top of the page.
            document.querySelector<HTMLElement>("header button:not(:disabled), header a[href]")?.focus();
            setBefore(null);
          },
        },
        {
          label: "Back to my settings",
          primary: true,
          testId: "share-back",
          onClick: () => {
            backToMine();
            reloader.reload();
          },
        },
      ]}
    >
      {/* With a title, the two buttons say it. */}
      {!before.link?.title && !before.link?.subtitle && "You are using settings from a link."}
    </Banner>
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
  const [title, setTitle] = useState<LinkTitle>({});
  const onList = shared.page === "echo" && echoSettingsOf(loadPrefs().echo).practice === "list";
  return (
    <LinkDialog
      title="Share settings"
      testId="share-dialog"
      count={shared.page}
      link={linkFor({ ...shared, ...title }, window.location.origin + window.location.pathname)}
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
      <TitleFields value={title} onChange={setTitle} />
    </LinkDialog>
  );
}

/** A link to send, in a box, with Copy and the system's Share…. `children`
 *  say what the link is. */
export function LinkDialog({ title, testId, count, link, tooLong, overdrawer = false, onClose, children }: {
  title: string;
  testId: string;
  /** What the link carries, for the visit counts. */
  count: ShareOf;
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
  // Another link, as a name typed above the box makes one, is not copied yet.
  useEffect(() => setCopied(false), [link]);
  const canShare = typeof navigator.share === "function";
  return (
    <Dialog title={title} testId={testId} closer overdrawer={overdrawer} focus={box} onClose={onClose}>
      {children}
      <textarea ref={box} readOnly rows={3} value={link} data-testid="share-link" aria-label="Link" onFocus={(e) => e.target.select()} />
      {link.length > LINK_WARN && (
        <p className="hint warn" data-testid="share-long">
          The link is {link.length.toLocaleString()} characters long. Some chat and email apps cut a link longer than{" "}
          {LINK_WARN.toLocaleString()} characters.{tooLong ? ` ${tooLong}` : ""}
        </p>
      )}
      <DialogButtons>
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
      </DialogButtons>
      {/* A screen reader does not always read the new name of the button it
          is on. */}
      <span className="visually-hidden" role="status" data-testid="share-copied">
        {copied ? "Link copied." : ""}
      </span>
    </Dialog>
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
  offAddress("colors");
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
 *  them. `onClose` says whether they are used. */
export function ColorsConfirm({ link, onClose }: { link: DecodedColors; onClose(used: boolean): void }): React.ReactElement {
  const keepMine = () => onClose(false);
  const yes = useRef<HTMLButtonElement>(null);
  const { shared } = link;
  const [saved, setSaved] = useState<string | null>(() => loadPalettes().find((p) => sameColors(p.colors, shared.colors))?.name ?? null);
  const all = COLOR_ROWS.every((r) => shared.colors[r.token]);
  return (
    <Dialog title="Shared colors" testId="colors-confirm" focus={yes} onClose={keepMine}>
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
      <DialogButtons stack cancel={keepMine} cancelLabel="Keep mine" cancelTestId="colors-keep">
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
            onClose(true);
          }}
        >
          Use these colors
        </button>
      </DialogButtons>
      <span className="visually-hidden" role="status">
        {saved ? `Saved as ${saved}.` : ""}
      </span>
    </Dialog>
  );
}

/** The colors link opened at start, if any. Set once, by `main.tsx`. */
let colorsLink: DecodedColors | null = null;
export function askColors(link: DecodedColors | null): void {
  colorsLink = link;
}

/** Whether a colors link still waits for an answer. */
export const colorsAsked = (): boolean => colorsLink !== null;

/** The sheet for a colors link opened at start. The app draws this once. */
export function ColorsLinkSheet({ onDone }: { onDone(used: boolean): void }): React.ReactElement | null {
  const [link, setLink] = useState(() => colorsLink);
  if (!link) return null;
  return (
    <ColorsConfirm
      link={link}
      onClose={(used) => {
        colorsLink = null;
        setLink(null);
        onDone(used);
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
    <Banner
      tone="info"
      testId="colors-banner"
      actions={[
        {
          label: "Keep these colors",
          testId: "colors-keep-these",
          onClick: () => {
            document.querySelector<HTMLElement>("header button:not(:disabled), header a[href]")?.focus();
            keepColors();
          },
        },
        { label: "Back to my colors", testId: "colors-back", onClick: backToMyColors },
      ]}
    >
      You are using colors from a link.
    </Banner>
  );
}
