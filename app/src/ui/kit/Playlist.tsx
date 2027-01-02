/* A playlist on a page: its drills in order, the one you are on, and the way
 * on to the next.
 *
 * `PlaylistStrip` is the whole of it. `PlaylistBar` is one slim row, for while
 * you record, and as thin as a line in Zen mode. `PlaylistTable` is the end:
 * every drill with its runs and its best score. */

import { useEffect, useRef } from "react";
import { TipButton } from "../Controls";
import { IconChevron } from "../Icons";

export interface PlaylistCard {
  /** What it sends. */
  text: string;
  /** At its goal, or gone past before it. */
  state: "done" | "skipped" | "todo";
  /** Under the text: the best score and how many runs. */
  note: string;
  /** It can be opened. */
  open: boolean;
}

/** More marks than this do not fit a slim bar. It then says only the count. */
const MARKS_MOST = 12;

const STATE_SAID = { done: ", at the goal", skipped: ", skipped", todo: "" } as const;

function Mark({ card, n }: { card: PlaylistCard; n: number }): React.ReactElement {
  return (
    <span className="playmark" aria-hidden="true">
      {card.state === "done" ? "✓" : n}
    </span>
  );
}

const countOf = (at: number, cards: readonly PlaylistCard[]) => `Drill ${at + 1} of ${cards.length}`;

/** The name, and what goes beside it. */
function Head({ name, subtitle, aside, tools }: { name: string; subtitle?: string | undefined; aside: React.ReactNode; tools: React.ReactNode }): React.ReactElement {
  return (
    <div className="playhead">
      <span className="uplabel">Playlist</span>
      <h2>
        {name}
        {subtitle && <span className="playsub">{subtitle}</span>}
      </h2>
      {aside}
      <div className="playtools">{tools}</div>
    </div>
  );
}

export function PlaylistStrip({
  name,
  subtitle,
  cards,
  at,
  goal,
  setting,
  tools,
  times,
  say,
  locked,
  onOpen,
  children,
}: {
  name: string;
  /** A line beside the name, as "Day 2". */
  subtitle?: string | undefined;
  cards: readonly PlaylistCard[];
  /** The drill you are on. */
  at: number;
  /** As "Goal: 100% accurate". */
  goal: string;
  /** A quick setting beside the goal. */
  setting?: React.ReactNode;
  /** Its buttons, at the right of the name. */
  tools?: React.ReactNode;
  /** How many times the drill is sent in one run. Said when it is over 1. */
  times: number;
  /** What to do now, or how the last run went. */
  say: React.ReactNode;
  /** A recording is running: no drill can be opened. */
  locked: boolean;
  onOpen(i: number): void;
  /** The way on, at the right of `say`. */
  children: React.ReactNode;
}): React.ReactElement {
  const list = useRef<HTMLOListElement>(null);
  /* The drill you are on stays in view. By hand: scrollIntoView would scroll
     the page too. */
  useEffect(() => {
    const box = list.current;
    const card = box?.children[at] as HTMLElement | undefined;
    if (!box || !card) return;
    const from = card.offsetLeft - box.offsetLeft;
    if (from < box.scrollLeft) box.scrollLeft = from;
    else if (from + card.offsetWidth > box.scrollLeft + box.clientWidth) box.scrollLeft = from + card.offsetWidth - box.clientWidth;
  }, [at]);
  return (
    <section className="playlist" aria-label={`Playlist: ${name}`} data-testid="playlist" data-at={at} data-recording={locked}>
      <Head
        name={name}
        subtitle={subtitle}
        aside={
          <>
            <span className="playnote">{countOf(at, cards)}</span>
            <span className="playnote playgoal">{goal}</span>
            {setting}
          </>
        }
        tools={tools}
      />
      <ol className="playcards" ref={list}>
        {cards.map((c, i) => (
          <li key={i} data-state={c.state} data-now={i === at}>
            <TipButton
              tip={c.text}
              label={`Drill ${i + 1}${STATE_SAID[c.state]}: ${c.text}. ${c.note}`}
              testId={`playlist-drill-${i + 1}`}
              aria-current={i === at ? "step" : undefined}
              disabled={locked || !c.open}
              onClick={() => onOpen(i)}
            >
              <Mark card={c} n={i + 1} />
              <span className="playtext">{c.text}</span>
              <span className="playbest">{c.note}</span>
            </TipButton>
          </li>
        ))}
      </ol>
      <p className="playnow" data-testid="playlist-text">
        {cards[at]?.text}
        {times > 1 && <span className="playnote"> × {times}</span>}
      </p>
      <div className="playfoot" data-keepcount>
        <p className="playsay" role="status" data-testid="playlist-say">
          {say}
        </p>
        {children}
      </div>
    </section>
  );
}

/** One slim row, or a thin line of marks when `thin`. Its size button is the
 *  only thing on it that works. */
export function PlaylistBar({
  name,
  cards,
  at,
  goal,
  text = false,
  thin = false,
  sizeLabel,
  up,
  onSize,
}: {
  name: string;
  cards: readonly PlaylistCard[];
  at: number;
  goal: string;
  /** Show what the drill sends, where nothing else on the page does. */
  text?: boolean;
  thin?: boolean;
  /** What the size button does. */
  sizeLabel: string;
  /** The size button makes it smaller. */
  up: boolean;
  onSize(): void;
}): React.ReactElement {
  const marks = cards.length <= MARKS_MOST;
  if (thin) {
    return (
      <div className="playbar thin" data-testid="playlist-bar" data-thin="true">
        <TipButton tip={sizeLabel} label={`${sizeLabel}. ${countOf(at, cards)}`} testId="playlist-size" onClick={onSize}>
          {marks ? (
            cards.map((c, i) => <i key={i} data-state={c.state} data-now={i === at} />)
          ) : (
            <span className="playnote">{countOf(at, cards)}</span>
          )}
        </TipButton>
      </div>
    );
  }
  return (
    <section className="playbar" aria-label={`Playlist: ${name}`} data-testid="playlist-bar" data-thin="false">
      <b>{name}</b>
      {marks && (
        <ol aria-hidden="true">
          {cards.map((c, i) => (
            <li key={i} data-state={c.state} data-now={i === at}>
              <Mark card={c} n={i + 1} />
            </li>
          ))}
        </ol>
      )}
      <span className="playnote">{countOf(at, cards)}</span>
      {text && <span className="playtext">{cards[at]?.text}</span>}
      <span className="playnote playgoal">{goal}</span>
      <TipButton tip={sizeLabel} label={sizeLabel} className="iconbtn" testId="playlist-size" onClick={onSize}>
        <IconChevron up={up} />
      </TipButton>
    </section>
  );
}

export interface PlaylistRow {
  text: string;
  runs: number;
  /** The best score, colored by its grade, or a dash. */
  best: React.ReactNode;
  done: boolean;
}

export function PlaylistTable({
  name,
  subtitle,
  note,
  rows,
  tools,
  onOpen,
  children,
}: {
  name: string;
  subtitle?: string | undefined;
  /** As "3 of 4 drills at the goal". */
  note: string;
  rows: readonly PlaylistRow[];
  tools?: React.ReactNode;
  onOpen(i: number): void;
  /** What to do next. */
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <section className="playlist" aria-label={`Playlist: ${name}`} data-testid="playlist-end">
      <Head name={name} subtitle={subtitle} aside={<span className="playnote">{note}</span>} tools={tools} />
      <table className="playtable">
        <thead>
          <tr>
            <th scope="col">Drill</th>
            <th scope="col">Runs</th>
            <th scope="col">Best</th>
            <th scope="col">Goal</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td>
                <TipButton tip="Open this drill and its runs" className="link" testId={`playlist-row-${i + 1}`} onClick={() => onOpen(i)}>
                  {i + 1}. {r.text}
                </TipButton>
              </td>
              <td>{r.runs}</td>
              <td>{r.best}</td>
              <td className={r.done ? "ok" : undefined}>{r.done ? "Reached" : "Skipped"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="playfoot">
        <p className="playsay" role="status">
          You finished the playlist.
        </p>
        {children}
      </div>
    </section>
  );
}
