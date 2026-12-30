import { ENTRIES, HOUSE_CENTER } from './core/map';
import { smoothstep } from './core/math';
import type { EnemyImpact } from './core/night';
import type { SectorId } from './core/types';
import { project, unproject, type Rot, type View } from './render/projection';
import { houseOffset, HOUSE_PAINT_SCALE } from './render/registration';

/** Corners inside the painted door jambs, in pixels on the 760-wide facade. */
export const DOOR_OPENINGS: Readonly<Record<SectorId, { x: number; y: number; w: number; h: number; rise: number }>> = {
  portail: { x: 200, y: 501, w: 89, h: 156, rise: 19 },
  grange: { x: 526, y: 519, w: 201, h: 201, rise: -61 },
  arriere: { x: 198, y: 503, w: 72, h: 145, rise: 17 },
  verger: { x: 531, y: 482, w: 68, h: 181, rise: -24 },
};

export const VISIBLE_DOORS: Readonly<Record<Rot, readonly SectorId[]>> = {
  0: ['portail', 'grange'], 1: ['arriere', 'verger'],
};

/** The two images show disjoint exterior walls. Read the actual threshold on its painted face
 * once, then give every camera the same world-space contact, including one looking over the roof. */
function doorway(sector: SectorId) {
  const rot: Rot = VISIBLE_DOORS[0].includes(sector) ? 0 : 1;
  const view: View = { rot, cx: HOUSE_CENTER.x, cy: HOUSE_CENTER.y, zoom: 1, x: 0, y: 0, w: 0, h: 0 };
  const d = DOOR_OPENINGS[sector];
  const sill = houseOffset(rot, d.x + d.w / 2, d.y + d.h + d.rise / 2);
  const point = unproject(view, sill.dx, -sill.lift);
  return { view, sx: sill.dx, sy: -sill.lift, gx: point.gx, gy: point.gy, width: d.w * HOUSE_PAINT_SCALE, slope: d.rise / d.w };
}
export const THRESHOLDS = { portail: doorway('portail'), grange: doorway('grange'), arriere: doorway('arriere'), verger: doorway('verger') };
export const DOOR_OUTWARD = { portail: [0, 1], grange: [1, 0], arriere: [0, -1], verger: [-1, 0] } as const;

export const DOOR_REACH = 1.3;
/** Shoved by the others, someone at work on a door can stand this much further out for a frame. He has not left it. */
const JOSTLE = 0.15;

/** Distance from the soles to the door in grid cells. For the common
 * attackers the leading palm is 44–46 ink pixels ahead of the feet on
 * their 110-pixel strike sheets. One grid step projects 32 pixels across. */
export function stanceReach(e: Pick<EnemyImpact, 'type' | 'def'>): number {
  switch (e.type) {
    case 'shambler': return .80;
    case 'runner': return .84;
    case 'brute': return 1.10;
    default: return Math.min(.66, .32 * e.def.size + .07);
  }
}

type Approaching = EnemyImpact & { boss?: { sector: SectorId } | null; unbarred?: boolean };
type Stance = Pick<EnemyImpact, 'x' | 'y' | 'fx' | 'fy'> & { threshold?: SectorId };

export function doorStance<T extends Approaching>(e: T): T & { threshold?: SectorId } {
  const stance = doorFoot(e);
  return stance === e ? e : { ...e, ...stance };
}

/** Pathfinding stops near the entry cell. Carry the last step to the painted boards.
 * A pressure plate only needs the feet, not a copy of the whole enemy per check. */
export function doorFoot(e: Approaching): Stance {
  const mower = e.type === 'mower', sector = mower && e.boss ? e.boss.sector : e.target;
  const foot = approachDoor(e, sector, mower ? 0.12 : DOOR_REACH);
  const exit = e.mailExit;
  if (!exit || e.travel === undefined) return foot;
  const weight = 1 - smoothstep(0, 1.37, e.travel - exit.atTravel);
  if (weight <= 0) return foot;
  const knocking = e.gripTarget === exit.sector;
  const [nx, ny] = DOOR_OUTWARD[exit.sector];
  return { x: foot.x + exit.dx * weight, y: foot.y + exit.dy * weight,
    fx: knocking ? -nx : foot.fx, fy: knocking ? -ny : foot.fy, threshold: foot.threshold ?? exit.sector };
}

function approachDoor(e: Approaching, sector: SectorId, contactDistance: number): Stance {
  const entry = ENTRIES[sector];
  const distance = Math.hypot(e.x - entry.x - 0.5, e.y - entry.y - 0.5);
  const approach = 0.92;
  const held = contactDistance + (e.type === 'mower' ? 0 : JOSTLE);
  if (distance >= contactDistance + approach || e.lureDevice !== null || e.crawlDepth > 0 ||
    (distance > held && e.action !== 'walk' && e.action !== 'charge')) return e;
  const door = THRESHOLDS[sector], [nx, ny] = DOOR_OUTWARD[sector];
  const p = project(door.view, e.x, e.y);
  // The isometric projection sends a whole column walking up a lane toward
  // one jamb. Measure the walkers across the actual lane, ignoring depth.
  const walker = e.type === 'shambler' || e.type === 'runner' || e.type === 'brute';
  const lateral = (nx === 0 ? e.x - entry.x - .5 : entry.y + .5 - e.y) * (door.view.rot ? -1 : 1);
  const side = walker
    ? Math.max(-.425, Math.min(.425, lateral * .66)) + (e.offsetX - e.offsetY) * .10
    : Math.max(-.32, Math.min(.32, (p.x - door.sx) / door.width)) + (e.offsetX - e.offsetY) * .22;
  const along = side * door.width;
  const at = unproject(door.view, door.sx + along, door.sy + along * door.slope);
  const reach = stanceReach(e);
  const t = 1 - smoothstep(contactDistance, contactDistance + approach, distance);
  // Brutes plant wide on the other side of the steps, reaching across
  // the plank. Keep that stance through the whole blow, even if a
  // neighbour joins or falls. Their palm still meets the same point.
  // With no plank left to lean on, they come straight up the steps like the others.
  const brace = e.type === 'brute' && !e.unbarred ? (nx + ny) * .28 : 0;
  const ox = brace ? ny + brace : nx, oy = brace ? nx + brace : ny;
  return { x: e.x + (at.gx + ox * reach - e.x) * t, y: e.y + (at.gy + oy * reach - e.y) * t,
    fx: e.fx + (-ox - e.fx) * t, fy: e.fy + (-oy - e.fy) * t, threshold: sector };
}
