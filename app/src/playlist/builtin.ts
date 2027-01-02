/* The playlists that come with the app, and the text of a playlist's drill. */

import { DRILLS, fillDrill } from "@/drills";
import { loadUser } from "@/io/storage";
import type { Playlist, PlaylistDrill } from "./playlist";

const lines = (section: string, n: number): PlaylistDrill[] =>
  Array.from({ length: n }, (_, i) => ({ id: `daily-sending/${section}/${i + 1}` }));

const WARM_UP = lines("warm-up", 4);
const DRILL = lines("drill", 3);
const EXERCISE = lines("exercise", 4);

/** The group they are under in the Playlist menu. */
export const CW_ACADEMY = "CW Academy";

/* The sending routines of the CW Academy homework, each part alone and as the
   homework joins them. They use your speed. Accurate counts word spaces as
   well as characters. */
const routine = (id: string, name: string, drills: PlaylistDrill[]): Playlist => ({
  id: `cwa/${id}`,
  name,
  goal: { accurate: 100 },
  skip: true,
  drills,
});

export const BUILT_IN: readonly Playlist[] = [
  routine("warm-up", "Warm Up", WARM_UP),
  routine("drill", "Drill", DRILL),
  routine("exercise", "Exercise", EXERCISE),
  routine("warm-up-drill", "Warm Up and Drill", [...WARM_UP, ...DRILL]),
  routine("warm-up-exercise", "Warm Up and Exercise", [...WARM_UP, ...EXERCISE]),
];

/** What a drill sends, filled in with the user's details. Empty for an id the
 *  app does not know. */
export function drillText(drill: PlaylistDrill): string {
  const text = drill.id === undefined ? drill.text : DRILLS.find((d) => d.id === drill.id)?.text;
  return text === undefined ? "" : fillDrill({ id: "", path: ["", ""], text }, loadUser()).text;
}
