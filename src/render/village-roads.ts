import type { LocationId } from '../core/types';
import { smoothstep } from './noise';

type Point = readonly [x: number, y: number];
interface Route {
  readonly path: Path2D;
  readonly stops: readonly { readonly point: Point; readonly distance: number }[];
  readonly length: number;
}

// Coordinates in the 1280 × 853 village painting. Routes follow the roads from the refuge
// gate to the street outside each destination, sharing the same bends where the roads meet.
const outbound = [[316, 781], [369, 807], [430, 809], [495, 785], [553, 753], [577, 721]] as const;
const junction = [[567, 677], [547, 624], [524, 565]] as const;
const north = [[494, 529], [446, 482], [469, 465], [458, 407], [444, 377], [465, 346], [479, 315], [442, 280], [415, 241]] as const;
export const VILLAGE_ROADS: Readonly<Record<LocationId, readonly Point[]>> = {
  shed: [...outbound, [617, 743], [673, 769], [747, 780], [828, 777], [838, 763], [839, 747]],
  garage: [...outbound, ...junction, [490, 530], [449, 491], [384, 478], [321, 471], [294, 451]],
  hardware: [...outbound, ...junction, [568, 531], [625, 510], [641, 481]],
  grocery: [...outbound, ...junction, [568, 531], [634, 510], [712, 505], [774, 485], [822, 458], [877, 481], [965, 509], [1004, 497]],
  post: [...outbound, ...junction, ...north, [366, 255], [311, 261], [258, 251], [235, 239]],
  police: [...outbound, ...junction, ...north, [469, 255], [521, 265], [583, 273], [653, 269], [678, 246]],
  townhall: [...outbound, ...junction, [568, 531], [634, 510], [712, 505], [774, 477], [814, 437],
    [831, 411], [823, 367], [801, 326], [811, 301], [852, 287], [886, 268], [924, 285], [992, 297], [1067, 298]],
};

const routes = new Map<LocationId, Route>();

function routeFor(id: LocationId): Route {
  const cached = routes.get(id);
  if (cached) return cached;
  const points = VILLAGE_ROADS[id];
  const path = new Path2D();
  const first = points[0]!;
  const stops = [{ point: first, distance: 0 }];
  let last = first;
  let length = 0;
  path.moveTo(...first);
  const add = (point: Point) => {
    length += Math.hypot(point[0] - last[0], point[1] - last[1]);
    last = point;
    stops.push({ point, distance: length });
    path.lineTo(...point);
  };
  // Round the survey points at the bends. Using the same samples for the line and its cursor
  // keeps the cursor on the painted road even at a junction.
  for (let i = 1; i < points.length - 1; i++) {
    const previous = points[i - 1]!, corner = points[i]!, next = points[i + 1]!;
    const a: Point = [(previous[0] + corner[0]) / 2, (previous[1] + corner[1]) / 2];
    const b: Point = [(corner[0] + next[0]) / 2, (corner[1] + next[1]) / 2];
    for (let s = 0; s <= 6; s++) {
      const t = s / 6, u = 1 - t;
      add([u * u * a[0] + 2 * t * u * corner[0] + t * t * b[0],
        u * u * a[1] + 2 * t * u * corner[1] + t * t * b[1]]);
    }
  }
  add(points[points.length - 1]!);
  const route = { path, stops, length };
  routes.set(id, route);
  return route;
}

function roadPin(ctx: CanvasRenderingContext2D, point: Point, color: string, radius: number): void {
  ctx.beginPath();
  ctx.arc(point[0], point[1], radius, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#281c14';
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fill();
}

/** Amber is a possible trip. A faded chalk line still locates a closed or unaffordable destination. */
export function drawVillageRoad(ctx: CanvasRenderingContext2D, place: LocationId,
  plate: { x: number; y: number; w: number; h: number }, age: number, available: boolean, still: boolean): void {
  const route = routeFor(place);
  const start = route.stops[0]!.point;
  const end = route.stops[route.stops.length - 1]!.point;
  const t = still ? 1 : smoothstep(0, .68, age);
  const color = available ? '#ffdf94' : '#d1c5af';
  ctx.save();
  ctx.translate(plate.x, plate.y);
  ctx.scale(plate.w / 1280, plate.h / 853);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(39, 27, 18, .83)';
  ctx.lineWidth = 8;
  ctx.stroke(route.path);
  ctx.strokeStyle = available ? 'rgba(255, 220, 148, .48)' : color;
  ctx.lineWidth = available ? 3 : 2;
  ctx.setLineDash([6, 9]);
  ctx.stroke(route.path);
  ctx.setLineDash([]);
  if (available && t > 0) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 3.5;
    const distance = route.length * t;
    let cursor: Point | undefined;
    ctx.beginPath();
    ctx.moveTo(...start);
    for (let i = 1; i < route.stops.length; i++) {
      const next = route.stops[i]!;
      if (next.distance > distance) {
        const previous = route.stops[i - 1]!;
        const a = (distance - previous.distance) / (next.distance - previous.distance);
        cursor = [previous.point[0] + (next.point[0] - previous.point[0]) * a,
          previous.point[1] + (next.point[1] - previous.point[1]) * a];
        ctx.lineTo(...cursor);
        break;
      }
      ctx.lineTo(...next.point);
    }
    ctx.stroke();
    if (cursor) {
      // A bead of fresh ink travels to the pin and settles into the road.
      ctx.beginPath();
      ctx.arc(...cursor, 10, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,201,97,.32)';
      ctx.fill();
      roadPin(ctx, cursor, '#fff0c1', 5);
    }
  }
  roadPin(ctx, start, '#bfd38d', 5);
  roadPin(ctx, end, color, 5);
  ctx.restore();
}
