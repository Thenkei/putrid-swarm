// The bosses' painted acts other than their blows (tools/boss-acts.py): the stop each makes in the close-up of his
// arrival, and the loops they hold while they wind up. Each is an atlas `mob_<act>_<type>` laid out like a blow's.
import { ENTRIES } from '../core/map';
import type { Enemy } from '../core/night';
import type { EnemyTypeId } from '../core/types';
import { DOOR_REACH } from '../house-layout';
import acts from './boss-acts.json';
import { mobCycle } from './mob-cycles';
import mowerGait from './mower-gait.json';

export type BossActName = 'brace' | 'rev' | 'speech' | 'rise' | 'haul' | 'jam' | 'whistle' | 'settle' | 'depart' | 'offer';
export interface BossAct {
  readonly name: BossActName;
  /** 0 to 1: a stop runs once through its cels, a loop goes round them. */
  readonly phase: number;
}

const TABLE = acts as Partial<Record<BossActName, { loop: boolean; types: Partial<Record<EnemyTypeId, readonly ('front' | 'back')[]>> }>>;

export const bossActAssetKey = (name: BossActName, type: EnemyTypeId): string => `mob_${name}_${type}`;

/** Whether this boss has this act painted in this view. */
export function hasBossAct(name: BossActName, type: EnemyTypeId, front: boolean): boolean {
  return TABLE[name]?.types[type]?.includes(front ? 'front' : 'back') ?? false;
}

/** Whether this boss has this act painted in at least one view. */
export function paintsBossAct(name: BossActName, type: EnemyTypeId): boolean {
  return (TABLE[name]?.types[type]?.length ?? 0) > 0;
}

/** Seconds the arrival's stop takes, from the walk cel the staged approach ends on to the picture he then holds. */
export const BRACE_SECONDS = 0.5;
/** Seconds of one round of the Mower's revving and of la Maire's speech. */
export const REV_SECONDS = 0.62;
export const SPEECH_SECONDS = 1.1;
/** Seconds the Mower takes to recover from his jam (a jam that follows his blow on a door starts after them). */
export const JAM_SECONDS = 0.3;
/** Seconds the Factrice takes to hold her hand out for the signature, once her last knock has played. */
export const OFFER_SECONDS = 0.4;
// The shortest runs, in strides, into her first knock and out of her last (and out of the signature, longer).
const SETTLE_MIN = 0.6;
const DEPART_MIN = 0.6;
const LETTER_MIN = 0.45;

// The same hash as `trait` in src/render/infected.ts, which offsets each walker's stride.
const trait = (id: number): number => {
  const a = Math.sin(id * 12.9898 + 9.127) * 43758.5453;
  return a - Math.floor(a);
};

/**
 * The travel at or after `travel` where the boss's walk is on its first cel, which his painted stop starts from: the
 * staged approach of his arrival ends there. Unchanged for a boss without a painted stop.
 */
export function arrivalTravel(type: EnemyTypeId, id: number, travel: number): number {
  if (!paintsBossAct('brace', type)) return travel;
  const stride = type === 'mower' ? mowerGait.walkStride : mobCycle(type)?.stride;
  if (!stride) return travel;
  const offset = type === 'mower' ? 0 : trait(id);
  const cycle = travel / stride + offset;
  return (Math.ceil(cycle - 1e-9) - offset) * stride;
}

type Step = 'knock' | 'signature' | { readonly from: number; readonly end: number; readonly letter: boolean };
const steps = new Map<number, Step>();

/**
 * The Factrice's painted steps between her run and her knocks, or undefined while she simply runs or stands: into the
 * first knock at a door over the last strides of her run (from a cel 0 of her run to the knock's first picture, on
 * her way, so that she reaches the door on it), and out of the last (from the knock's last picture, or from her hand
 * held out for the signature, to a cel 0 of her run). `running`: this frame draws her run. Each call is a frame:
 * what she was doing before she runs off is remembered by her id.
 */
export function mailStep(e: Enemy, running: boolean): BossAct | undefined {
  if (e.type !== 'mail' || !e.boss) return undefined;
  const stride = mobCycle('mail')?.stride;
  if (!stride) return undefined;
  let state = steps.get(e.id);
  if (!running) {
    if (e.blowRecovery > 0 || e.action === 'attack') steps.set(e.id, 'knock');
    else if (e.boss.phase === 'signature') steps.set(e.id, 'signature');
    else steps.delete(e.id);
    return undefined;
  }
  const offset = trait(e.id);
  const firstCel = (travel: number, round: (n: number) => number) => (round(travel / stride + offset - 1e-9) - offset) * stride;
  if ((state === 'knock' || state === 'signature') && paintsBossAct('depart', 'mail')) {
    const letter = state === 'signature' && paintsBossAct('offer', 'mail');
    state = { from: e.travel, end: firstCel(e.travel + (DEPART_MIN + (letter ? LETTER_MIN : 0)) * stride, Math.ceil), letter };
    steps.set(e.id, state);
  }
  if (typeof state === 'object') {
    const t = (e.travel - state.from) / (state.end - state.from);
    if (t >= 0 && t < 1) {
      // Out of the signature she first takes her hand back (her offer, backwards), then runs off.
      const share = state.letter ? LETTER_MIN / (LETTER_MIN + DEPART_MIN) : 0;
      return t < share ? { name: 'offer', phase: 1 - t / share } : { name: 'depart', phase: (t - share) / (1 - share) };
    }
    steps.delete(e.id);
  } else if (state !== undefined) steps.delete(e.id);
  if (!paintsBossAct('settle', 'mail') || e.target !== e.boss.sector) return undefined;
  const entry = ENTRIES[e.target];
  const remaining = Math.hypot(e.x - (entry.x + 0.5), e.y - (entry.y + 0.5)) - DOOR_REACH;
  if (remaining <= 0) return undefined;
  const arrive = e.travel + remaining;
  const start = firstCel(arrive - SETTLE_MIN * stride, Math.floor);
  return e.travel >= start ? { name: 'settle', phase: (e.travel - start) / (arrive - start) } : undefined;
}
