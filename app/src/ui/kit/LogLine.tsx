/* A line of a page's log: who sent it, what was sent or copied, and the
 * line's end: its speed and its buttons. Copy, QSO and Live draw their
 * lines with these.
 *
 * The end keeps a slot for each thing a line on the page can have, empty on
 * a line without it. So every line's text ends in the same place and every
 * button sits under the one above it. */

import { TipButton, TipText } from "../Controls";
import { fmtSpeed } from "../format";
import { IconEdit, IconPlay, IconStop } from "../Icons";

export function LogLine({
  side,
  who,
  className,
  testId,
  end,
  children,
  ...data
}: {
  /** Who sent it: you, or the station. */
  side: "you" | "them";
  /** The sender's name, as a `.who`. */
  who: React.ReactNode;
  /** More state, as `now` for the line playing or `live` while it comes in. */
  className?: string | undefined;
  testId?: string | undefined;
  /** The line's end, a `LineEnd`. */
  end?: React.ReactNode;
  /** The text: what was sent, your copy, or both. */
  children: React.ReactNode;
} & { [data: `data-${string}`]: string | number | boolean | undefined }): React.ReactElement {
  return (
    <li className={className ? `${side} ${className}` : side} data-testid={testId} {...data}>
      {who}
      {children}
      {end}
    </li>
  );
}

/** What a page's lines can have at their end. A slot that is on holds its
 *  room on every line. */
export interface LineSlots {
  speed?: boolean;
  edit?: boolean;
  play?: boolean;
  more?: boolean;
}

export function LineEnd({
  slots,
  speed,
  edit,
  play,
  more,
  reserve = false,
}: {
  slots: LineSlots;
  speed?: React.ReactNode;
  edit?: React.ReactNode;
  play?: React.ReactNode;
  more?: React.ReactNode;
  /** The room a line will take once it is sent, kept empty while you send,
   *  so its text wraps where it will stay. */
  reserve?: boolean;
}): React.ReactElement {
  const space = <span className="lspace" aria-hidden="true" />;
  return (
    <span className={reserve ? "lend reserve" : "lend"} aria-hidden={reserve || undefined}>
      {slots.speed && (speed || <span className="lwpm" aria-hidden="true" />)}
      {slots.edit && (edit || space)}
      {slots.play && (play || space)}
      {slots.more && (more || space)}
    </span>
  );
}

/** A line's speed, as "25 wpm" or "25/18 wpm", with marks such as the key
 *  it was sent on before it. */
export function LineSpeed({
  wpm,
  marks,
  tip,
  testId,
}: {
  /** Absent: the marks alone, as the robot while a reply is written. */
  wpm?: { charWpm: number; farnsworthWpm: number } | undefined;
  marks?: React.ReactNode;
  /** Where the speed comes from, as "Measured from the recording". */
  tip?: string | undefined;
  testId?: string | undefined;
}): React.ReactElement {
  const text = (
    <>
      {marks}
      {wpm && fmtSpeed({ charWpm: Math.round(wpm.charWpm), farnsworthWpm: Math.round(wpm.farnsworthWpm) })}
    </>
  );
  return tip ? (
    <TipText tip={tip} className="lwpm" testId={testId}>
      {text}
    </TipText>
  ) : (
    <span className="lwpm" data-testid={testId}>
      {text}
    </span>
  );
}

/** A small icon button at a line's end. Off with a reason: the button stays
 *  where it is, and its tip says why. */
export function LineButton({
  tip,
  label,
  why,
  testId,
  onClick,
  children,
}: {
  tip: string;
  label: string;
  /** Why it is off. Null or absent: on. */
  why?: string | null | undefined;
  testId?: string | undefined;
  onClick(): void;
  children: React.ReactNode;
}): React.ReactElement {
  const off = why !== undefined && why !== null;
  return (
    <TipButton
      tip={why ?? tip}
      label={label}
      className="iconbtn qsoplay"
      testId={testId}
      aria-disabled={off || undefined}
      onClick={() => {
        if (!off) onClick();
      }}
    >
      {children}
    </TipButton>
  );
}

/** Play a line, or stop it while it plays. `n` counts from 1. */
export function PlayLineButton({
  n,
  playing,
  why,
  testId,
  onPlay,
  onStop,
}: {
  n: number;
  playing: boolean;
  why?: string | null | undefined;
  testId?: string | undefined;
  onPlay(): void;
  onStop(): void;
}): React.ReactElement {
  return (
    <LineButton
      tip={playing ? "Stop" : "Play this line"}
      label={playing ? "Stop" : `Play line ${n}`}
      why={why}
      testId={testId}
      onClick={playing ? onStop : onPlay}
    >
      {playing ? <IconStop /> : <IconPlay />}
    </LineButton>
  );
}

/** Edit: unlock your copy of a line. */
export function EditLineButton({ testId, onEdit }: { testId?: string | undefined; onEdit(): void }): React.ReactElement {
  return (
    <LineButton tip="Edit my copy" label="Edit my copy" testId={testId} onClick={onEdit}>
      <IconEdit />
    </LineButton>
  );
}
