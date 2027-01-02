/* A Send page with no playlist on it, for a test about the rest of the page. */

import type { PlaylistHandle } from "@/ui/usePlaylist";

const nothing = (): void => {};

export const NO_PLAYLIST: PlaylistHandle = {
  run: null,
  open: false,
  done: false,
  drill: "",
  sends: null,
  then: null,
  textOf: () => "",
  left: null,
  againLeft: null,
  atGoal: "wait",
  setAtGoal: nothing,
  onward: false,
  wantsRecord: false,
  recordStarting: nothing,
  recordStarted: nothing,
  opening: false,
  start: nothing,
  resume: nothing,
  restore: () => Promise.resolve(false),
  leave: nothing,
  clear: nothing,
  startOver: nothing,
  go: nothing,
  next: nothing,
  again: nothing,
  sendSkipped: nothing,
  clearDrill: nothing,
  landed: nothing,
  stopCount: nothing,
  speedSet: nothing,
  takesSavedSpeed: true,
};
