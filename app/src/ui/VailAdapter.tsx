/* The Vail adapter's settings, in the Input panel under the microphone's.
 * Connect and Disconnect, then the adapter's own settings while it is
 * connected. See capture/adapter.ts. */

import { useEffect, useRef, useState } from "react";
import { appWpm, connectAdapter, disconnectAdapter, setAdapterSettings, type AdapterState } from "@/capture/adapter";
import { KEYERS, PITCH_NOTES, SWAPS, keyedWpm, noteHz } from "@/capture/vail";
import { onSpeedSaved } from "@/io/storage";
import { ActionGroup, Check, SelectGroup } from "./Controls";
import { Modal } from "./Modal";
import { IconAdapter, IconComputer } from "./Icons";
import { useAdapter } from "./useAdapter";
import { useSettings } from "./SettingsDrawer";

const ABOUT =
  "Connect a Vail adapter to record your keying from the adapter. " +
  "While the adapter is connected, the Send and QSO pages record from it.";
export const NO_MIDI = "This browser can't connect to MIDI devices. Use Chrome or Edge.";
const MORSERINO_FIRST = "Disconnect the Morserino before you connect a Vail adapter.";
const DISCONNECT_HELP = "Disconnecting puts the adapter back in keyboard mode.";
/** The choice that sends nothing, so the adapter keeps its own setting. */
const AS_IS = { value: "", label: "As the adapter has it" };
const KEYER_HELP =
  "The keyer on the adapter. With a paddle keyer, the adapter times your dits and dahs and the gaps inside a character. " +
  "Those always grade as perfect. You still time the gaps between characters and words. " +
  "With *Bug*, the adapter times the dits and you time the rest. " +
  "With *Straight key*, every mark and gap is your own timing.";
const SWAP_HELP = "Swaps the dit and dah paddles.";
const PITCH_HELP =
  "The pitch of the adapter's buzzer. The adapter plays the notes of a musical scale, so only these pitches are possible.";
const BUZZER_HELP =
  "The adapter beeps as you key. Turn this off to hear only this computer. " +
  "Turning the beep off or on needs adapter firmware 5.2 or later. " +
  "On older firmware, hold the dit paddle for 5 seconds to turn the beep off. The beep comes back when you unplug the adapter.";
const COMPUTER_TONE_HELP =
  "This computer beeps as you key, at the sidetone pitch. This computer's beep comes a little later than the adapter's.";

/** Where the sidetone plays, as the first connect asks it. */
type ToneChoice = "adapter" | "computer" | "both";
const TONE_CHOICES: ReadonlyArray<{ value: ToneChoice; label: string; icon: React.ReactNode }> = [
  { value: "adapter", label: "On the adapter", icon: <IconAdapter /> },
  { value: "computer", label: "On the computer", icon: <IconComputer /> },
  {
    value: "both",
    label: "Both",
    icon: (
      <>
        <IconAdapter />
        <IconComputer />
      </>
    ),
  },
];

/** Ask where the sidetone plays. Over the Settings drawer. A click picks. */
function ToneDialog({ onChoose, onCancel }: { onChoose(choice: ToneChoice): void; onCancel(): void }): React.ReactElement {
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    box.current?.focus();
  }, []);
  return (
    <Modal onClose={onCancel} labelledBy="vail-tone-title">
      <div
        className="sheet overdrawer"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onCancel();
        }}
      >
        <div
          className="dialog"
          data-testid="vail-tone-dialog"
          tabIndex={-1}
          ref={box}
        >
          <h2 id="vail-tone-title">Where should your sidetone play?</h2>
          <div className="tonepick" data-testid="vail-tone-pick">
            {TONE_CHOICES.map((c) => (
              <button key={c.value} type="button" data-value={c.value} onClick={() => onChoose(c.value)}>
                <span className="toneicons">{c.icon}</span>
                {c.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}

/** Connected. The device's name is on the line under it, where a keyboard
 *  or a touch screen can read it too. */
export function ConnectedBadge({ testid }: { testid: string }): React.ReactElement {
  return (
    <span className="calchip ok" data-testid={testid}>
      <span className="dot" aria-hidden="true" />
      Connected
    </span>
  );
}

/** What the adapter is doing, when it is not connected. */
function statusText(s: AdapterState): string | null {
  switch (s.status) {
    case "asking":
      return "Allow MIDI devices in the browser's prompt.";
    case "looking":
      return "Looking for the adapter…";
    case "none":
      return "No Vail adapter answered. Check that the adapter is plugged in, then try again.";
    case "refused":
      return "MIDI access was refused. Allow it in the address bar, then try again.";
    case "lost":
      return "The adapter was unplugged. Plug it in again and it connects again.";
    case "failed":
      return `Could not connect to the adapter: ${s.error ?? "no reason given"}.`;
    default:
      return null;
  }
}

/** Your character speed, kept current as it changes. */
export function useSpeed(): number {
  const [wpm, setWpm] = useState(appWpm);
  useEffect(() => onSpeedSaved(setWpm), []);
  return wpm;
}

/** The speed the adapter keys at, and the app's speed when they differ. */
function speedText(wpm: number): string {
  const keyed = keyedWpm(wpm);
  if (Math.abs(keyed - wpm) < 0.05) return `The adapter keys at your character speed, ${wpm} WPM.`;
  return `The adapter keys at ${keyed.toFixed(1)} WPM. That is as close as the adapter gets to your speed of ${wpm} WPM. Your sending is graded at ${keyed.toFixed(1)} WPM.`;
}

/** The adapter's rows, for the inside of the Input panel. */
export function VailAdapterGroups(): React.ReactElement {
  const adapter = useAdapter();
  // A Morserino connected in its place: this is not connected, and can't be.
  const taken = adapter.device === "morserino" && adapter.status === "connected";
  const s: AdapterState = adapter.device === "morserino" ? { ...adapter, status: "off" } : adapter;
  const wpm = useSpeed();
  // A take records from the adapter: connecting or letting go now would
  // change the input under it.
  const { locked } = useSettings();
  const busy = adapter.status === "asking" || adapter.status === "looking";
  const status = statusText(s);
  const v = s.settings;
  // Closed without a choice: asked again on the next connect.
  const [toneLater, setToneLater] = useState(false);
  useEffect(() => {
    if (s.status !== "connected") setToneLater(false);
  }, [s.status]);
  const askTone = s.status === "connected" && !v.toneChosen && !toneLater;

  /* A line under the microphone's settings, then the adapter's. */
  const divider = <div className="paneldivider" role="separator" />;

  if (s.status !== "connected") {
    return (
      <>
        {divider}
        <div className="panelpart" inert={locked} data-locked={locked}>
          <ActionGroup label="Vail adapter" help={taken ? MORSERINO_FIRST : s.supported ? ABOUT : `${ABOUT} ${NO_MIDI}`}>
            <button
              type="button"
              data-testid="vail-connect"
              disabled={!s.supported || busy || taken}
              onClick={() => void connectAdapter()}
            >
              Connect
            </button>
          </ActionGroup>
          {status && (
            <div className="group">
              <p className="note" data-testid="vail-status" data-status={s.status} aria-live="polite">
                {status}
              </p>
            </div>
          )}
        </div>
      </>
    );
  }

  return (
    <>
      {divider}
      {/* Barred while a take records: the adapter is its input. */}
      <div className="panelpart" data-testid="vail-connected" inert={locked} data-locked={locked}>
        <ActionGroup label="Vail adapter" help={DISCONNECT_HELP}>
          <ConnectedBadge testid="vail-badge" />
          <button type="button" data-testid="vail-disconnect" onClick={disconnectAdapter}>
            Disconnect
          </button>
        </ActionGroup>
        {s.port && (
          <div className="group">
            <p className="note" data-testid="vail-port">
              Connected to {s.port}.
            </p>
          </div>
        )}
        {s.passthrough && (
          <div className="group">
            <p className="note" data-testid="vail-passthrough">
              The adapter's keyer is set to passthrough, so the adapter doesn't time your keying. Pick a keyer below.
            </p>
          </div>
        )}
        <SelectGroup
          id="vail-keyer"
          label="Keyer"
          help={KEYER_HELP}
          value={v.keyer === undefined ? "" : String(v.keyer)}
          options={[AS_IS, ...KEYERS.map((k) => ({ value: String(k.program), label: k.label }))]}
          onChange={(x) => setAdapterSettings({ keyer: x === "" ? undefined : Number(x) })}
        />
        <SelectGroup
          id="vail-swap"
          label="Paddle swap"
          help={SWAP_HELP}
          value={v.swap === undefined ? "" : String(v.swap)}
          options={[AS_IS, ...SWAPS.map((o) => ({ value: String(o.value), label: o.label }))]}
          onChange={(x) => setAdapterSettings({ swap: x === "" ? undefined : Number(x) })}
        />
        <SelectGroup
          id="vail-pitch"
          label="Sidetone pitch"
          help={PITCH_HELP}
          value={v.pitch === undefined ? "" : String(v.pitch)}
          options={[AS_IS, ...PITCH_NOTES.map((n) => ({ value: String(n), label: `${Math.round(noteHz(n))} Hz` }))]}
          onChange={(x) => setAdapterSettings({ pitch: x === "" ? undefined : Number(x) })}
        />
        <Check
          id="vail-buzzer"
          label="Play the sidetone on the adapter"
          help={BUZZER_HELP}
          checked={v.buzzer !== false}
          onChange={(on) => setAdapterSettings({ buzzer: on })}
        />
        <Check
          id="vail-computer-tone"
          label="Play the sidetone on this computer"
          help={COMPUTER_TONE_HELP}
          checked={v.computerTone === true}
          onChange={(on) => setAdapterSettings({ computerTone: on })}
        />
        <div className="group">
          <p className="note" data-testid="vail-speed" data-wpm={keyedWpm(wpm).toFixed(1)}>
            {speedText(wpm)}
          </p>
        </div>
      </div>
      {askTone && (
        <ToneDialog
          onCancel={() => setToneLater(true)}
          onChoose={(choice) =>
            setAdapterSettings({ buzzer: choice !== "computer", computerTone: choice !== "adapter", toneChosen: true })
          }
        />
      )}
    </>
  );
}
