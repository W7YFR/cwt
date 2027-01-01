/* The quick settings every page with a station shows in its toolbar: Speed,
 * Paddle and Band. Each has one label, one way to say its value and one rule
 * for when it locks, on every page.
 *
 * Speed and Paddle lock while a run is under way: a recording, a Copy QSO
 * playing, an Echo run. A change then takes effect at the next run. Band
 * never locks: you can change the noise while you listen. */

import { KeyStyleGroup, paddleLabel, Section, type useKeyStyle } from "../Controls";
import { QuickChip, WIDEST_SPEED } from "../Toolbar";
import { anyAdded, type Added } from "@/qso/tape";

export function SpeedChip({
  value,
  running,
  children,
}: {
  /** The speed, as fmtSpeed gives it. */
  value: string;
  running: boolean;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <QuickChip id="speed" label="Speed" value={value} widest={WIDEST_SPEED} tab="speed" locked={running}>
      {children}
    </QuickChip>
  );
}

export function PaddleChip({
  ks,
  running,
}: {
  ks: ReturnType<typeof useKeyStyle>;
  running: boolean;
}): React.ReactElement {
  return (
    <QuickChip id="paddle" label="Paddle" value={paddleLabel(ks)} tab="page" locked={running}>
      <Section name="paddle" title="Paddle">
        <KeyStyleGroup ks={ks} />
      </Section>
    </QuickChip>
  );
}

/** "On" with any noise, QRN, QRM or fading added, else "Clean". */
export function BandChip({
  sound,
  children,
}: {
  sound: Pick<Added, "qsbDb" | "noiseDb" | "qrn" | "qrmDb">;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <QuickChip id="band" label="Band" value={anyAdded(sound) ? "On" : "Clean"} widest="Clean" tab="sound">
      {children}
    </QuickChip>
  );
}
