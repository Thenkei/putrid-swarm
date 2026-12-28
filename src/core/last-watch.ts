import { LAST_NIGHT } from './data/waves';
import { epicFlag } from './epics';
import type { EnemyTypeId, GameState, SectorId } from './types';

/** What answers on the last night and what each answer is worth. Tuned with `pnpm balance --relay`. */
export const LAST_WATCH = {
  /** Share of the night gone when the receiver crackles. */
  opensAt: 0.72,
  /** The neighbour's lamp on the back doorstep until dawn: whoever stands in it is lit, as under a floodlight, and hits the planks less. */
  lamp: { door: 'arriere' as SectorId, radius: 2.6, blows: 0.5 },
  /** The family walks past the gate once: for that long every infected on the lot but la Maire stands turned after them, as they all turned after the cub. */
  passage: { door: 'portail' as SectorId, seconds: 8 },
  /** One blast of the Chief's whistle: the villagers stand where they are and wait for the second. */
  whistle: { seconds: 6 },
} as const;

/** Those who still answer a police whistle. Beasts never queued, and la Maire takes orders from nobody. */
const VILLAGERS: ReadonlySet<EnemyTypeId> = new Set<EnemyTypeId>(['shambler', 'runner', 'brute']);
export const obeysWhistle = (type: EnemyTypeId): boolean => VILLAGERS.has(type);

/** The two settings of the incoming signal, fixed by the run. */
export function relayDials(seed: number): { frequency: number; phase: number } {
  return { frequency: 3 + (seed >>> 0) % 5, phase: 2 + (seed >>> 8) % 6 };
}

/** Where the two sliders stand, or where the incoming signal asks them to be. */
export interface RelaySetting {
  readonly frequency: number;
  readonly phase: number;
}

/**
 * How near the hand is, judged the way the glass shows it: the number of crests first, then where they sit.
 * `crests` is the frequency right and the phase two notches or more off; `almost` is one notch left on either dial.
 */
export type RelayStage = 'far' | 'closer' | 'crests' | 'almost' | 'locked';
const STAGES: readonly RelayStage[] = ['far', 'closer', 'crests', 'almost', 'locked'];

export function relayStage(setting: RelaySetting, dials: RelaySetting): RelayStage {
  const crests = Math.abs(setting.frequency - dials.frequency);
  const shift = Math.abs(setting.phase - dials.phase);
  if (crests === 0 && shift === 0) return 'locked';
  if (crests + shift === 1) return 'almost';
  if (crests === 0) return 'crests';
  return crests === 1 ? 'closer' : 'far';
}

/** The switch on the set stays on OK only when the two traces are one; anywhere else it springs back. */
export const switchHolds = (setting: RelaySetting, dials: RelaySetting): boolean => relayStage(setting, dials) === 'locked';

/** The control the hand is wanted on next: the crests, then their place, then the switch. */
export function relayControl(setting: RelaySetting, dials: RelaySetting): 'frequency' | 'phase' | 'switch' {
  if (setting.frequency !== dials.frequency) return 'frequency';
  return setting.phase !== dials.phase ? 'phase' : 'switch';
}

/** What Hugo says when a move of the hand changes the stage. */
export type RelayCue = 'far' | 'closer' | 'crests' | 'almost' | 'caught';

/**
 * A step nearer is news, and so is losing the lock or falling back to far; a small step back says nothing,
 * so that sweeping a slider is not a running commentary.
 */
export function relayCue(before: RelayStage, after: RelayStage): RelayCue | null {
  const from = STAGES.indexOf(before), to = STAGES.indexOf(after);
  if (to > from) return after === 'locked' ? 'caught' : after as RelayCue;
  if (to < from && (after === 'far' || before === 'locked')) return 'far';
  return null;
}

/** Who answers once the switch holds, in the order they are heard. */
export type RelayAnswer = 'neighbour' | 'family' | 'nobody';

export function relayAnswers(watch: RelayWatch): readonly RelayAnswer[] {
  const answers: RelayAnswer[] = [...(watch.back ? ['neighbour' as const] : []), ...(watch.gate ? ['family' as const] : [])];
  return answers.length ? answers : ['nobody'];
}

/** The instrument explains itself the first time it opens. A `beat:` flag, so a lost night played again keeps it (core/beats.ts). */
const EXPLAINED = 'beat:relay';
export const relayExplained = (state: Pick<GameState, 'flags'>): boolean => (state.flags[EXPLAINED] ?? 0) > 0;
export function withRelayExplained(state: GameState): GameState {
  return relayExplained(state) ? state : { ...state, flags: { ...state.flags, [EXPLAINED]: 1 } };
}

export type RelayWitness = 'lamp' | 'child' | 'mower';

/**
 * Who gives each figure. The lamp gives the frequency and the child the phase; the mower coughs once,
 * for the first setting nobody came to give. Alone, that leaves the phase to the trace.
 */
export function relayWitnesses(neighbour: boolean, child: boolean): { frequency: 'lamp' | 'mower'; phase: 'child' | 'mower' | null } {
  return { frequency: neighbour ? 'lamp' : 'mower', phase: child ? 'child' : neighbour ? 'mower' : null };
}

/** Who watches a door once the relay is connected. */
export interface RelayWatch {
  /** The neighbour brought home on night 3, at his window over the back door. */
  readonly back: boolean;
  /** The family of the full moon, passing the gate. */
  readonly gate: boolean;
}

export function relayWatch(state: GameState): RelayWatch {
  return { back: epicFlag(state, 'neighbor') > 0, gate: epicFlag(state, 'cub') > 0 };
}

/** The whistle picked up on the last morning is in Hugo's pocket for the last night only. */
export function whistleInPocket(state: GameState): boolean {
  return state.day === LAST_NIGHT && Boolean(state.flags.chiefWhistleBlown);
}
