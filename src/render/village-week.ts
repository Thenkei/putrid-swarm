import { BOSS_NIGHT } from '../core/data/locations';
import { FLOWERS } from '../core/flowers';
import { mechanicAtBench } from '../core/mechanic-hours';
import type { GameState, LocationId } from '../core/types';
import { hash2 } from './noise';
import { contactShadow } from './prop-paint';
import { drawVillageLife } from './village-life';

type Brush = CanvasRenderingContext2D;
type Frame = { x: number; y: number; w: number; h: number };

function stroke(c: Brush, colour: string, width: number, x: number, y: number, u: number, v: number) {
  c.strokeStyle = colour; c.lineWidth = width;
  c.beginPath(); c.moveTo(x, y); c.lineTo(u, v); c.stroke();
}

// The same flowers at the shed door on the map and inside the rectangle on the shed floor.
export function daisies(c: Brush, x: number, y: number, scale: number, laid: boolean, faded: boolean) {
  c.save();
  c.translate(x, y); c.scale(scale, scale); c.rotate(-.27);
  const count = laid ? 14 : 13;
  const row = (i: number) => (i % 2 ? 3 : -7) + 4 * hash2(i, 0, 67);
  contactShadow(c, laid ? 0 : -6, 9, laid ? 104 : 98, 26, 0, .45);
  for (let i = 0; i < count; i++) {
    const u = i * 12 - 78, v = row(i);
    stroke(c, '#2f150fa6', 3, u + 3, v + 2, u - 13, v + 29);
    stroke(c, '#392c15', 3, u, v, u - 16, v + 28);
    stroke(c, faded ? '#996434' : '#839144', 1.6, u, v, u - 16, v + 27);
    c.fillStyle = faded ? '#684321' : '#4e6026';
    c.beginPath(); c.ellipse(u - 15, v + 15, 8, 3.2, .54, 0, 2 * Math.PI); c.fill();
  }
  stroke(c, '#352112', 5, -92, 14, 74, 14);
  stroke(c, '#c9974e', 3, -93, 13, 74, 13);
  for (let i = 0; i < count; i++) {
    const u = i * 12 - 78, v = row(i);
    c.save(); c.translate(u, v); c.scale(.89 + .12 * hash2(i, 1, 67), .72);
    c.beginPath(); c.ellipse(3, 4, 11, 10, 0, 0, 2 * Math.PI);
    c.fillStyle = '#31190980'; c.fill();
    c.rotate(i);
    for (let p = 0; p < 10; p++) {
      c.rotate(Math.PI / 5);
      const lit = Math.cos(i + (p + 1) * Math.PI / 5) < 0;
      c.fillStyle = faded ? lit ? '#b18956' : '#8c6036' : lit ? '#f5e1b4' : '#d3b480';
      c.strokeStyle = '#593817'; c.lineWidth = .9;
      c.beginPath(); c.ellipse(6.6, 0, 5, 2.3, .04, 0, Math.PI * 2); c.stroke(); c.fill();
    }
    c.fillStyle = '#874313'; c.beginPath(); c.arc(0, 0, 4.5, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fbbb36'; c.beginPath(); c.arc(-1, -1, 3.3, 0, Math.PI * 2); c.fill();
    c.restore();
  }
  c.rotate(.15); contactShadow(c, 40, 20, 25, 10, 0, .62);
  c.fillStyle = '#512d14'; c.fillRect(20, 6, 36, 20);
  c.fillStyle = '#ebca88'; c.fillRect(20, 5, 35, 18);
  c.strokeStyle = '#93402a'; c.lineWidth = 1.5;
  c.beginPath(); c.arc(43, 13, 7, 0, 2 * Math.PI); c.stroke();
  for (let i = 0; i < 3; i++) stroke(c, '#73462c', 1, 24, 11 + i * 3, 37, 10 + i * 3);
  c.restore();
}

function board(c: Brush, x: number, y: number, end: number, rise: number) {
  stroke(c, '#351e11', 9, x, y, end, rise);
  stroke(c, '#986039', 7, x, y, end, rise);
  stroke(c, '#e0ad65', 1.5, x, y - 2, end, rise - 2);
  stroke(c, '#744228', 1, x + 7, y + 1, end - 7, rise + 1);
  c.fillStyle = '#2c1e19'; c.fillRect(x + 2, y - 1, 2, 2); c.fillRect(end - 4, rise, 2, 2);
}

// The hoist, cable and hook silhouette distinguish Gérard's truck from the wreck by the bay.
function towTruck(c: Brush) {
  c.save();
  c.translate(185, 345);
  c.transform(1, -.14, 0, 1, 0, 0);
  contactShadow(c, 47, 7, 63, 12, 0, .66);
  c.lineJoin = 'round';
  const paint = (colour: string, ...points: number[]) => {
    c.beginPath();
    for (let i = 0; i < points.length; i += 2) c.lineTo(points[i]!, points[i + 1]!);
    c.closePath(); c.fillStyle = colour; c.fill(); c.strokeStyle = '#391f13'; c.lineWidth = 1.6; c.stroke();
  };
  paint('#623623', 0,-12, 88,-14, 97,-7, 97,1, 8,3);
  paint('#aa4e21', 0,-15, 54,-16, 54,-6, 3,-5);
  stroke(c,'#f3bf63',2,3,-13,50,-14);
  for (const x of [19, 76]) {
    for (const [radius, colour] of [[10,'#251f1b'], [6,'#604633'], [4,'#c39660'], [2,'#432d20']] as const) {
      c.fillStyle = colour; c.beginPath(); c.arc(x, 0, radius, 0, Math.PI * 2); c.fill();
    }
  }
  paint('#c86124', 49,-34, 69,-34, 78,-21, 86,-19, 86,-6, 49,-5);
  paint('#f4b959', 49,-34, 43,-40, 63,-40, 69,-34);
  paint('#78402b', 43,-40, 49,-34, 49,-5, 43,-12);
  paint('#403a30', 53,-30, 67,-30, 73,-20, 53,-20);
  paint('#d39044', 78,-21, 88,-23, 96,-16, 86,-13);
  paint('#5b3321', 86,-13, 96,-16, 97,-6, 86,-5);
  stroke(c, '#f3d09a', 2, 55,-16, 60,-16);
  stroke(c, '#d7e4c0', 1, 56,-22, 61,-29);
  stroke(c, '#ffdb8d', 4, 88,-10, 91,-11);
  stroke(c, '#462519', 8, 54,-40, 54,-44);
  stroke(c, '#ffba34', 5, 54,-40, 54,-44);
  stroke(c, '#251e1a', 2, -4,-41, -4,-22);
  c.beginPath(); c.arc(-2,-22,3,0,Math.PI); c.stroke();
  for (const [size, colour] of [[7,'#34251a'], [4,'#b68541'], [1,'#ffcb71']] as const) {
    stroke(c, colour, size, 15,-16, 23,-24);
    stroke(c, colour, size, 37,-16, -5,-41);
  }
  c.restore();
}

// Coordinates refer to the 978 × 652 map. Scenery never draws from the campaign RNG.
export function drawVillageWeek(c: Brush, frame: Frame, state: GameState, t: number, opening?: ReadonlySet<LocationId>) {
  const { day, flags } = state;
  c.save();
  c.translate(frame.x, frame.y); c.scale(frame.w / 1280, frame.h / 853);
  drawVillageLife(c, state, t, opening);
  c.restore();
  c.save();
  c.translate(frame.x, frame.y); c.scale(frame.w / 978, frame.h / 652);
  if (mechanicAtBench(state)) towTruck(c);
  if (day >= BOSS_NIGHT.mower) {
    // The last stripe, then the tracks all the way out onto the road.
    for (let i = 0; i < (day === 2 ? 55 : 300); i++) {
      const f = hash2(i, 2, 5) * (day === 2 ? .27 : 1);
      const x = 711 - 78 * f + hash2(i, 1, 3) * 21;
      const y = 483 + f * 101 + hash2(i, 2, 3) * 4;
      c.fillStyle = ['#55351d91', '#422b17b3', '#b08b43ae'][i % 3]!;
      c.fillRect(x, y, 4, 2);
    }
    if (day > BOSS_NIGHT.mower) {
      c.fillStyle = '#231e12'; c.fillRect(705, 451, 17, 26);
      stroke(c, '#594326', 3, 706, 451, 706, 478);
      daisies(c, 710, 486, .29, !!flags[FLOWERS.laid], day > BOSS_NIGHT.mail && !flags[FLOWERS.laid]);
    }
  }
  if (day >= 4) {
    board(c, 688, 340, 781, 313); board(c, 690, 313, 775, 338);
    board(c, 697, 304, 768, 308);
  }
  if (day > BOSS_NIGHT.mechanic) {
    // Wind takes smoke out of the bay and carries it over the roof.
    for (let i = 0; i < 20; i++) {
      const u = (i / 20 + t * .11) % 1;
      const x = 251 + u * 80 + Math.sin(u * 11 + t) * 11, y = 308 - 190 * u, r = 16 + u * 52;
      const smoke = c.createRadialGradient(x, y, 0, x, y, r);
      smoke.addColorStop(0, 'rgba(43,39,39,' + (.6 * (1 - u)) + ')'); smoke.addColorStop(1, '#37323400');
      c.fillStyle = smoke; c.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }
  if (day > BOSS_NIGHT.mail) {
    for (let i = 0; i < 24; i++) {
      const f = hash2(i, 5, 2);
      c.save(); c.translate(185 + f * 232, 179 + f * 29 + hash2(i, 1, 2) * 24);
      c.rotate(f * 12 + Math.sin(t * 2 + i) * .17);
      c.fillStyle = '#46281b99'; c.fillRect(-6, -2, 13, 8);
      c.fillStyle = i % 3 ? '#f2d89e' : '#fff1cc'; c.fillRect(-6, -4, 12, 8);
      stroke(c, '#9d6841', .8, -6, -4, 0, 1); stroke(c, '#9d6841', .8, 0, 1, 6, -4);
      c.restore();
    }
  }
  if (day === BOSS_NIGHT.chief) {
    const glow = c.createRadialGradient(550, 152, 1, 550, 152, 35);
    glow.addColorStop(0, '#aff5ff'); glow.addColorStop(.28, '#398dff9e'); glow.addColorStop(1, '#294ff200');
    c.save(); c.globalAlpha = .68 + .28 * Math.sin(t * 3); c.fillStyle = glow; c.fillRect(515, 117, 70, 70); c.restore();
  }
  if (day > BOSS_NIGHT.chief) {
    board(c, 491, 150, 525, 162); board(c, 493, 161, 524, 143);
    for (let i = 0; i < 8; i++) {
      const x = 830 + (i % 4) * 17 - Math.floor(i / 4) * 9, y = 177 + (i % 4) * 2 + Math.floor(i / 4) * 16;
      for (const dx of [0, 10]) stroke(c, '#422513', 2, x + dx, y - 12, x + dx, y + 5);
      stroke(c, '#61311e', 5, x, y - 10, x + 10, y - 9);
      stroke(c, '#ba723b', 2, x, y - 11, x + 10, y - 10);
      stroke(c, '#793619', 5, x, y - 2, x + 10, y - 1);
    }
  }
  c.fillStyle = 'rgba(28,38,51,' + (day - 1) * .048 + ')';
  c.fillRect(0, 0, 978, 652);
  c.restore();
}
