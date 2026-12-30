import { BOSS_NIGHT, DAY_HOURS, DAY_START_HOUR, LOCATIONS } from '../core/data/locations';
import { MIGRATION_NIGHT } from '../core/data/waves';
import { mechanicAtBench } from '../core/mechanic-hours';
import { spareOffered } from '../core/stove';
import { LOCATION_IDS, type GameState, type LocationId } from '../core/types';
import { drawAnimal } from './life-art';
import { smoothstep } from './noise';
import { dancePoster } from './village-access';
import { laySign, type Sign } from './village-signs';

type Brush = CanvasRenderingContext2D;

export const hourOf = (state: GameState): number => DAY_START_HOUR + DAY_HOURS - state.hoursLeft;
export const taken = (state: GameState, id: LocationId, key: string): boolean =>
  state.locations[id].searched.some(i => LOCATIONS[id].spots[i]?.key === key);

export function villageResident(state: GameState, id: LocationId) {
  const { neighbor, unlockDay } = LOCATIONS[id];
  if (!neighbor || state.day < unlockDay || state.day > BOSS_NIGHT[neighbor]) return null;
  if (neighbor === 'mechanic' && !mechanicAtBench(state)) return null;
  // On Monday she is at the gate and then out on her round.
  if (neighbor === 'mail' && state.day === 2 && !state.flags['road:mail'] && !state.flags['fm:passed:mail']) return null;
  return neighbor;
}

interface Spot {
  /** The window thrown open there, and the lamp behind it. */
  readonly open?: Sign;
  readonly glow?: readonly [number, number, number];
  /** Turned one way, then the other once Hugo has seen them that day. */
  readonly figure: readonly [Sign, Sign];
  /** How far it is from the window the figure was painted at. */
  readonly dx?: number;
  readonly dy?: number;
}

const MOWER = ['mower-1', 'mower-1-back'] as const, CHIEF = ['chief-1', 'chief-1-back'] as const;

/** Moving between rooms and the bench changes which part of the building is occupied. */
function spotOf(id: LocationId, hours: number): Spot | null {
  switch (id) {
    case 'post': return { open: 'post-1', glow: [204, 203, 13], figure: ['mail-1', 'mail-1-back'] };
    case 'garage': return { figure: ['gerard', 'gerard-back'] };
    case 'shed': return hours < 12 ? { open: 'home-1', glow: [741, 600, 16], figure: MOWER }
      : { open: 'home-2', glow: [793, 591, 16], figure: MOWER, dx: 52, dy: -9 };
    case 'police': return hours < 14 ? { open: 'police-1', glow: [619, 193, 13], figure: CHIEF }
      : { open: 'police-2', glow: [706, 180, 13], figure: CHIEF, dx: 87, dy: -13 };
    // She is always turned towards the square.
    case 'townhall': return hours < 12 ? { open: 'hall-1', glow: [1146, 169, 14], figure: ['mayor-1-back', 'mayor-1-back'] }
      : { open: 'hall-2', glow: [1173, 173, 14], figure: ['mayor-2-back', 'mayor-2-back'] };
    default: return null;
  }
}

/** Who is seen today, and where. No more silhouettes after each neighbour's last night. */
export function residentsOf(state: GameState) {
  return LOCATION_IDS.flatMap(id => {
    const owner = villageResident(state, id), spot = owner && spotOf(id, hourOf(state));
    return spot ? [{ ...spot, figure: spot.figure[state.flags['met:' + owner + ':' + state.day] ? 1 : 0] }] : [];
  });
}

function lamp(c: Brush, x: number, y: number, r: number, power: number) {
  if (power <= 0) return;
  c.save();
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, '#ffefab'); g.addColorStop(.28, '#ffb333ba'); g.addColorStop(1, '#ff792100');
  c.globalAlpha = power; c.globalCompositeOperation = 'screen';
  c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r);
  c.restore();
}

/** What moves in the village, or is lit: over what the week has left there. */
export function drawVillageLife(c: Brush, state: GameState, t: number): void {
  const hours = hourOf(state);
  const night = smoothstep(15.5, 18.5, hours);
  const dawn = 1 - smoothstep(7, 10, hours);
  const light = Math.max(night, dawn * .7);
  const quiet = state.day === MIGRATION_NIGHT;
  // A warm kitchen in the morning. The porch and the square take over at dusk.
  lamp(c, 218, 610, 35, .72 * light);
  lamp(c, 272, 578, 31, night);
  lamp(c, 914, 164, 37, night);
  lamp(c, 1184, 189, 39, night);
  for (let i = 0; i < 9 && light > 0; i++) {
    const k = (t * .15 + i / 9) % 1;
    c.fillStyle = 'rgba(249,231,197,' + .17 * light * (1 - k) + ')';
    c.beginPath(); c.ellipse(231 + 52 * k + Math.sin(12 * k + t) * 4, 490 - 62 * k, 5 + 13 * k, 8 + 7 * k, -.6, 0, 2 * Math.PI); c.fill();
  }
  residentsOf(state).forEach(({ glow, figure, dx, dy }, i) => {
    if (glow) lamp(c, ...glow, .28 + .66 * light);
    laySign(c, figure, dx, dy, .65 * Math.sin(t * (1.8 + .13 * i)));
  });
  if (mechanicAtBench(state)) lamp(c, 284, 347, 29, light);
  if (spareOffered(state)) {
    // The dance notice remains pinned here even if the Camper was missed.
    dancePoster(c, 1044, 441, .12);
  }
  lamp(c, 656, 351, 35, night);
  // Redbreast at the fruit stall in daylight, a field mouse after the shutters close.
  if (!quiet) {
    if (hours < 17) {
      drawAnimal(c, 0, t % 2.7 > 2.31 ? 1 : 0, taken(state, 'grocery', 'crates') ? 969 : 1008, 485, 29, hours < 12);
    } else {
      drawAnimal(c, 3, t % 5 > 3.8 ? 3 : 0, 716, 463, 33);
    }
  }
}
