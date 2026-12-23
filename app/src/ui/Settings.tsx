/* The app's own tabs in Settings: You, Friends, Drills, Reset, and the saved
 * calibrations under Input. These are set once and then left alone.
 *
 * The calibration recordings are kept so a calibration that failed leaves
 * something to look at. Each one can be saved as a file or deleted here.
 */

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { IconDownload, IconHelp } from "./Icons";
import {
  SLOT_LABELS,
  customDrills,
  drillProblems,
  fillDrill,
  normalizeDrill,
  notesToSlots,
  type Slot,
} from "@/drills";
import {
  deleteProfile,
  isAdjusted,
  loadProfiles,
  type Profile,
} from "@/io/profiles";
import {
  KEEP_CALIBRATIONS,
  clearAllData,
  forgetCalibration,
  forgetCalibrationsFor,
  getCalibrationAudio,
  listCalibrations,
  EMPTY_USER,
  FRIEND_WPM,
  loadCustomDrills,
  loadFriends,
  loadPrefs,
  loadUser,
  resetSettings,
  saveCustomDrills,
  saveFriends,
  saveUser,
  type CalibrationSummary,
  type ColorToken,
  type CustomDrill,
  type Palette,
  type Friend,
  type UserInfo,
} from "@/io/storage";
import { useUpperField } from "./useUpperField";
import { COLOR_ROWS } from "./colorRows";
import { colorsFrom } from "./colorMath";
import { ActionGroup, Check, ChoiceGroup, HelpTip, KeyChecks, keysLabel, Section, SettingsForm, SpeedSliders } from "./Controls";
import {
  LOOK_EVENT,
  READABLE,
  clearColors,
  contrastRatio,
  loadPalettes,
  pageColors,
  removePalette,
  sameColors,
  savePalette,
  setColor,
  setColors,
  themeColors,
  applyPalette,
  setCustomColors,
  setLook,
  type Contrast,
  type Theme,
} from "./look";
import { oneKeysOn, setOneKeys } from "./oneKeys";
import { fmtSpeed } from "./format";
import {
  SLOT_NAMES,
  SlotMenu,
  onPasteConverted,
  slotValue,
  useInsertAtCursor,
} from "./SlotMenu";
import { breakLines } from "@/morse";
import { AppName } from "./Wordmark";
import { Modal } from "./Modal";
import { keepShared } from "@/io/shareBefore";
import { COLORS_NAME_MAX, type SharedColors } from "@/io/share";
import { ColorsShareDialog } from "./Share";

function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const ms = (v: number) => `${(v * 1000).toFixed(1)} ms`;

/** A calibration's name, made safe to lead a filename with. */
export function fileSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** What a recording is saved as. Led by the name of the calibration it was
 *  saved as, when it was, so the file and the calibration match up. */
export function recordingFilename(
  r: { id: string; wpm: number },
  nickname: string | undefined,
): string {
  const lead = nickname ? fileSlug(nickname) : "";
  return `${lead ? `${lead}-` : ""}${r.id}-${r.wpm}wpm.wav`;
}
const day = (iso: string) => iso.slice(0, 10);

/** Who you are: the values a note such as "(your call)" fills in. Saved as
 *  each one changes. */
export function UserSettings(): React.ReactElement {
  const [user, setUser] = useState<UserInfo>(loadUser);
  const changeUser = useCallback((patch: Partial<UserInfo>) => {
    setUser((u) => {
      const next = { ...u, ...patch };
      saveUser(next);
      return next;
    });
  }, []);
  return (
    <div className="configpanel">
      <UserSection user={user} set={changeUser} />
    </div>
  );
}

/** The app itself, on every page: how it looks, its keys, and putting it
 *  back as it was. */
export function SystemSettings(): React.ReactElement {
  return (
    <div className="configpanel">
      <LookSection />
      <KeySection />
      <ResetSettings />
    </div>
  );
}

const ONE_KEYS_HELP =
  "Single keys work as shortcuts. On the Send page, Space plays and R records. R also records on the QSO and Echo " +
  "pages. On the Copy page, a letter you type goes into your copy. Turn this off if you use speech input, which can " +
  "type a spoken word as letters. Keys with Option, Alt, Cmd or Ctrl still work, and so do Enter and Esc.";

const THEME_HELP = "Dark or light. System follows your computer's setting.";
const CONTRAST_HELP =
  "High contrast draws the page in black and white, with stronger colors. " +
  "System uses high contrast when your computer asks for more contrast.";

/** How the app looks, on every page: dark or light, and its contrast. */
function LookSection(): React.ReactElement {
  const [look, setLookState] = useState(() => {
    const { theme, contrast } = loadPrefs();
    return { theme: theme ?? "system", contrast: contrast ?? "system" };
  });
  const [custom, setCustom] = useState(() => loadPrefs().customColors === true);
  // A link's colors, used or undone from the page, turn Custom colors on or off.
  useEffect(() => {
    const reread = () => setCustom(loadPrefs().customColors === true);
    window.addEventListener(LOOK_EVENT, reread);
    return () => window.removeEventListener(LOOK_EVENT, reread);
  }, []);
  const change = (patch: Partial<typeof look>) => {
    const next = { ...look, ...patch };
    setLookState(next);
    setLook({
      theme: next.theme === "system" ? undefined : (next.theme as Theme),
      contrast: next.contrast === "system" ? undefined : (next.contrast as Contrast),
    });
  };
  return (
    <SettingsForm>
      <Section name="look" title="Look">
        <div className="panelgroups">
          <ChoiceGroup
            id="theme"
            label="Theme"
            help={THEME_HELP}
            barred={custom ? NEEDS_THEME_COLORS : null}
            value={look.theme}
            options={[
              { value: "system", label: "System" },
              { value: "dark", label: "Dark" },
              { value: "light", label: "Light" },
            ]}
            onChange={(v) => change({ theme: v })}
          />
          <ChoiceGroup
            id="contrast"
            label="Contrast"
            help={CONTRAST_HELP}
            barred={custom ? NEEDS_THEME_COLORS : null}
            value={look.contrast}
            options={[
              { value: "system", label: "System" },
              { value: "standard", label: "Standard" },
              { value: "high", label: "High" },
            ]}
            onChange={(v) => change({ contrast: v })}
          />
          <Check
            id="custom-colors"
            label="Custom colors"
            help={CUSTOM_HELP}
            checked={custom}
            onChange={(next) => {
              setCustomColors(next);
              setCustom(next);
            }}
          />
        </div>
      </Section>
      {custom && <ColorSection />}
    </SettingsForm>
  );
}

/** Why Theme and Contrast are barred: your colors are in place of the theme's. */
const NEEDS_THEME_COLORS = "Needs *Custom colors* off.";

const CUSTOM_HELP =
  "Pick your own color for each part of the app. A part you leave alone keeps the color of the theme you had. " +
  "Theme and Contrast can't be changed while this is on. Turn this off to see the theme's colors again. " +
  "Your colors stay saved.";

const RESET_COLORS_HELP = "Every color goes back to the theme's. Custom colors stays on.";

/** A color picker for each part of the app, with its contrast and a reset to
 *  the theme's color. Shown while Custom colors is on. */
function ColorSection(): React.ReactElement {
  const [picks, setPicks] = useState(() => loadPrefs().colors ?? {});
  const [shown, setShown] = useState(pageColors);
  const [theme, setTheme] = useState(themeColors);
  const [saved, setSaved] = useState(loadPalettes);
  const [sharing, setSharing] = useState<SharedColors | null>(null);
  // A theme or contrast change gives the colors not picked new values. A
  // saved set used, or a link's colors, change the picks.
  useEffect(() => {
    const reread = () => {
      setShown(pageColors());
      setTheme(themeColors());
      setPicks(loadPrefs().colors ?? {});
      setSaved(loadPalettes());
    };
    window.addEventListener(LOOK_EVENT, reread);
    return () => window.removeEventListener(LOOK_EVENT, reread);
  }, []);
  const pick = (token: ColorToken, color: string | undefined) => {
    setColor(token, color);
    setPicks(loadPrefs().colors ?? {});
  };
  const contrastOf = (row: (typeof COLOR_ROWS)[number]): number | null => {
    if (row.measure === "ground") return contrastRatio(shown["ink-dim"], shown[row.token]);
    if (row.measure === "text")
      return Math.min(contrastRatio(shown[row.token], shown.panel), contrastRatio(shown[row.token], shown.bg));
    return null;
  };
  return (
    <>
      <Section name="colors" title="Colors">
        <div className="panelgroups">
          <SeedGroup picks={picks} saved={saved} you={shown.you} theme={theme} />
          {COLOR_ROWS.map((row) => {
            const c = contrastOf(row);
            const low = c !== null && c < READABLE;
            return (
              <ColorGroup
                key={row.token}
                token={row.token}
                name={row.name}
                help={row.help}
                color={shown[row.token]}
                picked={picks[row.token] !== undefined}
                contrast={c}
                low={low}
                onPick={(v) => pick(row.token, v)}
              />
            );
          })}
          <ActionGroup help={RESET_COLORS_HELP}>
            <button
              type="button"
              data-testid="reset-colors"
              disabled={Object.keys(picks).length === 0}
              onClick={() => {
                clearColors();
                setPicks({});
              }}
            >
              Reset all colors
            </button>
          </ActionGroup>
        </div>
      </Section>
      <MyColors picks={picks} saved={saved} onShare={setSharing} />
      {sharing && <ColorsShareDialog shared={sharing} onClose={() => setSharing(null)} />}
    </>
  );
}

const SEED_HELP =
  "Make colors fills in every color below from the one color you pick. It matches the theme on screen, dark or " +
  "light. Right, Near and Wrong keep their meaning. Every text color reaches a contrast of 4.5. You can then change " +
  "any color, or save the set in My colors.";

/** One color, and every color made from it. */
function SeedGroup({ picks, saved, you, theme }: {
  picks: Partial<Record<ColorToken, string>>;
  saved: readonly Palette[];
  you: string;
  /** The theme's own colors, on screen now. */
  theme: Record<ColorToken, string>;
}): React.ReactElement {
  const [seed, setSeed] = useState(you);
  const [asking, setAsking] = useState(false);
  const make = () => {
    setAsking(false);
    setColors(colorsFrom(seed, theme));
  };
  // Picks that are in no saved set would be lost.
  const unsaved = Object.keys(picks).length > 0 && !saved.some((p) => sameColors(p.colors, picks));
  return (
    <div className="group colorgroup" data-color="seed">
      <label htmlFor="color-seed">From one color</label>
      <span className="sliderow">
        <input type="color" id="color-seed" value={seed} onChange={(e) => setSeed(e.target.value)} />
        <button type="button" data-testid="make-colors" onClick={() => (unsaved ? setAsking(true) : make())}>
          Make colors
        </button>
      </span>
      <HelpTip text={SEED_HELP} />
      {asking && <ReplaceColorsDialog onCancel={() => setAsking(false)} onConfirm={make} />}
    </div>
  );
}

/** Make colors asks first when it would replace picks that are not saved. */
function ReplaceColorsDialog({ onCancel, onConfirm }: { onCancel(): void; onConfirm(): void }): React.ReactElement {
  const no = useRef<HTMLButtonElement | null>(null);
  // On Cancel, so Enter or a stray Space keeps your colors.
  useEffect(() => no.current?.focus(), []);
  /* Over the Settings drawer. */
  return (
    <Modal onClose={onCancel} labelledBy="replace-colors-title">
      <div
        className="sheet overdrawer"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onCancel();
        }}
      >
        <div className="dialog" data-testid="replace-colors-dialog">
          <h2 id="replace-colors-title">Replace your colors</h2>
          <p className="hint">
            Make colors replaces every color you picked. The colors you picked now are not saved in My colors. To keep
            them, cancel and save them first.
          </p>
          <div className="confirm">
            <button ref={no} data-testid="replace-colors-cancel" onClick={onCancel}>
              Cancel
            </button>
            <button className="primary" data-testid="replace-colors-confirm" onClick={onConfirm}>
              Replace colors
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/** Sets of colors saved by name: save the picks as one, and use, share or
 *  remove each. */
function MyColors({ picks, saved, onShare }: {
  picks: Partial<Record<ColorToken, string>>;
  saved: readonly Palette[];
  onShare(shared: SharedColors): void;
}): React.ReactElement {
  const [name, setName] = useState("");
  const none = Object.keys(picks).length === 0;
  const trimmed = name.trim();
  const replaces = saved.some((p) => p.name === trimmed);
  const save = () => {
    if (!trimmed || none) return;
    savePalette(trimmed, picks);
    setName("");
  };
  return (
    <section className="panelsec mycolors">
      <h3>My colors</h3>
      <p className="lede">
        Save the colors you picked under a name, to switch back to them later. Share sends them to a friend or another
        browser as a link.
      </p>
      <div className="actionrow">
        <input
          type="text"
          data-testid="palette-name"
          aria-label="A name for the colors you picked"
          placeholder="A name for these colors"
          maxLength={COLORS_NAME_MAX}
          value={name}
          disabled={none}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
          }}
        />
        <button type="button" data-testid="palette-save" disabled={none || !trimmed} onClick={save}>
          {replaces ? "Replace" : "Save"}
        </button>
        <button type="button" data-testid="palette-share-current" disabled={none} onClick={() => onShare({ colors: picks })}>
          Share colors…
        </button>
      </div>
      {none && <p className="lede">Pick a color above to save or share it.</p>}
      {saved.length === 0 ? (
        <p className="lede">No saved colors yet.</p>
      ) : (
        <ul className="callist" data-testid="palettes">
          {saved.map((p) => {
            const inUse = sameColors(p.colors, picks);
            return (
              <li key={p.name} data-testid="palette-row" data-in-use={inUse}>
                <div className="calmeta">
                  <code className="drillrowtext">{p.name}</code>
                  <span className="paletteswatches" aria-hidden="true">
                    {COLOR_ROWS.filter((r) => p.colors[r.token]).map((r) => (
                      <span key={r.token} className="swatch" style={{ background: p.colors[r.token] }} />
                    ))}
                  </span>
                  <span className="hint">
                    {Object.keys(p.colors).length} {Object.keys(p.colors).length === 1 ? "color" : "colors"}
                    {inUse ? ", in use" : ""}
                  </span>
                </div>
                <div className="drillrowactions">
                  <button data-testid="palette-use" disabled={inUse} onClick={() => applyPalette(p.name)}>
                    Use
                  </button>
                  <button data-testid="palette-share" onClick={() => onShare({ name: p.name, colors: p.colors })}>
                    Share…
                  </button>
                  <button data-testid="palette-remove" onClick={() => removePalette(p.name)}>
                    Remove
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** One color's row: its name, the picker, its contrast, and a reset. */
function ColorGroup({
  token,
  name,
  help,
  color,
  picked,
  contrast,
  low,
  onPick,
}: {
  token: ColorToken;
  name: string;
  help: string;
  color: string;
  picked: boolean;
  contrast: number | null;
  low: boolean;
  onPick(color: string | undefined): void;
}): React.ReactElement {
  const id = `color-${token}`;
  return (
    <div className="group colorgroup" data-color={token}>
      <label htmlFor={id}>{name}</label>
      <span className="sliderow">
        <input type="color" id={id} value={color} onChange={(e) => onPick(e.target.value)} />
        {contrast !== null && (
          <span className="contrast" data-low={low}>
            {/* Rounded down, so a color just under 4.5 never reads 4.5. */}
            {low ? "Low contrast" : "Contrast"} {(Math.floor(contrast * 10) / 10).toFixed(1)}
          </span>
        )}
        <button
          type="button"
          className="colorreset"
          disabled={!picked}
          aria-label={`Use the theme's color for ${name}`}
          onClick={() => onPick(undefined)}
        >
          Reset
        </button>
      </span>
      <HelpTip text={help} />
    </div>
  );
}

/** How you use the keyboard, on every page. */
function KeySection(): React.ReactElement {
  const [on, setOn] = useState(oneKeysOn);
  return (
    <SettingsForm>
      <Section name="keys" title="Keys">
        <div className="panelgroups">
          <Check
            id="one-keys"
            label="One-key shortcuts"
            help={ONE_KEYS_HELP}
            checked={on}
            onChange={(next) => {
              setOneKeys(next);
              setOn(next);
            }}
          />
        </div>
      </Section>
    </SettingsForm>
  );
}

/** Stations you know. Each calls now and then on the Copy and QSO pages. */
export function FriendSettings(): React.ReactElement {
  return (
    <div className="configpanel">
      <FriendSection />
    </div>
  );
}

/** Your own drills. */
export function DrillSettings(): React.ReactElement {
  const [user] = useState<UserInfo>(loadUser);
  return (
    <div className="configpanel">
      <DrillSection user={user} />
    </div>
  );
}

/** Which of Reset's two actions is being confirmed. */
type ResetKind = "settings" | "all";

/** Reset: put every setting back, or clear everything the app keeps. Each
 *  asks first, then reloads the page. Nearly every part of the page reads
 *  the settings once, as it opens, and would save the old ones back. */
export function ResetSettings(): React.ReactElement {
  const [asking, setAsking] = useState<ResetKind | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const ask = (kind: ResetKind) => (e: React.MouseEvent<HTMLButtonElement>) => {
    opener.current = e.currentTarget;
    setAsking(kind);
  };
  const cancel = useCallback(() => {
    setAsking(null);
    opener.current?.focus();
  }, []);
  const confirm = async (kind: ResetKind) => {
    if (kind === "settings") {
      resetSettings();
      // Back to my settings would undo the reset.
      keepShared();
    } else await clearAllData();
    location.reload();
  };
  return (
    <>
      <section className="panelsec">
        <h3>Reset settings</h3>
        <p className="lede">
          Reset settings puts every setting on every page back to its default. Your name and call, friends, custom
          drills, calibrations, recordings, scripts and logs stay.
        </p>
        <div className="resetact">
          <button data-testid="reset-settings" onClick={ask("settings")}>
            Reset settings
          </button>
        </div>
      </section>
      <section className="panelsec">
        <h3>Clear all data</h3>
        <p className="lede">
          Clear all data removes everything <AppName /> keeps in this browser. The page then opens as on a first visit.
        </p>
        <div className="resetact">
          <button className="primary" data-testid="clear-data" onClick={ask("all")}>
            Clear all data
          </button>
        </div>
      </section>
      {asking && <ResetDialog kind={asking} onCancel={cancel} onConfirm={() => void confirm(asking)} />}
    </>
  );
}

/** What goes and what stays, and a last chance to say no. */
function ResetDialog({
  kind,
  onCancel,
  onConfirm,
}: {
  kind: ResetKind;
  onCancel(): void;
  onConfirm(): void;
}): React.ReactElement {
  const no = useRef<HTMLButtonElement | null>(null);
  const [working, setWorking] = useState(false);
  // On Cancel, so Enter or a stray Space keeps everything.
  useEffect(() => {
    no.current?.focus();
  }, []);
  const title = kind === "settings" ? "Reset settings" : "Clear all data";
  /* Over the Settings drawer. */
  return (
    <Modal onClose={() => { if (!working) onCancel(); }} labelledBy="reset-title">
      <div
        className="sheet overdrawer"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget && !working) onCancel();
        }}
      >
        <div className="dialog" data-testid="reset-dialog" data-kind={kind}>
          <h2 id="reset-title">{title}</h2>
          {kind === "settings" ? (
            <>
              <p className="hint">
                Every setting on every page goes back to its default. This includes the input, sound, band and speed
                settings. Input goes back to the default microphone. A Vail adapter stays disconnected until you connect
                it again.
              </p>
              <p className="hint">
                Your name and call, friends, custom drills, calibrations, recordings, scripts and logs stay. The page
                then reloads.
              </p>
            </>
          ) : (
            <>
              <p className="hint">
                This removes everything <AppName /> keeps in this browser. That means your settings, your name and call,
                friends, custom drills, calibrations, recordings, scripts, logs and downloaded language models.
              </p>
              <p className="hint">This cannot be undone. The page then reloads, as on a first visit.</p>
            </>
          )}
          <div className="confirm">
            <button ref={no} data-testid="reset-cancel" disabled={working} onClick={onCancel}>
              Cancel
            </button>
            <button
              className="primary"
              data-testid="reset-confirm"
              disabled={working}
              onClick={() => {
                setWorking(true);
                onConfirm();
              }}
            >
              {title}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/** The saved calibrations and the recordings they were measured from. */
export function CalibrationSettings({
  profileId,
  onProfilesChanged,
}: {
  /** Which calibration is in use, so the one being deleted can be flagged. */
  profileId: string | undefined;
  /** The store changed — re-read it. */
  onProfilesChanged(): void;
}): React.ReactElement {
  const [profiles, setProfiles] = useState<Profile[]>(() => loadProfiles());
  const [recordings, setRecordings] = useState<CalibrationSummary[]>([]);
  const [confirming, setConfirming] = useState<string | null>(null);

  const refresh = useCallback(() => {
    void listCalibrations().then(setRecordings);
  }, []);
  useEffect(refresh, [refresh]);

  const remove = useCallback(
    (id: string) => {
      setProfiles(deleteProfile(id));
      setConfirming(null);
      // The recording it was measured from goes with it. Keeping audio for a
      // calibration nobody can select again is a few megabytes of nothing.
      void forgetCalibrationsFor(id).then(refresh);
      onProfilesChanged();
    },
    [onProfilesChanged, refresh],
  );

  return (
    <div className="configpanel">
      <section className="panelsec">
        <h3>Saved calibrations</h3>
        {profiles.length === 0 ? (
          <p className="lede">None yet. Calibrating from the record screen makes one.</p>
        ) : (
          <ul className="callist" data-testid="callist">
            {profiles.map((p) => (
              <li key={p.id} data-testid="calrow" data-id={p.id}>
                <div className="calmeta">
                  <strong>{p.nickname}</strong>
                  <span className="hint">
                    {ms(p.releaseOffsetSec)} · {p.verdict} · {p.wpm} wpm ·{" "}
                    {day(p.recordedAt)}
                    {isAdjusted(p) && " · adjusted by hand"}
                    {p.id === profileId && " · in use"}
                  </span>
                  {p.deviceLabel && <span className="hint">{p.deviceLabel}</span>}
                </div>
                {confirming === p.id ? (
                  <span className="confirm">
                    {/* Deleting the one in use is allowed and clears the
                        selection — see deleteProfile. It is worth saying so
                        first, because every later recording then reads raw. */}
                    <span className="hint">
                      {p.id === profileId
                        ? "This one is in use. Deleting it leaves recordings uncorrected."
                        : "Delete it?"}
                    </span>
                    <button className="danger" onClick={() => remove(p.id)}>
                      Delete
                    </button>
                    <button onClick={() => setConfirming(null)}>Keep</button>
                  </span>
                ) : (
                  <button
                    data-testid="delete-profile"
                    onClick={() => setConfirming(p.id)}
                  >
                    Delete
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panelsec">
        <h3>Calibration recordings</h3>
        <p className="lede">
          The last {KEEP_CALIBRATIONS} attempts, whether or not they produced a
          calibration. The ones that did not are the useful ones to keep: they
          are what shows why.
        </p>
        {recordings.length === 0 ? (
          <p className="lede">Nothing recorded yet.</p>
        ) : (
          <ul className="callist" data-testid="reclist">
            {recordings.map((r) => {
              const named = profiles.find((p) => p.id === r.profileId)?.nickname;
              return (
                <li key={r.id} data-testid="recrow" data-id={r.id} data-reason={r.reason ?? ""}>
                  <div className="calmeta">
                    <strong>
                      {r.reason ? "No calibration" : named ? `Saved as “${named}”` : "Calibrated"}
                      {r.offsetSec !== null && ` — ${ms(r.offsetSec)}`}
                    </strong>
                    <span className="hint">
                      {day(r.recordedAt)} · {r.wpm} wpm · {r.durationSec.toFixed(0)}s
                      {r.reason && ` · ${r.reason}`}
                      {r.deviceLabel && ` · ${r.deviceLabel}`}
                    </span>
                  </div>
                  <span className="rowbuttons">
                    <button
                      data-testid="save-recording"
                      onClick={() => {
                        void getCalibrationAudio(r.id).then((blob) => {
                          if (blob) saveBlob(blob, recordingFilename(r, named));
                        });
                      }}
                    >
                      <IconDownload /> Save
                    </button>
                    <button
                      data-testid="delete-recording"
                      onClick={() => void forgetCalibration(r.id).then(refresh)}
                    >
                      Delete
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

/** Upper case, like everything else that gets keyed. Saved on every change,
 *  so Done has nothing left to do. */
function UserSection({
  user,
  set,
}: {
  user: UserInfo;
  set(patch: Partial<UserInfo>): void;
}): React.ReactElement {
  return (
    <section className="panelsec">
      <h3>User</h3>
      <UserFields prefix="user" user={user} set={set} />
    </section>
  );
}

/** The details of a station: yours under You, and each friend's. Each id
 *  starts with `prefix`, as user-name. */
function UserFields({
  prefix,
  user,
  set,
}: {
  prefix: string;
  user: UserInfo;
  set(patch: Partial<UserInfo>): void;
}): React.ReactElement {
  return (
    <div className="userfields" data-testid={`${prefix}-fields`}>
      <UserField id={`${prefix}-name`} label="Name" value={user.name} onChange={(name) => set({ name })} />
      <UserField
        id={`${prefix}-callsign`}
        label="Callsign"
        value={user.callsign}
        onChange={(callsign) => set({ callsign })}
      />
      <UserField
        id={`${prefix}-age`}
        label="Age"
        value={user.age}
        digits={3}
        onChange={(age) => set({ age })}
      />
      <UserField
        id={`${prefix}-licensed`}
        label="Year licensed"
        value={user.yearLicensed}
        digits={4}
        onChange={(yearLicensed) => set({ yearLicensed })}
      />
      <UserField
        id={`${prefix}-cwops`}
        label="CWops number"
        value={user.cwopsNumber}
        digits={5}
        onChange={(cwopsNumber) => set({ cwopsNumber })}
      />
      <fieldset className="usergroup">
        <legend>QTH</legend>
        <UserField
          id={`${prefix}-qth-city`}
          label="City"
          value={user.qthCity}
          onChange={(qthCity) => set({ qthCity })}
        />
        <UserField
          id={`${prefix}-qth-short`}
          label="Region, short"
          value={user.qthRegionShort}
          onChange={(qthRegionShort) => set({ qthRegionShort })}
        />
        <UserField
          id={`${prefix}-qth-long`}
          label="Region, long"
          value={user.qthRegionLong}
          onChange={(qthRegionLong) => set({ qthRegionLong })}
        />
      </fieldset>
      <fieldset className="usergroup">
        <legend>Rig</legend>
        <UserField
          id={`${prefix}-rig-manufacturer`}
          label="Manufacturer"
          value={user.rigManufacturer}
          onChange={(rigManufacturer) => set({ rigManufacturer })}
        />
        <UserField
          id={`${prefix}-rig-model`}
          label="Model"
          value={user.rigModel}
          onChange={(rigModel) => set({ rigModel })}
        />
        <UserField
          id={`${prefix}-rig-power`}
          label="Power (W)"
          value={user.rigPower}
          digits={4}
          onChange={(rigPower) => set({ rigPower })}
        />
      </fieldset>
      <UserField
        id={`${prefix}-antenna`}
        label="Antenna"
        value={user.antenna}
        onChange={(antenna) => set({ antenna })}
      />
    </div>
  );
}

const friendId = () => `friend/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

/** A friend before anything is typed. */
const NEW_FRIEND: Omit<Friend, "id"> = { ...EMPTY_USER, wpm: FRIEND_WPM, farnsworthWpm: FRIEND_WPM, keys: ["keyer"] };

/** A friend's details after their call and name, on one line. */
export function friendSummary(f: Omit<Friend, "id">): string {
  const qth = [f.qthCity, f.qthRegionShort].filter(Boolean).join(" ");
  const rig = [[f.rigManufacturer, f.rigModel].filter(Boolean).join(" "), f.rigPower && `${f.rigPower} W`]
    .filter(Boolean)
    .join(", ");
  return [
    qth,
    fmtSpeed({ charWpm: f.wpm, farnsworthWpm: f.farnsworthWpm }),
    keysLabel(f.keys),
    f.cwopsNumber && `CWops ${f.cwopsNumber}`,
    rig,
    f.antenna,
    f.yearLicensed && `Licensed ${f.yearLicensed}`,
    f.age && `Age ${f.age}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Your friends: one line each, and the form of You to add or edit one.
 *  Add friend sits at the top, so a new friend's form is always in the same
 *  place. */
function FriendSection(): React.ReactElement {
  const [friends, setFriends] = useState<Friend[]>(loadFriends);
  /** The friend the form holds: an id, "new", or null with no form open. */
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Omit<Friend, "id">>(NEW_FRIEND);
  // A station needs a call and a name to call you.
  // A friend sends with at least one key.
  const problems = draft.keys.length === 0 ? ["Pick at least one key."] : [];
  const canSave = draft.callsign.trim() !== "" && draft.name.trim() !== "" && problems.length === 0;
  // The form opens at Name, ready to type.
  useEffect(() => {
    if (editing !== null) document.getElementById("friend-name")?.focus();
  }, [editing]);

  const store = (next: Friend[]) => {
    saveFriends(next);
    setFriends(next);
  };
  const close = () => {
    setEditing(null);
    setDraft(NEW_FRIEND);
  };
  // An edit keeps the friend's id and their place in the list.
  const save = () => {
    if (!canSave) return;
    store(
      editing === "new"
        ? [...friends, { ...draft, id: friendId() }]
        : friends.map((f) => (f.id === editing ? { ...draft, id: f.id } : f)),
    );
    close();
  };
  const remove = (id: string) => store(friends.filter((f) => f.id !== id));
  const change = (patch: Partial<Omit<Friend, "id">>) => setDraft((d) => ({ ...d, ...patch }));

  const form = (
    <li className="friendrow" data-editing="true">
      {/* A form, so Enter in any field saves. */}
      <form
        className="friendform"
        data-testid="friend-form"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <UserFields prefix="friend" user={draft} set={change} />
        <fieldset className="usergroup">
          <legend>Typical speed</legend>
          <SpeedSliders
            idPrefix="friend-"
            charWpm={draft.wpm}
            farnsworthWpm={draft.farnsworthWpm}
            onChange={(patch) => {
              // Overall is never faster than character speed, as for yours.
              const wpm = patch.charWpm ?? draft.wpm;
              change({ wpm, farnsworthWpm: Math.min(patch.farnsworthWpm ?? draft.farnsworthWpm, wpm) });
            }}
          />
        </fieldset>
        <fieldset className="usergroup">
          <legend>Keys</legend>
          <KeyChecks idPrefix="friend-" keys={draft.keys} allowNone onChange={(keys) => change({ keys })} />
        </fieldset>
        {problems.length > 0 && (
          <ul className="drillproblems" data-testid="friend-problems" role="alert">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
        <div className="drillsave">
          <button type="submit" data-testid="save-friend" disabled={!canSave}>
            {editing === "new" ? "Save friend" : "Save changes"}
          </button>
          <button type="button" data-testid="cancel-friend" onClick={close}>
            Cancel
          </button>
        </div>
      </form>
    </li>
  );

  return (
    <section className="panelsec">
      <h3>Friends</h3>
      <p className="lede">
        Stations you know. Now and then one of them calls on the Copy and QSO pages, at most once a session.
      </p>
      <div className="friendsadd">
        <button
          data-testid="add-friend"
          disabled={editing !== null}
          onClick={() => {
            setDraft(NEW_FRIEND);
            setEditing("new");
          }}
        >
          Add friend
        </button>
      </div>
      {editing === "new" && <ul className="callist">{form}</ul>}
      {friends.length === 0 ? (
        editing === null && <p className="lede">No friends yet.</p>
      ) : (
        <ul className="callist" data-testid="friendlist">
          {friends.map((f) =>
            f.id === editing ? (
              <Fragment key={f.id}>{form}</Fragment>
            ) : (
              <li key={f.id} className="friendrow" data-testid="friendrow" data-id={f.id} data-editing="false">
                <div className="calmeta">
                  <span>
                    <span className="friendcall">{f.callsign}</span> {f.name}
                  </span>
                  {friendSummary(f) && <span className="hint">{friendSummary(f)}</span>}
                </div>
                <div className="drillrowactions">
                  <button
                    data-testid="edit-friend"
                    disabled={editing !== null}
                    onClick={() => {
                      const { id: _, ...details } = f;
                      setDraft(details);
                      setEditing(f.id);
                    }}
                  >
                    Edit
                  </button>
                  <button data-testid="delete-friend" onClick={() => remove(f.id)}>
                    Delete
                  </button>
                </div>
              </li>
            ),
          )}
        </ul>
      )}
    </section>
  );
}

const drillId = () =>
  `custom/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

/** Slot names stay lower case as they are typed, the way they are saved. The
 *  length does not change, so the caret stays in place. */
const lowerSlots = (v: string) => v.replace(/\{[^}\s]*\}?/g, (m) => m.toLowerCase());

/** Drills the user writes. The drill picker shows them under
 *  Custom, filled from the user details like the catalog's own. */
function DrillSection({ user }: { user: UserInfo }): React.ReactElement {
  const [saved, setSaved] = useState<CustomDrill[]>(loadCustomDrills);
  const [text, setText] = useState("");
  /** The saved drill the box holds, or null when it holds a new one. */
  const [editing, setEditing] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const field = useUpperField<HTMLTextAreaElement>((v) => setText(lowerSlots(v)));
  const insertText = useInsertAtCursor(field.ref, text, setText);

  const drill = normalizeDrill(text);
  const problems = drillProblems(drill);
  const canSave = drill !== "" && problems.length === 0;

  const store = (next: CustomDrill[]) => {
    saveCustomDrills(next);
    setSaved(next);
  };

  // An edit keeps the drill's id and its place in the list.
  const save = () => {
    if (!canSave) return;
    store(
      editing
        ? saved.map((d) => (d.id === editing ? { ...d, text: drill } : d))
        : [...saved, { id: drillId(), text: drill }],
    );
    setEditing(null);
    setText("");
  };

  const edit = (d: CustomDrill) => {
    setEditing(d.id);
    setText(breakLines(d.text));
    field.ref.current?.focus();
  };

  const cancel = () => {
    setEditing(null);
    setText("");
  };

  const remove = (id: string) => {
    if (id === editing) cancel();
    store(saved.filter((x) => x.id !== id));
  };

  const insert = (slot: Slot) => insertText(`{${slot}}`);
  // A pasted note such as "(your call)" goes in as its slot.
  const paste = onPasteConverted(notesToSlots, (t) => insertText(lowerSlots(t)));

  return (
    <section className="panelsec drillsettings">
      <h3>Drills</h3>
      <p className="lede">
        Your own drills. They show in the drill picker under Custom.
      </p>

      <div className="fieldrow">
        <label htmlFor="custom-drill">{editing ? "Edit drill" : "New drill"}</label>
        <div className="drilltools">
          <SlotMenu onPick={insert} />
          <button
            type="button"
            className="iconbtn helpbtn"
            data-testid="drill-help-toggle"
            aria-label="How to write a drill"
            aria-expanded={help}
            aria-controls="drill-help"
            title="How to write a drill"
            onClick={() => setHelp((h) => !h)}
          >
            <IconHelp />
          </button>
        </div>
      </div>

      <textarea
        id="custom-drill"
        className="drilltext"
        data-testid="custom-drill-text"
        ref={field.ref}
        rows={3}
        spellCheck={false}
        value={text}
        placeholder={"CQ CQ DE {callsign} K\n{callsign} DE K7ABC K"}
        onChange={field.onChange}
        onPaste={paste}
      />
      {problems.length > 0 && (
        <ul className="drillproblems" data-testid="drill-problems" role="alert">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      <div className="drillsave">
        <button data-testid="save-drill" disabled={!canSave} onClick={save}>
          {editing ? "Save changes" : "Save drill"}
        </button>
        {editing && (
          <button data-testid="cancel-edit" onClick={cancel}>
            Cancel
          </button>
        )}
      </div>

      {help && (
        <div id="drill-help" className="drillhelp" data-testid="drill-help">
          <p>
            Type anything that has Morse: letters, numbers, punctuation, and
            prosigns in angle brackets, such as <code>&lt;BT&gt;</code> or{" "}
            <code>&lt;SK&gt;</code>.
          </p>
          <p>
            A new line is a long break. Use it to write both sides of a QSO.
            The target waits at each break for the Rest at each break set in the
            settings, and a break is never graded. In the message box a break shows
            as <code>|</code>.
          </p>
          <p>
            A slot in braces takes a value from User when you pick the drill.
            Click a slot to add it at the cursor. A drill with an empty slot
            cannot be picked until you set that value.
          </p>
          <p>
            Paste a QSO with notes such as <code>(your call)</code> or{" "}
            <code>(your QTH)</code>, and each note goes in as its slot.
          </p>
          <table className="slottable">
            <thead>
              <tr>
                <th>Slot</th>
                <th>Field</th>
                <th>Value</th>
              </tr>
            </thead>
            <tbody>
              {SLOT_NAMES.map((slot) => {
                const value = slotValue(slot, user);
                return (
                  <tr key={slot}>
                    <td>
                      <button
                        type="button"
                        className="slotbtn"
                        data-testid={`insert-slot-${slot}`}
                        onClick={() => insert(slot)}
                      >
                        {`{${slot}}`}
                      </button>
                    </td>
                    <td>{SLOT_LABELS[slot]}</td>
                    <td className={value ? "slotvalue" : "slotvalue unset"}>
                      {value || "not set"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="hint">
            Example: <code>CQ CQ DE {"{callsign}"} K</code> keys as{" "}
            <code>{fillDrill({ id: "", path: ["", ""], text: "CQ CQ DE {callsign} K" }, user).text}</code>.
          </p>
        </div>
      )}

      {saved.length === 0 ? (
        <p className="lede">No custom drills yet.</p>
      ) : (
        <ul className="callist" data-testid="drilllist">
          {customDrills(saved).map((d) => {
            const missing = fillDrill(d, user).missing ?? [];
            return (
              <li
                key={d.id}
                data-testid="drillrow"
                data-id={d.id}
                data-editing={d.id === editing}
              >
                <div className="calmeta">
                  <code className="drillrowtext">{breakLines(d.text)}</code>
                  {missing.length > 0 && (
                    <span className="hint">
                      Needs {missing.map((s) => SLOT_LABELS[s]).join(", ")}.
                    </span>
                  )}
                </div>
                <div className="drillrowactions">
                  <button data-testid="edit-drill" onClick={() => edit(d)}>
                    Edit
                  </button>
                  <button data-testid="delete-drill" onClick={() => remove(d.id)}>
                    Delete
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function UserField(props: {
  id: string;
  label: string;
  value: string;
  /** Digits only, at most this many. */
  digits?: number;
  onChange(v: string): void;
}): React.ReactElement {
  const { digits, onChange } = props;
  const field = useUpperField(digits ? (v) => onChange(v.replace(/\D/g, "")) : onChange);
  return (
    <div className="userfield">
      <label htmlFor={props.id}>{props.label}</label>
      <input
        id={props.id}
        type="text"
        ref={field.ref}
        value={props.value}
        onChange={field.onChange}
        inputMode={digits ? "numeric" : undefined}
        maxLength={digits}
        spellCheck={false}
        autoComplete="off"
      />
    </div>
  );
}
