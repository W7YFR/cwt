/* How the app says a playlist's numbers: on the strip, in its dialogs and on
 * the sheet a playlist link opens. */

import type { Goal, PlaylistRun } from "@/playlist/playlist";

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** As "100% accurate", or null for no goal. */
export function goalWords(goal: Goal | null): string | null {
  const parts = [
    goal?.accurate !== undefined && `${goal.accurate}% accurate`,
    goal?.consistent !== undefined && `${goal.consistent}% consistent`,
  ].filter(Boolean);
  return parts.length ? parts.join(" and ") : null;
}

/** The drill you are on, as "3 of 4". */
export const placeOf = (run: PlaylistRun) => `${run.at + 1} of ${run.list.drills.length}`;
