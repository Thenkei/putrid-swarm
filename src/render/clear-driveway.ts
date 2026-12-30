import { PARKED } from '../core/car-path';
import type { DrivewayChoice } from '../core/clear-driveway';
import type { WagonPlan } from '../core/driveway';
import type { Cell, GameState } from '../core/types';
import { hasLeftArm } from '../core/orchard';
import { magnified } from '../engine/dom';
import { drivewayDevices } from './driveway-devices';
import type { Particle } from './world';
import { carDepartureShot, departingCar, drawDrivewayImpacts } from './car-departure';
import { project, unproject, type Point, type View } from './projection';
import { drawYardPicture, yardStill } from './yard-picture';

export const spotName = (index: number) => String.fromCharCode(65 + index);

/** Keep the camera fixed between comparisons, even if the driver changes direction.
 * Return marker positions in CSS pixels for clicks on the painting. */
export function paintDriveway(canvas: HTMLCanvasElement, state: GameState, plan: WagonPlan, origin: Cell,
  choices: DrivewayChoice[], selected: DrivewayChoice | undefined, elapsed: number) {
  const { width, height } = canvas.getBoundingClientRect();
  if (!width || !height) return [];
  const scale = Math.min(2, 1280 / width, 960 / height);
  if (canvas.width !== Math.round(width * scale)) canvas.width = Math.round(width * scale);
  if (canvas.height !== Math.round(height * scale)) canvas.height = Math.round(height * scale);
  const base: View = { x: 0, y: 0, w: canvas.width, h: canvas.height, cx: PARKED.x, cy: PARKED.y, zoom: 1, rot: 0 };
  const spots = choices.flatMap(c => c.target ? [c.target] : []);
  const points = [origin, ...spots, ...plan.frontBlockers, { x: 14, y: 10 }, { x: 19, y: 12 }, { x: 16, y: 16 }]
    .map(c => project(base, c.x + .5, c.y + .5));
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  const w = Math.max(...xs) - x, h = Math.max(...ys) - y;
  const centre = unproject(base, x + w / 2, y + h / 2 - 20);
  const view = { ...base, cx: centre.gx, cy: centre.gy, zoom: Math.min(base.w / (w + 94), base.h / (h + 126), 3.2) };
  const at = (c: Cell) => project(view, c.x + .5, c.y + .5);
  const ctx = canvas.getContext('2d')!;
  const scene = yardStill(state);
  const shot = elapsed > 0 && carDepartureShot(!hasLeftArm(state), plan.route);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (shot) {
    const particles: Particle[] = [];
    const impacts = new Map(plan.impacts.map(hit => [hit.before.id, hit]));
    const devices = drivewayDevices(state.yard, impacts, elapsed, particles);
    drawYardPicture(ctx, view, state, { ...scene, time: elapsed, secondsSinceCarRoll: elapsed,
      departureRoute: plan.route, departingCar: departingCar(shot, shot.rollAt + elapsed, scene.daylightProgress, null, impacts) },
      { devices, particles });
    return [];
  }
  const drivewayTargets = [origin, ...plan.frontBlockers, ...plan.impacts.map(hit => hit.before)];
  if (selected?.target) drivewayTargets.push(selected.target);
  drawYardPicture(ctx, view, state, { ...scene, drivewayPreview: plan.route, drivewayTargets });
  drawDrivewayImpacts(ctx, view, plan.impacts);
  const start = at(origin);
  // What is drawn over the picture is as large as the words beside it.
  const ink = scale * magnified(canvas);
  const radius = Math.max(10, Math.min(16 * ink, 16 * view.zoom));
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const stroke = (colour: string) => {
    ctx.strokeStyle = '#23150f';
    ctx.lineWidth = 5 * ink;
    ctx.stroke();
    ctx.strokeStyle = colour;
    ctx.lineWidth = 2 * ink;
    ctx.stroke();
  };
  // The parked wagon can hide the next obstacle. Keep it distinct from
  // the solid ring around the selected piece and the red collision marks.
  ctx.setLineDash([5 * ink, 4 * ink]);
  for (const piece of plan.frontBlockers) {
    if (piece.x === origin.x && piece.y === origin.y) continue;
    const p = at(piece);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 22 * view.zoom, 11 * view.zoom, 0, 0, Math.PI * 2);
    stroke('#ffd16d');
  }
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.ellipse(start.x, start.y, 25 * view.zoom, 12 * view.zoom, 0, 0, Math.PI * 2);
  stroke('#ffd16d');
  if (selected?.target) {
    const end = at(selected.target);
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.quadraticCurveTo((start.x + end.x) / 2, Math.min(start.y, end.y) - 25 * view.zoom, end.x, end.y);
    ctx.setLineDash([6 * ink, 5 * ink]);
    stroke('#e2ffa1');
    ctx.setLineDash([]);
  }
  function mark(point: Point, index: number, picked: boolean) {
    const colour = picked ? '#c7f07b' : '#ffe3a2';
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = picked ? colour : '#332619';
    ctx.fill();
    stroke(colour);
    ctx.font = 'bold ' + Math.round(radius * 1.25) + 'px sans-serif';
    ctx.fillStyle = picked ? '#251c10' : colour;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(spotName(index), point.x, point.y + 1);
    return { x: point.x * width / canvas.width, y: point.y * height / canvas.height };
  }
  // Move the chosen pin off the trap so the player can see its actual footprint.
  const markers = spots.map((spot, index) => {
    const point = at(spot);
    const chosen = spot === selected?.target;
    if (chosen) {
      ctx.beginPath();
      ctx.ellipse(point.x, point.y, 23 * view.zoom, 11 * view.zoom, 0, 0, Math.PI * 2);
      stroke('#c7f07b');
      const below = point.y + radius + 12 * view.zoom;
      const pin = { x: point.x, y: Math.min(base.h - radius - 4 * ink, below) };
      if (spots.every(other => {
        if (other === spot) return true;
        const p = at(other);
        return Math.hypot(pin.x - p.x, pin.y - p.y) >= 2 * radius + 5;
      })) return mark(pin, index, true);
    }
    return mark(point, index, chosen);
  });
  ctx.restore();
  return markers;
}
