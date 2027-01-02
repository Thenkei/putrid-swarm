import deskPlank from './desk-plank.webp';
import { shadeMoon } from './sky';
import { contactShadow, paintProp } from './prop-paint';
import { pictureFor, warmPictures } from '../engine/assets';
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
  // The desk fills the screen. Keep the fine rims and stitching as sharp as the room plate.
  const scale = side === 'desk' ? 2 : 1;
  canvas.width = 760 * scale;
  canvas.height = height * scale;
  const c = canvas.getContext('2d')!;
  c.scale(scale, scale);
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

// Mirror the same tread for either foot. Only the missing mud and grit vary between steps.
const prints = new Map<string, ReturnType<typeof paintProp>>();
function bootPrint(ink: string, variant: number) {
  const key = ink + variant;
  const cached = prints.get(key);
  if (cached) return cached;
  const stamp = paintProp(40, 56, c => {
    const random = seeded(314 + variant);
    c.fillStyle = ink;
    c.fill(new Path2D('M-8 -7 Q-11 -20 1 -21 Q11 -20 8 -6 L6 2 2 5 -6 3 Z M-6 10 L6 9 7 16 Q1 23 -6 18 Z'));
    for (let i = 0; i < 24; i++) {
      c.fillRect(random() * 30 - 15, random() * 48 - 24, 1 + random() * 2, 1 + random() * 2);
    }
    c.globalCompositeOperation = 'destination-out';
    c.globalAlpha = .5;
    c.lineWidth = 2;
    c.stroke(new Path2D('M-9 -15 L0 -11 9 -15 M-9 -7 L0 -3 9 -7 M-7 13 L7 14'));
    for (let i = 0; i < 44; i++) {
      c.fillRect(random() * 20 - 11, random() * 44 - 22, 1 + random() * 3, 1 + random() * 2);
    }
  });
  prints.set(key, stamp);
  return stamp;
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
      c.globalAlpha *= .78 - i * .064;
      c.scale(side * .013, .013);
      const ink = breached && i < 4 ? '#561f17' : '#392419';
      bootPrint(ink, i % 3)(c, 0, 5);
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
  c.shadowColor = '#1c0d09de';
  c.shadowOffsetX = 1;
  c.shadowOffsetY = 4;
  c.shadowBlur = 4;
  const grain = c.createLinearGradient(0, -11, 0, 11);
  grain.addColorStop(0, '#d7a563');
  grain.addColorStop(.21, '#885633');
  grain.addColorStop(.53, '#b67840');
  grain.addColorStop(.86, '#85502e');
  grain.addColorStop(1, '#412516');
  path(c, 'M-56 -10 L54 -12 55 0 42 3 55 4 54 11 -52 10 -54 0 -43 -2 -56 -3Z', grain, '#2c1b13', 1.8);
  c.shadowColor = 'transparent';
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
  c.translate(rot ? 279 : 300, rot ? 170 : 137);
  c.transform(1, -.32, .81, .94, 0, 0);
  c.scale(large ? 1 : .71, large ? 1 : .72);
  c.shadowColor = '#1b0e08dc';
  c.shadowOffsetY = 6;
  c.shadowBlur = 7;
  path(c, 'M0 5 L62 1 118 6 191 1 204 62 192 113 206 174 163 167 140 175 39 166 4 176 -3 79Z', '#263336');
  c.shadowColor = 'transparent';
  const cloth = c.createLinearGradient(0, 0, 15, 160);
  for (const [stop, ink] of [
    [0, '#302d26'], [.22, '#54584b'], [.31, '#787c67'], [.36, '#50594e'],
    [.67, '#414a41'], [.78, '#626c5d'], [.96, '#454739'], [1, '#2a2a27'],
  ] as const) cloth.addColorStop(stop, ink);
  path(c, 'M0 0 L58 -4 117 2 185 -5 200 59 186 112 202 165 152 159 137 166 46 159 0 169 -6 72Z', cloth);
  path(c, 'M2 3 L45 79 4 27 M58 -3 L74 87 81 45 M183 -1 L151 95 185 19 M191 154 L103 111 169 152 M8 160 L96 55 42 144', '#bfc4a449', '#9d9e7844', 2);
  path(c, 'M3 165 L41 89 21 146 M65 0 L107 104 98 48 M189 46 L154 143 149 130 M127 160 L106 121 132 147', '#20262283', '#33291e50', 2);
  path(c, 'M3 8 L187 1 M4 157 L46 151 139 157 153 151 189 156', 'transparent', '#b3b08a', 2);
  c.save();
  c.setLineDash([3, 5]);
  path(c, 'M6 17 L12 149 49 144 114 149 148 144 180 147 176 77 181 12', 'transparent', '#e0cf97b5', 1.4);
  c.restore();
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
  if (stage < 3 && wear.damage > 0) {
    const large = wear.damage >= 20;
    const cover = painting('roof' + rot, String(large), 425, brush => tarp(brush, rot, large));
    c.drawImage(cover, x, y, 760 * scale, 425 * scale);
  }
  const key = [wear.day, stage, ...VISIBLE_DOORS[rot].flatMap(id => {
    const { hits, breached } = doorWear(wear.flags, id);
    return [hits, breached, doors[id].hp > 0];
  })].join('/');
  const layer = painting('wall' + rot, key, 750, brush => facade(brush, wear, rot, doors, stage));
  c.drawImage(layer, x, y, 760 * scale, 750 * scale);
}

function facade(c: Ctx, wear: RefugeWear, rot: Rot, doors: YardState['barricades'], stage: number) {
  c.lineJoin = 'round';
  // After the orchard outage, a replacement wire hangs loose. By Friday a second
  // loop runs from the attic to the other cameras, held up with bits of red cloth.
  if (wear.day >= 3 && stage < 4) {
    const hang = (wire: string) => {
      c.save();
      c.shadowColor = '#230f09c4';
      c.shadowOffsetY = 4;
      c.shadowBlur = 3;
      path(c, wire, 'transparent', '#1d1614', 5);
      c.shadowColor = 'transparent';
      path(c, wire, 'transparent', '#80654b', 1.3);
      c.restore();
    };
    hang(rot ? 'M99 404 Q130 419 176 389 Q250 438 319 416 Q350 463 391 447'
      : 'M73 392 Q94 402 120 374 Q177 407 208 381 Q257 426 293 403 Q365 454 413 392');
    if (wear.day >= 6) {
      // The tie sits at t=.5 on the first span, where the cord hangs lowest.
      const [x0, y0, cx, cy, x1, y1, end] = rot
        ? [390, 447, 420, 521, 469, 449, 'Q562 463 663 390'] as const
        : [413, 392, 446, 501, 481, 414, 'Q596 438 654 326'] as const;
      hang(`M${x0} ${y0} Q${cx} ${cy} ${x1} ${y1} ${end}`);
      c.save();
      c.translate((x0 + 2 * cx + x1) / 4, (y0 + 2 * cy + y1) / 4);
      c.scale(.72, .72);
      c.shadowColor = '#210e07a8';
      c.shadowOffsetY = 3;
      c.shadowBlur = 2;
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
      plank(c, rot ? 563 : 538, rot ? 470 : 374, -.34, 128);
      if (breached && doors[id].hp > 0) plank(c, rot ? 565 : 539, rot ? 473 : 363, .11, 117);
    }
  }
}

/** To wait for before the desk shows: the board over its window is there from the first frame. */
export const warmWatchRoom = (): Promise<void> => warmPictures([deskPlank]);

/** How low the current is, 0 to 1: from the sixth day, one long brownout after another. */
export const brownout = (day: number, time: number): number => (day < 6 ? 0 : Math.pow(.5 + .5 * Math.cos(time * 1.25 - 3), 5));

/** Chair, window and batteries share the same registration on both views of Hugo. */
export function drawWatchRoom(c: Ctx, rect: { x: number; y: number; w: number; h: number },
  wear: RefugeWear, time: number, still: boolean) {
  c.save();
  c.translate(rect.x, rect.y);
  c.scale(rect.w / 760, rect.h / 506);
  // The moon between the two upper planks is painted full.
  shadeMoon(c, 191.2, 67.3, 8.1, wear.day);
  if (wear.day >= 2) c.drawImage(painting('desk', String(wear.day), 506, brush => desk(brush, wear)), 0, 0, 760, 506);
  if (wear.damage > 0) {
    const board = pictureFor(deskPlank);
    // Laid back where tools/desk-plank.py has it on the plate, which is 1280 pixels wide.
    const unit = 760 / 1280;
    if (board.naturalWidth) c.drawImage(board, 176 * unit, 96 * unit, board.naturalWidth * unit, board.naturalHeight * unit);
  }
  if (wear.day >= 6) {
    // One long brownout, with the monitors still lit. Reduced motion keeps the lower light steady.
    const dim = still ? .34 : .18 + .46 * brownout(wear.day, time);
    const shade = c.createRadialGradient(509, 172, 43, 509, 172, 363);
    shade.addColorStop(0, 'rgba(9,12,22,0)');
    shade.addColorStop(1, 'rgba(9,12,22,' + dim + ')');
    c.fillStyle = shade;
    c.fillRect(0, 0, 760, 506);
  }
  c.restore();
}

/** The mornings, counted in chalk on the bare wall between the map and the key. */
const MORNINGS = ['M450.6 63.6 L448.6 76.8', 'M455 62.6 L453.3 77.2', 'M458.9 63.8 L456.5 76.6', 'M463.3 62.8 L461.6 77', 'M446.4 75.4 L466 64.8',
  'M471.6 63.2 L469.4 77', 'M475.9 62.4 L474.4 76.6'];

function desk(c: Ctx, wear: RefugeWear) {
  c.lineJoin = 'round';
  for (const morning of MORNINGS.slice(0, wear.day - 1)) path(c, morning, 'transparent', '#ffe2b7', 1.6);
  if (wear.day >= 4) supperTin(c, 685, 385, true, false);
  if (wear.day >= 6) {
    supperTin(c, 589, 367, false, true);
    supperTin(c, 661, 393, false, false);
  }
  if (wear.day >= 5) bedding(c);
}

// The lamp is just above the battery on the right, with cooler light from the screens.
function supperTin(c: Ctx, x: number, y: number, lid: boolean, green: boolean) {
  c.save();
  c.translate(x, y);
  contactShadow(c, -5, .2, 20, 6, .08, .68);
  contactShadow(c, 0, -.5, 14, 4, 0, .97);
  const metal = c.createLinearGradient(-11, 0, 11, 0);
  const stripe = green ? '#455043' : '#893f29';
  ['#534741', '#382729', stripe, green ? '#7a8053' : '#c06438', '#eda759', '#6b3521']
    .forEach((ink, i) => metal.addColorStop(i / 5, ink));
  path(c, 'M-10 -21 L-10 -2 C-9 2 9 2 10 -2 L10 -21Z', metal, '#231717', .95);
  const label = c.createLinearGradient(-10, 0, 10, 0);
  ['#684332', '#966437', '#ddaa59', '#ffcf77', '#a06530'].forEach((ink, i) => label.addColorStop(i / 4, ink));
  path(c, 'M-10 -17 Q-1 -12 10 -17 L10 -9 L8 -8 L7 -9 L6 -7 Q-5 -5 -10 -9Z', label, '#49271a', .5);
  ellipse(c, -1, -11, 4.5, 3.1, stripe);
  path(c, 'M-4 -11 L2 -11 M-2 -10 L1 -10', 'transparent', '#dfb071', .65);
  path(c, 'M-9 -6 Q1 -2 9 -6 M-10 -3 Q0 1 10 -3', 'transparent', '#321b17', .7);
  path(c, 'M1 -3.2 Q6 -3 9 -5 M-8 -18 V-8 M6 -7 L6 -4', 'transparent', '#ffd58e9e', .8);
  if (lid) {
    const tin = c.createLinearGradient(0, -35, 3, -21);
    tin.addColorStop(0, '#f5bc76');
    tin.addColorStop(.14, '#8e6750');
    tin.addColorStop(1, '#3c2824');
    path(c, 'M-8 -22 Q-14 -34 -6 -35 Q5 -36 7 -24Z', tin, '#35201a', 1);
    path(c, 'M-7 -26 Q-11 -34 -4 -33 Q2 -33 4 -26', 'transparent', '#e4b481', .65);
  }
  ellipse(c, 0, -21, 10.65, 3.95, '#281e1a');
  ellipse(c, 0, -21.2, 10, 3.25, '#ba8660');
  ellipse(c, 0, -21, 9.1, 2.55, '#35201a');
  path(c, 'M-6 -23 Q2 -25 9 -22 M5 -18 L9 -19', 'transparent', '#ffdfa2', .85);
  c.restore();
}

function bedding(c: Ctx) {
  c.save();
  c.shadowColor = '#1b0c09dc';
  c.shadowOffsetY = 6;
  c.shadowBlur = 9;
  const rug = new Path2D('M79 305 Q119 288 157 291 L169 304 Q167 319 177 338 L184 360 L174 358 L169 368 L154 368 L146 387 L135 385 L126 393 L120 383 L108 388 Q101 355 86 345 Q71 328 79 305Z');
  c.fillStyle = '#572b22';
  c.fill(rug);
  c.shadowColor = 'transparent';
  c.save();
  c.clip(rug);
  const wool = c.createLinearGradient(84, 310, 106, 380);
  ['#8c5236', '#a45b37', '#512922', '#7b3929', '#512924', '#432020'].forEach((ink, i) => wool.addColorStop(i / 5, ink));
  c.fillStyle = wool;
  c.fillRect(70, 281, 120, 120);
  for (let i = 0; i < 6; i++) {
    c.save();
    c.translate(i * 19, -i * 3);
    const warp = 'M65 298 Q74 312 79 331 Q94 353 101 407';
    path(c, warp, 'transparent', '#301a2196', 6);
    path(c, warp, 'transparent', '#dc945b99', 1.2);
    c.restore();
    c.save();
    c.translate(0, i * 19);
    const weft = 'M72 313 Q99 307 113 308 Q160 288 183 286';
    path(c, weft, 'transparent', '#2c1e2999', 5);
    path(c, weft, 'transparent', '#f4b17099', 1);
    c.restore();
  }
  path(c, 'M100 327 Q118 365 123 392 L109 394 M130 397 L151 322 L141 382 M155 373 L160 317 L166 370', '#1d11147d', '#30191675', .9);
  c.restore();
  c.strokeStyle = '#271617';
  c.lineWidth = 1.2;
  c.stroke(rug);
  path(c, 'M111 380 L119 376 L127 385 L134 379 L143 380 M155 363 L166 362 L172 353 L181 355', 'transparent', '#c98853', 1.4);
  // Pinched corners and a stitched seam on the pillow resting against the back slats.
  const linen = c.createLinearGradient(112, 274, 127, 321);
  ['#98765b', '#dabb8d', '#ddbd88', '#ba9269', '#836048', '#48332b'].forEach((ink, i) => linen.addColorStop(i / 5, ink));
  c.shadowColor = '#1e0e0af2';
  c.shadowOffsetY = 8;
  c.shadowBlur = 10;
  path(c, 'M69 285 L83 286 Q112 268 146 271 L154 266 L154 273 Q167 283 166 299 L172 305 L157 304 Q135 313 98 321 L86 327 L88 321 Q73 317 74 295Z', linen, '#301c18', 1.35);
  c.shadowColor = 'transparent';
  path(c, 'M71 287 L88 297 Q77 286 96 289 M90 318 L110 301 L99 314 M151 271 L138 286 L144 275 M166 301 L141 295 L158 294', '#855e3f83', '#5a3b2b77', .7);
  path(c, 'M74 294 Q81 312 93 316 Q127 310 153 300 L166 300', 'transparent', '#64402d', 1);
  c.setLineDash([1.5, 2]);
  path(c, 'M76 294 Q83 311 94 314 Q128 308 153 298 L165 298', 'transparent', '#f4d49b', .85);
  c.restore();
}
