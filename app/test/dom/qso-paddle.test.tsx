/* Paddle on the QSO page: what the station sends with. Every station that
 * answers here is on a bug as on the air, so the key on its line shows
 * what Paddle let through. See qso-rig.tsx for how the page is driven.
 */

import { describe, expect, it, vi } from "vitest";
import { $, open, send, useQsoRig } from "../qso-rig";

vi.mock("@/capture/mic", async (real) => (await import("../qso-fakes")).fakeMic(await real()));
vi.mock("@/audio/player", async (real) => (await import("../qso-fakes")).fakePlayer(await real()));
vi.mock("@/qso/station", async (real) => ({ ...(await real<typeof import("@/qso/station")>()), STANDARD_KEYS: { bug: 1 } }));

useQsoRig();

/** The key the station's first line was sent on: null for a keyer. */
async function firstKey(prefs: Parameters<typeof open>[0]): Promise<string | null> {
  await open({ qsoTheirText: "before", qsoShowTheirSpeed: true, ...prefs });
  await send("CQ CQ DE W7YFR W7YFR K");
  expect($('.qsolog li.them [data-testid="qso-line-wpm"]')).not.toBeNull();
  return $(".qsolog [data-key]")?.getAttribute("data-key") ?? null;
}

describe("Paddle on the QSO page", () => {
  it("sends on a keyer by default", async () => {
    expect(await firstKey({})).toBeNull();
  });

  it("reads a Default stored before Keyer as Keyer", async () => {
    expect(await firstKey({ keyStyle: "default" as never })).toBeNull();
  });

  it("lets a bug through at Mixed", async () => {
    expect(await firstKey({ keyStyle: "mixed" })).toBe("bug");
  });

  it("sends on the keys checked at Custom", async () => {
    expect(await firstKey({ keyStyle: "only", styleKeys: ["straight"] })).toBe("straight");
  });
});
