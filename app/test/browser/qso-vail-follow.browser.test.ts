/* The Vail adapter connected during a QSO session: the session goes on from
 * the adapter, with no stop and start. In real audio, as qso.browser.test.ts.
 */

import { afterAll, describe, expect, it } from "vitest";
import { act } from "react";
import { installMockVail } from "@/capture/mockVail";
import { connectAdapter, disconnectAdapter } from "@/capture/adapter";
import { saveSpeed } from "@/io/storage";
import { $, QSO_MS, WPM, ended, open, state, theirs, until, useQsoPage, wait, yourTurn } from "./qso-page-harness";

const vail = installMockVail();

useQsoPage();

afterAll(() => {
  act(() => disconnectAdapter());
  vail.remove();
});

describe("the adapter connected during a session", () => {
  it("records your keying from the adapter at once", async () => {
    await open({ qsoTheirText: "before" });
    expect($('[data-testid="mic-chip"]')?.dataset.state).not.toBe("adapter");

    saveSpeed(WPM, WPM);
    await act(() => connectAdapter());
    await until("the page to record from the adapter", () => $('[data-testid="mic-chip"]')?.dataset.state === "adapter");
    expect(ended(), "the session still runs").toBe(false);
    await wait(500);

    await act(() => vail.key("CQ CQ DE W7YFR W7YFR K"));
    await until("the answer", () => theirs().length === 1);
    await until("the turn to come back", () => yourTurn());
    expect(state()).toBe("sending");
  }, QSO_MS);
});
