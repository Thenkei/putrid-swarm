import { BOSS_NIGHT } from '../core/data/locations';
import { FLOWERS } from '../core/flowers';
import { mechanicAtBench } from '../core/mechanic-hours';
import { LOCATION_IDS, type GameState, type LocationId } from '../core/types';
import { drawVillageAccess } from './village-access';
import { drawVillageLife, hourOf, residentsOf, taken } from './village-life';
import { laySign, MAP_SIZE, signSheet, turnSign, type Sign } from './village-signs';

type Brush = CanvasRenderingContext2D;
type Frame = { x: number; y: number; w: number; h: number };

/** Where Hugo's steps start before each door, and the way they go: clear of the car, the fountain and the trolley. */
const doors: Record<LocationId, readonly [number, number, number]> = {
  post: [227, 242, -.9], police: [665, 219, .06], townhall: [1093, 212, .14],
  garage: [272, 437, -.52], hardware: [626, 477, .4], grocery: [1042, 481, .1], shed: [830, 754, -.68],
};

/** The letters the wind still has, over the shade the painting gives each of them on the ground. */
const flying = [[252, 243, 'letter-0'], [297, 225, 'letter-1'], [371, 224, 'letter-2'],
  [418, 246, 'letter-0'], [445, 214, 'letter-1'], [496, 226, 'letter-2']] as const;

/** What the week has left in the village, in the order it is laid. All of it stays put until something is done. */
export function weekSigns(state: GameState): Sign[] {
  const { day, flags } = state;
  const signs = residentsOf(state).flatMap(({ open }) => open ?? []);
  // The goods visible from the street follow what was actually searched.
  if (taken(state, 'hardware', 'timber')) signs.push('rack');
  if (taken(state, 'grocery', 'crates')) signs.push('crates');
  // Two tyre marks lead away from the dry patch where the truck stands when Gérard is in.
  signs.push(mechanicAtBench(state) ? 'truck' : 'marks');
  // The last stripe, then the tracks all the way out onto the road.
  if (day === BOSS_NIGHT.mower) signs.push('crooked');
  if (day > BOSS_NIGHT.mower) {
    signs.push('trail', flags[FLOWERS.laid] ? 'daisies-whole' : day > BOSS_NIGHT.mail ? 'daisies-faded' : 'daisies-fresh');
  }
  if (day >= 4) signs.push('shop');
  if (day > BOSS_NIGHT.mail) signs.push('letters');
  if (day > BOSS_NIGHT.chief) signs.push('station', 'chairs');
  return signs;
}

function clock(c: Brush, hours: number) {
  for (const [hand, turn] of [['hour', hours / 12], ['minute', hours % 1]] as const) {
    // Its shade on the dial first.
    for (const [x, y, alpha] of [[-.8, .9, .3], [0, 0, 1]] as const) {
      c.save();
      c.globalAlpha = alpha;
      c.transform(1, .14, 0, 1, 1103.2 + x, 95.2 + y); c.rotate(turn * 2 * Math.PI);
      turnSign(c, hand);
      c.restore();
    }
  }
}

function tracks(c: Brush, visits: number, [x, y, angle]: readonly [number, number, number]) {
  if (!visits) return;
  c.save();
  c.translate(x, y); c.scale(1, .62); c.rotate(angle);
  for (let i = 0; i < Math.min(7, 3 + visits); i++) {
    c.save(); c.translate((i % 2 ? 5 : -5) - i * .5, 11 * i); c.rotate(i % 2 ? .18 : -.19);
    turnSign(c, i % 2 ? 'print-right' : 'print-left');
    c.restore();
  }
  c.restore();
}

let kept: { state: GameState; canvas: HTMLCanvasElement } | undefined;

/** All of that on one sheet the size of the map, painted again only when the game has changed. */
function leftByTheWeek(state: GameState): HTMLCanvasElement | null {
  if (kept?.state === state) return kept.canvas;
  if (!signSheet()) return null;
  const canvas = kept?.canvas ?? document.createElement('canvas');
  canvas.width = MAP_SIZE.w; canvas.height = MAP_SIZE.h;
  const c = canvas.getContext('2d');
  if (!c) return null;
  c.imageSmoothingQuality = 'high';
  clock(c, hourOf(state));
  for (const id of LOCATION_IDS) tracks(c, state.locations[id].visits, doors[id]);
  for (const sign of weekSigns(state)) laySign(c, sign);
  kept = { state, canvas };
  return canvas;
}

/** Scenery never draws from the campaign RNG. */
export function drawVillageWeek(c: Brush, frame: Frame, state: GameState, t: number, opening?: ReadonlySet<LocationId>) {
  const { day } = state;
  c.save();
  c.translate(frame.x, frame.y); c.scale(frame.w / MAP_SIZE.w, frame.h / MAP_SIZE.h);
  drawVillageAccess(c, state, t, taken(state, 'grocery', 'crates'), opening);
  const left = leftByTheWeek(state);
  if (left) c.drawImage(left, 0, 0);
  drawVillageLife(c, state, t);
  if (day > BOSS_NIGHT.mail) {
    flying.forEach(([x, y, letter], i) => {
      c.save();
      c.translate(x + 4 * Math.sin(.7 * t + i), y + 2.5 * Math.sin(1.1 * t + 2 * i)); c.rotate(Math.sin(t * 2 + i) * .17);
      turnSign(c, letter);
      c.restore();
    });
  }
  if (day === BOSS_NIGHT.chief) {
    c.save(); c.globalAlpha = .68 + .28 * Math.sin(t * 3); laySign(c, 'beacon'); c.restore();
  }
  if (day > BOSS_NIGHT.mechanic) {
    // Wind takes smoke out of the bay and carries it over the roof.
    for (let i = 0; i < 20; i++) {
      const u = (i / 20 + t * .11) % 1;
      const x = 328.5 + u * 104.7 + Math.sin(u * 11 + t) * 14.4, y = 403 - 248.6 * u, r = 20.9 + u * 68;
      const smoke = c.createRadialGradient(x, y, 0, x, y, r);
      smoke.addColorStop(0, 'rgba(43,39,39,' + (.6 * (1 - u)) + ')'); smoke.addColorStop(1, '#37323400');
      c.fillStyle = smoke; c.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }
  c.fillStyle = 'rgba(28,38,51,' + (day - 1) * .048 + ')';
  c.fillRect(0, 0, MAP_SIZE.w, MAP_SIZE.h);
  c.restore();
}
