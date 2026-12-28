// Moments the night stops for: a neighbour walking in, the crossbow explained once, the detector set against a dead screen,
// the town hall siren's call, the tins on their wire the first time they ring.
// Each is a list of steps
// read off the strings; a later line is one more step here, shown only once something was found by day.
// Whether a moment was seen lives in the run's flags, so a night played again after a defeat knows it too.

import { FLOWERS } from './flowers';
import { crossbowReady } from './crossbow';
import { SLIP_BACK_FLAG } from './registered-letter';
import { SIREN_MAYOR_FLAG } from './siren';
import type { GameState, NeighborId } from './types';

/** A flag of the run (`GameState.flags`), set to at least `atLeast` (1 when left out); of several flags, any one. */
export interface FlagTest {
  readonly flag: string | readonly string[];
  readonly atLeast?: number;
}

/** A line written under a page's text, kept only when its flags allow. */
export interface BeatLine {
  readonly text: string;
  readonly when?: FlagTest;
  readonly unless?: FlagTest;
}

/**
 * One page of a moment. Text is named by its path in the strings (`'neighbor.mower.boss'`), so French and
 * English stay in the string tables; `voice` is a recorded line (`'vo_boss_mower'`), said once and written
 * under the title; `portrait` an image of the asset manifest. `camera` writes which camera it happens on;
 * `point` lights up a control of the desk while the page is read.
 */
export interface BeatStep {
  readonly title?: string;
  readonly text?: string;
  readonly voice?: string;
  readonly portrait?: string;
  readonly camera?: true;
  readonly point?: 'crossbow' | 'detector';
  /** Lines under the text, on the same page. */
  readonly more?: readonly BeatLine[];
  /** Shown only when this holds… */
  readonly when?: FlagTest;
  /** …and only when this does not. */
  readonly unless?: FlagTest;
}

/** The whole moment, and the one card shown when it comes round again (a night replayed). */
export interface Beat {
  readonly full: readonly BeatStep[];
  readonly again: readonly BeatStep[];
}

export type BeatId = 'crossbow' | 'garden' | 'detector' | 'siren' | 'rattle' | 'rattle.low' | `arrival:${NeighborId}`;

/** A neighbour met alive at his place on that day, as `travelTo` (core/game.ts) counts it. */
const met = (boss: NeighborId, day: number): string => `met:${boss}:${day}`;

/**
 * What each neighbour's « si… » line recalls, as the run already keeps it. A save from before a flag existed simply
 * does not show the line.
 */
export const ARRIVAL_RECALLS: Readonly<Record<NeighborId, FlagTest>> = {
  // « Je vous ai écrit » on day 1, « Vous l’avez reçue, ma lettre ? » on day 2.
  mower: { flag: [met('mower', 1), met('mower', 2)] },
  // The moped came home with Hugo (core/epics.ts unloadMoped); by night 4 it can only have left by then.
  mechanic: { flag: 'epic.moped' },
  // « Pas au guichet. Au portail » is her note of day 4 only (core/neighbor-day.ts mailDayNote): met on day 5 alone, she never said it.
  mail: { flag: met('mail', 4) },
  // He missed the seal at a later visit and wrote « Se rendre chemin du lavoir » (core/crossbow-search.ts recordSealMissed).
  // A seal broken at his last visit before his night was never missed: the register holds no such line.
  chief: { flag: 'crossbow:missed' },
  // Her last day's note hands Hugo the proxy: met at the town hall on day 7.
  mayor: { flag: met('mayor', 7) },
};

/**
 * What else a neighbour's account page recalls, each line under its own flag. Gérard answered the horn only
 * when the battery actually changed hands. La Factrice: the small print on the
 * back of her delivery slip, for whoever turned it over by day (core/registered-letter.ts). It is the night's
 * criterion, said on a page the night already stops for, a few seconds before she waits.
 */
export const ARRIVAL_MORE: Readonly<Partial<Record<NeighborId, readonly BeatLine[]>>> = {
  mechanic: [
    { text: 'beat.arrival.mechanic.battery', when: { flag: 'road:battery' } },
  ],
  mail: [
    { text: 'beat.arrival.mail.back', when: { flag: SLIP_BACK_FLAG } },
    { text: 'beat.arrival.mail.flowers', when: { flag: FLOWERS.laid } },
    { text: 'beat.arrival.mail.daisy', when: { flag: FLOWERS.asked }, unless: { flag: FLOWERS.laid } },
  ],
};

// Keep the dance on the camera page. The account already carries the slip and the flower count.
export const MAIL_STEPS: readonly BeatLine[] = [
  { text: 'beat.arrival.mail.step', when: { flag: 'dance:posted' } },
  { text: 'beat.arrival.mail.reply', when: { flag: 'dance:asked' }, unless: { flag: 'dance:posted' } },
  { text: 'beat.arrival.mail.unsaid', when: { flag: 'dance:carried' }, unless: { flag: 'dance:asked' } },
];
const name = (boss: NeighborId): BeatStep => ({ title: `enemy.${boss}`, camera: true, text: `beat.arrival.${boss}.see`,
  ...(boss === 'mail' && { more: MAIL_STEPS }) });
const account = (boss: NeighborId): BeatStep =>
  ({ title: `enemy.${boss}`, text: `beat.arrival.${boss}.account`, more: [{ text: `beat.arrival.${boss}.if`, when: ARRIVAL_RECALLS[boss] }, ...(ARRIVAL_MORE[boss] ?? [])] });
const sighting = (boss: NeighborId): BeatStep => ({ title: `enemy.${boss}`, voice: `vo_boss_${boss}` });
const tip = (boss: NeighborId): BeatStep => ({ title: `enemy.${boss}`, portrait: `por_${boss}_infected`, text: `neighbor.${boss}.boss` });
const arrival = (boss: NeighborId): Beat => ({ full: [name(boss), account(boss), sighting(boss), tip(boss)], again: [tip(boss)] });
const chiefCue: BeatStep = { title: 'enemy.chief', camera: true, text: 'beat.arrival.chief.tip' };

/**
 * A neighbour comes in: his name and what the camera shows, the account he comes to settle (and under it what Hugo saw
 * of it by day), what Hugo says on seeing him, and what he does now. A night played again shows only the last.
 */
export const ARRIVALS: Readonly<Record<NeighborId, Beat>> = {
  mower: arrival('mower'),
  mechanic: arrival('mechanic'),
  mail: arrival('mail'),
  chief: { full: [chiefCue], again: [chiefCue] },
  mayor: arrival('mayor'),
};

/** The first night with the crossbow and its bolts at the desk, before anything comes. Once a run. */
export const CROSSBOW_BEAT: Beat = {
  full: [
    { title: 'beat.crossbow.title', portrait: 'plate_crossbow', text: 'beat.crossbow.bolts' },
    { title: 'beat.crossbow.title', text: 'beat.crossbow.sortie', point: 'crossbow' },
    { title: 'beat.crossbow.title', text: 'beat.crossbow.hits' },
  ],
  again: [],
};

/**
 * The man at the wicket on the night of the gardens, before the choice: who he is (and, once the photograph was found,
 * that it was his), then what stands between him and his kitchen and why it matters. Read on the window page of
 * that night (scenes/epic-night.ts), which goes on to say how he is guided. Once a run.
 */
export const GARDEN_BEAT: Beat = {
  full: [
    { text: 'beat.garden.friend', more: [{ text: 'beat.garden.print', when: { flag: 'epic.photo' } }] },
    { text: 'beat.garden.gardens', more: [{ text: 'beat.garden.watch' }] },
  ],
  again: [],
};

/**
 * The orchard camera goes dark on night 2 with the Chief's detector on the desk: one page over that camera's last
 * picture. Hugo says the line he always said when it went (the page says it, instead of it being said over the
 * action), then what the detector does, and under it its limit and the gesture, with the scan button lit in the frame.
 * No advice on when: that is the player's part. Once a run; a night played again goes back to the plain banner.
 */
export const DETECTOR_BEAT: Beat = {
  full: [{ title: 'night.detector.title', camera: true, voice: 'vo_cam_lost', text: 'beat.detector.dead', more: [{ text: 'beat.detector.rule' }], point: 'detector' }],
  again: [],
};

/**
 * The siren's call (core/siren.ts), at the start of the wave whose walkers it turns: two pages over the camera of
 * the side they were coming by. He presses the red button; then the rule is shown, habit before noise (the first
 * cycle is the test, and nobody stirs), with what Hugo says, and under it the two limits nothing said before: only
 * the ones who walk, and once. On night 7, with the Mayor in the yard as it sounds, one line more: she lowers her
 * megaphone because she always has, not because anybody asked. The side is in the banner that follows: pages take
 * no variables. A night played again shows one card.
 */
export const SIREN_BEAT: Beat = {
  full: [
    { title: 'siren.title', camera: true, text: 'beat.siren.press' },
    { title: 'siren.title', voice: 'vo_siren_call', text: 'beat.siren.turn', more: [{ text: 'beat.siren.mayor', when: { flag: SIREN_MAYOR_FLAG } }, { text: 'beat.siren.rule' }] },
  ],
  again: [{ title: 'siren.title', text: 'beat.siren.again' }],
};

/**
 * The tins on their wire (core/rattle.ts), the first time they ring in a run: one page over the camera of that hedge
 * while it still has its picture, so whoever rang is seen before the ear has to do without the eye. It says what the
 * wire does and, under it, the limit before it serves: it counts those who come in, it follows nobody, and what runs
 * will not stop for it. The hedge is named by the page's `{sector}` (scenes/night.ts). A night played again shows nothing.
 */
export const RATTLE_BEAT: Beat = {
  full: [{ title: 'beat.rattle.title', camera: true, text: 'beat.rattle.ring', more: [{ text: 'beat.rattle.limit' }] }],
  again: [],
};

/**
 * The wire strung at ankle height at the orchard: it rings at nightfall, in the quiet before the first wave, and the
 * camera shows the wire in the grass and nobody. The wrong turn says why it was wrong without saying who: the
 * morning in the orchard does. Once a run, apart from the page above: a day taken again can still earn that one.
 */
export const RATTLE_LOW_BEAT: Beat = {
  full: [{ title: 'beat.rattle.title', camera: true, text: 'beat.rattle.nobody', more: [{ text: 'beat.rattle.low' }] }],
  again: [],
};

export const beatOf = (id: BeatId): Beat =>
  (id === 'crossbow' ? CROSSBOW_BEAT : id === 'garden' ? GARDEN_BEAT : id === 'detector' ? DETECTOR_BEAT : id === 'siren' ? SIREN_BEAT
    : id === 'rattle' ? RATTLE_BEAT : id === 'rattle.low' ? RATTLE_LOW_BEAT
    : ARRIVALS[id.slice('arrival:'.length) as NeighborId]);

const flagKey = (id: BeatId): string => `beat:${id}`;

export const beatSeen = (state: Pick<GameState, 'flags'>, id: BeatId): boolean => (state.flags[flagKey(id)] ?? 0) > 0;

export function withBeatSeen(state: GameState, id: BeatId): GameState {
  return beatSeen(state, id) ? state : { ...state, flags: { ...state.flags, [flagKey(id)]: 1 } };
}

/** A lost night replayed from its evening keeps the moments that night already showed: they come back short. */
export function keepBeatsSeen(evening: GameState, lost: Pick<GameState, 'flags'>): GameState {
  const seen = Object.entries(lost.flags).filter(([key, value]) => key.startsWith('beat:') && value > 0 && !((evening.flags[key] ?? 0) > 0));
  return seen.length === 0 ? evening : { ...evening, flags: { ...evening.flags, ...Object.fromEntries(seen) } };
}

const holds = (flags: GameState['flags'], test: FlagTest): boolean =>
  (typeof test.flag === 'string' ? [test.flag] : test.flag).some(flag => (flags[flag] ?? 0) >= (test.atLeast ?? 1));

export function chiefNotebookNotes(state: Pick<GameState, 'flags'>, entry: { see: string; account: string; if: string }): string[] {
  if (!beatSeen(state, 'arrival:chief')) return [];
  const notes = [entry.see, entry.account];
  if (holds(state.flags, ARRIVAL_RECALLS.chief)) notes.push(entry.if);
  return notes;
}

const allowed = (flags: GameState['flags'], shown: Pick<BeatStep, 'when' | 'unless'>): boolean =>
  (!shown.when || holds(flags, shown.when)) && (!shown.unless || !holds(flags, shown.unless));

/**
 * The pages to show tonight: the whole moment the first time, its short card after, each page and each line under
 * its text kept only if its flags allow.
 */
export function beatSteps(state: Pick<GameState, 'flags'>, id: BeatId, beat: Beat = beatOf(id)): readonly BeatStep[] {
  return (beatSeen(state, id) ? beat.again : beat.full)
    .filter(step => allowed(state.flags, step))
    .map(step => (step.more ? { ...step, more: step.more.filter(line => allowed(state.flags, line)) } : step));
}

/** The detector is explained the one time a camera goes dark with it on the desk, battery or not (the button says which). */
export const detectorBeatDue = (state: Pick<GameState, 'flags'>, onDesk: boolean): boolean => onDesk && !beatSeen(state, 'detector');

/** The crossbow is explained the first night it is at the desk with a bolt to shoot. */
export const crossbowBeatDue = (state: Pick<GameState, 'locations' | 'flags'>): boolean => crossbowReady(state) && !beatSeen(state, 'crossbow');

/** Where Hugo is when a neighbour comes in, as the desk sees it. */
export interface Watch {
  /** Defending the house from inside, or out at an opening with the crossbow. */
  readonly away: boolean;
  /** A sequence of the night has the screen (the moped, the moon, the relay), even one that lets the night run. */
  readonly insert: boolean;
  /** The first night's lesson is holding the desk. */
  readonly coaching: boolean;
  /** The night is decided. */
  readonly over: boolean;
}

/**
 * A neighbour's arrival is seen on the monitor, so it waits until Hugo is back at it with nothing else on screen.
 * Meanwhile the neighbour walks on: the hold never takes time from the night or gives any.
 */
export const arrivalShowsNow = (watch: Watch): boolean => !watch.away && !watch.insert && !watch.coaching && !watch.over;

/** Reads a string by its path in a string table; undefined when the path does not end on a string. */
export function textAt(table: unknown, path: string): string | undefined {
  let node: unknown = table;
  for (const key of path.split('.')) {
    if (typeof node !== 'object' || node === null) return undefined;
    node = (node as Record<string, unknown>)[key];
  }
  return typeof node === 'string' ? node : undefined;
}
