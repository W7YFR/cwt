/* The playlists that come with the app, and the text of a playlist's drill. */

import { DRILLS, fillDrill } from "@/drills";
import { loadUser } from "@/io/storage";
import type { Playlist, PlaylistDrill } from "./playlist";

const lines = (section: string, n: number): PlaylistDrill[] =>
  Array.from({ length: n }, (_, i) => ({ id: `daily-sending/${section}/${i + 1}` }));

const WARM_UP = lines("warm-up", 4);

/** The group they are under in the Playlist menu. */
export const CW_ACADEMY = "CW Academy";

/* The three sending routines of the CW Academy homework. They use your speed.
   Accurate counts word spaces as well as characters. */
export const BUILT_IN: readonly Playlist[] = [
  { id: "cwa/warm-up", name: "Daily Warm Up", goal: { accurate: 100 }, skip: true, drills: WARM_UP },
  {
    id: "cwa/warm-up-drill",
    name: "Warm Up and Drill",
    goal: { accurate: 100 },
    skip: true,
    drills: [...WARM_UP, ...lines("drill", 3)],
  },
  {
    id: "cwa/warm-up-exercise",
    name: "Warm Up and Exercise",
    goal: { accurate: 100 },
    skip: true,
    drills: [...WARM_UP, ...lines("exercise", 4)],
  },
];

/** What a drill sends, filled in with the user's details. Empty for an id the
 *  app does not know. */
export function drillText(drill: PlaylistDrill): string {
  const text = drill.id === undefined ? drill.text : DRILLS.find((d) => d.id === drill.id)?.text;
  return text === undefined ? "" : fillDrill({ id: "", path: ["", ""], text }, loadUser()).text;
}
