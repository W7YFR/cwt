/* The Morserino's part of the Input panel, under the Vail adapter's. Shown
 * once `__cwt.enableMorserino()` turns it on, while it is being tried out.
 * It takes no settings over MIDI, so the setup steps say what to set on the
 * Morserino itself. See capture/morserino.ts. */

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { connectAdapter, disconnectAdapter, setMorserinoPrefs, type AdapterState } from "@/capture/adapter";
import { morserinoOn, onMorserino } from "@/devtools";
import { ActionGroup, Check } from "./Controls";
import { Modal } from "./Modal";
import { useSettings } from "./SettingsDrawer";
import { useAdapter } from "./useAdapter";
import { ConnectedBadge, NO_MIDI, useSpeed } from "./VailAdapter";

const ABOUT =
  "Connect a Morserino-32 Pocket over USB to record your keying from the Morserino. " +
  "While the Morserino is connected, the Send, QSO and Echo pages record from it.";
const VAIL_FIRST = "Disconnect the Vail adapter before you connect a Morserino.";
const DISCONNECT_HELP = "After you disconnect, the pages record from your microphone again.";
const COMPUTER_TONE_HELP =
  "This computer beeps as you key. The Morserino keeps its own beep, and this computer's beep comes a little later.";
/** Said on the page and in Settings: paddle presses have no timing to read. */
export const MORSERINO_PADDLES =
  "The Morserino is sending paddle presses, so your keying can't be read. On the Morserino, set USB Keying to MIDI Keyer.";

/** What the Morserino is doing, when it is not connected. */
function statusText(s: AdapterState): string | null {
  switch (s.status) {
    case "asking":
      return "Allow MIDI devices in the browser's prompt.";
    case "looking":
      return "Looking for the Morserino…";
    case "none":
      return "No Morserino found. On the Morserino, set USB Keying to MIDI Keyer, then start CW Keyer. This page connects when CW Keyer starts.";
    case "refused":
      return "MIDI access was refused. Allow it in the address bar, then try again.";
    case "lost":
      return "The Morserino left CW Keyer or was unplugged. Start CW Keyer again and the Morserino connects again.";
    case "failed":
      return `Could not connect to the Morserino: ${s.error ?? "no reason given"}.`;
    default:
      return null;
  }
}

/** What to set on the Morserino, before Connect. Over the Settings drawer. */
function SetupDialog({ wpm, onConnect, onCancel }: { wpm: number; onConnect(): void; onCancel(): void }): React.ReactElement {
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    box.current?.focus();
  }, []);
  return (
    <Modal onClose={onCancel} labelledBy="morserino-setup-title">
      <div
        className="sheet overdrawer"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onCancel();
        }}
      >
        <div className="dialog" data-testid="morserino-setup" tabIndex={-1} ref={box}>
          <h2 id="morserino-setup-title">Set up your Morserino</h2>
          <p>You need a Morserino-32 Pocket with firmware that has the USB Keying setting. Other models can&rsquo;t connect.</p>
          <ol className="steps">
            <li>Plug the Morserino into this computer with a USB cable.</li>
            <li>
              In the Morserino&rsquo;s CW Keyer settings, set <b>USB Keying</b> to <b>MIDI Keyer</b>.
            </li>
            <li>
              Set the Morserino&rsquo;s speed to <b>{wpm} WPM</b>. That is your character speed here, and your sending is
              graded at your character speed. If you change one speed, change the other to match.
            </li>
            <li>
              Start <b>CW Keyer</b> on the Morserino, and stay in CW Keyer while you use this site. The Morserino
              disconnects when you leave CW Keyer.
            </li>
          </ol>
          <div className="confirm">
            <button type="button" data-testid="morserino-setup-cancel" onClick={onCancel}>
              Cancel
            </button>
            <button type="button" className="primary" data-testid="morserino-setup-connect" onClick={onConnect}>
              Connect
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/** The Morserino's rows, for the inside of the Input panel. */
export function MorserinoGroups(): React.ReactElement | null {
  const on = useSyncExternalStore(onMorserino, morserinoOn);
  const adapter = useAdapter();
  const wpm = useSpeed();
  const { locked } = useSettings();
  const [steps, setSteps] = useState(false);

  const mine = adapter.device === "morserino";
  const connected = mine && adapter.status === "connected";
  // Turned off while connected: still here, so it can be disconnected.
  if (!on && !connected) return null;

  const taken = !mine && adapter.status === "connected";
  const busy = adapter.status === "asking" || adapter.status === "looking";
  const status = mine ? statusText(adapter) : null;
  const connect = () => void connectAdapter(false, "morserino");

  return (
    <>
      <div className="paneldivider" role="separator" />
      {/* Barred while a take records, as the Vail adapter's rows are. */}
      <div className="panelpart" data-testid="morserino" data-connected={connected} inert={locked} data-locked={locked}>
        {connected ? (
          <>
            <ActionGroup label="Morserino" help={DISCONNECT_HELP}>
              <ConnectedBadge testid="morserino-badge" />
              <button type="button" data-testid="morserino-disconnect" onClick={disconnectAdapter}>
                Disconnect
              </button>
            </ActionGroup>
            {adapter.passthrough && (
              <div className="group">
                <p className="note" data-testid="morserino-paddles">
                  {MORSERINO_PADDLES}
                </p>
              </div>
            )}
            <Check
              id="morserino-computer-tone"
              label="Play the sidetone on this computer"
              help={COMPUTER_TONE_HELP}
              checked={adapter.morserino.computerTone === true}
              onChange={(computerTone) => setMorserinoPrefs({ computerTone })}
            />
            <div className="group">
              <p className="note" data-testid="morserino-speed" data-wpm={wpm}>
                Set the Morserino&rsquo;s speed to {wpm} WPM, your character speed. Your sending is graded at {wpm} WPM.
              </p>
            </div>
          </>
        ) : (
          <>
            <ActionGroup label="Morserino" help={taken ? VAIL_FIRST : adapter.supported ? ABOUT : `${ABOUT} ${NO_MIDI}`}>
              <button
                type="button"
                data-testid="morserino-connect"
                disabled={!adapter.supported || busy || taken}
                onClick={() => (adapter.morserino.setUp ? connect() : setSteps(true))}
              >
                Connect
              </button>
              {adapter.morserino.setUp && (
                <button type="button" data-testid="morserino-steps" disabled={!adapter.supported || busy || taken} onClick={() => setSteps(true)}>
                  Setup steps
                </button>
              )}
            </ActionGroup>
            {status && (
              <div className="group">
                <p className="note" data-testid="morserino-status" data-status={adapter.status} aria-live="polite">
                  {status}
                </p>
              </div>
            )}
          </>
        )}
      </div>
      {steps && (
        <SetupDialog
          wpm={wpm}
          onCancel={() => setSteps(false)}
          onConnect={() => {
            setSteps(false);
            connect();
          }}
        />
      )}
    </>
  );
}
