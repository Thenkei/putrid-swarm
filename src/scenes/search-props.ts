// The painted things the search boards are played with. See docs/ART_SEARCH.md for sources and framing.

const FILES = import.meta.glob<string>('../assets/search/*.webp', { eager: true, import: 'default', query: '?url' });

export type PropName =
  | 'at-the-window' | 'first-find'
  | 'alternator' | 'amp' | 'apples' | 'barrier' | 'battery' | 'boards' | 'butt' | 'casing' | 'caster' | 'crate' | 'fridge' | 'howl-room' | 'mic' | 'street-away' | 'street-turned' | 'jerrycan' | 'muffler' | 'pan' | 'parcel'
  | 'reel' | 'rim' | 'rolls' | 'sack' | 'spools' | 'tyres' | 'weight' | 'wheel' | 'wreck-car' | 'wreck-room' | 'wrench'
  | 'bike-fork' | 'bike-room' | 'caster-mount' | 'tool-plank' | 'tool-wall'
  | 'scale-beam' | 'scale-dial' | 'haul-block' | 'haul-rock-amber' | 'haul-rock-grey' | 'haul-rock-rust' | 'chalk' | 'minitel'
  | 'apples-light' | 'apples-full' | 'sack-light' | 'sack-full' | 'casing-radio' | 'casing-siren'
  | 'fair-bolt' | 'fair-rail'
  | 'record-aisle' | 'record-cart' | 'record-sacks' | 'post-slip'
  | 'record-rain' | 'record-polka' | 'record-midnight' | 'record-disc' | 'record-baskets' | 'record-flour' | 'record-window'
  | `box-${BoxName}` | `held-${HeldName}` | `ground-${GroundName}` | `trap-${TrapPart}` | 'hand-open' | 'hand-shut'
  | RingBody | 'ring-shackle' | 'ring-part' | PinBody | 'pin-shackle' | 'pin-key' | 'pin-driver' | 'bag-back' | 'bag-front';
type BoxName =
  | 'badges' | 'bubbles' | 'can' | 'carton' | 'carton-blue' | 'carton-fragile' | 'carton-greasy' | 'carton-green' | 'carton-red' | 'carton-taped' | 'cartons'
  | 'cigars' | 'envelope' | 'evidence' | 'evidence-blue' | 'evidence-yellow' | 'evidence-teal'
  | 'folder' | 'jar' | 'kraft' | 'kraftbag' | 'metalbox' | 'shoebox' | 'tin' | 'tube' | 'urn';
type HeldName = 'chair' | 'letter' | 'nut' | 'shears' | 'wrench';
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

/** What lies on the floor is laid on the floor of the place searched; the rest, and what came out of the shed's workbench, goes on a bench. */
export const floorOf = (plate: string, spot: string): PropName =>
  `ground-${(spot === 'bench' ? undefined : FLOORS.find(place => plate.includes(`_${place}`))) ?? 'counter'}`;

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
  locker: ['box-bubbles', 'box-kraftbag', 'box-evidence', 'box-evidence-blue', 'box-evidence-yellow', 'box-evidence-teal'],
  leaflets: ['box-urn', 'box-badges', 'box-carton-red', 'box-carton-blue', 'box-carton-green', 'box-carton-fragile'],
};

/** How large each of them is next to the largest, which fills its place: a jar is no larger than half a shoebox. */
export const CONTAINER_SIZES: Readonly<Partial<Record<PropName, number>>> = {
  'box-evidence-blue': 0.84, 'box-evidence-yellow': 0.84, 'box-evidence-teal': 0.84,
  'box-tin': 0.72, 'box-jar': 0.64, 'box-cigars': 0.78, 'box-folder': 0.86,
  'box-carton-greasy': 0.92, 'box-carton-taped': 0.82, 'box-carton-blue': 0.96, 'box-carton': 0.88, 'box-carton-red': 0.94, 'box-carton-green': 0.94,
  'box-carton-fragile': 0.92, 'box-kraft': 0.8, 'box-envelope': 0.8, 'box-bubbles': 0.88, 'box-evidence': 0.84, 'box-badges': 0.86,
};

/** The padlock on each ring lock: the Mower's rusty one, the rider's with its swallow, the shop's, the Mayor's with its cockade. */
export const RING_BODIES: Readonly<Record<string, RingBody>> = {
  drawers: 'ring-lock-rust', crossbow: 'ring-lock-brass', batteries: 'ring-lock-dark', sideboard: 'ring-lock-nickel',
};
/** The padlock on each picked lock: Gérard's, the display one, the Post's. */
export const PIN_BODIES: Readonly<Record<string, PinBody>> = { locker: 'pin-lock-steel', shelves: 'pin-lock-brass', cage: 'pin-lock-yellow' };
