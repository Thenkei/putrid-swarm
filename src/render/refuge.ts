import { doorWear, type RefugeWear } from '../core/refuge';
import { SECTOR_IDS, type YardState } from '../core/types';
import { DOOR_OPENINGS, DOOR_OUTWARD, THRESHOLDS, VISIBLE_DOORS } from '../house-layout';
import { seeded } from './noise';
import { groundMatrix, type Rot, type View } from './projection';

type Ctx = CanvasRenderingContext2D;

// A single transparent painting per side, redrawn only as the house changes.
// Its ink, scratches and canvas fibres stay put through zooms and camera cuts.
const layers = new Map<string, { key: string; canvas: HTMLCanvasElement }>();
function painting(side: string, key: string, height: number, draw: (ctx: Ctx) => void) {
  const prior = layers.get(side);
  if (prior?.key === key) return prior.canvas;
  const canvas = prior?.canvas ?? document.createElement('canvas');
  canvas.width = 760;
  canvas.height = height;
  const c = canvas.getContext('2d')!;
  draw(c);
  c.globalCompositeOperation = 'source-atop';
  const random = seeded(471);
  for (let i = 0; i < 25000; i++) {
    c.fillStyle = i % 2 ? '#fbd9a525' : '#1f120d38';
    c.fillRect(random() * 760, random() * height, 1 + random() * 4, random() * 2);
  }
  layers.set(side, { key, canvas });
  return canvas;
}

function ellipse(c: Ctx, x: number, y: number, rx: number, ry: number, fill: string) {
  c.fillStyle = fill;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  c.fill();
}

function path(c: Ctx, shape: string, fill: string | CanvasGradient, stroke = '#241912', width = 3) {
  const p = new Path2D(shape);
  c.fillStyle = fill;
  c.strokeStyle = stroke;
  c.lineWidth = width;
  c.fill(p);
  c.stroke(p);
}

/** Planted in the dirt, under devices and route overlays, even when the lot is turned. */
export function drawTracks(c: Ctx, view: View, wear: RefugeWear) {
  if (wear.day < 2) return;
  c.save();
  c.transform(...groundMatrix(view));
  for (const id of SECTOR_IDS) {
    const { hits, breached } = doorWear(wear.flags, id);
    const count = Math.max(id === 'portail' ? wear.mud : 0, hits ? Math.min(7, hits + 2) : 0);
    if (!count) continue;
    const [dx, dy] = DOOR_OUTWARD[id];
    c.save();
    c.translate(THRESHOLDS[id].gx, THRESHOLDS[id].gy);
    c.transform(dy, -dx, dx, dy, 0, 0);
    for (let i = 0; i < count; i++) {
      const side = i % 2 ? 1 : -1;
      c.save();
      c.translate(side * .18 + Math.sin(i * .6) * .27, .45 + i * .58);
      c.rotate(side * .17 - Math.cos(i * .6) * .26);
      c.globalAlpha *= .75 - i * .064;
      const ink = breached && i < 4 ? '#561f17' : '#392419';
      ellipse(c, 0, 0, .13, .18, ink);
      c.fillStyle = ink;
      c.fillRect(-.105, .21, .21, .12);
      ellipse(c, .16 * side, .27, .025, .04, ink);
      ellipse(c, -.18 * side, .13, .04, .025, ink);
      c.restore();
    }
    c.restore();
  }
  c.restore();
}

function plank(c: Ctx, x: number, y: number, angle: number, length: number) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(length / 110, 1);
  c.fillStyle = '#211611aa';
  c.fillRect(-54, -5, 110, 25);
  const grain = c.createLinearGradient(0, -11, 0, 11);
  grain.addColorStop(0, '#d7a563');
  grain.addColorStop(.21, '#885633');
  grain.addColorStop(.53, '#b67840');
  grain.addColorStop(.86, '#85502e');
  grain.addColorStop(1, '#412516');
  path(c, 'M-56 -10 L54 -12 55 0 42 3 55 4 54 11 -52 10 -54 0 -43 -2 -56 -3Z', grain, '#2c1b13', 1.8);
  path(c, 'M-54 -8 L52 -10 M-37 -2 Q-6 -7 33 -4 M-19 4 L16 2', 'transparent', '#dfae69', 2);
  path(c, 'M-30 6 Q-9 1 11 5 L39 3 M-9 -3 Q-4 -8 6 -4 Q2 -1 -9 -3', 'transparent', '#61391e', 1.7);
  for (let i = 0; i < 15; i++) {
    c.fillStyle = i % 2 ? '#3d201a77' : '#ffde8e77';
    c.fillRect(-47 + (i * 17) % 70, -9 + (i * 7) % 18, 8 + (i * 11) % 20, .7);
  }
  for (const dx of [-41, 40]) {
    ellipse(c, dx, 1, 2.8, 2.8, '#322018');
    ellipse(c, dx, -1, 1.2, 1.2, '#c2b9a2');
  }
  c.restore();
}

/** A tarpaulin following the pitch of the tiles. The ropes tie into the eaves. */
function tarp(c: Ctx, rot: Rot, large: boolean) {
  c.save();
  c.translate(rot ? 290 : 315, rot ? 153 : 126);
  c.transform(1, -.32, .81, .94, 0, 0);
  c.scale(large ? 1 : .71, large ? 1 : .72);
  path(c, 'M0 5 L62 1 118 6 191 1 204 62 192 113 206 174 163 167 140 175 39 166 4 176 -3 79Z', '#263336');
  path(c, 'M0 0 L58 -4 117 2 185 -5 200 59 186 112 202 165 152 159 137 166 46 159 0 169 -6 72Z', '#465f60');
  path(c, 'M2 3 L45 79 4 27 M58 -3 L74 87 81 45 M183 -1 L151 95 185 19 M191 154 L103 111 169 152 M8 160 L96 55 42 144', '#69817a', '#536d69', 2);
  path(c, 'M3 165 L41 89 21 146 M65 0 L107 104 98 48 M189 46 L154 143 149 130 M127 160 L106 121 132 147', '#2d4144', '#364d50', 2);
  path(c, 'M3 8 L187 1 M4 157 L46 151 139 157 153 151 189 156', 'transparent', '#91a59a', 2);
  for (const x of [19, 167]) {
    const rope = 'M' + (x - 6) + ' -9 q12 82 0 186';
    path(c, rope, 'transparent', '#241913', 5);
    path(c, rope, 'transparent', '#c4a172', 2);
    ellipse(c, x - 6, 9, 4, 4, '#261d15');
    ellipse(c, x - 6, 8, 2, 2, '#ffe2ad');
  }
  plank(c, 99, 22, .04, 207);
  c.restore();
}

/** In registered facade pixels. Keep the actual openings, shutters used for gameplay and the ruin silhouette clear. */
export function drawFacadeWear(c: Ctx, wear: RefugeWear, rot: Rot, doors: YardState['barricades'],
  stage: number, x: number, y: number, scale: number) {
  if (wear.day < 2 || stage === 5) return;
  const key = [wear.day, wear.damage, stage, ...VISIBLE_DOORS[rot].flatMap(id => {
    const { hits, breached } = doorWear(wear.flags, id);
    return [hits, breached, doors[id].hp > 0];
  })].join('/');
  const layer = painting('wall' + rot, key, 750, brush => facade(brush, wear, rot, doors, stage));
  c.drawImage(layer, x, y, 760 * scale, 750 * scale);
}

function facade(c: Ctx, wear: RefugeWear, rot: Rot, doors: YardState['barricades'], stage: number) {
  c.lineJoin = 'round';
  if (stage < 3 && wear.damage > 0) tarp(c, rot, wear.damage >= 20);
  // After the orchard outage, a replacement wire hangs loose. By Friday a second
  // loop runs from the attic to the other cameras, held up with bits of red cloth.
  if (wear.day >= 3 && stage < 4) {
    const wire = rot ? 'M99 415 Q190 530 308 425 Q351 491 401 442' : 'M73 392 Q188 468 299 401 Q357 481 406 418';
    path(c, wire, 'transparent', '#1d1614', 6);
    path(c, wire, 'transparent', '#726156', 1.5);
    if (wear.day >= 6) {
      const loop = rot ? 'M389 430 Q441 637 473 443 Q566 511 687 400' : 'M412 391 Q466 531 480 397 Q596 490 676 333';
      path(c, loop, 'transparent', '#1c1411', 8);
      path(c, loop, 'transparent', '#65443a', 2);
      c.save();
      c.translate(rot ? 440 : 452, rot ? 535 : 462);
      path(c, 'M-12 -9 L8 -7 18 23 7 20 16 54 -6 33 -13 45 -16 12Z', '#9c3924');
      path(c, 'M-9 -6 L-9 20 -4 13 9 44 M-5 -3 L14 16', 'transparent', '#de7842', 2);
      path(c, 'M-17 -12 L10 -17 14 -5 -18 1Z', '#bf4928');
      c.restore();
    }
  }
  for (const id of VISIBLE_DOORS[rot]) {
    const { hits, breached } = doorWear(wear.flags, id);
    if (!hits) continue;
    const d = DOOR_OPENINGS[id];
    const left = d.rise > 0;
    c.save();
    c.translate(left ? d.x + d.w + 45 : d.x - 42, d.y + d.h - 36);
    c.scale(left ? 1 : -1, 1);
    for (let i = 0; i < Math.min(hits + 1, 6); i++) {
      c.save();
      c.translate(i * 6, -i * 13);
      path(c, 'M-16 -32 L16 -66 -6 -37 -1 -38 -24 -20Z', '#4b1f13aa', '#35191699', 1);
      c.restore();
    }
    if (breached) {
      for (let i = 0; i < 13; i++) ellipse(c, Math.sin(i * 19) * 23, -i * 5, 4 + i % 5, 7 + i % 14, '#5e2119aa');
    }
    c.restore();
    if (left && stage < 3) {
      const wx = rot ? 225 : 240;
      if (breached) {
        path(c, `M${wx - 29} 287 l23 10 5 17 20 -4 -6 17 9 23 -19 -9 -14 10 -18 -21Z`, '#211917', '#bca88c', 2);
        // Crossing the pane only after that door is standing again distinguishes a repair from a fresh breach.
        if (doors[id].hp > 0) plank(c, wx, 316, .43, 132);
      }
      if (hits > 1 || breached) plank(c, wx, 342, -.17, 119);
    } else if (!left && (breached || hits > 1)) {
      plank(c, rot ? 582 : 633, rot ? 421 : 430, -.34, 163);
      if (breached && doors[id].hp > 0) plank(c, rot ? 572 : 633, rot ? 418 : 425, .13, 135);
    }
  }
}

/** Chair, window and batteries share the same registration on both views of Hugo. */
export function drawWatchRoom(c: Ctx, rect: { x: number; y: number; w: number; h: number },
  wear: RefugeWear, time: number, still: boolean) {
  if (wear.day < 2) return;
  c.save();
  c.translate(rect.x, rect.y);
  c.scale(rect.w / 760, rect.h / 506);
  c.drawImage(painting('desk', wear.day + '/' + (wear.damage > 0), 506, brush => desk(brush, wear)), 0, 0);
  if (wear.day >= 6) {
    // One long brownout, with the monitors still lit. Reduced motion keeps the lower light steady.
    const dim = still ? .34 : .18 + .46 * Math.pow(.5 + .5 * Math.cos(time * 1.25 - 3), 5);
    const shade = c.createRadialGradient(509, 172, 43, 509, 172, 363);
    shade.addColorStop(0, 'rgba(9,12,22,0)');
    shade.addColorStop(1, 'rgba(9,12,22,' + dim + ')');
    c.fillStyle = shade;
    c.fillRect(0, 0, 760, 506);
  }
  c.restore();
}

function desk(c: Ctx, wear: RefugeWear) {
  c.lineJoin = 'round';
  // Count the mornings on the upright beside the key.
  for (let i = 0; i < Math.min(7, wear.day - 1); i++) {
    const x = 462 + i * 5;
    path(c, i === 4 ? 'M457 76 l23 -12' : `M${x} 63 l-2 14`, 'transparent', '#ffe2b7', 1.65);
  }
  if (wear.damage > 0) {
    path(c, 'M199 145 L177 135 183 122 149 101 M179 134 L161 149 150 148 M220 118 L212 138 194 144 208 151 M221 81 L196 91 199 103', 'transparent', '#c5d6cd', 1);
    c.save();
    c.translate(190, 132);
    c.scale(1, .84);
    plank(c, 0, 0, .68, 182);
    c.restore();
  }
  if (wear.day >= 4) {
    // Dinner balanced on the battery. The lid is still attached.
    for (let i = 0; i < (wear.day >= 6 ? 3 : 1); i++) {
      c.save();
      c.translate([683, 605, 654][i]!, [377, 361, 381][i]!);
      ellipse(c, -3, 0, 17, 5, '#251716aa');
      path(c, 'M-12 -26 L-12 -2 Q0 5 12 -2 L12 -26Z', i === 1 ? '#49533a' : '#984227', '#23160e', 1.6);
      path(c, 'M-11 -22 Q0 -18 11 -22 L11 -12 Q0 -8 -11 -12Z', '#d2a35a', '#60351b', 1);
      path(c, 'M-10 -4 Q1 -1 11 -5 M-7 -25 V-7', 'transparent', '#f0d7a47a', 1.4);
      if (!i) path(c, 'M-9 -29 Q-14 -46 2 -42 Q10 -40 9 -29Z', '#998575', '#302118', 1.6);
      ellipse(c, 0, -26, 13, 5, '#c6ab86');
      ellipse(c, 0, -26, 11, 3.5, '#36261b');
      c.restore();
    }
  }
  if (wear.day >= 5) {
    // A pillow, and the rug tucked around the pile of clothes on the spare chair.
    path(c, 'M53 334 Q96 304 165 316 L181 374 154 422 134 398 127 413 112 392 98 403 77 363 59 364Z', '#713428');
    path(c, 'M56 344 Q119 314 169 329 M71 360 Q115 341 173 345 M94 389 L177 364 M82 323 L117 393 M123 316 L150 407 M147 314 L171 383', 'transparent', '#dd995c', 3);
    path(c, 'M62 352 L170 336 M88 378 L173 353 M100 322 L135 394 M133 315 L161 395', 'transparent', '#2a2123aa', 6);
    path(c, 'M58 288 Q99 277 151 270 L167 280 Q157 296 169 313 L137 319 75 337 Q53 322 58 288Z', '#baa07e');
    path(c, 'M60 288 Q95 268 159 270 L146 280 164 299 143 296 Q120 309 93 305 L73 321 75 310Z', '#e3c9a0', '#73523c', 1.4);
    path(c, 'M72 331 Q83 319 108 318 L163 304 M66 290 L92 294 M126 281 L148 278', 'transparent', '#75553d', 1.4);
    path(c, 'M75 310 Q98 294 116 294 L91 303 112 302 M149 279 L119 286 138 284 M163 303 L110 315 144 303', '#91664188', '#64483077', .7);
  }
}
