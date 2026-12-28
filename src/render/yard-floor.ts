// Shallow detail baked into the yard before the actors and their shadows. All placements are in
// lot coordinates so the paving, plants and fallen leaves stay put when a camera changes sides.
import { GRID_H, GRID_W, PROPS, type Prop } from '../core/map';
import { sprite } from '../engine/assets';
import { foundationSoil } from './house-footing';
import { fbm, seeded } from './noise';
import { groundMatrix, project, type View } from './projection';
import { spriteRect } from './registration';
import { contactShadow, groundPatch } from './shadows';
import { vergeCover, weightAt, type TerrainField } from './terrainfield';
import { vegetationView } from './vegetation';

/** The stones are painted from directly overhead, so they turn with the lot. */
function paving(ctx: CanvasRenderingContext2D, view: View): void {
  const rand = seeded(986);
  const grit = seeded(114);
  ctx.save();
  ctx.transform(...groundMatrix(view));
  const flag = (gx: number, gy: number, w: number, h: number): void => {
    const key = rand() < 0.58 ? 'yard_masonry_limestone' : 'yard_masonry_moss';
    const art = sprite(key);
    const angle = (rand() - 0.5) * 0.24;
    const flip = rand() < 0.5;
    if (!art) return;
    ctx.save();
    ctx.translate(gx + w / 2, gy + h / 2);
    ctx.rotate(angle + (flip ? Math.PI : 0));
    groundPatch(ctx, '74,47,24', 0, 0, w * .82, h * 1.18, .42);
    ctx.shadowColor = '#321e1180';
    ctx.shadowOffsetY = 1.1;
    ctx.shadowBlur = 1.5;
    ctx.drawImage(art.img, -w / 2, -h / 2, w, h);
    ctx.shadowColor = 'transparent';
    // Soil breaks up the edges, with a few pale chips just outside each slab.
    for (let i = 0; i < 38; i++) {
      const along = grit() - .5;
      const across = (grit() < .5 ? -1 : 1) * (.44 + .45 * grit());
      const x = w * (i < 25 ? along : across);
      const y = h * (i < 25 ? across : along);
      ctx.fillStyle = i % 4 ? '#4028117a' : '#f5cb8573';
      const size = .025 + .066 * grit();
      ctx.fillRect(x, y, size, size * .72);
    }
    ctx.restore();
  };
  for (let row = 0; row < 9; row++) {
    const y = 13.25 + row * 0.55;
    const x = 10.12 + Math.sin(row * 0.63) * 0.15 + rand() * 0.12;
    const span = 1.17 - row * 0.04;
    if (row % 3 === 1) {
      flag(x, y, span * 0.51, 0.43);
      flag(x + span * 0.55, y + 0.04, span * 0.42, 0.41);
    } else flag(x, y, span, 0.46 - rand() * 0.08);
  }
  for (let row = 0; row < 4; row++) flag(11.12 + rand() * 0.17, 6.65 + row * 0.56, 0.65 + rand() * 0.1, 0.42);
  ctx.restore();
}

type Scatter = 'fern' | 'straw' | 'dock' | 'leaves' | 'yarrow' | 'stones';
// A rear crop can be wider or tighter around identical debris. Height relative to the
// planting's nominal width is a world property, independent of the selected painting.
const heightAboveGround: Record<Exclude<Scatter, 'leaves'>, number> = {
  fern: 0.46, straw: 0.46, dock: 0.42, yarrow: 0.46, stones: 0.36,
};

function scatter(ctx: CanvasRenderingContext2D, view: View, gx: number, gy: number, kind: Scatter, width: number, flip: boolean): void {
  // Both oak-leaf paintings show the same side of fallen leaves and a twig.
  // Keep the chosen painting with its planting and turn the entire mark with the soil.
  const flat = kind === 'leaves';
  const face = vegetationView('yard_scatter', kind, flip, flat ? 0 : view.rot);
  if (!face) return;
  const { art } = face;
  const p = project(view, gx, gy);
  if (flat) {
    const w = width * view.zoom, h = w * art.h / art.w;
    const sign = view.rot === 0 ? 1 : -1;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(face.mirror ? -sign : sign, sign);
    ctx.drawImage(art.img, -w / 2, -h / 2, w, h);
    ctx.restore();
    return;
  }
  const top = width * view.zoom * heightAboveGround[kind];
  const h = top / face.foot[1];
  const w = h * art.w / art.h;
  ctx.save();
  const rect = spriteRect(p, w, h, face.foot, face.mirror);
  ctx.translate(rect.x + w / 2, rect.y);
  if (face.mirror) ctx.scale(-1, 1);
  ctx.drawImage(art.img, -w / 2, 0, w, h);
  ctx.restore();
}

// Small changes of material at the base of each object. Sow these independently
// of the main scatter, so changes here never reshuffle the rest of the garden.
function footing(ctx: CanvasRenderingContext2D, view: View, prop: Prop) {
  const x = prop.x + prop.w / 2, y = prop.y + prop.h / 2;
  const rand = seeded(prop.x * 53 + prop.y * 97);
  const wood = prop.kind === 'woodpile';
  const well = prop.kind === 'well';
  const bed = prop.kind === 'veg';
  if (!wood && !well && !bed && !['barrel', 'mailbox', 'rock'].includes(prop.kind)) return;
  const w = bed ? 1.12 : wood ? .52 : well ? .88 : .6;
  const d = wood || well ? .94 : .62;
  ctx.save();
  ctx.transform(...groundMatrix(view));
  ctx.translate(x, y);
  groundPatch(ctx, well ? '44,38,26' : '95,59,30', 0, 0, w + .68, d + .53, well ? .75 : .55);
  function chip(ink: string) {
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.moveTo(-1, -.4);
    ctx.lineTo(wood ? -.6 : -.32, -.88);
    ctx.lineTo(.95, -.23);
    ctx.lineTo(wood ? .65 : .26, .62);
    ctx.lineTo(-.62, .53);
    ctx.fill();
  }
  // Wedges of bark at the rack, damp stones at the well, crumbs of soil along the beds.
  for (let i = 0; i < (well || wood ? 46 : 24); i++) {
    const a = rand() * Math.PI * 2, r = .69 + rand() * .7;
    // Leave gaps between the little drifts and vary their direction.
    if (Math.cos(a * 3 + x) > .53) continue;
    const size = (.038 + .095 * rand()) * (well ? 1.24 : 1);
    ctx.save();
    ctx.translate(Math.cos(a) * w * r, Math.sin(a) * d * r);
    ctx.rotate(rand() * Math.PI);
    ctx.scale(size, size * (wood ? .29 : .65));
    chip('#301e14ad');
    ctx.translate(-.08, -.3);
    const bark = i % 3 ? '#965f30' : '#d09a55';
    const grit = i % 2 ? '#786650' : '#534a3b';
    chip(wood ? bark : well ? grit : '#634425');
    ctx.fillStyle = '#ffdb915e';
    ctx.fillRect(-.54, -.58, .78, .23);
    ctx.restore();
  }
  ctx.restore();
  if (well || wood || bed) {
    scatter(ctx, view, x - w, y + .24, well ? 'fern' : 'straw', well ? 27 : 17, false);
    scatter(ctx, view, x + w, y - .35, well ? 'stones' : 'leaves', 21, true);
  }
  if (prop.kind === 'rock' || prop.kind === 'mailbox') scatter(ctx, view, x - .38, y + .29, 'dock', 17, false);
}

/** Furrows spread a little past the vegetable beds to tie them into the lawn. */
function garden(ctx: CanvasRenderingContext2D, view: View, gx: number, gy: number, rand: () => number): void {
  ctx.save();
  ctx.transform(...groundMatrix(view));
  const bed = ctx.createRadialGradient(gx + 1, gy + 0.56, 0.15, gx + 1, gy + 0.56, 1.62);
  bed.addColorStop(0, 'rgba(73,48,26,.68)');
  bed.addColorStop(0.68, 'rgba(95,62,32,.54)');
  bed.addColorStop(1, 'rgba(109,75,37,0)');
  ctx.fillStyle = bed;
  ctx.fillRect(gx - 0.65, gy - 1.1, 3.3, 3.3);
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const x = gx - 0.19 + i * 0.48;
    ctx.strokeStyle = 'rgba(66,49,29,.42)';
    ctx.lineWidth = 0.065;
    ctx.beginPath();
    ctx.moveTo(x - rand() * 0.06, gy - 0.22);
    ctx.lineTo(x + rand() * 0.09, gy + 1.17 + rand() * 0.06);
    ctx.stroke();
  }
  ctx.restore();
}

// Apple leaves have a pointed blade and a lighter folded edge. Draw them flat on the same
// ground plane as the paving so each little drift turns with its tree.
const leafInks = ['#9b6737', '#b48139', '#89603b', '#a75833', '#b99a4b', '#77743d'];
function appleLitter(ctx: CanvasRenderingContext2D, view: View, field: TerrainField, gx: number, gy: number): void {
  const rand = seeded(Math.floor(gx * 881 + gy * 587));
  ctx.save();
  ctx.transform(...groundMatrix(view));
  const bearing = rand() * Math.PI * 2;
  for (let j = 0; j < 4; j++) {
    const angle = bearing + j * 2.15 + rand() * 0.6;
    const reach = 0.45 + rand() * 0.85;
    const cx = gx + Math.cos(angle) * reach;
    const cy = gy + Math.sin(angle) * reach;
    const cover = vergeCover(cx, cy) * weightAt(field, 'grass', cx, cy);
    groundPatch(ctx, '94,63,32', cx, cy, 1.15, 0.69, 0.52 * cover);
    for (let i = 0; i < 48; i++) {
      // Overlapping leaves collect in the hollow; only the loose fringe reaches the turf.
      const loose = i < 21;
      const x = cx + (rand() + rand() - 1) * (loose ? 1.72 : 0.66);
      const y = cy + (rand() + rand() - 1) * (loose ? 1.11 : 0.38);
      if (rand() >= vergeCover(x, y) * weightAt(field, 'grass', x, y)) continue;
      const length = 0.11 + rand() * 0.15;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(bearing + (rand() - 0.5) * 4.8);
      ctx.scale(length, length * (0.45 + rand() * 0.27));
      ctx.fillStyle = leafInks[Math.floor(rand() * leafInks.length)]!;
      ctx.strokeStyle = '#5a432d';
      ctx.lineWidth = 0.09;
      ctx.beginPath();
      ctx.moveTo(-0.53, 0.10);
      ctx.quadraticCurveTo(-0.14, -0.83, 0.57, -0.13);
      ctx.quadraticCurveTo(0.04, 0.62, -0.53, 0.10);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-0.39, 0.08);
      ctx.quadraticCurveTo(-0.05, -0.09, 0.24, -0.05);
      ctx.strokeStyle = 'rgba(225,181,107,0.65)';
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();
}

// Baked at native lot coordinates. Keep the RNG separate from the authored plantings.
function turf(c: CanvasRenderingContext2D, view: View, field: TerrainField) {
  const rand = seeded(2132);
  c.save();
  c.transform(...groundMatrix(view));
  for (let i = 0; i < 980; i++) {
    const x = rand() * GRID_W, y = rand() * GRID_H;
    const grass = weightAt(field, 'grass', x, y);
    const cover = vergeCover(x, y);
    const moss = fbm(x * .81, y * .81, 733) > .53;
    if (grass > .47) {
      const colour = cover < .42 ? '125,71,35' : moss ? '68,80,27' : '171,131,55';
      groundPatch(c, colour, x, y, .43 + rand(), .28 + rand() * .52, .17 + rand() * .19);
    }
    const gravel = !cover || grass < .47;
    for (let j = 0; j < (gravel ? 6 : 13); j++) {
      const gx = x + (rand() + rand() - 1) * .9, gy = y + (rand() + rand() - 1) * .65;
      const size = .016 + rand() ** 3 * .068;
      c.beginPath();
      c.ellipse(gx, gy, size, size * .53, rand() * 3, 0, Math.PI * 2);
      c.fillStyle = gravel ? '#38271970' : moss ? '#33401c61' : '#65522463';
      c.fill();
      if (gravel) {
        c.fillStyle = '#ebb77980';
        c.fillRect(gx - size * .7, gy - size * .68, size, size * .53);
      } else if (rand() < cover * .48) {
        // Short blades remain upright even on the opposite side.
        const tip = (view.rot ? 1 : -1) * size * 1.8;
        c.strokeStyle = moss ? '#c2b76587' : '#e5bb6e73';
        c.lineWidth = .026;
        c.beginPath();
        c.moveTo(gx, gy);
        c.quadraticCurveTo(gx + tip, gy, gx + tip, gy + tip);
        c.stroke();
      }
    }
  }
  c.restore();
}

// Flattened grass and leaves are sampled once per orientation. A removed device
// leaves no dark rectangle in the static ground cache.
const rushes = new Map<number, HTMLCanvasElement>();
export function pressedGrass(c: CanvasRenderingContext2D, x: number, y: number, fence: boolean, facing = 0) {
  const key = fence ? facing : 4;
  let tile = rushes.get(key);
  if (!tile) {
    tile = document.createElement('canvas');
    tile.width = tile.height = 144;
    const b = tile.getContext('2d')!;
    const rand = seeded(1002 + key);
    b.translate(72, 72);
    b.scale(72, 72);
    if (fence) b.rotate([0, Math.PI / 2, -Math.PI / 4, Math.PI / 4][facing]!);
    groundPatch(b, '108,65,33', 0, 0, .92, fence ? .48 : .8, .74);
    for (let i = 0; i < 56; i++) {
      const u = rand() * 1.25 - .625;
      const v = (i % 2 ? 1 : -1) * (rand() * .25 + (fence ? .09 : .3));
      const leaf = fence && i % 3 === 0;
      const r = leaf ? .078 + rand() * .075 : .08;
      b.save();
      b.translate(u, v);
      b.rotate(rand() * 3);
      if (leaf) contactShadow(b, 0, 0, r * 1.45, r, .8);
      b.fillStyle = leaf ? leafInks[i % 5]! : i % 2 ? '#f0ce7085' : '#644923af';
      b.beginPath();
      b.ellipse(0, 0, r, r * (leaf ? .57 : .15), 0, 0, Math.PI * 2);
      b.fill();
      if (leaf) {
        b.fillStyle = '#ffcb7588';
        b.fillRect(-r, -.02, r * 1.3, .022);
      }
      b.restore();
    }
    rushes.set(key, tile);
  }
  c.drawImage(tile, x - 1, y - 1, 2, 2);
}

export function dressYardFloor(ctx: CanvasRenderingContext2D, view: View, field: TerrainField): void {
  turf(ctx, view, field);
  const rand = seeded(15928);
  ctx.save();
  for (const prop of PROPS) {
    if (prop.kind === 'veg') garden(ctx, view, prop.x, prop.y, rand);
    footing(ctx, view, prop);
    if (prop.kind === 'apple') appleLitter(ctx, view, field, prop.x + prop.w / 2, prop.y + prop.h / 2);
    if (prop.kind === 'oak') {
      for (let i = 0; i < 7; i++) {
        const gx = prop.x + 0.55 + (rand() + rand() - 1) * 1.9;
        const gy = prop.y + 0.61 + (rand() + rand() - 1) * 1.55;
        scatter(ctx, view, gx, gy, 'leaves', 11 + rand() * 13, rand() < 0.5);
      }
    }
  }
  foundationSoil(ctx, view);
  paving(ctx, view);

  // Plants grow in islands; litter and bracken mass at the wood's edge, slate at the shoulders
  // of the track. Keep the centres of the approaches clear for the silhouettes of infected.
  for (let i = 0; i < 860; i++) {
    const gx = rand() * (GRID_W + 4) - 2;
    const gy = rand() * (GRID_H + 4) - 2;
    const trait = rand();
    const flip = rand() < 0.5;
    const patch = fbm(gx * 0.53, gy * 0.53, 79);
    if (weightAt(field, 'forest', gx, gy) > 0.45) {
      if (patch > 0.44) scatter(ctx, view, gx, gy, trait > 0.67 ? 'fern' : 'leaves', 13 + rand() * 18, flip);
    } else if (weightAt(field, 'grass', gx, gy) > 0.6) {
      if (patch < 0.61 || trait >= vergeCover(gx, gy)) continue;
      const kind = trait < 0.12 ? 'yarrow' : trait < 0.55 ? 'straw' : 'dock';
      scatter(ctx, view, gx, gy, kind, 15 + rand() * 14, flip);
    } else if (trait > 0.58 && trait < vergeCover(gx, gy) && weightAt(field, 'path', gx, gy) < 0.95) {
      scatter(ctx, view, gx, gy, 'stones', 11 + rand() * 13, flip);
    }
  }
  ctx.restore();
}
