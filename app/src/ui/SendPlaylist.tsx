/* The Send page's playlist: the strip in place of the message, the menu that
 * starts one, and the dialogs that ask before something is lost. The rules are
 * in playlist/playlist.ts, and `usePlaylist` runs them. */

import { useRef, useState } from "react";
import { loadPrefs, savePrefs } from "@/io/storage";
import { BUILT_IN, CW_ACADEMY } from "@/playlist/builtin";
import {
  bestOf,
  canGoOn,
  canOpen,
  finished,
  goalOf,
  hasRuns,
  met,
  passes,
  scoreKey,
  scoresOf,
  unmet,
  type Goal,
  type Playlist,
  type PlaylistRun,
  type RunScore,
} from "@/playlist/playlist";
import { ACCURATE_BANDS, CONSISTENT_BANDS, scoreBand } from "@/timing";
import { ChoiceGroup, Section, TipButton } from "./Controls";
import { AT_GOAL_HELP } from "./copy";
import { IconChevron } from "./Icons";
import { CloseButton, Dialog, DialogButtons } from "./kit/Dialog";
import { PlaylistBar, PlaylistStrip, PlaylistTable, type PlaylistCard } from "./kit/Playlist";
import { MenuHeading, MoreMenu, QuickChip } from "./Toolbar";
import { COUNT_SEC, type AtGoal, type PlaylistHandle } from "./usePlaylist";

/* ---- words --------------------------------------------------------------- */

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const fmtScore = (key: keyof RunScore, v: number) => (key === "accurate" ? `${v.toFixed(1)}%` : `${v}%`);

/** As "100% accurate", or null for no goal. */
function goalWords(goal: Goal | null): string | null {
  const parts = [
    goal?.accurate !== undefined && `${goal.accurate}% accurate`,
    goal?.consistent !== undefined && `${goal.consistent}% consistent`,
  ].filter(Boolean);
  return parts.length ? parts.join(" and ") : null;
}

const goalLine = (run: PlaylistRun, i: number) => {
  const words = goalWords(goalOf(run, i));
  return words ? `Goal: ${words}` : "No goal";
};

const placeOf = (run: PlaylistRun) => `${run.at + 1} of ${run.list.drills.length}`;

/** A score in its grade's color, as the scores under the strip show it. */
function Scored({ of: key, value }: { of: keyof RunScore; value: number }): React.ReactElement {
  const band = scoreBand(value / 100, key === "accurate" ? ACCURATE_BANDS : CONSISTENT_BANDS);
  return <span className={band}>{fmtScore(key, value)}</span>;
}

function cardsOf(p: PlaylistHandle, run: PlaylistRun): PlaylistCard[] {
  return run.list.drills.map((_, i) => {
    const step = run.steps[i]!;
    const runs = scoresOf(step).length;
    const best = bestOf(run, i);
    const done = met(run, i);
    return {
      text: p.textOf(i),
      state: done ? "done" : step.skipped ? "skipped" : "todo",
      note:
        best === null
          ? step.skipped
            ? "Skipped"
            : "Not sent yet"
          : `Best ${fmtScore(scoreKey(goalOf(run, i)), best)} · ${plural(runs, "run")}`,
      open: canOpen(run, i),
    };
  });
}

/** How the last run went, and what the drill asks for. */
export function Say({ run, recording = false }: { run: PlaylistRun; recording?: boolean }): React.ReactElement {
  const goal = goalOf(run, run.at);
  const words = goalWords(goal);
  const step = run.steps[run.at]!;
  const last = step.scores.at(-1);
  // One score, and the sentence already says which.
  const aim = words && ` Your goal is ${/ and /.test(words) ? words : words.split(" ")[0]}.`;
  if (!last || recording) {
    return (
      <>
        {recording ? "Send" : "Press Record and send"} this drill.{aim}
      </>
    );
  }
  const keys: (keyof RunScore)[] =
    goal?.consistent === undefined ? ["accurate"] : goal.accurate === undefined ? ["consistent"] : ["accurate", "consistent"];
  const need = goal?.runs ?? 1;
  const got = scoresOf(step).filter((s) => passes(s, goal)).length;
  const verdict = !words
    ? ""
    : met(run, run.at)
      ? passes(last, goal)
        ? " You reached the goal."
        : " An earlier run reached the goal."
      : need > 1 && got > 0
        ? ` ${got} of ${need} runs reached the goal.`
        : aim;
  return (
    <>
      Your last run was{" "}
      {keys.map((key, i) => (
        <span key={key}>
          {i > 0 && " and "}
          <Scored of={key} value={last[key] ?? 0} /> {key}
        </span>
      ))}
      .{verdict}
    </>
  );
}

/* ---- at the goal --------------------------------------------------------- */

const AT_GOAL: readonly { value: AtGoal; label: string; note: string }[] = [
  { value: "wait", label: "Wait", note: "The playlist waits until you press Next drill." },
  { value: "next", label: "Next drill", note: `The next drill opens after ${COUNT_SEC} seconds.` },
  {
    value: "record",
    label: "Next drill and record",
    note: `The next drill opens after ${COUNT_SEC} seconds, and a recording starts. After a run that misses the goal, this drill records again.`,
  },
];

/** What the playlist does once a run reaches the goal. In the strip's chip and
 *  in Settings. */
export function AtGoalSetting({ playlist: p }: { playlist: PlaylistHandle }): React.ReactElement {
  return (
    <Section name="playlist" title="Playlists">
      <ChoiceGroup
        id="playlist-at-goal"
        label="At the goal"
        help={AT_GOAL_HELP}
        value={p.atGoal}
        options={AT_GOAL}
        onChange={(v) => p.setAtGoal(v as AtGoal)}
      />
    </Section>
  );
}

/* ---- the strip ----------------------------------------------------------- */

/** The playlist, in place of the message row. */
export function SendPlaylist({
  playlist: p,
  recording,
  onAsk,
}: {
  playlist: PlaylistHandle;
  recording: boolean;
  onAsk(what: PlaylistAsk): void;
}): React.ReactElement | null {
  const [slim, setSlim] = useState(() => loadPrefs().playlistSlim ?? false);
  const size = (on: boolean) => {
    setSlim(on);
    savePrefs({ ...loadPrefs(), playlistSlim: on });
  };
  const run = p.run;
  if (!p.open || !run) return null;

  const leave = (
    <CloseButton
      label="Leave the playlist"
      tip="Leave the playlist"
      testId="playlist-leave"
      disabled={recording}
      onClose={() => (hasRuns(run) && !finished(run) ? onAsk({ kind: "leave" }) : p.leave())}
    />
  );
  const cards = cardsOf(p, run);

  if (finished(run)) {
    const skipped = unmet(run).length;
    const all = run.list.drills.length;
    return (
      <PlaylistTable
        name={run.list.name}
        note={`${all - skipped} of ${plural(all, "drill")} at the goal`}
        rows={cards.map((c, i) => {
          const best = bestOf(run, i);
          return {
            text: c.text,
            runs: scoresOf(run.steps[i]!).length,
            best: best === null ? "—" : <Scored of={scoreKey(goalOf(run, i))} value={best} />,
            done: c.state === "done",
          };
        })}
        tools={leave}
        onOpen={p.go}
      >
        <button type="button" data-testid="playlist-close" onClick={p.leave}>
          Close
        </button>
        <button type="button" data-testid="playlist-again" onClick={() => (hasRuns(run) ? onAsk({ kind: "over" }) : p.startOver())}>
          Start again
        </button>
        {skipped > 0 && (
          <button type="button" className="primary" data-testid="playlist-skipped" onClick={p.sendSkipped}>
            Send the skipped drill{skipped === 1 ? "" : "s"}
          </button>
        )}
      </PlaylistTable>
    );
  }

  if (recording && slim) {
    return (
      <PlaylistBar
        name={run.list.name}
        cards={cards}
        at={run.at}
        goal={goalLine(run, run.at)}
        text
        sizeLabel="Show the whole playlist"
        up={false}
        onSize={() => size(false)}
      />
    );
  }

  const ok = met(run, run.at);
  const last = run.at === run.list.drills.length - 1;
  const retrying = p.againLeft !== null;
  return (
    <PlaylistStrip
      name={run.list.name}
      cards={cards}
      at={run.at}
      goal={goalLine(run, run.at)}
      setting={
        <QuickChip
          id="at-goal"
          label="At the goal"
          value={AT_GOAL.find((o) => o.value === p.atGoal)!.label}
          width={460}
          tab="page"
          locked={recording}
        >
          <AtGoalSetting playlist={p} />
        </QuickChip>
      }
      tools={
        <>
          {recording ? (
            <TipButton tip="Make the playlist small" label="Make the playlist small" className="iconbtn" testId="playlist-size" onClick={() => size(true)}>
              <IconChevron up />
            </TipButton>
          ) : (
            <MoreMenu label="More for this playlist" testId="playlist-more">
              <button
                type="button"
                data-testid="playlist-over"
                disabled={run.at === 0 && !hasRuns(run)}
                onClick={() => (hasRuns(run) ? onAsk({ kind: "over" }) : p.startOver())}
              >
                Start over
              </button>
            </MoreMenu>
          )}
          {leave}
        </>
      }
      times={p.sends?.times ?? 1}
      say={<Say run={run} recording={recording} />}
      locked={recording}
      onOpen={p.go}
    >
      {(p.left !== null || retrying) && (
        <button type="button" data-testid="playlist-stay" onClick={p.stopCount}>
          {retrying ? "Review the run" : "Stay here"}
        </button>
      )}
      {ok || !run.list.skip ? (
        <button type="button" className={ok && !retrying ? "primary" : undefined} data-testid="playlist-next" disabled={recording || !canGoOn(run)} onClick={p.next}>
          {last ? "Finish" : "Next drill"}
          <Count left={p.left} />
        </button>
      ) : (
        <button type="button" data-testid="playlist-skip" disabled={recording} onClick={p.next}>
          Skip this drill
        </button>
      )}
      {retrying && (
        <button type="button" className="primary" data-testid="playlist-again-now" onClick={p.again}>
          Try again
          <Count left={p.againLeft} />
        </button>
      )}
    </PlaylistStrip>
  );
}

/** The seconds until a button presses itself, on that button. */
export function Count({ left }: { left: number | null }): React.ReactElement | null {
  if (left === null) return null;
  return (
    <span className="playleft" aria-hidden="true" data-testid="playlist-count">
      {left}
    </span>
  );
}

/** The playlist's row at the top of Zen mode. `at` is the drill on show: the
 *  next one, between drills. */
export function ZenPlaylist({ playlist: p, at }: { playlist: PlaylistHandle; at: number }): React.ReactElement | null {
  const [thin, setThin] = useState(() => loadPrefs().playlistZenMin ?? false);
  if (!p.open || !p.run) return null;
  return (
    <PlaylistBar
      name={p.run.list.name}
      cards={cardsOf(p, p.run)}
      at={at}
      goal={goalLine(p.run, at)}
      thin={thin}
      sizeLabel={thin ? "Show the playlist" : "Minimize the playlist"}
      up
      onSize={() => {
        setThin(!thin);
        savePrefs({ ...loadPrefs(), playlistZenMin: !thin });
      }}
    />
  );
}

/* ---- starting one -------------------------------------------------------- */

/** The Playlist button beside Drill. */
export function PlaylistMenu({
  playlist: p,
  runs,
  onAsk,
}: {
  playlist: PlaylistHandle;
  /** Runs on the page that are not a playlist's. */
  runs: number;
  onAsk(what: PlaylistAsk): void;
}): React.ReactElement {
  const kept = p.run && !finished(p.run) ? p.run : null;
  const pick = (list: Playlist) => {
    if (kept?.list.id === list.id) {
      if (p.open) return;
      if (runs > 0) onAsk({ kind: "start", list, runs, resume: true });
      else p.resume();
    } else if (runs > 0 || (kept && hasRuns(kept))) onAsk({ kind: "start", list, runs, resume: false });
    else p.start(list);
  };
  const item = (list: Playlist) => (
    <button type="button" key={list.id} data-testid={`playlist-pick-${list.id.split("/").at(-1)}`} onClick={() => pick(list)}>
      {list.name}
      <span className="menunote">
        {kept?.list.id === list.id ? `Drill ${placeOf(kept)}${p.open ? "" : " · Continue"}` : plural(list.drills.length, "drill")}
      </span>
    </button>
  );
  return (
    <MoreMenu face="Playlist" testId="playlist-menu" up>
      {/* One that is not in the lists below, so you can still go on with it. */}
      {kept && !BUILT_IN.some((list) => list.id === kept.list.id) && item(kept.list)}
      <MenuHeading>{CW_ACADEMY}</MenuHeading>
      {BUILT_IN.map(item)}
    </MoreMenu>
  );
}

/* ---- asking first -------------------------------------------------------- */

export type PlaylistAsk =
  | { kind: "leave" }
  | { kind: "over" }
  | { kind: "clear" }
  | { kind: "start"; list: Playlist; runs: number; resume: boolean };

export function PlaylistDialog({
  playlist: p,
  ask,
  onClose,
  onClear,
}: {
  playlist: PlaylistHandle;
  ask: PlaylistAsk;
  onClose(): void;
  onClear(): void;
}): React.ReactElement | null {
  const cancel = useRef<HTMLButtonElement>(null);
  const yes = useRef<HTMLButtonElement>(null);
  const run = p.run;
  const all = run ? plural(run.list.drills.length, "drill") : "";
  const deletes = `This deletes your runs of all ${all}`;
  const name = <b>{run?.list.name}</b>;
  const say = ((): { title: string; body: React.ReactNode; yes: string; no?: string; danger?: boolean; act(): void } | null => {
    if (ask.kind === "start") {
      const { list, runs, resume } = ask;
      const loses = run && !finished(run) && !resume && hasRuns(run);
      return {
        title: `${resume ? "Continue" : "Start"} ${list.name}?`,
        body: (
          <>
            {loses && (
              <>
                You are on drill {placeOf(run)} in {name}. Starting another playlist ends it, and you lose your place.
              </>
            )}
            {runs > 0 && <> This clears the {plural(runs, "run")} on the page.</>}
          </>
        ),
        yes: resume ? "Continue" : "Start",
        act: () => (resume ? p.resume() : p.start(list)),
      };
    }
    if (!run) return null;
    if (ask.kind === "leave") {
      return {
        title: "Leave the playlist?",
        body: (
          <>
            You are on drill {placeOf(run)}. Your runs are kept. To go on later, pick {name} in the Playlist menu.
          </>
        ),
        yes: "Leave",
        no: "Stay",
        act: p.leave,
      };
    }
    if (ask.kind === "over") {
      return { title: "Start over?", body: `${deletes} and goes back to drill 1.`, yes: "Start over", danger: true, act: p.startOver };
    }
    return {
      title: "Clear the playlist?",
      body: (
        <>
          {deletes} and closes {name}.
        </>
      ),
      yes: "Clear",
      danger: true,
      act: onClear,
    };
  })();
  if (!say) return null;
  return (
    <Dialog title={say.title} testId="playlist-ask" focus={say.danger ? cancel : yes} onClose={onClose} data-kind={ask.kind}>
      <p>{say.body}</p>
      <DialogButtons cancel={onClose} cancelLabel={say.no} cancelRef={cancel} cancelTestId="playlist-ask-no">
        <button
          type="button"
          ref={yes}
          className={say.danger ? "danger" : "primary"}
          data-testid="playlist-ask-yes"
          onClick={() => {
            onClose();
            say.act();
          }}
        >
          {say.yes}
        </button>
      </DialogButtons>
    </Dialog>
  );
}
