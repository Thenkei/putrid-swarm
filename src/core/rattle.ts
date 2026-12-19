// The tins by the wagon. Two empty tins on a stake at the edge of the gravel are Hugo's reversing radar: when they
// ring, the bumper is there. On the day the orchard camera is failing they give him the idea of listening to a hedge
// he will not see: a wire across one hedge, at one height, strung by day and unhooked for nothing until dark. By
// night it rings at every crossing of someone who walks, and whatever runs takes it along. It follows nobody: it
// counts those who come in, which is what neither a dark thumbnail nor the Chief's detector does (core/dead-channel.ts).
// Strung at ankle height at the orchard, it rings once at nightfall for nobody and lies in the grass: something small
// goes under that hedge, and the morning in the orchard says what. On night 6 the same tins are struck for the cub.

import { daylightAfter, hasDaylight } from './calendar';
import { TIN_STAKE } from './map';
import { ORCHARD, failingCamera, failingCameraKnown, type CameraOutage } from './orchard';
import type { EnemyTypeId, GameState, NightReport, RattleNight, SectorId, WireFate, WireHeight } from './types';
import { SECTOR_IDS } from './types';
import { canAfford, gain, spend } from './yard';

export const RATTLE_COST = { wire: 1 } as const;
export const RATTLE_HOURS = 0.25;

export const RATTLE = {
  /** Seconds into the night at which a wire strung too low at the failing camera's hedge rings for nobody and falls: inside the quiet at dusk. */
  duskRing: 6,
  /** The night's page on the wire keeps this many seconds clear of the camera going dark: Hugo's line, the banner, the detector's page. */
  pageClear: 8,
  /** A ring is news for this long: its page opens on it, or waits for the next one. */
  pageFresh: 2.5,
  /** By day, once the failing camera is known, the tins stir this often until he touches them. */
  callEvery: 20,
} as const;

/** Where the stake stands, in yard cells (core/map.ts): the edge of the gravel the wagon sleeps on. Night 6 strikes the tins there. */
export { TIN_STAKE };

export const WIRE_HEIGHTS: readonly WireHeight[] = ['low', 'knee'];

/** A wire across one hedge, at one height. */
export interface RattleWire {
  readonly sector: SectorId;
  readonly height: WireHeight;
}

const NIGHT = 'rattle:night';
const SECTOR = 'rattle:sector';
const HEIGHT = 'rattle:height';
const IDEA = 'rattle:idea';
const RINGS = 'rattle:rings';
const SEEN = 'rattle:seen';
const FATE = 'rattle:fate';
const FATES: readonly WireFate[] = ['held', 'torn', 'low'];

type Flags = Pick<GameState, 'flags'>;

/** The wire strung today for tonight. A save from before the height was a choice reads as knee height. */
export function wireForNight(state: Pick<GameState, 'day' | 'flags'>): RattleWire | null {
  if (state.flags[NIGHT] !== state.day) return null;
  const index = state.flags[SECTOR];
  const sector = typeof index === 'number' ? SECTOR_IDS[index - 1] : undefined;
  return sector ? { sector, height: state.flags[HEIGHT] === 1 ? 'low' : 'knee' } : null;
}

export const rattleForNight = (state: Pick<GameState, 'day' | 'flags'>): SectorId | null => wireForNight(state)?.sector ?? null;

// ───────────────────────────── The idea ─────────────────────────────

/** Hugo has thought of stringing his tins across a hedge. Once a run. */
export const rattleIdea = (state: Flags): boolean => (state.flags[IDEA] ?? 0) > 0;

/** The tins are on their stake by the wagon: every day and night but the ones they spend on a hedge. */
export const tinsOnStake = (state: Pick<GameState, 'day' | 'flags'>): boolean => wireForNight(state) === null;

/** The tins stir by themselves: he has seen the screen jump (core/orchard.ts failingCameraKnown) and has not touched them yet. */
export const tinsCall = (state: Pick<GameState, 'day' | 'orchard' | 'flags'>): boolean =>
  failingCameraKnown(state) && !rattleIdea(state) && tinsOnStake(state);

/**
 * A hand on the tins: they ring, which costs nothing, any day. With the failing camera known it is where the idea
 * comes from, once; before that they are only his reversing radar.
 */
export function pokeTins(state: GameState): { readonly state: GameState; readonly idea: boolean } {
  if (!tinsCall(state)) return { state, idea: false };
  return { state: { ...state, flags: { ...state.flags, [IDEA]: 1 } }, idea: true };
}

/** The wire is offered on the day of the outage only, to whoever had the idea: afterwards four screens work and nothing is left to listen for. */
export const wireOffered = (state: Pick<GameState, 'day' | 'orchard' | 'flags'>): boolean => rattleIdea(state) && failingCamera(state) !== null;

/** What the tins are, when pointed at: the reversing radar, or, once the week has used them on a hedge, the tins back at their trade. */
export const tinsBack = (state: Pick<GameState, 'day' | 'flags'>): boolean => {
  const strung = state.flags[NIGHT];
  return strung !== undefined && strung < state.day;
};

// ───────────────────────────── The wire, by day ─────────────────────────────

/** A reminder can lead Hugo to the tins before he has picked them up.
 * The player still has to examine them and choose a hedge and height. */
export function canPrepareRattle(state: GameState): boolean {
  return state.phase === 'day' && state.where === 'home' && (tinsCall(state) || wireOffered(state)) && !wireForNight(state)
    && hasDaylight(state, RATTLE_HOURS) && canAfford(state.inventory, RATTLE_COST);
}

export function canRigRattle(state: GameState): boolean {
  return wireOffered(state) && canPrepareRattle(state);
}

/** Two stakes, a wire, the tins in the middle: across any of the four hedges, at ankle or knee height. */
export function rigRattle(state: GameState, sector: SectorId, height: WireHeight = 'knee'): GameState | null {
  if (!canRigRattle(state)) return null;
  const stock = spend(state.inventory, RATTLE_COST);
  if (!stock.ok) return null;
  return {
    ...state,
    inventory: stock.value,
    hoursLeft: daylightAfter(state, RATTLE_HOURS),
    flags: { ...state.flags, [NIGHT]: state.day, [SECTOR]: SECTOR_IDS.indexOf(sector) + 1, [HEIGHT]: height === 'low' ? 1 : 2 },
  };
}

/** Unhooked before dark, everything comes back, the quarter of an hour with it: the yard's rule for what was set up that day. */
export function unrigRattle(state: GameState): GameState | null {
  if (state.phase !== 'day' || state.where !== 'home' || !wireForNight(state)) return null;
  const { [NIGHT]: _night, [SECTOR]: _sector, [HEIGHT]: _height, ...flags } = state.flags;
  return { ...state, inventory: gain(state.inventory, RATTLE_COST), hoursLeft: state.hoursLeft + RATTLE_HOURS, flags };
}

// ───────────────────────────── The wire, by night ─────────────────────────────

/** Someone who walks rings the tins; whatever runs, or is not a walker at all, takes the wire along. */
export const wireCrossing = (type: EnemyTypeId): 'ring' | 'tear' => (type === 'shambler' ? 'ring' : 'tear');

/**
 * Strung too low at the hedge of the camera that is failing: the thing that chews its cable goes under that hedge
 * at dusk, and it is enough to bring the wire down. At any other hedge ankle height works: they drag their feet.
 */
export const fallsAtDusk = (wire: RattleWire | null, outage: CameraOutage | null): boolean =>
  wire !== null && wire.height === 'low' && outage?.sector === wire.sector;

/** Which of the three wordings a ring is written with: the plain one first, then the three in turn. */
export const ringCaption = (count: number): 0 | 1 | 2 => ((Math.max(1, count) - 1) % 3) as 0 | 1 | 2;

/**
 * Whether the page on the wire may stop the night now, as far as the dark camera goes. Never in the seconds after
 * a camera went (Hugo's line or the detector's page has the moment), nor in the seconds before it when the detector's
 * own page is about to stop the night: two pages are not read back to back. It then waits for a later ring.
 */
export function rattlePageClear(camera: { readonly sinceLost: number | null; readonly untilLost: number | null; readonly detectorPage: boolean }): boolean {
  if (camera.sinceLost !== null && camera.sinceLost < RATTLE.pageClear) return false;
  return !(camera.detectorPage && camera.untilLost !== null && camera.untilLost < RATTLE.pageClear);
}

// ───────────────────────────── What the night leaves ─────────────────────────────

/** The run's flags once a night with a wire is over: how often it rang, how many of those the camera showed, how it ended. */
export function withRattleNight(flags: GameState['flags'], report: Pick<NightReport, 'rattle'>): GameState['flags'] {
  const wire = report.rattle;
  return wire ? { ...flags, [RINGS]: wire.rings, [SEEN]: wire.seen, [FATE]: FATES.indexOf(wire.fate) + 1 } : flags;
}

/** The night the wire was up, as the run keeps it. Null when it never was, and in a save from before this was kept. */
export function rattleNight(state: Flags): RattleNight | null {
  const fate = FATES[(state.flags[FATE] ?? 0) - 1];
  const sector = SECTOR_IDS[(state.flags[SECTOR] ?? 0) - 1];
  if (!fate || !sector) return null;
  return { sector, height: state.flags[HEIGHT] === 1 ? 'low' : 'knee', rings: state.flags[RINGS] ?? 0, seen: state.flags[SEEN] ?? 0, fate };
}

/** The tins rang at his hedge on the night of the orchard: on night 6 they are his, and he knows how far they carry. */
export const wireRang = (state: Flags): boolean => (rattleNight(state)?.rings ?? 0) > 0;

/** The wire lay in the grass at the orchard, rung by nobody: what the notebook can say once the rabbit has been seen. */
export const rangForNobody = (state: Flags): boolean => rattleNight(state)?.fate === 'low';

export type RattleDawn =
  /** At the right hedge, and it held: how often it rang, and how many of those the camera showed. */
  | { readonly kind: 'count'; readonly sector: SectorId; readonly rings: number; readonly seen: number }
  | { readonly kind: 'torn'; readonly sector: SectorId; readonly rings: number }
  /** At another hedge than the dark camera's: it rang for people he was looking at. */
  | { readonly kind: 'elsewhere'; readonly sector: SectorId; readonly rings: number }
  /** At another hedge, and the first to cross was running: not one ring. */
  | { readonly kind: 'silent'; readonly sector: SectorId }
  | { readonly kind: 'low'; readonly sector: SectorId }
  /** The idea was had and the tins never left their stake. */
  | { readonly kind: 'unstrung' };

/**
 * The sheet « At the hedge » of the dawn after the camera went: what the wire was worth, one version per outcome.
 * Without the idea there is no sheet; a night that cost no camera has none either.
 */
export function rattleDawn(state: Pick<GameState, 'phase' | 'lastNight' | 'flags'>): RattleDawn | null {
  const report = state.lastNight;
  if (state.phase !== 'morning' || !report || report.night !== ORCHARD.night || report.cameraLost === null) return null;
  const wire = report.rattle;
  if (!wire) return rattleIdea(state) ? { kind: 'unstrung' } : null;
  const { sector, rings, seen, fate } = wire;
  if (fate === 'low') return { kind: 'low', sector };
  if (sector !== report.cameraLost) return rings > 0 ? { kind: 'elsewhere', sector, rings } : { kind: 'silent', sector };
  return fate === 'torn' ? { kind: 'torn', sector, rings } : { kind: 'count', sector, rings, seen };
}
