/**
 * Which runs of blocked people's messages the reader opened, per room ("N blocked messages ·
 * Show"). Keyed by the run's first message id. Not persisted: like the web, a run is closed
 * again the next time the app starts.
 */
import { createSignal } from 'solid-js';

const EMPTY: ReadonlySet<string> = new Set();
const [shown, setShown] = createSignal<ReadonlyMap<string, ReadonlySet<string>>>(new Map());

/** The open runs of a room (reactive in Solid). */
export function shownBlockedRuns(roomId: string): ReadonlySet<string> {
  return shown().get(roomId) ?? EMPTY;
}

export function toggleBlockedRun(roomId: string, runKey: string): void {
  setShown((prev) => {
    const runs = new Set(prev.get(roomId) ?? EMPTY);
    if (runs.has(runKey)) runs.delete(runKey);
    else runs.add(runKey);
    const next = new Map(prev);
    if (runs.size > 0) next.set(roomId, runs);
    else next.delete(roomId);
    return next;
  });
}
