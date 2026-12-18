import { beatSeen } from './beats';
import { epicFlag, markEpic } from './epics';
import { pinnedInvoice } from './mechanic-invoice';
import { hasDaylight } from './stove';
import type { GameState } from './types';

/**
 * The rented film, « NUIT IV »: the one account Hugo left open himself. It was hired for a night and never taken
 * back, and the house has a single video recorder, the one that records the cameras every night over « Anniversaire
 * de Mamie ». Watching the film means taking the cameras' tape out.
 */
export const TAPE_NIGHT = 4;

/** The sleeve lies beside the tape on night four only if Hugo pocketed it at the post office. */
export function sleeveKept(state: GameState): boolean {
  return epicFlag(state, 'vhs') > 0;
}

/** The dedication applies to the postman's base points, before the combo. */
export const postmanPoints = (sleeve: boolean) => sleeve ? 400 : 200;

/** Looking at the sleeve on the parcel is enough to remember the face printed on it. */
export function sleeveSeen(state: GameState): boolean {
  return sleeveKept(state) || ((epicFlag(state, 'notes.vhs') | epicFlag(state, 'examined.vhs')) & 2) > 0;
}

/** Hugo has read the video shop's reminder taped to his desk (the notebook's `tapeCard`). */
export const tapeCardRead = (state: GameState): boolean => epicFlag(state, 'found.tapeCard') > 0;

/**
 * The card points to the trolley. A player who found the sleeve independently
 * can also retrace the visit without reading the reminder at home.
 */
export const tapeLead = (state: GameState): boolean =>
  state.day === TAPE_NIGHT && (tapeCardRead(state) || sleeveSeen(state)) && !sleeveKept(state);

/**
 * How the film left the recorder on night 4. The tape snags where everybody stops it, at the red gate of its last
 * picture, and its label has said so from the start: « Rembobiner au portail rouge ». Rewound there, it comes out and
 * the cameras' tape goes back in. Ejected there, it stops half-way out, held by its ribbon, and stays in the machine.
 * Ejected before the gate, or without being played, it never reached the place where it snags.
 */
export type TapeOutcome = 'rewound' | 'jammed' | 'early' | 'unplayed';
const OUTCOMES = ['rewound', 'jammed', 'early', 'unplayed'] as const satisfies readonly TapeOutcome[];

/** Nothing for a night 4 not yet played, and for a save from before the outcome was kept. */
export const tapeOutcome = (state: GameState): TapeOutcome | undefined => OUTCOMES[epicFlag(state, 'tapeOutcome') - 1];

/** Written as the tape stops. A night 4 played again decides it again: the last outcome is the one that counts. */
export function settleTape(state: GameState, outcome: TapeOutcome): GameState {
  return markEpic(state, 'tapeOutcome', OUTCOMES.indexOf(outcome) + 1);
}

/** The day the tape was freed, 0 while it has not been. */
const freedOn = (state: GameState): number => epicFlag(state, 'tapeFreed');

/** The film is stuck in the only recorder of the house, and the cameras' tape is on the desk beside it. */
export const tapeJammed = (state: GameState): boolean => tapeOutcome(state) === 'jammed' && freedOn(state) === 0;

/**
 * One recorder for two tapes: while the film is stuck in it the night is not recorded, and the morning has no tape
 * to rewind. Nothing else changes: not the waves, not the doors, not the shells.
 */
export const nightRecorded = (state: GameState): boolean => !tapeJammed(state);

/** Working the ribbon back in with the notebook's pencil: a quarter of an hour of daylight, like a gesture of the kitchen. */
export const TAPE_FREE_HOURS = 0.25;

/** Offered from the day after the film, for as long as the tape is stuck. */
export const canFreeTape = (state: GameState): boolean =>
  state.phase === 'day' && state.day > TAPE_NIGHT && tapeJammed(state);

/** The room remains open after 18:45, but the last quarter hour can no longer be spent. */
export const canWindTape = (state: GameState): boolean => canFreeTape(state) && hasDaylight(state, TAPE_FREE_HOURS);

/** Nothing is freed twice, before its day, or in daylight the day no longer has: the same state comes back. */
export function freeTape(state: GameState): GameState {
  if (!canWindTape(state)) return state;
  return { ...markEpic(state, 'tapeFreed', state.day), hoursLeft: Math.max(0, state.hoursLeft - TAPE_FREE_HOURS) };
}

/** What the television corner holds: the reminder on day 4, the stuck tape after it, and the tape as it was freed. */
export type TvCorner = 'card' | 'jammed' | 'freed';

/**
 * The television corner is a room of the house on day 4, when nothing in it costs or calls, and again from day 5 for
 * as long as the film is stuck in the recorder. The day it is freed keeps the room, to say what the ribbon looked like.
 */
export function tvCorner(state: GameState): TvCorner | undefined {
  if (state.day === TAPE_NIGHT) return 'card';
  if (state.day < TAPE_NIGHT) return undefined;
  if (tapeJammed(state)) return 'jammed';
  return freedOn(state) === state.day ? 'freed' : undefined;
}

/** The plaque on the house calls only while a gesture waits inside: never on day 4. */
export const tvCornerCalls = canWindTape;

/** What the recorder's sheet says at the dawn after the film: where the tape is, for whoever pressed « Lecture ». */
export type TapeMorning = 'sleeved' | 'rewound' | 'early' | 'jammed' | 'legacy';

/**
 * A tape never played has no sheet: that dawn is the busiest of the week, and its line is already in the notebook.
 * A save from before the outcome was kept reads as it always did.
 */
export function tapeMorning(state: GameState, night: number): TapeMorning | undefined {
  if (night !== TAPE_NIGHT || !epicFlag(state, 'vhsPlayed')) return undefined;
  const outcome = tapeOutcome(state);
  if (outcome === 'rewound') return sleeveKept(state) ? 'sleeved' : 'rewound';
  if (outcome === 'early' || outcome === 'jammed') return outcome;
  return outcome === undefined ? 'legacy' : undefined;
}

/**
 * Day 5, in the notebook, while Gérard's slip is nailed up with the moped on it: at the post office Hugo said of the
 * tape that it was not lost, it was at his place, and the slip says of the moped « retrouvée chez le client ». The two
 * sentences are only set side by side.
 */
export const tapeEcho = (state: GameState): boolean => sleeveSeen(state) && Boolean(pinnedInvoice(state)?.moped);

/**
 * Night 5, in the notebook, once the Mail Carrier has come: the film's regular postman had a double, and Hugo saw it
 * on screen with the sleeve in mind (the notebook's `stuntDouble`). His relief has none.
 */
export const tapeRelief = (state: GameState): boolean =>
  beatSeen(state, 'arrival:mail') && epicFlag(state, 'found.stuntDouble') > 0;
