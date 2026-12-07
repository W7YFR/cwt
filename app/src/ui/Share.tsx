/* Share links and presets.
 *
 * A link opened asks first, in a sheet, and keeps your settings before it
 * changes them. A banner then offers the way back. ⋯ on Send, Copy and QSO
 * makes a link, saves a preset, and lists the presets to switch to. Using a
 * preset gets its page ready for a new session and reloads the page: every
 * screen reads its settings once, at mount. See docs/share-links.md.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  APP_PRESETS,
  LINK_WARN,
  decodePreset,
  describePreset,
  encodePreset,
  hasPreset,
  linkFor,
  presetInHash,
  presetOf,
  type Decoded,
  type Preset,
  type PresetPage,
} from "@/io/share";
import { backToMine, choosePreset, deletePreset, keepPreset, loadBefore, loadPresets, savePreset } from "@/io/presets";
import { forgetCurrentTake, loadPrefs, rememberPracticing, rememberQso } from "@/io/storage";
import { MenuHeading } from "./Toolbar";

/** The page's reload, as an object so a test can stub it. */
export const reloader = { reload: (): void => window.location.reload() };

/** Asks the Copy page, once, to put a new QSO on the page after the reload. */
const START_KEY = "cwt:preset-start";

/** What the Copy page puts on the page for a preset just used: a generated
 *  QSO, or the preset's script. Null when no preset asked. Once: asking
 *  clears it. */
export function takeStartAsk(): "generate" | "script" | null {
  try {
    const asked = sessionStorage.getItem(START_KEY);
    sessionStorage.removeItem(START_KEY);
    return asked === "generate" || asked === "script" ? asked : null;
  } catch {
    return null;
  }
}

/** Use `preset`, get its page ready for a new session, and reload. One
 *  button then starts it: Record on Send, Play on Copy, Start on QSO. */
function use(preset: Preset, name: string | null): void {
  choosePreset(preset, name);
  if (preset.page === "practice") {
    // As New session: an empty session at the preset's message and speed.
    forgetCurrentTake();
    rememberPracticing(true);
  } else if (preset.page === "qso") {
    // As New QSO: the log kept from before goes.
    rememberQso(null);
  } else {
    try {
      sessionStorage.setItem(START_KEY, preset.prefs.copyText !== undefined ? "script" : "generate");
    } catch {
      /* the QSO on the page stays, and Generate QSO makes the preset's */
    }
  }
  reloader.reload();
}

/** The preset in the address, read once at start, before the screens read
 *  their settings. The hash comes off the address, so a reload does not ask
 *  again. Null when there is nothing to ask. */
export function openLink(): Decoded | null {
  const data = presetInHash(window.location.hash);
  if (data === null) return null;
  const decoded = decodePreset(data);
  if (!decoded) return null;
  history.replaceState(null, "", window.location.pathname + window.location.search);
  return hasPreset(loadPrefs(), decoded.preset) ? null : decoded;
}

type Start = "practice" | "generate" | "script" | "qso";

function startOf(preset: Preset): Start {
  if (preset.page !== "copy") return preset.page;
  return preset.prefs.copyText !== undefined ? "script" : "generate";
}

/** What Use this preset does to the page, for the sheet. */
const STARTS: Record<Start, string> = {
  practice: "Using it starts a new session on the Send page.",
  generate: "Using it generates a new QSO on the Copy page, in place of the QSO there.",
  script: "Using it puts the script on the Copy page, in place of the QSO there.",
  qso: "Using it clears the QSO page's log for a new QSO.",
};

/** The sheet a link opens: what it sets, and whether to use it. */
export function ShareConfirm({ link, onClose }: { link: Decoded; onClose(): void }): React.ReactElement {
  const yes = useRef<HTMLButtonElement>(null);
  useEffect(() => yes.current?.focus(), []);
  return (
    <div
      className="sheet"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-confirm-title"
        data-testid="share-confirm"
        data-page={link.preset.page}
        data-start={startOf(link.preset)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
        }}
      >
        <h2 id="share-confirm-title">A shared preset</h2>
        <p className="hint">Someone sent you a link to a practice preset. Using it changes these settings:</p>
        {describePreset(link.preset).map((line) => (
          <p key={line}>{line}</p>
        ))}
        {(link.skipped > 0 || link.newer) && (
          <p className="hint" data-testid="share-skipped">
            {link.newer
              ? "The link is from a newer version of the app. Some of its settings are left out."
              : link.skipped === 1
                ? "1 setting in the link can't be read, so it is left out."
                : `${link.skipped} settings in the link can't be read, so they are left out.`}
          </p>
        )}
        <p className="hint">{STARTS[startOf(link.preset)]}</p>
        <p className="hint">Your own settings are kept. A button at the top of the page takes you back to them.</p>
        <div className="confirm stack">
          <button type="button" data-testid="share-keep" onClick={onClose}>
            Keep mine
          </button>
          <button type="button" className="primary" ref={yes} data-testid="share-use" onClick={() => use(link.preset, null)}>
            Use this preset
          </button>
        </div>
      </div>
    </div>
  );
}

/** While a preset is in use over your settings: the way back. */
export function PresetBanner(): React.ReactElement | null {
  const [before, setBefore] = useState(loadBefore);
  if (!before) return null;
  return (
    <p className="banner warn" role="status" data-testid="preset-banner">
      <span>
        {before.name ? `You are using the preset ${before.name}.` : "You are using a shared preset."} Going back to
        your settings also undoes changes you made after that.
      </span>{" "}
      <button
        className="link"
        data-testid="preset-back"
        onClick={() => {
          backToMine();
          reloader.reload();
        }}
      >
        Back to my settings
      </button>{" "}
      <button
        className="link"
        data-testid="preset-keep"
        onClick={() => {
          keepPreset();
          setBefore(null);
        }}
      >
        Keep this preset
      </button>
    </p>
  );
}

/* ---- the dialogs ⋯ opens ----------------------------------------------- */

/* ⋯ closes, and its items go, before a dialog would show. So the dialog is
   asked for here and drawn by `ShareDialogs`, which the app keeps. */
type Asked = { kind: "share" | "save"; preset: Preset } | null;
let asked: Asked = null;
const listeners = new Set<() => void>();
function ask(next: Asked): void {
  asked = next;
  for (const l of listeners) l();
}
function onAsked(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** ⋯'s items for presets: share, save, and the presets to switch to.
 *  `text`: the Copy page shows a script. */
export function PresetItems({ page, text = false }: { page: PresetPage; text?: boolean }): React.ReactElement {
  const mine = loadPresets();
  const current = () => presetOf(loadPrefs(), page, { text });
  return (
    <>
      <MenuHeading>Presets</MenuHeading>
      <button type="button" role="menuitem" data-testid="preset-share" onClick={() => ask({ kind: "share", preset: current() })}>
        Share this preset…
      </button>
      <button type="button" role="menuitem" data-testid="preset-save" onClick={() => ask({ kind: "save", preset: current() })}>
        Save this preset…
      </button>
      {APP_PRESETS.map((s) => (
        <button key={s.id} type="button" role="menuitem" data-testid="preset-app" data-id={s.id} onClick={() => use(s, s.name)}>
          {s.name}
        </button>
      ))}
      {mine.length > 0 && <MenuHeading>Your presets</MenuHeading>}
      {mine.map((s) => (
        <button
          key={s.id}
          type="button"
          role="menuitem"
          data-testid="preset-mine"
          data-id={s.id}
          onClick={() => {
            const d = decodePreset(s.preset);
            if (d) use(d.preset, s.name);
          }}
        >
          {s.name}
        </button>
      ))}
    </>
  );
}

/** The dialog ⋯ asked for, if any. The app draws this once. */
export function ShareDialogs(): React.ReactElement | null {
  const now = useSyncExternalStore(onAsked, () => asked);
  if (!now) return null;
  const close = () => ask(null);
  return now.kind === "share" ? <ShareDialog preset={now.preset} onClose={close} /> : <SaveDialog preset={now.preset} onClose={close} />;
}

/** A sheet with the app's dialog in it, closed by a click outside or Esc. */
function Sheet({ title, id, testId, onClose, children }: {
  title: string;
  id: string;
  testId: string;
  onClose(): void;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div
      className="sheet"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        data-testid={testId}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
        }}
      >
        <h2 id={id}>{title}</h2>
        {children}
      </div>
    </div>
  );
}

function ShareDialog({ preset, onClose }: { preset: Preset; onClose(): void }): React.ReactElement {
  const link = linkFor(preset, window.location.origin + window.location.pathname);
  const [copied, setCopied] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => box.current?.select(), []);
  const canShare = typeof navigator.share === "function";
  return (
    <Sheet title="Share this preset" id="share-title" testId="share-dialog" onClose={onClose}>
      <p className="hint">
        Send this link to a friend. It opens the app with this page's settings as you have them now. Your
        name, call, friends and microphone stay out of the link.
      </p>
      {describePreset(preset).map((line) => (
        <p key={line}>{line}</p>
      ))}
      <textarea ref={box} readOnly rows={3} value={link} data-testid="share-link" aria-label="Link" onFocus={(e) => e.target.select()} />
      {link.length > LINK_WARN && (
        <p className="hint warn" data-testid="share-long">
          The link is {link.length.toLocaleString()} characters long. Some chat and email apps cut a link longer than{" "}
          {LINK_WARN.toLocaleString()} characters. A shorter script makes a shorter link.
        </p>
      )}
      <div className="confirm">
        <button type="button" onClick={onClose}>
          Close
        </button>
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
    </Sheet>
  );
}

function SaveDialog({ preset, onClose }: { preset: Preset; onClose(): void }): React.ReactElement {
  const [name, setName] = useState("");
  const [mine, setMine] = useState(loadPresets);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => box.current?.focus(), []);
  const trimmed = name.trim();
  const replaces = mine.some((s) => s.name.toLowerCase() === trimmed.toLowerCase());
  const save = () => {
    if (!trimmed) return;
    savePreset(trimmed, encodePreset(preset));
    onClose();
  };
  return (
    <Sheet title="Save this preset" id="save-preset-title" testId="save-preset" onClose={onClose}>
      <p className="hint">Save the settings of this page as a preset. Your presets are listed in ⋯. Pick one there to switch to it.</p>
      {describePreset(preset).map((line) => (
        <p key={line}>{line}</p>
      ))}
      <label htmlFor="save-preset-name">Name</label>
      <input
        id="save-preset-name"
        ref={box}
        type="text"
        value={name}
        maxLength={40}
        placeholder="Evening CWT"
        data-testid="save-preset-name"
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
        }}
      />
      {replaces && <p className="hint">You have a preset with this name. Saving replaces it.</p>}
      {mine.length > 0 && (
        <ul className="callist" data-testid="preset-list">
          {mine.map((s) => (
            <li key={s.id} data-id={s.id}>
              <div className="calmeta">
                <span>{s.name}</span>
              </div>
              <div className="drillrowactions">
                <button
                  type="button"
                  data-testid="preset-delete"
                  onClick={() => {
                    deletePreset(s.id);
                    setMine(loadPresets());
                  }}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="confirm">
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="primary" data-testid="save-preset-yes" disabled={!trimmed} onClick={save}>
          Save
        </button>
      </div>
    </Sheet>
  );
}
