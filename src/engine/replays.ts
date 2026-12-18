import { chapterWaiting, type ChapterId } from '../core/chapters';
import { canLeave } from '../core/escape';
import { deserialize, serialize } from '../core/save';
import type { GameState } from '../core/types';

export type Replay = ChapterId | 'finale' | 'escape';
export const replayIds: Replay[] = ['orchard','shed','radio','escape','finale'];
const key = (id:Replay) => 'putrid-swarm.replay.v1.'+id;

function valid(id:Replay,state:GameState) {
  return id==='escape' ? canLeave(state) : id==='finale' ? state.phase==='held' : chapterWaiting(state)===id;
}

/** One compact entry save per completed chapter, independent of the live rollback window. */
export function archiveReplay(id:Replay, entry:GameState) {
  const { morningTape, chapterPrints, moonPrints, escape, escapeGear, ...rest } = entry;
  const snapshot = id==='escape' ? { ...rest,phase:'day' as const } : rest;
  if (!valid(id,snapshot)) return;
  try { localStorage.setItem(key(id),serialize(snapshot)); } catch { /* Optional archive, never evict a campaign. */ }
}

export function readReplay(id:Replay):GameState|null {
  try {
    const raw=localStorage.getItem(key(id));
    const s=raw && deserialize(raw);
    return s && valid(id,s) ? s : null;
  } catch { return null; }
}

const filmKey=(film:string)=>'putrid-swarm.film.'+film;
export function watched(film:string) {
  try { return localStorage.getItem(filmKey(film))==='1'; } catch { return false; }
}
export function markWatched(film:string,enabled=true) {
  try { localStorage.setItem(filmKey(film),enabled?'1':'0'); } catch { /* Session still works. */ }
}
