/* The Vail adapter's connection, for a component. See capture/adapter.ts. */

import { useEffect, useSyncExternalStore } from "react";
import { adapterState, appWpm, onAdapter, sendAdapterSpeed, type AdapterState } from "@/capture/adapter";

export function useAdapter(): AdapterState {
  return useSyncExternalStore(onAdapter, adapterState);
}

/** Keep the adapter's keyer at `wpm` while the component is on the page, and
 *  after each connect. When the component goes, the adapter takes your saved
 *  speed again. For a speed the page shows but does not save: a session on
 *  the Send page keeps its own. */
export function useAdapterSpeed(wpm: number): void {
  const connected = useAdapter().status === "connected";
  useEffect(() => {
    if (connected) sendAdapterSpeed(wpm);
  }, [connected, wpm]);
  useEffect(() => () => sendAdapterSpeed(appWpm()), []);
}
