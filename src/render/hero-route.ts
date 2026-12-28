import { cellOf, GRID_W, GRID_H, HOUSE, idx, isStaticBlocked, PARKED_CAR } from '../core/map';
import type { Cell, DeviceInstance } from '../core/types';
import type { Point } from './projection';

interface Crossing {
  /** Index of the take-off point. The next point is the landing. */
  readonly leg: number;
  readonly fence: DeviceInstance;
}

interface Route {
  readonly points: readonly Point[];
  readonly crossings: readonly Crossing[];
}

// No free ground to put the boots down. The film can open directly at
// boarding instead of playing a walk through the player's defences.
const noWalk: Route = { points: [], crossings: [] };

// A couple of extra strides are quicker than climbing. Charge for the
// climb in ground units so a nearby opening wins, even around a corner.
const CLIMB_COST = 2.5;
const BEND_MARGIN = .23;
const directions = [[1,0],[0,1],[-1,0],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]] as const;
const centre = (i: number) => ({ x: i % GRID_W + .5, y: Math.floor(i / GRID_W) + .5 });
const cell = ({ x, y }: Point) => idx(Math.floor(x), Math.floor(y));
const bumper = idx(PARKED_CAR.x, PARKED_CAR.y + PARKED_CAR.h);
const besidePost = bumper - GRID_W - 1;

// Test the whole leg against a padded cell, including a graze at a corner.
function touches(a: Point, b: Point, c: Cell, pad: number) {
  let first = 0, last = 1;
  for (const axis of ['x','y'] as const) {
    const delta = b[axis] - a[axis];
    const lo = c[axis] - pad - a[axis], hi = c[axis] + 1 + pad - a[axis];
    if (!delta) {
      if (lo > 0 || hi < 0) return false;
    } else {
      first = Math.max(first, (delta > 0 ? lo : hi) / delta);
      last = Math.min(last, (delta > 0 ? hi : lo) / delta);
    }
  }
  return first <= last;
}

interface Hop {
  readonly from: number;
  readonly over?: DeviceInstance;
}

type Blocked = (x: number, y: number) => boolean;

// The door mark is in a buildable tile near its upper-right corner.
// Approach from the same side of the rail as the mark for each rotation.
function acrossDoor(rail: DeviceInstance | undefined, dy: number) {
  if (!rail) return false;
  if (rail.facing === 2) return dy > 0;
  return rail.facing !== 1 && dy < 0;
}

// Each walk edge goes to a clear neighbour. A climb is one indivisible
// cardinal edge, so he cannot turn on a post or land in the car.
function search(origin: number, target: number, posts: ReadonlyMap<number, DeviceInstance>, solid: Blocked) {
  const cost = new Float64Array(GRID_W * GRID_H).fill(Infinity);
  const via = new Map<number, Hop>();
  const open = new Set([origin]);
  cost[origin] = 0;
  while (open.size) {
    let best = Infinity, here = -1;
    for (const i of open) if (cost[i]! < best) { best = cost[i]!; here = i; }
    if (here === target) break;
    open.delete(here);
    const { x, y } = cellOf(here);
    for (const [dx, dy] of directions) {
      let nx = x + dx, ny = y + dy;
      if (isStaticBlocked(nx, ny)) continue;
      const fence = posts.get(idx(nx, ny));
      let price = Math.hypot(dx, dy);
      let over: DeviceInstance | undefined;
      if (dx && dy) {
        // The wagon and last starter post occupy diagonally touching
        // cells. Their painted corners leave the original bumper gap.
        const gap = here === besidePost && idx(nx, ny) === bumper;
        if (fence || (!gap && (solid(nx, y) || solid(x, ny)))) continue;
      } else if (fence && idx(nx, ny) !== target) {
        over = fence;
        nx += dx; ny += dy;
        if (solid(nx, ny)) continue;
        // A broadside crossing toward the camera reads best.
        const along = dx ? fence.facing === 0 : fence.facing === 1;
        price += 1 + CLIMB_COST + (along ? 2 : 0) + (dx + dy < 0 ? .7 : 0);
      }
      const next = idx(nx, ny);
      if (next === target) {
        if (acrossDoor(posts.get(target), dy)) continue;
        // Prefer walking down the side of the car into the matching halt.
        if (dx) price += 3;
        if (over) price += 1;
      }
      if (best + price >= cost[next]!) continue;
      cost[next] = best + price;
      via.set(next, over ? { from: here, over } : { from: here });
      open.add(next);
    }
  }
  return via;
}

/** Replan only the outdoor walk. The cinematic landing and the exact foot
 * mark of the first boarding drawing are part of the art registration. */
export function heroRoute(original: readonly Point[], devices: readonly DeviceInstance[]): Route {
  const posts = new Map<number, DeviceInstance>();
  for (const d of devices) if (d.type === 'fence' && !d.broken) posts.set(idx(d.x, d.y), d);
  const blocked = [...posts.values()].some(d =>
    original.some((a, i) => i > 0 && touches(original[i - 1]!, a, d, .065)));
  if (!blocked) return { points: original, crossings: [] };

  const start = original[0]!, end = original[original.length - 1]!;
  const target = cell(end);
  const solid: Blocked = (x, y) => isStaticBlocked(x, y) || posts.has(idx(x, y));
  // The window landing is still on the painted foundation. Its next
  // walkable cell is on the other side of the sill at the front door.
  const { x: sx, y: sy } = cellOf(cell(start));
  const origin = idx(sx, isStaticBlocked(sx, sy) ? sy + 1 : sy);
  if (posts.has(origin)) return noWalk;
  const via = search(origin, target, posts, solid);
  if (!via.has(target)) return noWalk;

  const path = [target];
  while (path[0] !== origin) path.unshift(via.get(path[0]!)!.from);
  const track = path.map(centre);
  // Follow the same gap left by the two paintings as the authored route.
  // Never move a take-off or landing away from the axis of its fence.
  const gap = path.findIndex((tile, i) => tile === bumper && path[i - 1] === besidePost);
  if (gap > 0 && !via.get(besidePost)?.over) track[gap - 1]!.y -= .15;
  if (gap > 0 && !via.get(path[gap + 1]!)?.over) {
    track[gap]!.x += .22;
    track[gap]!.y -= .17;
  }
  const points: Point[] = [start];
  const crossings: Crossing[] = [];
  function append(p: Point) {
    const prev = points[points.length - 1]!;
    if (prev.x !== p.x || prev.y !== p.y) points.push(p);
  }
  // Pull the line taut between fixed contacts. Leave room for the curve
  // rounding each turn, except where the sole begins on the house art.
  function clear(a: Point, b: Point) {
    const pad = BEND_MARGIN;
    for (let y = Math.floor(Math.min(a.y,b.y)-pad); y <= Math.max(a.y,b.y)+pad; y++) {
      for (let x = Math.floor(Math.min(a.x,b.x)-pad); x <= Math.max(a.x,b.x)+pad; x++) {
        if (a === start && a.y >= HOUSE.y1 && b.y > a.y && y === HOUSE.y1 && x >= HOUSE.x0 && x <= HOUSE.x1) continue;
        if (solid(x, y) && touches(a, b, {x,y}, pad)) return false;
      }
    }
    return true;
  }
  let anchor = 0;
  function walk(to: number) {
    for (let i = anchor; i < to;) {
      let next = to;
      while (next > i + 1 && !clear(points[points.length - 1]!,track[next]!)) next--;
      append(track[next]!);
      i = next;
    }
  }
  for (let i = 1; i < path.length; i++) {
    const over = via.get(path[i]!)!.over;
    if (over || i === gap) {
      walk(i - 1);
      append(track[i - 1]!);
      if (over) crossings.push({ leg: points.length - 1, fence: over });
      else if (via.get(path[i + 1]!)?.over) append({ x: PARKED_CAR.x + .2, y: PARKED_CAR.y + PARKED_CAR.h - .2 });
      append(track[i]!);
      anchor = i;
    }
  }
  // A full final leg down the side of the wagon keeps the last halt on
  // the driver's foot mark without a tiny turn into the door.
  const last = path.length - 2;
  const straight = last > anchor && path[last - 1]! - path[last]! === path[last]! - target;
  walk(straight ? last - 1 : last);
  append(end);
  return { points, crossings };
}
