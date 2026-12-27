import { BOSS_NIGHT, DAY_HOURS, DAY_START_HOUR, LOCATIONS } from '../core/data/locations';
import { MIGRATION_NIGHT } from '../core/data/waves';
import { mechanicAtBench } from '../core/mechanic-hours';
import { spareOffered } from '../core/stove';
import { LOCATION_IDS, type GameState, type LocationId } from '../core/types';
import { sprite } from '../engine/assets';
import { drawAnimal } from './life-art';
import { smoothstep } from './noise';

type Brush = CanvasRenderingContext2D;
// Pixels on plate_map, independent of how the whole illustration is fitted.
const doors: Record<LocationId, readonly [number, number, number]> = {
  post: [230, 238, .28], police: [666, 218, -.36], townhall: [1093, 212, .25],
  garage: [272, 437, -.52], hardware: [626, 477, .4], grocery: [1049, 478, -.68], shed: [830, 754, -.68],
};

export function villageResident(state: GameState, id: LocationId) {
  const { neighbor, unlockDay } = LOCATIONS[id];
  if (!neighbor || state.day < unlockDay || state.day > BOSS_NIGHT[neighbor]) return null;
  if (neighbor === 'mechanic' && !mechanicAtBench(state)) return null;
  // On Monday she is at the gate and then out on her round.
  if (neighbor === 'mail' && state.day === 2 && !state.flags['road:mail'] && !state.flags['fm:passed:mail']) return null;
  return neighbor;
}

function clock(c: Brush, hours: number) {
  c.save();
  c.translate(1103, 94);
  c.transform(1, .14, 0, 1, 0, 0);
  c.lineCap = 'round';
  c.strokeStyle = '#4b2d1b';
  for (const [angle, size] of [[hours / 12, 8], [hours % 1, 12]] as const) {
    c.save(); c.rotate(angle * 2 * Math.PI);
    c.beginPath(); c.moveTo(0, 2); c.lineTo(0, -size); c.lineWidth = size === 8 ? 2.4 : 1.6; c.stroke();
    c.restore();
  }
  c.restore();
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

// The painted busts stand behind the sill or workbench. Keep them inside
// the building rather than covering the pin, which sits over the door.
function windowAt(c: Brush, state: GameState, id: LocationId, x: number, y: number,
  width: number, slope: number, t: number, night: number) {
  const owner = villageResident(state, id);
  if (!owner) return;
  const art = sprite('por_' + owner + '_alive');
  if (!art) return;
  const shop = id === 'garage';
  const h = width * (shop ? .8 : 1.15);
  c.save();
  c.translate(x, y); c.transform(1, slope, 0, 1, 0, 0);
  c.fillStyle = '#2c1b13'; c.fillRect(-width / 2, -h, width, h);
  lamp(c, width / 4, -h * .66, width * .83, .28 + .66 * night);
  c.beginPath(); c.rect(-width / 2, -h, width, h); c.clip();
  const met = !!state.flags['met:' + owner + ':' + state.day];
  if (met || owner === 'mayor') c.scale(-1, 1);
  const height = width * (shop ? .85 : 1.13), w = height * art.w / art.h;
  c.drawImage(art.img, -w * .5, -height * .86 + Math.sin(t * 1.9 + x) * .65, w, height);
  c.fillStyle = '#d3995b'; c.fillRect(-width / 2, -2, width, 2);
  c.restore();
}

function tracks(c: Brush, visits: number, [x, y, angle]: readonly [number, number, number]) {
  if (!visits) return;
  c.save();
  c.translate(x, y); c.scale(1, .62); c.rotate(angle);
  for (let i = 0; i < Math.min(7, 3 + visits); i++) {
    c.save(); c.translate((i % 2 ? 5 : -5) - i * .5, 11 * i); c.rotate(i % 2 ? .18 : -.19);
    c.fillStyle = '#3a211998'; c.fillRect(-2, -4, 4, 6); c.fillRect(-2, 4, 4, 2);
    c.fillStyle = '#e5b46980'; c.fillRect(-2, -4, 1, 6);
    c.restore();
  }
  c.restore();
}

export function drawVillageLife(c: Brush, state: GameState, t: number) {
  const hours = DAY_START_HOUR + DAY_HOURS - state.hoursLeft;
  const night = smoothstep(15.5, 18.5, hours);
  const dawn = 1 - smoothstep(7, 10, hours);
  const light = Math.max(night, dawn * .7);
  const quiet = state.day === MIGRATION_NIGHT;
  const taken = (id: LocationId, key: string) =>
    state.locations[id].searched.some(i => LOCATIONS[id].spots[i]?.key === key);
  clock(c, hours);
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
  for (const id of LOCATION_IDS) tracks(c, state.locations[id].visits, doors[id]);

  // Moving between rooms and the bench changes which part of the building
  // is occupied. No more silhouettes after each neighbour's last night.
  windowAt(c, state, 'post', 265, 198, 24, -.18, t, light);
  windowAt(c, state, 'garage', 299, 378, 39, .13, t, light);
  windowAt(c, state, 'shed', hours < 12 ? 737 : 795, hours < 12 ? 618 : 608, 25, -.15, t, light);
  windowAt(c, state, 'police', hours < 14 ? 619 : 708, hours < 14 ? 203 : 192, 20, -.14, t, light);
  windowAt(c, state, 'townhall', hours < 12 ? 1146 : 1172, hours < 12 ? 186 : 190, 18, .14, t, light);
  if (mechanicAtBench(state)) {
    lamp(c, 284, 347, 29, light);
  } else {
    // Two tyre marks leading away from the dry patch in front of the garage.
    c.strokeStyle = '#39231a78'; c.lineWidth = 3; c.setLineDash([6, 2]);
    for (const y of [429, 445]) {
      c.beginPath(); c.moveTo(329, y); c.quadraticCurveTo(393, y - 15, 468, y + 34); c.stroke();
    }
    c.setLineDash([]);
  }

  // The goods visible from the street follow what was actually searched.
  if (taken('hardware', 'timber')) {
    c.fillStyle = '#3c2417'; c.fill(new Path2D('M575 404 L612 396 L628 466 L583 471Z'));
    c.fillStyle = '#78462a'; c.fill(new Path2D('M576 404 L585 402 L594 462 L582 470Z'));
    c.fillStyle = '#9b663a'; c.fill(new Path2D('M581 470 L600 455 L625 456 L628 466Z'));
    c.strokeStyle = '#cd955b'; c.lineWidth = 2;
    c.stroke(new Path2D('M598 459 L619 458 M604 463 L624 462'));
  }
  if (taken('grocery', 'crates')) {
    c.fillStyle = '#452819'; c.fill(new Path2D('M974 466 L982 448 L1002 453 L996 470Z M936 453 L946 446 L969 446 L964 456Z'));
    c.strokeStyle = '#784626'; c.lineWidth = 2;
    c.stroke(new Path2D('M980 463 L995 466 M983 458 L998 461 M944 451 L965 453'));
  }
  if (spareOffered(state)) {
    // The dance notice remains pinned here even if the Camper was missed.
    c.save(); c.translate(1044, 441); c.rotate(.12);
    c.fillStyle = '#eacf92'; c.fillRect(0, 0, 16, 20);
    c.fillStyle = '#8d321f'; c.fillRect(2, 2, 12, 4); c.fillRect(5, 10, 6, 8);
    c.fillStyle = '#403328'; c.fillRect(7, 8, 2, 2);
    c.restore();
  }
  lamp(c, 656, 351, 35, night);
  // Redbreast at the fruit stall in daylight, a field mouse after the shutters close.
  if (!quiet) {
    if (hours < 17) {
      drawAnimal(c, 0, t % 2.7 > 2.31 ? 1 : 0, taken('grocery', 'crates') ? 969 : 1008, 485, 29, hours < 12);
    } else {
      drawAnimal(c, 3, t % 5 > 3.8 ? 3 : 0, 716, 463, 33);
    }
  }
}
