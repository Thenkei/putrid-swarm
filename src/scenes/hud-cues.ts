import type { LocationId } from '../core/types';

type Cue = `place.${LocationId}` | `call.${string}`;
const lastRun = new Map<Cue, number>();

/** Rebuilding the HUD, returning to the map or reloading a tab isn't another
 * delivery. These hints never mark a message heard or a location visited. */
export function firstHudCue(seed: number, cue: Cue): boolean {
  if (lastRun.get(cue) === seed) return false;
  lastRun.set(cue, seed);
  try {
    const key = 'putrid-swarm.cue.' + cue;
    if (sessionStorage.getItem(key) === String(seed)) return false;
    sessionStorage.setItem(key, String(seed));
  } catch { /* The in-memory reminder still works when storage is disabled. */ }
  return true;
}
