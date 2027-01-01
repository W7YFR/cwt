/* A run's buttons, at the start of the toolbar of a page that records you:
 * the sound level, then Start or Continue, the way to start afresh, Pause,
 * the page's own button, and Stop.
 *
 * The order is the same on every page. Stop is always there, and is off
 * while there is nothing to stop, so the buttons never move when a run
 * starts. The sound level stays while a run is paused, so Continue takes
 * Pause's place. */

import { LevelMeter, RecordButton } from "../Record";
import type { RecorderHandle } from "../useRecorder";

export type RunPhase = "idle" | "running" | "paused";

export function RunControls({
  rec,
  phase,
  starting = false,
  startDisabled = false,
  onStart,
  onContinue,
  newLabel,
  newDisabled = false,
  onNew,
  pauseDisabled = false,
  onPause,
  extra,
  stopDisabled,
  onStop,
  ids,
}: {
  rec: RecorderHandle;
  phase: RunPhase;
  /** A start under way: "Starting…". */
  starting?: boolean;
  /** The page's own reasons Start is off, as no word list. */
  startDisabled?: boolean;
  onStart(): void;
  onContinue(): void;
  /** Start afresh from a pause: "New QSO", "New Run". */
  newLabel: string;
  newDisabled?: boolean;
  onNew(): void;
  pauseDisabled?: boolean;
  onPause(): void;
  /** The page's own button, after Pause, as Echo's Skip. */
  extra?: React.ReactNode;
  /** Off when there is nothing to stop. Defaults to off unless running. */
  stopDisabled?: boolean | undefined;
  onStop(): void;
  ids: { start: string; continue: string; new: string; pause: string; stop: string };
}): React.ReactElement {
  const running = phase === "running";
  const paused = phase === "paused";
  return (
    <>
      {(running || (paused && !rec.needAccess)) && <LevelMeter level={running ? rec.level : 0} />}
      {running ? (
        <button type="button" data-testid={ids.pause} disabled={pauseDisabled} onClick={onPause}>
          Pause
        </button>
      ) : (
        <>
          <RecordButton
            rec={rec}
            testId={paused ? ids.continue : ids.start}
            disabled={starting || (startDisabled && !paused)}
            onGo={paused ? onContinue : onStart}
          >
            {starting ? "Starting…" : paused ? "Continue" : "Start"}
          </RecordButton>
          {paused && !starting && !rec.needAccess && (
            <button
              type="button"
              data-testid={ids.new}
              disabled={rec.probing || rec.blocked || rec.busy || newDisabled}
              onClick={onNew}
            >
              {newLabel}
            </button>
          )}
        </>
      )}
      {extra}
      <button type="button" data-testid={ids.stop} disabled={stopDisabled ?? !running} onClick={onStop}>
        Stop
      </button>
    </>
  );
}
