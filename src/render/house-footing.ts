import { HOUSE_CENTER } from '../core/map';
import { sprite } from '../engine/assets';
import { fbm, seeded } from './noise';
import { project, type Rot, type View } from './projection';
import { HOUSE_PAINT_SCALE, houseOffset } from './registration';
import { contactShadow, groundPatch } from './shadows';

type Brush = CanvasRenderingContext2D;

// Bottom of the painted stonework, including the barrel, the steps and the barn sill.
// Both the soil and the few plants that overlap the stones follow this contour.
const edges: Record<Rot, readonly (readonly [number, number])[]> = {
  0: [[30, 660], [107, 678], [144, 695], [146, 720], [261, 746], [293, 731], [313, 735],
    [345, 727], [402, 739], [428, 733], [441, 727], [510, 739], [736, 658]],
  1: [[54, 630], [80, 662], [130, 671], [156, 665], [160, 683], [246, 707], [277, 695],
    [412, 735], [517, 696], [530, 700], [630, 662], [641, 653], [721, 625]],
};

function baseY(rot: Rot, x: number) {
  const edge = edges[rot];
  const i = edge.findIndex(([u]) => u >= x);
  if (i <= 0) return edge[i === 0 ? 0 : edge.length - 1]![1];
  const [a, b] = edge[i - 1]!, [u, v] = edge[i]!;
  return b + (v - b) * (x - a) / (u - a);
}

/** A broken edge of compacted soil, baked with the yard before paving and shadows. */
export function foundationSoil(c: Brush, view: View) {
  const { rot } = view;
  const centre = project(view, HOUSE_CENTER.x, HOUSE_CENTER.y);
  const origin = houseOffset(rot, 0, 0);
  const scale = HOUSE_PAINT_SCALE * view.zoom;
  const random = seeded(832 + rot);
  c.save();
  c.translate(centre.x + origin.dx * view.zoom, centre.y - origin.lift * view.zoom);
  c.scale(scale, scale);
  const edge = edges[rot];
  const left = edge[0]![0], right = edge[edge.length - 1]![0];
  for (let x = left; x <= right; x += 6) {
    const y = baseY(rot, x);
    const spread = 15 + 98 * fbm(x * .04, rot, 41);
    groundPatch(c, '108,72,41', x, y + 5, 39, spread, .24);
    if (random() > .52) groundPatch(c, '131,84,42', x, y + spread * .61, 11 + random() * 20, 13, .32);
    groundPatch(c, '46,29,18', x, y - 2, 35, 30, .35);
  }
  // Dry scuffs, grit and small flakes of limestone. More earth shows through near the lawn.
  for (let i = 0; i < 1200; i++) {
    const x = left + random() * (right - left);
    const d = random() ** 1.35;
    const y = baseY(rot, x) + d * 69;
    const pale = random() < .39;
    c.globalAlpha = (.22 + random() * .46) * (1 - d);
    c.fillStyle = pale ? '#c39c68' : '#382416';
    c.beginPath();
    c.ellipse(x, y, 1 + random() ** 3 * 7, .6 + random() * 1.4, (random() - .5) * .78, 0, Math.PI * 2);
    c.fill();
  }
  c.globalAlpha = 1;
  // Runoff collects below the open end of the downpipe.
  const drain = rot ? 450 : 426, drainY = baseY(rot, drain);
  groundPatch(c, '33,32,23', drain, drainY + 20, 54, 28, .83);
  groundPatch(c, '47,43,29', drain - 18, drainY + 36, 44, 18, .52);
  c.save();
  c.translate(drain, drainY + 19);
  c.fillStyle = '#24231f99';
  c.beginPath();
  c.moveTo(-16, -2);
  c.quadraticCurveTo(-6, -7, 6, -4);
  for (const [x, y] of [[18, -2], [9, 2], [-3, 3], [-13, 8], [-23, 7], [-10, 2]] as const) c.lineTo(x, y);
  c.fill();
  c.fillStyle = '#b7bd9d73';
  c.fillRect(-6, -2, 11, 1.4);
  c.fillRect(-15, 5, 6, 1);
  c.restore();
  c.beginPath();
  for (const [x, y] of edge) c.lineTo(x, y);
  c.lineJoin = 'round';
  c.strokeStyle = '#211209bd';
  c.lineWidth = 6;
  c.shadowColor = '#190c06';
  c.shadowBlur = 7;
  c.stroke();
  c.restore();
}

// Above the foundation line, below actors and door effects. Leave all four openings clear.
const borders = new Map<Rot, HTMLCanvasElement>();
export function foundationEdge(c: Brush, rot: Rot) {
  let strip = borders.get(rot);
  const top = 560;
  if (!strip) {
    strip = document.createElement('canvas');
    strip.width = 760;
    strip.height = 230;
    const b = strip.getContext('2d')!;
    b.translate(0, -top);
    const place = (kind: 'straw' | 'stones' | 'dock' | 'fern', x: number, width: number, offset = 4) => {
      const art = sprite('yard_scatter_' + (rot ? 'back_' : '') + kind);
      if (!art) return;
      const h = width * art.h / art.w;
      const y = baseY(rot, x) + offset;
      contactShadow(b, x, y, width * .58, width * .14, .74);
      b.drawImage(art.img, x - width * (art.footX ?? .5), y - h * (art.footY ?? 1), width, h);
    };
    // A little moss crosses the hard lower edge of the stone courses.
    const random = seeded(314 + rot);
    for (const centre of rot ? [294, 347, 387, 692] : [45, 98, 318, 364, 471]) {
      for (let i = 0; i < 44; i++) {
        const x = centre + (random() + random() - 1) * 38;
        const y = baseY(rot, x) + (random() - .56) * 12;
        b.fillStyle = i % 3 === 0 ? '#a49544a6' : '#45401999';
        b.fillRect(x, y, random() * 4 + 1, random() * 2 + 1);
      }
    }
    const leaves = sprite('yard_scatter_leaves');
    if (leaves) for (const x of rot ? [106, 325, 424, 681] : [62, 120, 326, 486, 704]) {
      const w = 27 + random() * 20;
      b.drawImage(leaves.img, x - w / 2, baseY(rot, x) + 3 + random() * 8, w, w * .39);
    }
    if (rot) {
      place('straw', 61, 43);
      place('stones', 143, 25, 14);
      place('dock', 300, 31);
      place('fern', 379, 56);
      place('stones', 405, 37, 10);
      place('straw', 471, 26);
      place('dock', 703, 45);
    } else {
      place('dock', 46, 60);
      place('stones', 78, 42, 9);
      place('straw', 111, 29);
      place('stones', 137, 27, 8);
      place('dock', 310, 29);
      place('fern', 371, 52);
      place('stones', 400, 36, 13);
      place('straw', 474, 33);
      place('stones', 711, 34, 7);
      place('dock', 726, 45);
    }
    borders.set(rot, strip);
  }
  c.drawImage(strip, 0, top);
}
