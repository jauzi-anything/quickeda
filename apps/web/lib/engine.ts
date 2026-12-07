// Main-thread handle to the engine worker. The worker (and DuckDB-WASM) is only
// created when the user picks a file (NFR-10, TC-RES-01).
import * as Comlink from "comlink";
import type { EngineApi } from "../workers/engine.worker";

let worker: Worker | undefined;
let remote: Comlink.Remote<EngineApi> | undefined;

/** Counts worker calls; exposed for the event-driven E2E tests (TC-RES-02/04). */
export const engineStats = { calls: 0 };

declare global {
  interface Window {
    __quickEda?: { engineCalls: () => number; workerAlive: () => boolean };
  }
}

if (typeof window !== "undefined") {
  window.__quickEda = { engineCalls: () => engineStats.calls, workerAlive: () => worker !== undefined };
}

export function getEngine(): Comlink.Remote<EngineApi> {
  if (!remote) {
    worker = new Worker(new URL("../workers/engine.worker.ts", import.meta.url), { type: "module", name: "quick-eda-engine" });
    const wrapped = Comlink.wrap<EngineApi>(worker);
    remote = new Proxy(wrapped, {
      get(target, prop, receiver) {
        const value = Reflect.get(target, prop, receiver);
        if (typeof value !== "function") return value;
        return (...args: unknown[]) => {
          engineStats.calls++;
          return (value as (...a: unknown[]) => unknown)(...args);
        };
      },
    });
  }
  return remote;
}

export function hasEngine(): boolean {
  return worker !== undefined;
}

/** FR-24: stop the worker; all data in its memory is released. */
export function terminateEngine(): void {
  if (remote) remote[Comlink.releaseProxy]();
  worker?.terminate();
  worker = undefined;
  remote = undefined;
}

export { Comlink };
