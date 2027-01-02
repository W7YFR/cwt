/* Playlist links: a playlist sent to someone else, or put on a homework page.
 *
 * **Share playlist…** in the playlist's ⋯ makes one. A link opened asks first,
 * in a sheet that lists its drills. Starting it opens it on the Send page, and
 * changes none of your settings. A playlist you left part way can go on where
 * you were. See playlist/link.ts for what a link holds.
 */

import { useRef, useState } from "react";
import { forgetCurrentTake, forgetTakes, loadPrefs, loadSpeed, rememberPracticing, savePrefs } from "@/io/storage";
import { SLOT_LABELS } from "@/drills";
import type { LinkTitle } from "@/io/share";
import { drillText, missingIn } from "@/playlist/builtin";
import { UNNAMED, builtInOf, decodePlaylist, playlistInQuery, playlistLinkFor, samePlaylist, type DecodedPlaylist } from "@/playlist/link";
import { finished, hasRuns, newRun, takeIds, type Playlist, type PlaylistDrill, type PlaylistRun } from "@/playlist/playlist";
import { fmtSpeed } from "./format";
import { Dialog, DialogButtons } from "./kit/Dialog";
import { LinkDialog, TitleFields, offAddress, reloader } from "./Share";
import { goalWords, placeOf } from "./playlistWords";
import { DEFAULT_SPEED } from "./useTake";

/** The playlist in the address, read once at start. Null when there is none. */
export function openPlaylistLink(): DecodedPlaylist | null {
  const data = playlistInQuery(window.location.search);
  if (data === null) return null;
  offAddress("playlist");
  return decodePlaylist(data);
}

/* ---- the sheet a link opens --------------------------------------------- */

/** Put `run` on the Send page, and reload: every screen reads its settings
 *  once, at mount. */
function open(run: PlaylistRun): void {
  // As New session: what is on the Send page now goes.
  forgetCurrentTake();
  rememberPracticing(true);
  // Settings left open before the link does not come back over the playlist.
  savePrefs({ ...loadPrefs(), settingsOpen: false, page: "practice", playlistRun: { ...run, open: true } });
  reloader.reload();
}

const speedWords = (s: { charWpm?: number; farnsworthWpm?: number }): string =>
  fmtSpeed({ charWpm: s.charWpm!, farnsworthWpm: Math.min(s.farnsworthWpm ?? s.charWpm!, s.charWpm!) });

/** What a drill sets of its own, after its text. */
function ownOf(drill: PlaylistDrill): string {
  const parts = [
    drill.times !== undefined && drill.times > 1 && `${drill.times} times`,
    drill.charWpm !== undefined && speedWords(drill),
    drill.goal !== undefined && (goalWords(drill.goal) ?? "no goal"),
  ].filter(Boolean);
  return parts.length ? ` (${parts.join(", ")})` : "";
}

function goalRow(list: Playlist): string {
  const words = goalWords(list.goal);
  if (!words) return "None";
  const runs = list.goal?.runs ?? 1;
  return runs > 1 ? `${words}, in ${runs} runs` : words;
}

/** The drills of a playlist, one row each, then its speed and its goal. */
function Rows({ list }: { list: Playlist }): React.ReactElement {
  const rows = [
    ...list.drills.map((d, i) => ({ name: `Drill ${i + 1}`, value: drillText(d) + ownOf(d) })),
    { name: "Speed", value: list.charWpm === undefined ? `Yours, ${speedWords(loadSpeed() ?? DEFAULT_SPEED)}` : speedWords(list) },
    { name: "Goal", value: goalRow(list) },
    ...(list.skip ? [] : [{ name: "Skip a drill", value: "No" }]),
  ];
  return (
    <dl className="sharerows" data-testid="playlist-rows">
      {rows.map((r, i) => (
        <div key={i}>
          <dt>{r.name}</dt>
          <dd>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** What was left out of the link, if anything. */
function leftOut({ skipped, partly, newer }: DecodedPlaylist): string | null {
  if (newer) return "The link is from a newer version of the app. Some of the playlist may be left out.";
  if (skipped === 1) return "1 drill in the link can't be read, so it is left out.";
  if (skipped > 1) return `${skipped} drills in the link can't be read, so they are left out.`;
  return partly ? "A goal, a speed or a number of times in the link can't be read, so it is left out." : null;
}

/** The sheet a playlist link opens: its drills, and whether to start it. */
export function PlaylistConfirm({ link, onClose }: { link: DecodedPlaylist; onClose(): void }): React.ReactElement {
  const yes = useRef<HTMLButtonElement>(null);
  const { list } = link;
  // One under way, here or on the Send page behind the sheet.
  const [kept] = useState(() => {
    const run = loadPrefs().playlistRun;
    return run && !finished(run) && (run.at > 0 || hasRuns(run)) ? run : null;
  });
  const same = kept !== null && samePlaylist(kept.list, list);
  const left = leftOut(link);
  const blank = missingIn(list).map((s) => SLOT_LABELS[s]);
  const startOver = async () => {
    // Its recordings go first: after the reload nothing knows they were its.
    if (kept) await forgetTakes(takeIds(kept));
    open(newRun(list));
  };
  return (
    <Dialog title={list.name} subtitle={list.subtitle} testId="playlist-confirm" data-same={same} focus={yes} onClose={onClose}>
      <Rows list={list} />
      {left && (
        <p className="hint" data-testid="playlist-left-out">
          {left}
        </p>
      )}
      {blank.length > 0 && (
        <p data-testid="playlist-blank">
          This playlist sends details of yours that are not filled in: {blank.join(", ")}. Fill them in on the You tab of Settings
          before you start.
        </p>
      )}
      {same && (
        <p>
          You are on drill {placeOf(kept)} of this playlist.
          {hasRuns(kept) && " Start over deletes your runs of it."}
        </p>
      )}
      {kept && !same && hasRuns(kept) && (
        <p data-testid="playlist-loses">
          You are on drill {placeOf(kept)} in <b>{kept.list.name}</b>. Starting this playlist ends that one, and you lose your
          place in it.
        </p>
      )}
      <p className="hint">These drills open as a playlist on the Send page. Your own settings stay as they are.</p>
      <DialogButtons stack cancel={onClose} cancelLabel="Not now" cancelTestId="playlist-not-now">
        {same && (
          <button type="button" data-testid="playlist-link-over" onClick={() => void startOver()}>
            Start over
          </button>
        )}
        <button
          type="button"
          className="primary"
          ref={yes}
          data-testid={same ? "playlist-link-continue" : "playlist-link-start"}
          onClick={() => open(same ? kept : newRun(list))}
        >
          {same ? "Continue" : "Start"}
        </button>
      </DialogButtons>
    </Dialog>
  );
}

/* ---- the Share dialog ---------------------------------------------------- */

/** The link to a playlist. One of the app's own keeps its name. Any other can
 *  take a title, and a line under it. */
export function SharePlaylistDialog({ list, onClose }: { list: Playlist; onClose(): void }): React.ReactElement {
  const own = builtInOf(list) === null;
  const [title, setTitle] = useState<LinkTitle>({ title: list.name === UNNAMED ? "" : list.name, subtitle: list.subtitle ?? "" });
  const shared = own ? { ...list, name: title.title ?? "", subtitle: title.subtitle ?? "" } : list;
  return (
    <LinkDialog
      title="Share playlist"
      testId="playlist-share-dialog"
      count="playlist"
      link={playlistLinkFor(shared, window.location.origin + window.location.pathname)}
      tooLong="Fewer drills make a shorter link."
      onClose={onClose}
    >
      <p className="hint">
        Send this link to a friend, or put it on a web page. It opens the app with {own ? "this playlist" : <b>{list.name}</b>} and its
        goal. {list.charWpm === undefined ? "Each person sends at their own speed. " : ""}Your runs, scores and call stay out of the
        link.
      </p>
      {own && <TitleFields value={title} onChange={setTitle} />}
    </LinkDialog>
  );
}
