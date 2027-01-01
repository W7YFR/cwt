/* The headline figures.
 *
 * Two scores and a handful of facts, in that order and on two lines. The
 * scores lead: "consistent" is the one that matters for keying, and "accurate"
 * only appears when there is an intended message to be accurate against,
 * because grading a decode against itself is a meaningless 100%. What is under
 * them is what they were measured from — the speeds, the length, the tone, the
 * level — which you go looking for rather than read at a glance.
 */

import type { Review, ReviewSettings, Take } from "@/types";
import { ACCURATE_BANDS, CONSISTENT_BANDS, scoreBand } from "@/timing";
import { fmtSeconds } from "./format";
import { isBlankTake } from "@/io/take";
import { fitSpeed, TipButton } from "./Controls";
import { Stat } from "./kit/Stat";

export interface ScoresProps {
  review: Review;
  settings: ReviewSettings;
  take: Take;
  /** Throw this attempt away, when there are others to keep.
   *
   * Here rather than up with the record controls because this band IS the
   * attempt being read — the consistency, the accuracy, the speed it came out
   * at. Deciding to drop a run is something you do while looking at its
   * numbers, so the control belongs where the numbers are. */
  onDrop?: (() => void) | undefined;
  /** Throw every run away and keep the session. */
  onClearAll?: (() => void) | undefined;
  /** Set the target speeds to the ones this run was sent at. */
  onFit?: (() => void) | undefined;
  /** Which attempt these figures are, counted the way the chart counts. */
  runOf?: { at: number; of: number } | undefined;
}

export function Scores({
  review,
  settings,
  take,
  onDrop,
  onClearAll,
  onFit,
  runOf,
}: ScoresProps): React.ReactElement {
  const g = review.analysis;
  const c = review.comparison;
  const m = take.measured;

  const blank = isBlankTake(take);
  const runName = runOf && (runOf.of > 1 || !blank) && (
    /* Which attempt these figures are about.
       Everything in this band, and every table under it, is one run — and with
       a stack on the chart which one was only findable by noticing where the
       caption band had moved to. Named the way the chart names it, and in the
       color the chart lights it, so the row and its numbers are one thing.
       Absent only from a lone attempt with nothing recorded in it. */
    <div className="score runname" data-testid="run-name">
      <b>Run {runOf.at + 1}</b>
    </div>
  );

  const fit = onFit && (
    <TipButton
      tip="Set the target speeds to the ones this run was sent at"
      className="fitwpm"
      testId="fit-wpm"
      disabled={fitSpeed(m) === null}
      onClick={onFit}
    >
      Use these speeds
    </TipButton>
  );

  const drop = onDrop && runOf && (
    /* At the end of the head row: it is an action rather than a reading, and
       it throws a recording away. */
    <TipButton
      tip={`Throw run ${runOf.at + 1} away and keep the others`}
      label={`Drop run ${runOf.at + 1}`}
      className="iconbtn droprun"
      testId="drop-run"
      onClick={onDrop}
    >
      <TrashIcon mark="1" />
    </TipButton>
  );

  const clearAll = onClearAll && runOf && (
    <TipButton
      tip="Throw every run away and keep the message, the speeds and the settings"
      label="Clear all runs"
      className="iconbtn droprun"
      testId="clear-runs"
      onClick={onClearAll}
    >
      <TrashIcon mark="A" />
    </TipButton>
  );

  /* Two rows rather than one that wraps.
   *
   * The band holds two grades and five measurements, and on a narrow window
   * the whole lot reflowed into whatever fitted — so which line a figure was
   * on was a fact about the window rather than about the figure, and the one
   * button among them ended up alone on a line of its own. Split, the head is
   * always the same three things and the way out of the run, and everything
   * that supports them is under it. Each row still wraps within itself, which
   * is the only wrapping left that tells you nothing. */
  const target = (n: number) => `wpm · target ${Math.round(n)}`;
  const duration = (taken: React.ReactNode) =>
    review.ideal.duration > 0 && (
      /* How long the message takes at the speeds now set, against how long
         it took. Both figures move when the speed sliders do, because the
         target is rendered from them. So this says "your sending runs eleven
         seconds where the target runs nine", which is the same fact as the
         speed readings and far easier to feel. */
      <Stat
        label="Duration"
        value={taken}
        tone={blank ? "none" : undefined}
        note={
          <>
            target <output data-testid="target-duration">{fmtSeconds(review.ideal.duration)}</output>
          </>
        }
      />
    );
  if (blank) {
    return (
      <div className="scores" data-testid="scores" data-blank="true">
        <div className="scorehead">
          {runName}
          <Stat label="Consistent" value="—" tone="none" testId="score-consistent" />
          <Stat label="Accurate" value="—" tone="none" testId="score-accurate" />
        </div>

        <div className="scoredetail">
          <Stat label="Sent" value="—" tone="none" note={target(settings.charWpm)} />
          <Stat label="Overall" value="—" tone="none" note={target(settings.farnsworthWpm)} />
          {duration("—")}
        </div>
      </div>
    );
  }

  return (
    <div className="scores" data-testid="scores" data-blank="false">
      <div className="scorehead">
        {runName}
        <Stat
          label="Consistent"
          value={`${Math.round(g.withinTolFrac * 100)}%`}
          tone={scoreBand(g.withinTolFrac, CONSISTENT_BANDS)}
          testId="score-consistent"
        />
        {c && (
          <Stat
            label="Accurate"
            value={`${(c.accuracy * 100).toFixed(1)}%`}
            tone={scoreBand(c.accuracy, ACCURATE_BANDS)}
            testId="score-accurate"
          />
        )}

        {(fit || drop || clearAll) && (
          <div className="runactions">
            {fit}
            {drop}
            {clearAll}
          </div>
        )}
      </div>

      <div className="scoredetail">
        <Stat label="Sent" value={m.charWpm.toFixed(1)} note={target(settings.charWpm)} />
        <Stat label="Overall" value={m.farnsworthWpm.toFixed(1)} note={target(settings.farnsworthWpm)} />
        {duration(<span data-testid="take-duration">{fmtSeconds(take.durationSec)}</span>)}
        {/* The detected tone. Worth showing plainly: it is what the decoder
            locked onto and the frequency the target track is synthesized at,
            so a wrong reading here explains a bad decode. */}
        <Stat label="Tone" value={Math.round(take.toneHz)} note="Hz · target matches" />
        {take.peak > 0 && (
          <Stat
            label="Peak"
            value={(20 * Math.log10(take.peak)).toFixed(1)}
            note={`dBFS · ${(take.rate / 1000).toFixed(take.rate % 1000 ? 1 : 0)} kHz`}
          />
        )}
      </div>
    </div>
  );
}

/** A trash can with a small mark at its top right. The mark says how much it
 *  throws away: 1 for one run, A for all of them. None: a plain trash can. */
export function TrashIcon({ mark }: { mark?: string }): React.ReactElement {
  return (
    <>
      {/* Drawn rather than typed: no system font carries a trash can that can
          be relied on to look like one, and the emoji that do are a different
          color and weight from everything around them. Which run it will throw
          away moves to the name, where a screen reader finds it and a pointer
          finds it as a tooltip. */}
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
        <path
          d="M2.5 4.5h11M6.5 4.5V3a.8.8 0 0 1 .8-.8h1.4a.8.8 0 0 1 .8.8v1.5M4 4.5l.7 8.3a1 1 0 0 0 1 .9h4.6a1 1 0 0 0 1-.9L12 4.5M6.6 7v4M9.4 7v4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {mark && (
        <span className="trashmark" aria-hidden="true">
          {mark}
        </span>
      )}
    </>
  );
}
