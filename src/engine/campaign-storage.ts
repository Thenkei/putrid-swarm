import { chapterWaiting } from '../core/chapters';
import { deserialize, serialize } from '../core/save';
import { LOCATION_IDS, type GameState, type LocationId } from '../core/types';

const CAMPAIGN = 'putrid-swarm.save.v1';
const TAB_COPY = 'putrid-swarm.save.tab.v1';
type Store = 'localStorage' | 'sessionStorage';

function write(store: Store, key: string, value: string): boolean {
  try {
    window[store].setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function read(store: Store, key: string): string | null {
  try {
    return window[store].getItem(key);
  } catch {
    return null;
  }
}

function remove(store: Store, key: string): void {
  try { window[store].removeItem(key); } catch { /* Storage can be disabled. */ }
}

export type Moment = 'chapter' | 'morning' | 'outing' | 'night';
export interface Checkpoint {
  moment: Moment;
  state: GameState;
  /** A label for the departure only. Choosing it always returns to the yard. */
  destination?: LocationId;
}
export const dayOf = ({ moment, state }: Checkpoint): number => state.day + Number(moment === 'chapter');

function restorePoints(raw: string, current: GameState): Checkpoint[] {
  const entries = JSON.parse(raw).checkpoints;
  if (!Array.isArray(entries)) return [];
  const points: Checkpoint[] = [];
  for (const entry of entries.slice(-8)) {
    const moment = entry?.moment;
    const state = entry?.state && deserialize(JSON.stringify(entry.state));
    if (!state || state.seed !== current.seed || state.where !== 'home' || state.outbound || state.day + Number(moment === 'chapter') < current.day - 1 || state.day > current.day) continue;
    if (moment === 'night' && entry.state.phase === 'night') {
      // deserialize normally returns a night to the yard. A deliberate replay goes straight to dusk.
      points.push({ moment, state: { ...state, phase: 'night' } });
    } else if (moment === 'chapter' && state.phase === 'morning' && chapterWaiting(state)) {
      points.push({ moment, state });
    } else if ((moment === 'morning' || moment === 'outing') && state.phase === 'day' && entry.state.phase === 'day') {
      const destination = moment === 'outing' && LOCATION_IDS.includes(entry.destination) ? entry.destination : undefined;
      points.push({ moment, state, ...(destination && { destination }) });
    }
  }
  return points;
}

/** The latest committed checkpoint in this tab takes precedence over an older disk save. */
export class CampaignStorage {
  scope: 'device' | 'tab' | 'page' = 'device';
  private pending: string | null = null;

  private points: Checkpoint[] = [];

  history(state: GameState): Checkpoint[] {
    return this.points.filter(point => point.state.seed === state.seed).reverse();
  }

  save(state: GameState, event?: 'outing', destination?: LocationId): void {
    const outing = event === 'outing';
    // One atomic write for the active run and its rollback points. Subsequent saves during
    // a night or after a trip must never replace that morning or the initial evening.
    const moment = state.phase === 'night' ? 'night'
      : state.phase === 'morning' && chapterWaiting(state) ? 'chapter'
      : state.phase === 'day' && state.where === 'home' && !state.outbound ? (outing ? 'outing' : 'morning') : null;
    const today = state.day + Number(moment === 'chapter');
    this.points = this.points.filter(p => p.state.seed === state.seed && dayOf(p) >= today - 1);
    if (moment) {
      const same = (p: Checkpoint) => p.moment === moment && p.state.day === state.day;
      if (outing) this.points = this.points.filter(p => !same(p));
      if (!this.points.some(same)) {
        const { morningTape: _tape, ...snapshot } = state;
        this.points.push({ moment, state: snapshot, ...(moment === 'outing' && destination && { destination }) });
      }
    }
    const full = JSON.stringify({ ...state, checkpoints: this.points });
    let compact = full;
    let saved = write('localStorage', CAMPAIGN, full);
    if (!saved) {
      // Large photographs may exceed the browser quota when repeated in each snapshot.
      const checkpoints = this.points.map(({ state: { chapterPrints, moonPrints, ...snapshot }, ...point }) => ({ ...point, state: snapshot }));
      compact = JSON.stringify({ ...state, checkpoints });
      saved = write('localStorage', CAMPAIGN, compact);
      const { morningTape, ...campaign } = state;
      if (!saved && morningTape) {
        compact = JSON.stringify({ ...campaign, checkpoints });
        saved = write('localStorage', CAMPAIGN, compact);
      }
      // Prefer a rewindable week without photographs to a save that expires with this tab.
      const { chapterPrints, moonPrints, ...run } = campaign;
      if (!saved && (chapterPrints || moonPrints)) {
        compact = JSON.stringify({ ...run, checkpoints });
        saved = write('localStorage', CAMPAIGN, compact);
      }
      if (!saved) {
        compact = serialize(run);
        saved = write('localStorage', CAMPAIGN, compact);
      }
    }
    if (saved) {
      remove('sessionStorage', TAB_COPY);
      this.scope = 'device';
      this.pending = null;
      return;
    }

    // Keep the cassette when it fits in the tab. Either way the campaign comes first.
    const inTab = write('sessionStorage', TAB_COPY, full) || (compact !== full && write('sessionStorage', TAB_COPY, compact));
    this.pending = full;
    this.scope = inTab ? 'tab' : 'page';
  }

  load(): GameState | null {
    if (this.pending) return deserialize(this.pending);
    for (const [store, key] of [['sessionStorage', TAB_COPY], ['localStorage', CAMPAIGN]] as const) {
      const raw = read(store, key);
      const state = raw && deserialize(raw);
      if (state && raw) {
        this.points = restorePoints(raw, state);
        this.scope = store === 'sessionStorage' ? 'tab' : 'device';
        return state;
      }
    }
    return null;
  }

  rewind(point: Checkpoint): void {
    const index = this.points.indexOf(point);
    if (index >= 0) this.points.length = index + 1;
  }

  clear(): void {
    this.points = [];
    remove('localStorage', CAMPAIGN);
    remove('sessionStorage', TAB_COPY);
    this.pending = null;
    this.scope = 'device';
  }
}
