import { DEVICES, isTrap } from '../core/data/devices';
import { GRID_H, GRID_W } from '../core/map';
import type { TraceMark } from '../core/night-tracks';
import type { Cell, DeviceInstance, GameState } from '../core/types';
import { routeCoverage, type YardForecast } from '../core/yard-forecast';
import type { DrivewayImpact } from '../core/driveway';
import { drawDrivewayImpacts } from './car-departure';
import { depthOf, project, unproject, type Rot, type View } from './projection';
import { dayDeviceVisual, inspectionForeground, pickDevice } from './world';
import { drawYardPicture, yardStill } from './yard-picture';
import { yardRouteChange } from './yard-route-change';

interface Photo {
  state: GameState;
  origin: DeviceInstance;
  subject: DeviceInstance | undefined;
  cursor: Cell;
  rot: Rot;
  close: boolean;
  editing: boolean;
  invalid: boolean;
  before: YardForecast;
  forecast: YardForecast;
  impacts: readonly DrivewayImpact[];
  footprints: TraceMark | undefined;
}

/** One still, in the same projection as the yard. Keep the wide camera fixed
 * as a new location is tried. The close camera follows each one-tile adjustment. */
export function paintDevice(canvas: HTMLCanvasElement, photo: Photo) {
  const box = canvas.getBoundingClientRect();
  if (!box.width || !box.height) return;
  const scale = Math.min(2, 1480 / box.width, 1024 / box.height);
  canvas.width = Math.round(box.width * scale);
  canvas.height = Math.round(box.height * scale);
  const { state, origin, subject, cursor, rot, close, editing, invalid, before, forecast, impacts, footprints } = photo;
  const def = DEVICES[origin.type];
  const focus = { x: cursor.x + .5, y: cursor.y + .5 };
  const zoom = close ? Math.min(3.2, canvas.width / 315, canvas.height / 188)
    : Math.min(canvas.width / ((GRID_H + GRID_W - 8) * 32 + 58), canvas.height / ((GRID_H + GRID_W - 8) * 16 + 124));
  const view: View = { x: 0, y: 0, w: canvas.width, h: canvas.height, zoom, rot,
    cx: close ? focus.x : GRID_W / 2, cy: close ? focus.y : GRID_H / 2 };
  const centre = unproject(view, view.w / 2, view.h / 2 - (close ? 24 : 30) * zoom);
  const camera = { ...view, cx: centre.gx, cy: centre.gy };
  const point = project(camera, focus.x, focus.y);
  const ctx = canvas.getContext('2d')!;
  // A horn can be hidden along with the posts enclosing it. Bring those posts
  // into the same inspection layer, with the selected mechanism painted last.
  const blocked = subject?.type === 'horn' && !subject.broken && routeCoverage(subject, forecast) === 'blocked';
  const devices = state.yard.devices.map(d => {
    const selected = d.id === subject?.id;
    const post = blocked && !d.broken && d.type === 'fence' && Math.abs(d.x - subject.x) + Math.abs(d.y - subject.y) === 1;
    return { ...dayDeviceVisual(d, selected), cutaway: selected || post };
  });
  if (blocked) devices.sort((a, b) => Number(a.highlight) - Number(b.highlight));
  const scene = yardStill(state);
  const foreground = close ? inspectionForeground(camera, focus) : undefined;
  const active = subject && !subject.broken;
  const changed = before.routes !== forecast.routes && yardRouteChange(before.routes, forecast.routes);
  drawYardPicture(ctx, camera, state, {
    ...scene,
    inspectionSpot: focus, hoverCell: cursor,
    ...(foreground && { inspectionForeground: foreground }),
    hoverRadius: active && isTrap(origin.type) && origin.type !== 'barrier' ? def.reach : 0,
    ...(active && origin.type === 'barrier' && { hoverBarrier: subject.facing }),
    ...(editing && { workTarget: { ...point, depth: depthOf(rot, focus.x, focus.y) + .3 } }),
    ...(footprints ? { footprints } : { routes: forecast.routes, traffic: forecast.traffic,
      ...(changed && { routeChange: changed }) }),
  }, { devices, particles: [] });
  // A chalk outline marks the actual cell, including on the far side of the house.
  ctx.save();
  ctx.lineJoin = 'round';
  const moved = origin.x !== cursor.x || origin.y !== cursor.y;
  function outline(colour: string) {
    ctx.strokeStyle = '#211006';
    ctx.lineWidth = scale * 4;
    ctx.stroke();
    ctx.strokeStyle = colour;
    ctx.lineWidth = scale * 1.8;
    ctx.stroke();
  }
  if (moved) {
    const start = project(camera, origin.x + .5, origin.y + .5);
    ctx.beginPath();
    ctx.ellipse(start.x, start.y, 23 * zoom, 12 * zoom, 0, 0, Math.PI * 2);
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(point.x, point.y);
    ctx.setLineDash([5 * scale, 4 * scale]);
    outline('#ffda88');
    ctx.setLineDash([]);
  }
  ctx.beginPath();
  const radius = Math.max(12 * scale, 32 * zoom);
  ctx.moveTo(point.x - radius, point.y);
  ctx.lineTo(point.x, point.y - radius / 2);
  ctx.lineTo(point.x + radius, point.y);
  ctx.lineTo(point.x, point.y + radius / 2);
  ctx.closePath();
  const hit = impacts.find(impact => impact.before.id === subject?.id);
  outline(invalid || !subject || hit?.after.broken ? '#ff7555' : moved && !hit ? '#ceff8d' : '#ffe290');
  ctx.restore();
  if (impacts.length) drawDrivewayImpacts(ctx, camera, impacts);
  return (event: MouseEvent) => {
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.x) * canvas.width / rect.width;
    const y = (event.clientY - rect.y) * canvas.height / rect.height;
    const { gx, gy } = unproject(camera, x, y);
    const cell = { x: Math.floor(gx), y: Math.floor(gy) };
    const device = pickDevice(camera, devices, x, y, false, scene.houseHpRatio,
      { time: scene.time, ...(foreground && { revealedProps: foreground }) });
    return { cell, id: device?.id };
  };
}
