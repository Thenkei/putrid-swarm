/**
 * The painted moves the yard's devices force on the infected (tools/infected-moves.py). This module holds what the
 * renderer needs to pick their cels; src/render/infected.ts draws them.
 */

import layout from './infected-moves.json';

/** The Chief's postures in a floodlight, each a walk atlas laid out like his own (`mob_gait_chief`). */
export type ChiefPosture = 'raise' | 'exposed';
export const chiefPostureAssetKey = (posture: ChiefPosture): string => `mob_gait_chief_${posture}`;

/** How long the Chief takes to raise his forearm and drop his shield when the light catches him, and back. */
export const CHIEF_POSTURE_SECONDS = 0.36;

interface LightTrack { lit: boolean; from: number; at: number }
const lightTracks = new Map<number, LightTrack>();

/**
 * How far the Chief is into his dazzled posture at `time`: 0 behind his shield, 1 shading his eyes. The simulation
 * only says whether he is lit; the renderer remembers when that changed and plays the passage between the two over
 * CHIEF_POSTURE_SECONDS, turning back from wherever it is when the light changes again. Reduced motion has no passage.
 */
export function chiefPostureAt(id: number, lit: boolean, time: number, reduced: boolean): number {
  const target = lit ? 1 : 0;
  let track = lightTracks.get(id);
  // A clock that went back is another night (or another scene): he starts settled.
  if (!track || time < track.at - 1e-6) {
    track = { lit, from: target, at: -Infinity };
    lightTracks.set(id, track);
  }
  const current = (t: LightTrack) => {
    const done = Math.min(1, Math.max(0, (time - t.at) / CHIEF_POSTURE_SECONDS));
    return t.from + ((t.lit ? 1 : 0) - t.from) * done;
  };
  if (track.lit !== lit) {
    const from = current(track);
    track = { lit, from, at: time };
    lightTracks.set(id, track);
  }
  if (reduced) return target;
  return current(track);
}

/** The painted posture for a passage at `progress` (chiefPostureAt), or undefined for his own walk. */
export function chiefPostureCel(progress: number): ChiefPosture | undefined {
  return progress < 1 / 3 ? undefined : progress < 2 / 3 ? 'raise' : 'exposed';
}

/** The deer's leap over a fence: 15 painted cels laid out like its gallop (`mob_vault_deer`), key k on cel 2k. */
export const VAULT_ASSET = 'mob_vault_deer';
export const VAULT_CELS = 15;
/** Gallop phases of the cel it leaves the ground from and of the one it lands on (tools/infected-moves.py). */
export const VAULT_FROM = 6 / 16, VAULT_TO = 0;
/**
 * Where in the vault (its share of the distance the simulation gives it) each painted key is reached. Before the
 * first it gallops on into the cel the leap starts from; after the last it gallops on from the cel it lands on to
 * where its stride has got to by then. Key 1 is the take-off and key 6 the touch-down: the arc goes between them.
 */
const VAULT_KEYS = [0.12, 0.2, 0.32, 0.46, 0.6, 0.72, 0.8, 0.88] as const;
const TAKE_OFF = VAULT_KEYS[1], TOUCH_DOWN = VAULT_KEYS[6];

export type VaultMoment =
  | { readonly gait: number; readonly toward?: undefined }
  /** `cel` of the painted leap, `air` how high in its arc (0 on the ground, 1 at the top), `toward` 0 leaving and 1 landing. */
  | { readonly cel: number; readonly air: number; readonly toward: number };

/** What the leap shows at `progress`, for a gallop at phase `start` when it began and `end` when it ends. */
export function vaultMoment(progress: number, start: number, end: number): VaultMoment {
  const first = VAULT_KEYS[0], last = VAULT_KEYS[VAULT_KEYS.length - 1]!;
  const wrap = (x: number) => ((x % 1) + 1) % 1;
  if (progress < first) return { gait: wrap(start + wrap(VAULT_FROM - start) * progress / first) };
  if (progress >= last) return { gait: wrap(VAULT_TO + wrap(end - VAULT_TO) * (progress - last) / (1 - last)) };
  const k = VAULT_KEYS.findIndex((at, i) => progress < VAULT_KEYS[i + 1]!);
  const t = (progress - VAULT_KEYS[k]!) / (VAULT_KEYS[k + 1]! - VAULT_KEYS[k]!);
  const air = progress <= TAKE_OFF || progress >= TOUCH_DOWN ? 0 : Math.sin(Math.PI * (progress - TAKE_OFF) / (TOUCH_DOWN - TAKE_OFF));
  return { cel: Math.min(VAULT_CELS - 1, Math.round(2 * (k + t))), air, toward: (progress - first) / (last - first) };
}

/**
 * The runner and the dog crawling under a log (`mob_crawl_<type>`, cels as wide as a blow's): per view, going down
 * from their run (CRAWL_DOWN cels), the crawl cycle (CRAWL_CYCLE), getting back up into the run (CRAWL_UP), in a block of
 * CRAWL_SLOTS cels. Going down starts on the run's first cel and getting up ends on it.
 */
export const crawlAssetKey = (type: string): string => `mob_crawl_${type}`;
/**
 * How far a crawl cel moves, in standing heights and at full depth, so that the supporting limbs stand on the ground
 * point as the older crawl paintings' did (tools/infected-moves.py writes it), or undefined for a type without one.
 */
export function crawlMount(type: string, front: boolean): readonly [number, number] | undefined {
  const mount = (layout.crawl?.mount as Partial<Record<string, Record<'front' | 'back', number[]>>> | undefined)?.[type]?.[front ? 'front' : 'back'];
  return mount && [mount[0]!, mount[1]!];
}
export const CRAWL_DOWN = 7, CRAWL_CYCLE = 16, CRAWL_UP = 7, CRAWL_SLOTS = 32, CRAWL_COLUMNS = 8;
/** Grid cells the body goes forward in one crawl cycle (two strokes), so that a planted hand or paw holds. */
export const CRAWL_STRIDE: Readonly<Partial<Record<string, number>>> = { runner: 0.68, dog: 0.83 };
/** Shares of going down spent running on into the run's first cel, and of getting up spent crawling into the
 * cycle's first cel and running out of the run's first cel into the stride reached. */
const RUN_IN = 0.25, CRAWL_OUT = 0.2, RUN_OUT = 0.85;

export type CrawlMoment = { readonly gait: number; readonly cel?: undefined } | { readonly cel: number };

const crawlStarts = new Map<number, number>();

/** Phase of the crawl cycle at `travel`: 0 on the cel going down ends on, counted from where the crawler got down. */
function crawlPhase(id: number, type: string, travel: number, low: boolean): number {
  let start = crawlStarts.get(id);
  if (start === undefined || travel < start) {
    start = travel;
    if (low) crawlStarts.set(id, start);
  }
  return (((travel - start) / (CRAWL_STRIDE[type] ?? 0.7)) % 1 + 1) % 1;
}

/**
 * What a crawler shows: `depth` is how far down it is (the simulation's crawlDepth), `crawling` whether it is going
 * under (rather than getting up), `held` whether something holds it where it is, `run` the phase its run would be at.
 */
export function crawlMoment(id: number, type: string, depth: number, crawling: boolean, held: boolean, travel: number, run: number): CrawlMoment {
  if (depth <= 0) {
    crawlStarts.delete(id);
    return { gait: run };
  }
  const cycle = (phase: number) => ({ cel: CRAWL_DOWN + Math.min(CRAWL_CYCLE - 1, Math.floor(phase * CRAWL_CYCLE)) });
  if (depth >= 1) return cycle(crawlPhase(id, type, travel, true));
  if (crawling || held) {
    crawlStarts.delete(id);
    if (depth < RUN_IN) return held ? { cel: 0 } : { gait: run + (1 - run) * depth / RUN_IN };
    return { cel: Math.round((depth - RUN_IN) / (1 - RUN_IN) * (CRAWL_DOWN - 1)) };
  }
  // Getting up: crawl on into the cycle's first cel, rise on the painted cels, run on into the stride reached.
  const up = 1 - depth;
  if (up < CRAWL_OUT) {
    const phase = crawlPhase(id, type, travel, false);
    return cycle(Math.min(0.999, phase + (1 - phase) * up / CRAWL_OUT));
  }
  if (up < RUN_OUT) return { cel: CRAWL_DOWN + CRAWL_CYCLE + Math.round((up - CRAWL_OUT) / (RUN_OUT - CRAWL_OUT) * (CRAWL_UP - 1)) };
  return { gait: run * (up - RUN_OUT) / (1 - RUN_OUT) };
}

/**
 * The common infected flinching from a floodlight (`mob_flinch_<type>`, laid out like a gait atlas): per view, from
 * the walk cel with the left foot forward, then from the one with the right foot forward, that cel and three painted
 * keys (startled, shielding the eyes, squinting as the arm lowers), the feet held where the walk cel has them.
 */
export const flinchAssetKey = (type: string): string => `mob_flinch_${type}`;
export const FLINCH_TYPES: readonly string[] = ['shambler', 'runner', 'brute'];
/** Gait phases of the walk cels the flinch starts from (tools/infected-moves.py). */
const FLINCH_FROM = [0, 0.5] as const;
const FLINCH_KEYS = 3;
/** When each key comes up after the light catches them (the glare lasts 0.4 s): startled, shielding, squinting, startled. */
const FLINCH_TIMES: readonly (readonly [number, number])[] = [[0.05, 1], [0.22, 2], [0.31, 3], [0.37, 1]];

const flinchSides = new Map<number, { at: number; side: number }>();

/**
 * The cel of the flinch `age` seconds after the light caught it (`at`), for a walker at gait `phase`: the side is the
 * walk cel nearest the stride it was on when the light caught it, kept until the flinch is over. Undefined once the
 * flinch has played: back to the walk.
 */
export function flinchCel(id: number, at: number, age: number, phase: number): number | undefined {
  const key = FLINCH_TIMES.find(([until]) => age < until)?.[1];
  if (key === undefined) {
    flinchSides.delete(id);
    return undefined;
  }
  let held = flinchSides.get(id);
  if (!held || held.at !== at) {
    const distance = (from: number) => Math.min(((phase - from) % 1 + 1) % 1, ((from - phase) % 1 + 1) % 1);
    held = { at, side: distance(FLINCH_FROM[0]) <= distance(FLINCH_FROM[1]) ? 0 : 1 };
    flinchSides.set(id, held);
  }
  return held.side * (FLINCH_KEYS + 1) + key;
}

/**
 * The common infected struggling under a net (`mob_struggle_<type>`, laid out like a gait atlas): per view, the walk
 * cel it was caught on, stopping short, then a loop of STRUGGLE_LOOP cels (six painted keys and their in-betweens).
 */
export const struggleAssetKey = (type: string): string => `mob_struggle_${type}`;
export const STRUGGLE_TYPES: readonly string[] = ['shambler', 'runner', 'brute', 'dog', 'boar', 'deer'];
const STRUGGLE_STOP = 1, STRUGGLE_FIRST = 2, STRUGGLE_LOOP = 12;
/** How long it takes to stop short, how long one loop of the struggle lasts, and how long before the net lets go
 * it stands on the stopping key again, ready to walk on. */
const STOP_SECONDS = 0.16, LOOP_SECONDS = 0.96, RELEASE_SECONDS = 0.1;

const netHolds = new Map<number, { peak: number; last: number }>();

/**
 * The cel of the struggle for a creature held `held` more seconds (the simulation's nettedFor). The renderer keeps
 * the hold it saw when the net caught it, so the time since is that peak minus what is left.
 */
export function struggleCel(id: number, held: number): number {
  let hold = netHolds.get(id);
  // A hold that grows is a new net: it starts over.
  if (!hold || held > hold.last + 1e-6) hold = { peak: held, last: held };
  hold.last = held;
  netHolds.set(id, hold);
  const since = hold.peak - held;
  if (since < STOP_SECONDS || held < RELEASE_SECONDS) return STRUGGLE_STOP;
  const loop = ((since - STOP_SECONDS) / LOOP_SECONDS) % 1;
  return STRUGGLE_FIRST + Math.min(STRUGGLE_LOOP - 1, Math.floor(loop * STRUGGLE_LOOP));
}

/** Forgets the hold of a creature the net has let go. */
export function struggleOver(id: number): void {
  netHolds.delete(id);
}

/**
 * The shamblers of the Chief's file (`mob_file_shambler`, laid out like a gait atlas): per view, their walk's first
 * cel and the three keys of their brace behind his shield (lowering, braced, straining), then that cel again and the
 * three keys of their turn (in profile, three-quarters round, square on).
 */
export const FILE_ASSET = 'mob_file_shambler';
const BRACE_FROM = 0, TURN_PROFILE = 5, TURN_ROUND = 6, TURN_SQUARE = 7;

/** The brace cel for how far into it (`press`, 0 to 1) and how long into the Chief's watch (`age`, seconds). */
export function braceCel(press: number, age: number): number | undefined {
  if (press < 0.2) return undefined;
  if (press < 0.6) return BRACE_FROM + 1;
  return age < 0.5 ? BRACE_FROM + 2 : BRACE_FROM + 3;
}

/** How long a follower of the file takes to turn round when the Chief changes heading, on two cels. */
export const FILE_TURN_SECONDS = 0.24;
interface Heading { front: boolean; flip: boolean }
const headings = new Map<number, Heading & { seen: number; from?: Heading; at: number }>();

export type FileTurn = Heading & { readonly cel: number };

/**
 * The cel a follower shows while it turns, and the view it is drawn in, or undefined when it is not turning. The
 * renderer remembers the view each follower was drawn in: a change from the front to the back (or back) turns it
 * through its profile and three-quarters round, painted in the view it turns from; a change of side only turns it
 * through its square-on cel, from the side it had to the side it takes. A follower not seen for a moment starts settled.
 */
export function fileTurn(id: number, front: boolean, flip: boolean, time: number): FileTurn | undefined {
  let track = headings.get(id);
  if (!track || time < track.seen - 1e-6 || time - track.seen > 0.2) track = { front, flip, seen: time, at: -Infinity };
  if (track.front !== front || track.flip !== flip) track = { front, flip, seen: time, at: time, from: { front: track.front, flip: track.flip } };
  track.seen = time;
  headings.set(id, track);
  const age = time - track.at;
  const from = track.from;
  if (!from || age >= FILE_TURN_SECONDS) return undefined;
  const first = age < FILE_TURN_SECONDS / 2;
  if (from.front !== front) return { ...from, cel: first ? TURN_PROFILE : TURN_ROUND };
  return { front, flip: first ? from.flip : flip, cel: TURN_SQUARE };
}
