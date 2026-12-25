// The painted things the search boards are played with. docs/ART_SEARCH.md lists each file with the prompt that
// would paint its final version: a new picture under the same name and size replaces the one here.

const FILES = import.meta.glob<string>('../assets/search/*.webp', { eager: true, import: 'default', query: '?url' });

export type PropName =
  | 'alternator' | 'amp' | 'apples' | 'barrier' | 'battery' | 'boards' | 'butt' | 'caster' | 'crate' | 'fridge' | 'howl-room' | 'mic' | 'street-away' | 'street-turned' | 'hand' | 'jerrycan' | 'muffler' | 'pan' | 'parcel'
  | 'rim' | 'rolls' | 'sack' | 'spools' | 'tyres' | 'weight' | 'wheel' | 'wreck-car' | 'wreck-room' | 'wrench'
  | `box-${BoxName}` | `held-${HeldName}` | `ground-${GroundName}` | `trap-${TrapPart}` | 'hand-open' | 'hand-shut'
  | RingBody | 'ring-shackle' | 'ring-part' | PinBody | 'pin-shackle' | 'pin-key' | 'pin-driver' | 'bag-back' | 'bag-front';
type BoxName =
  | 'badges' | 'bubbles' | 'can' | 'carton' | 'carton-blue' | 'carton-fragile' | 'carton-greasy' | 'carton-green' | 'carton-red' | 'carton-taped' | 'cartons'
  | 'cigars' | 'envelope' | 'evidence' | 'folder' | 'jar' | 'kraft' | 'kraftbag' | 'metalbox' | 'shoebox' | 'tin' | 'tube' | 'urn';
type HeldName = 'chair' | 'wrench';
type TrapPart = 'bin' | 'bin-lid' | 'bunk' | 'bunk-wall' | 'stamp' | 'stamp-head' | 'till' | 'till-drawer' | 'vice' | 'vice-jaw';
/** The body of a ring padlock, and of a key lock cut open. */
export type RingBody = `ring-lock-${'brass' | 'dark' | 'nickel' | 'rust'}`;
export type PinBody = `pin-lock-${'brass' | 'steel' | 'yellow'}`;
const FLOORS = ['grocery', 'hardware', 'police', 'shed', 'townhall'] as const;
type GroundName = typeof FLOORS[number] | 'bench' | 'counter' | 'drawer';

export function prop(name: PropName): string {
  const url = FILES[`../assets/search/${name}.webp`];
  if (!url) throw new Error(`no search prop named ${name}`);
  return url;
}
export const cssProp = (name: PropName): string => `url("${prop(name)}")`;

/** What lies on the floor is laid on the floor of the place searched; the rest goes on a bench. */
export const floorOf = (plate: string): PropName => `ground-${FLOORS.find(place => plate.includes(`_${place}`)) ?? 'counter'}`;

/** What turns under the hand in a `spin` catch: the trolley's wheel at the grocer's, the bicycle's at the Post. */
export const wheelOf = (plate: string): PropName => plate.includes('_grocery') ? 'caster' : 'wheel';

let warmed = false;
/** Fetches them ahead of the first search, once the game is idle: a board never opens on empty frames. */
export function warmProps(): void {
  if (warmed || typeof Image === 'undefined') return;
  warmed = true;
  const load = (): void => { for (const url of Object.values(FILES)) new Image().src = url; };
  if ('requestIdleCallback' in window) requestIdleCallback(load, { timeout: 4000 });
  else setTimeout(load, 1500);
}

type Six<T> = readonly [T, T, T, T, T, T];
/** The containers of each rummage, in the order its spot names them (i18n/scavenge-*.ts). */
export const CONTAINERS: Readonly<Record<string, Six<PropName>>> = {
  bench: ['box-tin', 'box-jar', 'box-cigars', 'box-shoebox', 'sack', 'box-folder'],
  shelves: ['box-metalbox', 'box-can', 'box-carton-greasy', 'box-carton-taped', 'box-carton-blue', 'box-carton'],
  parcels: ['box-tin', 'box-carton-fragile', 'box-kraft', 'box-envelope', 'parcel', 'box-tube'],
  locker: ['box-bubbles', 'box-kraftbag', 'box-evidence', 'box-evidence', 'box-evidence', 'box-evidence'],
  leaflets: ['box-urn', 'box-badges', 'box-carton-red', 'box-carton-blue', 'box-carton-green', 'box-carton-fragile'],
};

/** The padlock on each ring lock: the Mower's rusty one, the rider's with its swallow, the shop's, the Mayor's with its cockade. */
export const RING_BODIES: Readonly<Record<string, RingBody>> = {
  drawers: 'ring-lock-rust', crossbow: 'ring-lock-brass', batteries: 'ring-lock-dark', sideboard: 'ring-lock-nickel',
};
/** The padlock on each picked lock: Gérard's, the display one, the Post's. */
export const PIN_BODIES: Readonly<Record<string, PinBody>> = { locker: 'pin-lock-steel', shelves: 'pin-lock-brass', cage: 'pin-lock-yellow' };

/** What swings in each `swing` catch, the room it takes around the line the hand is judged by, and how far under the pivot it starts. */
export interface HeldThing {
  readonly art: PropName;
  readonly width: number;
  readonly height: number;
  readonly top: number;
}
export const HELD: Readonly<Record<string, HeldThing>> = {
  toolwall: { art: 'held-wrench', width: 32, height: 144, top: -4 },
  chairs: { art: 'held-chair', width: 66, height: 92, top: 48 },
};
