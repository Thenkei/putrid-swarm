import { ENTRIES, PROPS, inGrid, isStaticBlocked, type Prop } from '../core/map';
import type { Sprite } from '../engine/assets';
import { hash2, seeded } from './noise';
import { depthOf, groundMatrix, project, world, type View } from './projection';
import { spriteRect } from './registration';
import { castShadow, contactShadow, groundPatch } from './shadows';
import { vergeCover, weightAt, type TerrainField } from './terrainfield';
import { windAt } from './wind';
import type { BrushPassage } from './brush';
import { vegetationView } from './vegetation';

type Plant = 'foxtail' | 'knapweed' | 'clover' | 'bramble' | 'hazel' | 'nettle' | 'cabbage' | 'leeks' | 'chicory';
type Habitat = 'meadow' | 'hedge' | 'verge';

// World height from the soil to the tallest leaf. Turning the camera reveals a different
// crop around that same crown without changing its height above the planting.
const heightAboveGround: Record<Plant, number> = {
  foxtail: 24, knapweed: 25, clover: 14, bramble: 32, hazel: 34,
  nettle: 26, cabbage: 18, leeks: 22, chicory: 22,
};

// Each elongated patch has a dominant species, companions, and bare space between its neighbours.
// The hedge follows the boundary in discontinuous runs. The verges follow the two wheel tracks.
const patches: Record<Habitat, readonly (readonly [gx: number, gy: number, rx: number, ry: number, count: number, dominant: Plant])[]> = {
  hedge: [
    [3.5, 1.55, 2.8, 0.58, 9, 'hazel'], [16.5, 1.6, 3.2, 0.74, 10, 'bramble'],
    [1.5, 6.4, 0.7, 2.5, 8, 'nettle'], [1.6, 16.3, 0.65, 2.7, 9, 'bramble'],
    [20.5, 5.1, 0.55, 2.75, 9, 'hazel'], [20.4, 17.2, 0.6, 2.4, 8, 'bramble'],
    [4.7, 20.45, 2.8, 0.72, 9, 'bramble'], [17.9, 20.45, 2.1, 0.68, 8, 'nettle'],
    [5.2, -0.75, 2.5, 0.85, 10, 'nettle'], [17.1, -0.9, 2.0, 1.0, 8, 'bramble'],
    [-0.9, 5.95, 0.9, 2.25, 9, 'bramble'], [-0.65, 15.5, 0.9, 2.35, 9, 'nettle'],
    [22.5, 4.4, 0.85, 1.85, 9, 'bramble'], [22.65, 17.75, 0.82, 2.2, 9, 'nettle'],
    [4.55, 22.6, 2.4, 0.78, 10, 'nettle'], [16.6, 22.5, 2.3, 0.98, 10, 'bramble'],
  ],
  meadow: [
    [5.7, 17.65, 2.35, 0.95, 12, 'knapweed'], [15.9, 18.45, 2.55, 1.1, 15, 'foxtail'],
    [5.8, 6.3, 2.2, 0.76, 11, 'clover'], [17.7, 7.8, 1.8, 1.0, 11, 'foxtail'],
    [4.3, 13.2, 1.65, 0.8, 10, 'clover'], [13.0, 3.05, 1.9, 0.63, 10, 'knapweed'],
  ],
  verge: [
    [9.48, 16.4, 0.32, 2.1, 8, 'chicory'], [12.55, 18.75, 0.36, 2.1, 9, 'foxtail'],
    [17.8, 10.5, 2.45, 0.32, 9, 'chicory'], [19.55, 13.52, 1.55, 0.43, 6, 'clover'],
  ],
};
const companions: Record<Habitat, readonly Plant[]> = {
  meadow: ['foxtail', 'knapweed', 'clover'], hedge: ['bramble', 'hazel', 'nettle'], verge: ['chicory', 'clover', 'foxtail'],
};
const sills = Object.values(ENTRIES);

interface Planting { gx: number; gy: number; kind: Plant; scale: number; flip: boolean; bed?: Prop }

interface MovingPlant {
  art: Sprite;
  gx: number;
  gy: number;
  wx: number;
  wy: number;
  width: number;
  height: number;
  root: number;
  trait: number;
  compliance: number;
  flip: boolean;
  drawBase?: boolean;
}

const crowns: [MovingPlant[], MovingPlant[]] = [[], []];
type VegetablePlant = MovingPlant & { depth: number };
const vegetableRows: [VegetablePlant[], VegetablePlant[]] = [[], []];
const compliance: Record<Plant, number> = {
  foxtail: 0.24, knapweed: 0.18, clover: 0.08, bramble: 0.11, hazel: 0.14,
  nettle: 0.2, cabbage: 0.065, leeks: 0.22, chicory: 0.2,
};
// Wind and a passing body can bend a crown together.
const MAX_BEND = 3.6;

function plantings(field: TerrainField): Planting[] {
  const rand = seeded(78431);
  const plants: Planting[] = [];
  function add(gx: number, gy: number, kind: Plant, scale: number, bed?: Prop): void {
    plants.push({ gx, gy, kind, scale, flip: rand() < 0.5, ...(bed && { bed }) });
  }
  for (const habitat of ['hedge', 'meadow', 'verge'] as const) {
    const palette = companions[habitat];
    for (const [cx, cy, rx, ry, count, dominant] of patches[habitat]) {
      const start = plants.length;
      for (let i = 0; i < count * 3 && plants.length - start < count; i++) {
        const angle = rand() * Math.PI * 2;
        const r = Math.sqrt(rand());
        // Meadow plants spread from a mature tuft into a smaller satellite. Leave a strip
        // of open grass between the two; hedges and trackside plants follow their borders.
        const tuft = habitat === 'meadow' ? (rand() < 0.72 ? -0.42 : 0.67) : 0;
        const spread = tuft < 0 ? 0.65 : tuft > 0 ? 0.34 : 1;
        const gx = cx + (tuft + Math.cos(angle) * r * spread) * rx;
        const gy = cy + (tuft * 0.26 + Math.sin(angle) * r * spread) * ry;
        // Doorsteps, charge lanes and the road bed stay clear, even where they cross plain lawn.
        if (inGrid(gx, gy) && isStaticBlocked(Math.floor(gx), Math.floor(gy))) continue;
        if (sills.some(c => Math.hypot(gx - c.x - 0.5, gy - c.y - 0.5) < 1.45)) continue;
        if (rand() >= vergeCover(gx, gy)) continue;
        if (weightAt(field, 'path', gx, gy) + weightAt(field, 'gravel', gx, gy) > 0.58) continue;
        if (plants.slice(start).some(p => Math.hypot(p.gx - gx, p.gy - gy) < 0.39)) continue;
        const kind = rand() < 0.51 ? dominant : palette[Math.floor(rand() * palette.length)]!;
        const size = habitat === 'meadow' ? (tuft < 0 ? 1.15 : 0.82) * (1 - 0.38 * r) : 0.96 - 0.20 * r;
        add(gx, gy, kind, size * (0.85 + 0.37 * rand()));
      }
    }
  }
  // Two deliberate short rows just outside each timber vegetable bed. Position the taller
  // leeks behind the brassicas in the world, so the beds also read as rows from the reverse side.
  for (const bed of PROPS.filter(p => p.kind === 'veg')) {
    for (let i = 0; i < 5; i++) {
      add(bed.x - 0.12 + i * 0.54, bed.y + 1.35 + rand() * 0.07, 'cabbage', 0.84 + 0.25 * rand(), bed);
      add(bed.x - 0.14 + i * 0.54, bed.y - 0.33 - rand() * 0.08, 'leeks', 0.85 + 0.22 * rand(), bed);
    }
  }
  return plants;
}

/** Depth-sort on each side before baking. All cameras share the same species at the same world positions. */
export function drawYardPlants(ctx: CanvasRenderingContext2D, view: View, field: TerrainField): void {
  const plants = plantings(field).sort((a, b) => depthOf(view.rot, a.gx, a.gy) - depthOf(view.rot, b.gx, b.gy));
  const moving = crowns[view.rot];
  moving.length = 0;
  const rows = vegetableRows[view.rot];
  rows.length = 0;
  // Leaf mould joins the bases of the hedge plants; the meadow remains broken turf.
  ctx.save();
  ctx.transform(...groundMatrix(view));
  for (const [cx, cy, rx, ry] of patches.hedge) {
    groundPatch(ctx, '43,44,24', cx, cy, rx * 1.19, ry * 1.40, 0.49);
  }
  ctx.restore();
  const stamps = plants.flatMap(plant => {
    const face = vegetationView('yard_flora', plant.kind, plant.flip, view.rot);
    if (!face) return [];
    const { art, key } = face;
    const top = heightAboveGround[plant.kind] * plant.scale * view.zoom;
    const h = top / face.foot[1];
    const w = h * art.w / art.h;
    const p = project(view, plant.gx, plant.gy);
    const rect = spriteRect(p, w, h, face.foot, face.mirror);
    return [{ plant, key, art, p, x: rect.x + w / 2, top, w, h, foot: face.foot, flip: face.mirror }];
  });
  // First project every canopy onto the ground. Plant silhouettes are drawn on a separate
  // pass so a leaf cannot cast a flat ground shadow over its neighbour's crown.
  for (const { key, p, top, w, h, foot, flip } of stamps) {
    contactShadow(ctx, p.x, p.y, w * 0.48, Math.max(2.7, w * 0.16), 0.62);
    if (top > 14 * view.zoom) {
      castShadow(ctx, key, p.x, p.y, h, flip, 0.34, 0.9, foot);
    }
  }
  const liveBounds: { left: number; right: number; top: number; bottom: number }[] = [];
  for (const { plant, art, p, x, top, w, h, foot, flip } of stamps) {
    const trait = hash2(Math.floor(plant.gx * 53), Math.floor(plant.gy * 71), 87);
    const live = plant.bed !== undefined || trait < 0.52;
    // A foreground plant overlapping a moving crown must be drawn after it, even
    // if its own leaves are still. Include the space a brush can bend the crown into.
    const reach = live ? top * compliance[plant.kind] * MAX_BEND : 0;
    const box = { left: x - w / 2 - reach, right: x + w / 2 + reach, top: p.y - top, bottom: p.y - top + h };
    const overlaps = !plant.bed && liveBounds.some(b => box.left < b.right && box.right > b.left && box.top < b.bottom && box.bottom > b.top);
    ctx.save();
    ctx.translate(x, p.y - top);
    if (flip) ctx.scale(-1, 1);
    if (live || overlaps) {
      const stage = world(view.rot, plant.gx, plant.gy);
      const stem = { art, gx: plant.gx, gy: plant.gy, wx: stage.x + (x - p.x) / view.zoom, wy: stage.y - top / view.zoom,
        width: w / view.zoom, height: h / view.zoom, trait, compliance: live ? compliance[plant.kind] : 0, flip };
      if (plant.bed) {
        const bed = plant.bed;
        const bedDepth = depthOf(view.rot, bed.x + bed.w / 2, bed.y + bed.h / 2) + .4;
        const depth = depthOf(view.rot, plant.gx, plant.gy);
        // Both rows run the length of the bed. At an end, the bed centre's depth
        // alone can put a leaf behind the near board or in front of the far one.
        const nearer = (plant.kind === 'cabbage') === (view.rot === 0);
        rows.push({ ...stem, root: art.h * foot[1], depth: nearer ? Math.max(depth, bedDepth + .01) : Math.min(depth, bedDepth - .01) });
      } else {
        liveBounds.push(box);
        const root = live ? Math.round(art.h * (foot[1] - 0.05)) : art.h;
        if (!overlaps) {
          const cut = h * root / art.h;
          ctx.drawImage(art.img, 0, root, art.w, art.h - root, -w / 2, cut, w, h - cut);
        }
        moving.push({ ...stem, root, drawBase: live && overlaps });
      }
    } else ctx.drawImage(art.img, -w / 2, 0, w, h);
    ctx.restore();
  }
}

function* visiblePlants<T extends MovingPlant>(plants: readonly T[], view: View) {
  const centre = world(view.rot, view.cx, view.cy);
  const ox = view.x + view.w / 2 - centre.x * view.zoom;
  const oy = view.y + view.h / 2 - centre.y * view.zoom;
  for (const plant of plants) {
    const x = ox + plant.wx * view.zoom;
    const y = oy + plant.wy * view.zoom;
    const w = plant.width * view.zoom;
    const h = plant.height * view.zoom;
    const reach = w / 2 + h * plant.compliance * MAX_BEND;
    if (x + reach < view.x || x - reach > view.x + view.w || y + h < view.y || y > view.y + view.h) continue;
    yield { plant, x, y };
  }
}

function paintWindPlant(ctx: CanvasRenderingContext2D, view: View, time: number, passage: BrushPassage | undefined,
  plant: MovingPlant, x: number, y: number, sourceHeight: number): void {
  const w = plant.width * view.zoom, h = plant.height * view.zoom;
  const cap = h * plant.root / plant.art.h;
  const contact = plant.compliance ? passage?.displacement(plant.gx, plant.gy, view.rot, time) : undefined;
  const bend = plant.compliance && plant.compliance * (windAt(time, plant.gx, plant.gy, plant.trait, view.rot)
    + 2.3 * (contact?.bend ?? 0));
  if (plant.drawBase) {
    ctx.save();
    ctx.transform(plant.flip ? -1 : 1, 0, 0, 1, x, y + cap);
    ctx.drawImage(plant.art.img, 0, plant.root, plant.art.w, plant.art.h - plant.root, -w / 2, 0, w, h - cap);
    ctx.restore();
  }
  ctx.save();
  ctx.transform(plant.flip ? -1 : 1, 0, -bend, 1 - 2.5 * plant.compliance * (contact?.pressure ?? 0), x, y + cap);
  ctx.drawImage(plant.art.img, 0, 0, plant.art.w, sourceHeight, -w / 2, -cap, w, h * sourceHeight / plant.art.h);
  ctx.restore();
}

/** Keep the soil end fixed and paint overlapping stems from back to front. */
export function drawWindPlants(ctx: CanvasRenderingContext2D, view: View, time: number, passage?: BrushPassage): void {
  for (const { plant, x, y } of visiblePlants(crowns[view.rot], view)) {
    paintWindPlant(ctx, view, time, passage, plant, x, y, plant.root);
  }
}

/** Cabbages and leeks stand on opposite sides of the timber. Queue the whole
 * plant at its own depth so neither its root nor crown shows through the bed. */
export function* vegetableRowDrawables(ctx: CanvasRenderingContext2D, view: View, time: number, passage?: BrushPassage) {
  for (const { plant, x, y } of visiblePlants(vegetableRows[view.rot], view)) {
    yield { depth: plant.depth, draw: () => paintWindPlant(ctx, view, time, passage, plant, x, y, plant.art.h) };
  }
}
