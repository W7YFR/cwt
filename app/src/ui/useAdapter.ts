/* The Vail adapter's connection, for a component. See capture/adapter.ts. */

import { useSyncExternalStore } from "react";
import { adapterState, onAdapter, type AdapterState } from "@/capture/adapter";

export function useAdapter(): AdapterState {
  return useSyncExternalStore(onAdapter, adapterState);
}
