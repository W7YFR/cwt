/* The Vail adapter, or a Morserino, over Web MIDI.
 *
 * One adapter for the whole app, held here, so every page reads the same
 * connection. Connecting asks for MIDI, then sends CC0 to each MIDI port in
 * turn. The adapter sends CC0 back, and the first port that does is the
 * adapter. From then on each key-down and key-up goes to the listeners with
 * the time it arrived on the performance clock.
 *
 * The adapter cannot report its own settings, so the app keeps them (see
 * `VailPrefs`) and sends them on every connect. The character speed follows
 * the app's own speed.
 *
 * A Morserino connects in the adapter's place, one or the other at a time. It
 * answers nothing and takes no settings, so it is found by its port's name
 * and nothing is sent to it (see morserino.ts).
 */

import { micLog } from "@/micdebug";
import { morserinoOn } from "@/devtools";
import { loadPrefs, loadSpeed, onSpeedSaved, savePrefs, type MorserinoPrefs, type VailPrefs } from "@/io/storage";
import {
  KEYBOARD_MODE,
  MIDI_MODE,
  buzzerMessage,
  keyerMessage,
  noteHz,
  pitchMessage,
  readMessage,
  speedMessage,
  swapMessage,
  type KeyerProgram,
  type MidiBytes,
  type SwapValue,
} from "./vail";
import { isMorserinoPort, readMorserino } from "./morserino";

/** What can be connected. */
export type AdapterDevice = "vail" | "morserino";

/** How long a port has to answer CC0, ms. The adapter answers in a few. */
const PROBE_MS = 400;
/** A key message stamped further than this from now is on another clock,
 *  ms. */
const STAMP_SLACK_MS = 1000;
/** The note about such a message is made once. */
let warnedStamp = false;
/** How long after the adapter is plugged in again it is connected, ms. */
const REPLUG_MS = 500;
/** The sidetone on this computer when no pitch is set, Hz. */
const COMPUTER_TONE_HZ = 600;
/** The sidetone's level on this computer, as a gain. */
const COMPUTER_TONE_GAIN = 0.2;

export type AdapterStatus =
  /** Not connected. */
  | "off"
  /** Waiting for the browser's MIDI permission. */
  | "asking"
  /** Asking each MIDI port whether it is an adapter. */
  | "looking"
  | "connected"
  /** No MIDI port answered as an adapter, or none is a Morserino. */
  | "none"
  /** MIDI permission was refused. */
  | "refused"
  /** The adapter was unplugged while connected. */
  | "lost"
  | "failed";

export interface AdapterState {
  /** The browser has Web MIDI. */
  readonly supported: boolean;
  readonly status: AdapterStatus;
  /** What is connected, or what the status is about. */
  readonly device: AdapterDevice;
  /** The port connected, by name. */
  readonly port: string | null;
  /** The adapter sent raw paddles: its keyer is set to passthrough, so it
   *  does not time the keying. For a Morserino, USB Keying is set to MIDI
   *  Paddles. */
  readonly passthrough: boolean;
  /** What went wrong, for `failed`. */
  readonly error: string | null;
  readonly settings: VailPrefs;
  readonly morserino: MorserinoPrefs;
}

type KeyListener = (down: boolean, atMs: number) => void;

function supported(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.requestMIDIAccess === "function";
}

let state: AdapterState = {
  supported: supported(),
  status: "off",
  device: "vail",
  port: null,
  passthrough: false,
  error: null,
  settings: loadPrefs().vail ?? {},
  morserino: loadPrefs().morserino ?? {},
};
const watchers = new Set<() => void>();
const keyListeners = new Set<KeyListener>();

let access: MIDIAccess | null = null;
let input: MIDIInput | null = null;
let output: MIDIOutput | null = null;
let down = false;
/** The key notes held now. */
const held = new Set<number>();
let dropSpeed: (() => void) | null = null;
/** Bumped by each connect and disconnect, so a connect overtaken by another
 *  stops. */
let attempt = 0;

function set(patch: Partial<AdapterState>): void {
  state = { ...state, ...patch };
  for (const w of watchers) w();
}

export function adapterState(): AdapterState {
  return state;
}

/** Call `changed` whenever the state changes, for `useSyncExternalStore`. */
export function onAdapter(changed: () => void): () => void {
  watchers.add(changed);
  return () => watchers.delete(changed);
}

/** Call `listener` for each key-down and key-up while connected, with the
 *  time on the performance clock. Returns an unsubscribe. */
export function onKey(listener: KeyListener): () => void {
  keyListeners.add(listener);
  return () => keyListeners.delete(listener);
}

/** The key is down now. */
export function keyIsDown(): boolean {
  return down;
}

/** The sidetone pitch, Hz: the adapter's, when the app sets it. */
export function sidetoneHz(): number {
  if (state.device === "morserino") return COMPUTER_TONE_HZ;
  const note = state.settings.pitch;
  return note === undefined ? COMPUTER_TONE_HZ : noteHz(note);
}

/** The character speed the Send and QSO pages start at when none is saved. */
const DEFAULT_WPM = 25;

/** Your character speed: the one saved, or the pages' default. */
export function appWpm(): number {
  return loadSpeed()?.charWpm ?? DEFAULT_WPM;
}

function saveSettings(patch: { [K in keyof VailPrefs]?: VailPrefs[K] | undefined }): VailPrefs {
  const merged: Record<string, unknown> = { ...(loadPrefs().vail ?? {}), ...patch };
  for (const key of Object.keys(merged)) {
    if (merged[key] === undefined) delete merged[key];
  }
  const next = merged as VailPrefs;
  savePrefs({ ...loadPrefs(), vail: next });
  return next;
}

/** Change what the app keeps for the Morserino. */
export function setMorserinoPrefs(patch: MorserinoPrefs): void {
  const morserino = { ...(loadPrefs().morserino ?? {}), ...patch };
  savePrefs({ ...loadPrefs(), morserino });
  set({ morserino });
  if (patch.computerTone === false && state.device === "morserino") toneOff();
}

/** Send to the adapter. With a Morserino there is no output, so nothing
 *  goes. */
function send(bytes: MidiBytes): void {
  if (!output) return;
  try {
    output.send([...bytes]);
  } catch (e) {
    micLog("vail: send failed", e instanceof Error ? e.message : String(e));
  }
}

/** Every setting the app keeps, sent to the adapter. */
function sendSettings(): void {
  const s = state.settings;
  send(speedMessage(appWpm()));
  if (s.keyer !== undefined) send(keyerMessage(s.keyer as KeyerProgram));
  if (s.swap !== undefined) send(swapMessage(s.swap as SwapValue));
  if (s.pitch !== undefined) send(pitchMessage(s.pitch));
  send(buzzerMessage(s.buzzer !== false));
}

/** Set the adapter's keyer to `wpm` for now, as the Echo page does while
 *  Speed up moves the speed. Nothing is kept: on the next connect, or when
 *  your speed is saved, the adapter takes your speed again. */
export function sendAdapterSpeed(wpm: number): void {
  if (state.status === "connected") send(speedMessage(wpm));
}

/** Change a setting. It goes to the adapter at once when connected, and on
 *  every connect after. Undefined leaves it as the adapter has it from then
 *  on. */
export function setAdapterSettings(patch: { [K in keyof VailPrefs]?: VailPrefs[K] | undefined }): void {
  const settings = saveSettings(patch);
  set({ settings });
  if (state.status !== "connected" || state.device !== "vail") return;
  if (patch.keyer !== undefined) {
    send(keyerMessage(patch.keyer as KeyerProgram));
    set({ passthrough: false });
  }
  if (patch.swap !== undefined) send(swapMessage(patch.swap as SwapValue));
  if (patch.pitch !== undefined) send(pitchMessage(patch.pitch));
  if (patch.buzzer !== undefined) send(buzzerMessage(patch.buzzer));
  if (patch.computerTone === false) toneOff();
  if (patch.pitch !== undefined) retune();
}

function onMessage(ev: MIDIMessageEvent): void {
  if (!ev.data) return;
  const morserino = state.device === "morserino";
  const msg = morserino ? readMorserino(ev.data) : readMessage(ev.data);
  if (msg.kind === "paddle") {
    if (!state.passthrough) set({ passthrough: true });
    return;
  }
  if (msg.kind === "key") {
    // The time the message arrived, on the performance clock. A browser that
    // gives none, or a time on some other clock, gets now.
    const now = performance.now();
    const stamped = ev.timeStamp > 0 && Math.abs(ev.timeStamp - now) < STAMP_SLACK_MS;
    if (!stamped && !warnedStamp) {
      warnedStamp = true;
      micLog("vail: key message times are not on the page clock; using now", { timeStamp: ev.timeStamp, now });
    }
    const at = stamped ? ev.timeStamp : now;
    // Two notes down at once: a keyer never does that, so these are the
    // paddles as they are held. The adapter is in passthrough. A Morserino
    // sends its two key notes as one.
    if (!morserino && msg.down && held.size > 0 && !held.has(msg.note) && !state.passthrough) {
      micLog("vail: two notes down at once: the adapter is in passthrough");
      set({ passthrough: true });
    }
    if (msg.down) held.add(msg.note);
    else held.delete(msg.note);
    // The key is down while any of its notes is.
    const keyed = held.size > 0;
    if (keyed === down) return;
    down = keyed;
    tone(down);
    for (const l of keyListeners) l(down, at);
  }
}

/** Whether the port pair answers CC0 as an adapter does. */
function probe(inp: MIDIInput, out: MIDIOutput): Promise<boolean> {
  return new Promise((resolve) => {
    const done = (yes: boolean) => {
      clearTimeout(timer);
      inp.removeEventListener("midimessage", heard as EventListener);
      resolve(yes);
    };
    const heard = (ev: MIDIMessageEvent) => {
      if (ev.data && readMessage(ev.data).kind === "mode") done(true);
    };
    const timer = setTimeout(() => done(false), PROBE_MS);
    inp.addEventListener("midimessage", heard as EventListener);
    // Opening is implicit on a listener, but an explicit open lets a port
    // that will not open fail here rather than silently.
    void inp.open?.().catch(() => done(false));
    try {
      out.send([...MIDI_MODE]);
    } catch {
      done(false);
    }
  });
}

/** The ports to try, in order: the last one connected, then names that look
 *  like an adapter's board, then the rest. */
function candidates(midi: MIDIAccess): Array<{ inp: MIDIInput; out: MIDIOutput }> {
  const outs = [...midi.outputs.values()];
  const pairs: Array<{ inp: MIDIInput; out: MIDIOutput }> = [];
  for (const inp of midi.inputs.values()) {
    const out = outs.find((o) => o.name === inp.name) ?? (outs.length === 1 ? outs[0] : undefined);
    if (out) pairs.push({ inp, out });
  }
  const last = loadPrefs().vail?.port;
  const rank = (name: string | null) =>
    name === last ? 0 : /vail|xiao|qt ?py|trinkey|seeed|summit|micro/i.test(name ?? "") ? 1 : 2;
  return pairs.sort((a, b) => rank(a.inp.name) - rank(b.inp.name));
}

function release(): void {
  input?.removeEventListener("midimessage", onMessage as EventListener);
  input = null;
  output = null;
  dropSpeed?.();
  dropSpeed = null;
  held.clear();
  if (down) {
    down = false;
    tone(false);
    for (const l of keyListeners) l(false, performance.now());
  }
}

/* Whether the last connect found the adapter, kept across loads. A reload
   draws the adapter while it connects only when the last connect found it.
   Otherwise the page shows the microphone until the adapter answers. */
const FOUND_KEY = "cwt:vail-found";

function lastFound(): boolean {
  try {
    return localStorage.getItem(FOUND_KEY) !== "0";
  } catch {
    return true;
  }
}

function keepFound(found: boolean): void {
  try {
    localStorage.setItem(FOUND_KEY, found ? "1" : "0");
  } catch {
    /* no storage: a reload draws the adapter while it connects */
  }
}

/** Listen to the Morserino's port, if there is one. Whether there was. */
async function joinMorserino(midi: MIDIAccess, mine: number): Promise<boolean> {
  const inp = [...midi.inputs.values()].find((i) => i.state !== "disconnected" && isMorserinoPort(i.name));
  micLog("morserino: port", inp?.name ?? "none");
  if (!inp) return false;
  // A port another program holds fails here, with the browser's reason.
  await inp.open?.();
  if (mine !== attempt) return true;
  input = inp;
  input.addEventListener("midimessage", onMessage as EventListener);
  if (loadPrefs().vail?.connected) set({ settings: saveSettings({ connected: false }) });
  setMorserinoPrefs({ connected: true, setUp: true });
  keepFound(true);
  set({ status: "connected", port: inp.name ?? "Morserino" });
  return true;
}

/** Connect to the adapter: ask for MIDI, find the adapter, put it in MIDI
 *  mode and send it the settings. `quiet` does not ask: for a reload, where
 *  a prompt nobody asked for would be out of place. */
export async function connectAdapter(quiet = false, device: AdapterDevice = "vail"): Promise<void> {
  if (!supported()) return;
  const mine = ++attempt;
  release();
  // Quiet and not found last time: "off" until it answers, so the page shows the microphone.
  const shown = !quiet || lastFound();
  set({ device, supported: true, status: quiet ? (shown ? "looking" : "off") : "asking", error: null, passthrough: false });
  try {
    // With MIDI already open on this page, as after an unplug, there is
    // nothing to ask.
    if (quiet && !access) {
      const perm = await navigator.permissions?.query({ name: "midi" as PermissionName }).catch(() => null);
      if (perm?.state !== "granted") {
        if (mine === attempt) {
          keepFound(false);
          set({ status: "off" });
        }
        return;
      }
    }
    if (!quiet || !access) access = await navigator.requestMIDIAccess({ sysex: false });
    if (mine !== attempt) return;
    access.onstatechange = onPortChange;
    if (shown) set({ status: "looking" });
    if (device === "morserino") {
      if (await joinMorserino(access, mine)) return;
      if (mine !== attempt) return;
      keepFound(false);
      set({ status: "none" });
      return;
    }
    // Connecting again on its own, only the port it connected to before is
    // asked: a CC0 to any other MIDI device was never asked for.
    const last = loadPrefs().vail?.port;
    const pairs = candidates(access).filter((p) => !quiet || p.inp.name === last);
    micLog("vail: ports", pairs.map((p) => p.inp.name));
    for (const pair of pairs) {
      if (await probe(pair.inp, pair.out)) {
        if (mine !== attempt) return;
        input = pair.inp;
        output = pair.out;
        input.addEventListener("midimessage", onMessage as EventListener);
        const settings = saveSettings(pair.inp.name ? { connected: true, port: pair.inp.name } : { connected: true });
        if (loadPrefs().morserino?.connected) setMorserinoPrefs({ connected: false });
        keepFound(true);
        set({ status: "connected", port: pair.inp.name ?? "Vail adapter", settings });
        micLog("vail: connected", pair.inp.name);
        sendSettings();
        dropSpeed = onSpeedSaved((wpm) => send(speedMessage(wpm)));
        return;
      }
      if (mine !== attempt) return;
    }
    keepFound(false);
    set({ status: "none" });
  } catch (e) {
    if (mine !== attempt) return;
    const refused = e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "SecurityError");
    micLog("vail: connect failed", e instanceof Error ? `${e.name}: ${e.message}` : String(e));
    set({ status: refused ? "refused" : "failed", error: e instanceof Error ? e.message : String(e) });
  }
}

/** Let the adapter go, with a Vail adapter back in keyboard mode. */
export function disconnectAdapter(): void {
  attempt++;
  send(KEYBOARD_MODE);
  release();
  // MIDI is let go too: connecting again on its own asks the browser first.
  if (access) access.onstatechange = null;
  access = null;
  if (state.device === "morserino") setMorserinoPrefs({ connected: false });
  else set({ settings: saveSettings({ connected: false }) });
  set({ status: "off", port: null, passthrough: false });
  toneOff();
}

/** The adapter unplugged, or plugged in again. */
function onPortChange(ev: MIDIConnectionEvent): void {
  const port = ev.port;
  if (!port || port.type !== "input") return;
  if (state.status === "connected" && port === input && port.state === "disconnected") {
    micLog("vail: unplugged", port.name);
    release();
    set({ status: "lost" });
  } else if (state.device === "morserino") {
    // Its port comes and goes with CW Keyer mode, so a Connect that found
    // none finishes when it appears.
    const waiting = () => state.device === "morserino" && (state.status === "lost" || state.status === "none");
    if (!waiting() || port.state !== "connected" || !isMorserinoPort(port.name)) return;
    micLog("morserino: port is there", port.name);
    setTimeout(() => {
      if (waiting()) void connectAdapter(true, "morserino");
    }, REPLUG_MS);
  } else if (state.status === "lost" && port.state === "connected" && port.name === loadPrefs().vail?.port) {
    micLog("vail: plugged in again", port.name);
    // A moment for the adapter's other port, which may come up a beat later.
    setTimeout(() => {
      if (state.status === "lost") void connectAdapter(true);
    }, REPLUG_MS);
  }
}

/* ---- the sidetone on this computer --------------------------------------- */

let toneCtx: AudioContext | null = null;
let toneOsc: OscillatorNode | null = null;
let toneGain: GainNode | null = null;

function tone(on: boolean): void {
  if (!(state.device === "morserino" ? state.morserino : state.settings).computerTone) return;
  if (!toneCtx) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    toneCtx = new Ctor({ latencyHint: "interactive" });
    toneOsc = toneCtx.createOscillator();
    toneOsc.frequency.value = sidetoneHz();
    toneGain = toneCtx.createGain();
    toneGain.gain.value = 0;
    toneOsc.connect(toneGain).connect(toneCtx.destination);
    toneOsc.start();
  }
  if (toneCtx.state === "suspended") void toneCtx.resume();
  // A 3 ms time constant: no click, and no delay worth hearing.
  toneGain!.gain.setTargetAtTime(on ? COMPUTER_TONE_GAIN : 0, toneCtx.currentTime, 0.003);
}

function retune(): void {
  if (toneOsc && toneCtx) toneOsc.frequency.setValueAtTime(sidetoneHz(), toneCtx.currentTime);
}

function toneOff(): void {
  toneOsc?.stop();
  void toneCtx?.close();
  toneCtx = null;
  toneOsc = null;
  toneGain = null;
}

/* ---- the page closing ---------------------------------------------------- */

if (typeof window !== "undefined") {
  /* Keyboard mode as the page goes, so VBand and the like work without a
     replug. Not saved as a disconnect: a reload connects again. The browser
     may close before the message goes out, and then a replug does it. */
  window.addEventListener("pagehide", () => {
    if (state.status === "connected") send(KEYBOARD_MODE);
  });
  // Back from the browser's page cache: MIDI mode again.
  window.addEventListener("pageshow", (ev) => {
    if (ev.persisted && state.status === "connected") send(MIDI_MODE);
  });
}

/** Connect again after a reload, when the adapter was connected as the page
 *  closed and MIDI is already allowed. */
export function restoreAdapter(): void {
  if (state.status !== "off") return;
  if (morserinoOn() && loadPrefs().morserino?.connected) void connectAdapter(true, "morserino");
  else if (loadPrefs().vail?.connected) void connectAdapter(true);
}
