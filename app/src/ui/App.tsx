/* Three screens and the state between them. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { livePageOn, onLivePage } from "@/devtools";
import { loadAudioFile } from "@/capture/file";
import { NoKeyingError, isBlankTake } from "@/io/take";
import { usage } from "@/io/usage";
import {
  activeProfile,
  loadProfiles,
  profileForSource,
  selectProfile,
  type Profile,
} from "@/io/profiles";
import {
  loadPrefs,
  recallLandingAsked,
  recallLandingSeen,
  recallSelected,
  recallSession,
  recallPracticing,
  recallTake,
  rememberLandingAsked,
  rememberLandingSeen,
  savePrefs,
  watchUpgradeBlocked,
} from "@/io/storage";
import { MIC_SOURCE, MORSERINO_SOURCE, isKeyedSource, type AudioClip } from "@/types";
import { APP_VERSION } from "@/build-info";
import { Calibrate } from "./Calibrate";
import { DocLink } from "./DocLink";
import { LANDING_VERSION, Landing } from "./Landing";
import { CalibrationSettings, DrillSettings, FriendSettings, SystemSettings, UserSettings } from "./Settings";
import { SettingsDrawer, SettingsProvider, useSettings } from "./SettingsDrawer";
import { MicrophoneSection, SettingsForm } from "./Controls";
import { useInputs } from "./useInputs";
import { allowMicrophone, micError } from "./useRecorder";
import { useAdapter } from "./useAdapter";
import { MORSERINO_PADDLES } from "./Morserino";
import { restoreAdapter } from "@/capture/adapter";
import { UnsetNotesText, type UnsetNotes } from "./SlotMenu";
import { ReviewScreen } from "./ReviewScreen";
import { CopyScreen } from "./CopyScreen";
import { QsoScreen } from "./QsoScreen";
import { EchoScreen } from "./EchoScreen";
import { DebugPanel } from "./DebugPanel";
import { LiveScreen } from "./LiveScreen";
import type { Page } from "./PageSwitch";
import { useFileDrop } from "./useFileDrop";
import { OPEN_FILE_CLOSED, OPEN_FILE_PLAYLIST } from "./copy";
import { useMicAccess } from "./useMicAccess";
import { usePlaylist } from "./usePlaylist";
import { useTake } from "./useTake";
import { AppName } from "./Wordmark";
import { Banner } from "./kit/Banner";
import { ColorsBanner, ColorsLinkSheet, SharedBanner, ShareConfirm, ShareDialogs, colorsAsked } from "./Share";
import { PlaylistConfirm } from "./SharePlaylist";
import type { Decoded } from "@/io/share";
import type { DecodedPlaylist } from "@/playlist/link";

/** How long the boot may take before it says anything.
 *
 * Long enough that an ordinary reload never reaches it, short enough that a
 * genuinely slow one does not look broken. */
export const BOOT_MESSAGE_DELAY_MS = 400;

/** The title of the page in index.html, for the landing screen. */
const APP_TITLE = "CWT — CW Trainer";
/** Each screen's name in the window's title, as the page switch shows it. */
const SCREEN_NAMES: Record<string, string> = { review: "Send", copy: "Copy", qso: "QSO", echo: "Echo", live: "Live", calibrate: "Calibrate" };

interface Links {
  link: Decoded | null;
  playlistLink: DecodedPlaylist | null;
}

export function App({ link = null, playlistLink = null }: Partial<Links>): React.ReactElement {
  return (
    <SettingsProvider asking={link !== null || playlistLink !== null || colorsAsked()}>
      <AppBody link={link} playlistLink={playlistLink} />
    </SettingsProvider>
  );
}

function AppBody({ link, playlistLink }: Links): React.ReactElement {
  /* A share link opened, to ask about, and a playlist link. */
  const [incoming, setIncoming] = useState(link);
  const [incomingList, setIncomingList] = useState(playlistLink);
  const settings = useSettings();
  const inputs = useInputs();
  const take = useTake();
  const micAccess = useMicAccess();
  const adapter = useAdapter();
  const [error, setError] = useState<string | null>(null);
  /* What kind of thing the banner is reporting, beside the sentence itself.
     The sentence is for a person and is expected to be reworded; this is what
     anything else branches on or asserts against. */
  const [errorKind, setErrorKind] = useState<string>("failed");
  /* Notes such as "(your call)" that a paste into the message could not fill
     in. A warning, not an error: the paste went in. */
  const [unset, setUnset] = useState<UnsetNotes | null>(null);
  const [intended, setIntended] = useState(() => loadPrefs().expected ?? "");
  const playlist = usePlaylist(take, () => ({ expected: intended }));
  const [deviceId, setDeviceId] = useState<string | undefined>(
    () => loadPrefs().deviceId,
  );
  /* The boot gate. Something has to hold the page while the checks below run,
     or the landing screen paints and is then replaced by a review — which is
     the flash this exists to prevent.

     Holding it is not the same as narrating it. The work is a 404 for a bundle
     that is usually not there and one IndexedDB read, which together take a
     few tens of milliseconds; a message on screen for that long is not
     information, it is a glitch on every single reload. So the gate is silent
     until the wait is long enough to be worth explaining — a slow network, or
     a large recording coming back off disk. */
  const [booting, setBooting] = useState(true);
  /* The review on screen was brought back by a reload, and keeps the zoom it
     was left at. Cleared on leaving it, so coming back from the landing
     screen fits the chart as it always has. */
  const [restored, setRestored] = useState(false);
  const [slowBoot, setSlowBoot] = useState(false);
  /* Another tab holds the saved takes open at an older version, and this
     page waits for it to close. */
  const [upgradeBlocked, setUpgradeBlocked] = useState(false);
  useEffect(() => watchUpgradeBlocked(setUpgradeBlocked), []);
  // Connected as the page last closed: connect again. Before the first paint,
  // so no page draws the microphone for the moment the adapter takes to
  // answer.
  useLayoutEffect(restoreAdapter, []);
  const [opening, setOpening] = useState(false);
  const [calibrating, setCalibrating] = useState(false);
  /* Dev only: `?calexample` lists real calibrations, one for each outcome,
     and `?calexample=success` (or clean, noisy, failed) opens one. Imported
     dynamically inside the DEV check, so a build leaves the module out. */
  const [calExample, setCalExample] = useState<{ clip: AudioClip; wpm: number } | undefined>();
  const [devScreen, setDevScreen] = useState<React.ReactElement | null>(null);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const name = new URLSearchParams(window.location.search).get("calexample");
    if (name === null) return;
    void import("./calExample").then(async (m) => {
      if (!m.isCalExample(name)) {
        setDevScreen(<m.CalExamplePicker />);
        return;
      }
      const clip = await m.loadCalExample(name);
      setCalExample({ clip, wpm: m.EXAMPLE_WPM });
      setCalibrating(true);
    });
  }, []);
  /* Practice or QSO, kept across a reload. Live, chosen while its switch was
     on, is Send while it is off. */
  const [chosen, setPageRaw] = useState<Page>(() => loadPrefs().page ?? "practice");
  const liveOn = useSyncExternalStore(onLivePage, livePageOn);
  const page: Page = chosen === "live" && !liveOn ? "practice" : chosen;
  const setPage = useCallback(
    (next: Page) => {
      setPageRaw(next);
      setError(null);
      savePrefs({ ...loadPrefs(), page: next });
      // The QSO page may have set the speed and the listening level. A
      // session with nothing recorded in it takes up the speed, as it does
      // after calibrating. The level is about you, so every session takes it.
      if (next === "practice") {
        if (playlist.takesSavedSpeed) take.adoptSavedSpeed();
        const gainDb = loadPrefs().gainDb;
        if (gainDb !== undefined && gainDb !== take.settings.gainDb) take.setSettings({ gainDb });
      }
    },
    [take, playlist.takesSavedSpeed],
  );
  /** Back to the start screen, from any page. The take goes, as it always
   *  did from the practice page. */
  const goHome = useCallback(() => {
    playlist.leave();
    take.clear();
    rememberLandingAsked(true);
    setRestored(false);
    setPage("practice");
  }, [take, playlist, setPage]);

  /* Which calibration is being applied, held here because it changes what the
     decoder does to every recording that follows. `null` is the default and a
     real answer: until somebody calibrates, audio is read exactly as it was
     read before any of this existed. */
  const [profiles, setProfiles] = useState<Profile[]>(() => loadProfiles());
  const [profileId, setProfileId] = useState<string | undefined>(
    () => activeProfile()?.id,
  );
  const profile = useMemo(
    () => profiles.find((p) => p.id === profileId) ?? null,
    [profileId, profiles],
  );

  const chooseProfile = useCallback((id: string | undefined) => {
    selectProfile(id);
    setProfileId(id);
  }, []);

  /* Where a session comes from on the way in.
     1. The session you were in the middle of, out of IndexedDB. A reload must
        not drop recordings you just spent a minute keying.
     2. The practice screen, for a visitor who has passed through this
        landing screen before — unless this tab went back to it.
     3. Nothing, which is the ordinary first visit and not an error. */
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        /* A whole session, when there was one: several attempts at one
           message are what you were in the middle of, and coming back to the
           last of them alone would look like the others had been thrown
           away. */
        // A playlist on the page comes back at the same drill.
        if (await playlist.restore()) {
          if (live) setRestored(true);
          return;
        }
        const session = await recallSession();
        if (!live) return;
        if (session.length) {
          const entries = await Promise.all(
            session.map(async (e) => ({
              take: e.take,
              audio: await e.audio.arrayBuffer(),
              settings: e.settings,
            })),
          );
          if (!live) return;
          take.adoptSession(entries, recallSelected());
          setRestored(true);
          return;
        }

        /* One take, for a review that was left before sessions existed. The
           ordering is what is new; the takes themselves are stored the way
           they always were, so an old one still opens. */
        const saved = await recallTake();
        if (!live) return;
        /* The practice screen with nothing recorded in it yet: what Practice
           opens, with the message it was opened with. */
        if (!saved) {
          if (recallPracticing()) {
            take.reset({ expected: loadPrefs().expected ?? "" });
            setRestored(true);
          } else if (!recallLandingAsked() && recallLandingSeen() >= LANDING_VERSION) {
            /* Not restored: nothing was left open, so the chart fits as it
               does on any new arrival. */
            take.reset({ expected: loadPrefs().expected ?? "" });
          }
          return;
        }
        take.adopt(saved.take, await saved.audio.arrayBuffer(), {
          settings: saved.settings,
          // It came from storage; writing it straight back would copy a few
          // megabytes of audio on every page load for no gain.
          remember: false,
        });
        setRestored(true);
      } catch (e: unknown) {
        if (live) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (live) setBooting(false);
      }
    })();
    return () => {
      live = false;
    };
    // Once, on mount. `take` is stable enough for this and re-running would
    // reload the bundle over whatever the user has since recorded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!booting) return;
    const timer = window.setTimeout(() => setSlowBoot(true), BOOT_MESSAGE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [booting]);

  /* Which of the screens is on the page.
   *
   * The same chain the render ends in, named once so something other than JSX
   * can ask. Changing screens is this app's whole navigation — there is no
   * router and no URL to change — so it is also the only place a "page" can be
   * said to have been arrived at. */
  const screen = opening
    ? "opening"
    : calibrating
      ? "calibrate"
      : page === "qso"
        ? "qso"
        : page === "echo"
          ? "echo"
          : page === "live"
          ? "live"
          : page === "copy"
            ? "copy"
            : booting && !take.loaded
              ? "booting"
              : take.loaded && take.review
                ? "review"
                : "landing";

  /* The page on show, once the app is past its boot and its calibration. */
  useEffect(() => {
    if (screen !== "opening" && screen !== "booting" && screen !== "calibrate") usage.page(page);
  }, [screen, page]);

  useEffect(() => usage.adapter(adapter.status, adapter.device), [adapter.status, adapter.device]);

  /* The window's title names the page, as "Copy · CWT", so a screen reader
     says where a page change went, and so do the browser's tabs. */
  useEffect(() => {
    const name = SCREEN_NAMES[screen];
    document.title = name ? `${name} · CWT` : APP_TITLE;
  }, [screen]);

  /* Arriving at a screen means arriving at the top of it.
   *
   * A browser scrolls to the top when a page is replaced; nothing replaces a
   * page here, so the scroll position of the screen being left is simply still
   * in force on the one arriving. Recording from halfway down the landing
   * screen therefore opened the review halfway down the review — which, on a
   * screen whose first rows are the chart everything else refers to, reads as
   * having landed somewhere in the middle of something.
   *
   * `scrollingElement` rather than `window.scrollTo`: the body is the scroller
   * here, this is a property rather than a call, and it is the one form that
   * does not log its way through a jsdom that has no layout to scroll. */
  useEffect(() => {
    const scroller = document.scrollingElement ?? document.documentElement;
    scroller.scrollTop = 0;
  }, [screen]);

  /* Reaching the review by any way in — the button, a file, a session brought
     back — is having passed the landing screen. From then on a visit opens
     onto the review. */
  useEffect(() => {
    if (screen !== "review") return;
    rememberLandingSeen(LANDING_VERSION);
    rememberLandingAsked(false);
  }, [screen]);

  const chooseDevice = useCallback((id: string | undefined) => {
    setDeviceId(id);
    const next = { ...loadPrefs() };
    if (id) next.deviceId = id;
    else delete next.deviceId;
    savePrefs(next);
  }, []);

  /** Into Settings at You, where the values that fill a note are set. */
  const configureUser = useCallback(() => {
    setError(null);
    setUnset(null);
    settings.show("you");
  }, [settings]);

  /** Into the calibration wizard. Settings closes: the wizard is a screen of
   *  its own. */
  const calibrate = useCallback(() => {
    setError(null);
    settings.close();
    setCalibrating(true);
  }, [settings]);

  const profilesChanged = useCallback(() => {
    setProfiles(loadProfiles());
    // A profile can be deleted while it is the one in use, in which case the
    // store clears the selection — and an id that outlives its profile would
    // leave the app believing it is calibrated while correcting by nothing.
    setProfileId(activeProfile()?.id);
  }, []);

  /* The intended message outlives the take, because practicing the same text
     until it comes out clean is the whole loop this tool exists for. */
  const chooseIntended = useCallback((text: string) => {
    setIntended(text);
    savePrefs({ ...loadPrefs(), expected: text });
  }, []);

  const aimed = playlist.sends?.message ?? intended;
  const onAudio = useCallback(
    async (clip: AudioClip, source: string, fromMic: boolean, data: ArrayBuffer | null) => {
      setError(null);
      try {
        await take.load(
          clip,
          {
            source,
            expected: aimed || null,
            expectedSource: aimed ? "what you said you'd send" : null,
            // A microphone take always opens and closes with a moment of dead
            // air while you reach for the mouse; a file is however the person
            // who made it left it, and trimming it would move their clock.
            trim: fromMic,
            // And for much the same reason a file is never corrected — see
            // profileForSource. Nor is a take keyed on the Vail adapter
            // or a Morserino: its timing comes from the key, with no
            // microphone in the path.
            profile: profileForSource(profile, source === MIC_SOURCE),
          },
          data,
        );
        playlist.landed();
        usage.graded(source);
      } catch (e) {
        /* Nothing keyed is its own answer, and already a complete sentence.
           Telling somebody to make sure there is CW in it, when the whole
           message is that there is none, reads as though the tool did not
           understand what it just said. */
        if (e instanceof NoKeyingError) {
          setErrorKind("no-keying");
          setError(
            isKeyedSource(source)
              ? `${e.message} Check that the ${source === MORSERINO_SOURCE ? "Morserino" : "Vail adapter"} is still connected in Settings, under Input.`
              : `${e.message} Check that the tone is reaching the input you picked, ` +
                  "and that your microphone can hear it.",
          );
          return;
        }
        setErrorKind("failed");
        setError(
          e instanceof Error
            ? `${e.message} — make sure the recording has some CW in it, then give it another go.`
            : String(e),
        );
      }
    },
    [aimed, playlist.landed, profile, take],
  );

  /* Opening a file lives here rather than on the landing screen, because a
     drop is answered anywhere on the page and the review is a page too: having
     looked at one recording, dragging the next one on is the obvious move. */
  const openFile = useCallback(
    async (file: File) => {
      setOpening(true);
      setError(null);
      try {
        const loaded = await loadAudioFile(file);
        await onAudio(loaded.clip, loaded.name, false, loaded.data);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setOpening(false);
      }
    },
    [onAudio],
  );

  /* A file carries its own speed, and only the attempt that starts a session
     gets to set one — so a file can begin a session but never join one. The
     button beside Record says that when it is closed; a drop just does
     nothing, rather than putting an error in front of somebody for a gesture
     they can simply repeat after clearing. */
  const canOpenFile = page === "copy" || (!playlist.open && (!take.loaded || isBlankTake(take.loaded.take)));

  /* The Copy page opens a file of its own. */
  const copyFile = useRef<((file: File) => void) | null>(null);

  const dropping = useFileDrop({
    onFile: (file) => {
      usage.fileDropped();
      if (page === "copy" && !calibrating) copyFile.current?.(file);
      else if (canOpenFile) void openFile(file);
    },
    onError: setError,
    disabled: opening,
    text: page === "copy" && !calibrating,
  });

  return (
    <div className="app">
      {dropping && (
        /* The invitation says which of the two it is. Letting it read "drop a
           recording to open it" and then quietly doing nothing is the worse
           half of both options: it promises, and then it looks broken. */
        <div
          className={`dropveil ${canOpenFile ? "" : "closed"}`}
          role="presentation"
          data-accepts={String(canOpenFile)}
        >
          <p>
            {!canOpenFile
              ? playlist.open
                ? OPEN_FILE_PLAYLIST
                : OPEN_FILE_CLOSED
              : page === "copy" && !calibrating
                ? "Drop a recording or a text file to open it"
                : "Drop a recording to open it"}
          </p>
        </div>
      )}

      {/* A standing condition rather than something that went wrong, so it is
          not dismissible and it clears itself the moment the browser changes
          its mind. Above the error band because it explains the errors: with
          no microphone to open, everything that reaches for one fails, and
          each of those failures on its own looks like a different bug.

          At the top of the app rather than on the screen that noticed. Every
          picker on every screen correctly hides itself when there is nothing
          to pick, which leaves a page with no controls and nothing saying
          why — the thing that reads as broken. */}
      {/* Not while the Vail adapter is connected, on a page that records
          from it: there is something to record from. */}
      {micAccess === "denied" && !(adapter.status === "connected" && page !== "live" && !calibrating) && (
        <Banner tone="error" testId="mic-blocked">
          Microphone access is blocked, so there is nothing to record from.
          Allow it for this site — the control is on the icon at the left of
          the address bar — then reload.
        </Banner>
      )}

      {upgradeBlocked && (
        <Banner tone="error" testId="upgrade-blocked">
          <AppName /> is open in another tab. Close that tab to continue.
        </Banner>
      )}

      {/* The adapter sends raw paddles, so there is no keying to record. Said
          on the page, not only in Settings, or a take is silent for no reason
          anyone can see. */}
      {adapter.status === "connected" && adapter.passthrough && page !== "live" && (
        <Banner tone="info" testId="vail-passthrough-banner">
          {adapter.device === "morserino" ? (
            MORSERINO_PADDLES
          ) : (
            <>
              The Vail adapter is set to passthrough, so your keying can&rsquo;t be read. Pick a{" "}
              <button className="link" onClick={() => settings.show("microphone")}>
                keyer
              </button>{" "}
              under Input.
            </>
          )}
        </Banner>
      )}
      <SharedBanner />
      <ColorsBanner />

      {page === "practice" && playlist.open && take.unsaved && (
        <Banner tone="info" testId="run-unsaved">
          This browser did not save a run, so the recording goes when you reload the page. The run&rsquo;s score stays.
        </Banner>
      )}

      {unset && (
        <Banner tone="warn" testId="unset-notes" onDismiss={() => setUnset(null)}>
          <UnsetNotesText unset={unset} onConfigure={configureUser} />
        </Banner>
      )}

      {error && (
        <Banner tone="error" testId="error-banner" data-kind={errorKind} onDismiss={() => setError(null)}>
          {error}
        </Banner>
      )}

      {devScreen ?? (opening ? (
        <div className="busy" role="status">
          measuring your sending…
        </div>
      ) : calibrating ? (
        <Calibrate
          current={profile}
          example={calExample}
          deviceId={deviceId}
          onDeviceChange={chooseDevice}
          onError={setError}
          onSaved={(saved) => {
            usage.calibrated();
            setProfiles(loadProfiles());
            setProfileId(saved.id);
            setCalibrating(false);
            setCalExample(undefined);
            if (playlist.takesSavedSpeed) take.adoptSavedSpeed();
          }}
          /* Both ways out, because the speed is stated when the wizard starts
             recording rather than when it saves a profile. Leaving without a
             usable profile still means the paddle was named, and the practice
             that follows is at that speed either way. */
          onClose={() => {
            setCalibrating(false);
            setCalExample(undefined);
            if (playlist.takesSavedSpeed) take.adoptSavedSpeed();
          }}
        />
      ) : page === "copy" ? (
        <CopyScreen
          onError={setError}
          onPage={setPage}
          onHome={goHome}
          fileTarget={copyFile}
        />
      ) : page === "live" ? (
        <LiveScreen
          deviceId={deviceId}
          profiles={profiles}
          profileId={profileId}
          onError={setError}
          onPage={setPage}
          onHome={goHome}
        />
      ) : page === "qso" ? (
        <QsoScreen
          deviceId={deviceId}
          onDeviceChange={chooseDevice}
          profiles={profiles}
          profileId={profileId}
          onProfileChange={chooseProfile}
          onCalibrate={calibrate}
          onError={setError}
          onPage={setPage}
          onHome={goHome}
        />
      ) : page === "echo" ? (
        <EchoScreen
          deviceId={deviceId}
          onDeviceChange={chooseDevice}
          profiles={profiles}
          profileId={profileId}
          onProfileChange={chooseProfile}
          onCalibrate={calibrate}
          onError={setError}
          onPage={setPage}
          onHome={goHome}
        />
      ) : booting && !take.loaded ? (
        /* The last session is the Send page's, so only it waits for the
           session to come back: Copy, Live and QSO draw at once. Holds the
           page's height either way, so the landing screen does not jump up
           the moment it appears. */
        <div className="busy" role="status" aria-live="polite">
          {slowBoot ? "looking for your last session…" : ""}
        </div>
      ) : take.loaded && take.review ? (
        <ReviewScreen
          onPage={setPage}
          playlist={playlist}
          restored={restored}
          loaded={take.loaded}
          review={take.review}
          stack={take.reviews}
          selected={take.selected}
          onSelectRun={take.selectRun}
          onDropRun={take.dropRun}
          settings={take.settings}
          /* The intended message is not a property of the take being looked
             at — it is what you are practicing, and it outlives every attempt
             at it. Edited here it used to change only this review, so the next
             recording was graded against whatever the page had loaded with and
             the box you had just corrected was ignored. */
          onChange={(patch) => {
            take.setSettings(patch);
            playlist.speedSet(patch);
            if (patch.expected !== undefined) chooseIntended(patch.expected);
          }}
          onAudio={onAudio}
          onError={setError}
          deviceId={deviceId}
          onDeviceChange={chooseDevice}
          profiles={profiles}
          profileId={profileId}
          /* One control, two effects, both wanted: it is the calibration the
             next recording will be made under, and every recording already in
             the session is read again through it. */
          onCalibrate={calibrate}
          onConfigureUser={configureUser}
          onUnsetNotes={setUnset}
          onFile={(file) => void openFile(file)}
          onClear={() => {
            setError(null);
            chooseIntended("");
            if (playlist.open) playlist.clear();
            else take.reset({ expected: "", times: 1 });
          }}
          onClearRuns={() => {
            setError(null);
            if (playlist.open) playlist.clearDrill();
            else take.reset();
          }}
          /* A new session is a reset that also says what the next one is
             about. The message goes up to the app as well as into the
             settings, because it outlives every attempt at it. */
          onNewSession={(next) => {
            setError(null);
            playlist.leave();
            chooseIntended(next.expected);
            take.reset(next);
          }}
          onProfileChange={async (id) => {
            chooseProfile(id);
            await take.recalibrate(profiles.find((p) => p.id === id) ?? null);
          }}
          onBack={goHome}
        />
      ) : (
        <Landing
          onPractice={() => {
            setError(null);
            take.reset({ expected: intended });
          }}
          onFile={(file) => void openFile(file)}
          onError={setError}
          deviceId={deviceId}
          onDeviceChange={chooseDevice}
          profiles={profiles}
          profileId={profileId}
          onCalibrate={calibrate}
        />
      ))}

      <SettingsDrawer
        app={(tab) =>
          tab === "you" ? (
            <UserSettings />
          ) : tab === "friends" ? (
            <FriendSettings />
          ) : tab === "drills" ? (
            <DrillSettings />
          ) : tab === "system" ? (
            <SystemSettings />
          ) : tab === "microphone" ? (
            <>
              {/* A screen with no recorder of its own still chooses the
                  input and the calibration the next take will use. */}
              {!settings.pageTabs.some((t) => t.id === "microphone") && (
                <SettingsForm>
                <MicrophoneSection
                  audio={{
                    devices: inputs,
                    deviceId,
                    onDeviceChange: chooseDevice,
                    profiles,
                    profileId,
                    onProfileChange: chooseProfile,
                    appliesToTake: true,
                    rereading: false,
                    onCalibrate: calibrate,
                    // As a recorder reads it. Blocked is the banner's to say.
                    needAccess:
                      micAccess === "prompt" ||
                      (micAccess === "unknown" && inputs.every((d) => /^Input \d+$/.test(d.label))),
                    onAllow: () => void allowMicrophone().catch((e: unknown) => setError(micError(e))),
                  }}
                />
                </SettingsForm>
              )}
              <CalibrationSettings profileId={profileId} onProfilesChanged={profilesChanged} />
            </>
          ) : null
        }
      />

      <ShareDialogs />
      {incoming && (
        <ShareConfirm
          link={incoming}
          onClose={() => {
            setIncoming(null);
            // A playlist or colors link asks next, and Settings waits for that too.
            if (!incomingList && !colorsAsked()) settings.release(false);
          }}
        />
      )}
      {!incoming && incomingList && (
        <PlaylistConfirm
          link={incomingList}
          onClose={() => {
            setIncomingList(null);
            if (!colorsAsked()) settings.release(false);
          }}
        />
      )}
      {!incoming && !incomingList && <ColorsLinkSheet onDone={settings.release} />}

      <Footer />
      <DebugPanel />
    </div>
  );
}

/** The year is read at render rather than baked in at build time, so a page
 *  left open over New Year does not claim last year's copyright. The version
 *  is the opposite and has to be: it is a fact about this build. */
function Footer(): React.ReactElement {
  return (
    <footer className="colophon">
      © {new Date().getFullYear()}{" "}
      {/* The call sign is the author, and a call sign's canonical page is its
          QRZ entry — the one place a ham looks something up. */}
      <a href="https://www.qrz.com/db/W7YFR" target="_blank" rel="noreferrer">
        W7YFR
      </a>{" "}
      {/* So a bug report can say which app it is about. Kept to the number —
          this is the quietest text on the page and it earns its place by being
          readable when someone goes looking for it, not by being noticed.

          It links to the repository rather than to the release that matches
          it: a tag is where you go to read what changed in one version, and
          nobody arrives at a number in a footer wanting that. They arrive
          wanting the source, or somewhere to report what just went wrong, and
          both of those are the repository's front page. The number stays the
          label because it is the fact worth carrying into a bug report. */}
      ·{" "}
      <a href="https://github.com/W7YFR/cwt" target="_blank" rel="noreferrer">
        v{APP_VERSION}
      </a>{" "}
      ·{" "}
      <DocLink doc="terms.html">Terms</DocLink> · <DocLink doc="privacy.html">Privacy</DocLink>
    </footer>
  );
}
