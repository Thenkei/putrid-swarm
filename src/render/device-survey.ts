import { DEVICES, isTrap } from '../core/data/devices';
import { GRID_H, GRID_W } from '../core/map';
import type { TraceMark } from '../core/night-tracks';
import type { Cell, DeviceInstance, GameState } from '../core/types';
import type { YardForecast } from '../core/yard-forecast';
import type { DrivewayImpact } from '../core/driveway';
import { magnified } from '../engine/dom';
import { drawDrivewayImpacts } from './car-departure';
import { sizeCanvas, type Seen } from './photo-camera';
import { depthOf, project, unproject, type Rot, type View } from './projection';
import { dayDeviceVisual, inspectionForeground, pickDevice, type Ghost } from './world';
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
  preview: { before: YardForecast; after: YardForecast } | undefined;
  hornBlocked: boolean;
  impacts: readonly DrivewayImpact[];
  footprints: TraceMark | undefined;
  /** The defence as it would stand on the tile under the pointer. */
  ghost: Ghost | undefined;
  /** The other defence under the pointer, which a click opens. */
  lit: number | undefined;
}

/** One still, in the same projection as the yard. Keep the wide camera fixed
 * as a new location is tried. The close camera follows each one-tile adjustment.
 * `seen` moves the camera on its way there; the pointer is answered for where it goes. */
export function paintDevice(canvas: HTMLCanvasElement, photo: Photo, seen: Seen = aim => aim) {
  const box = canvas.getBoundingClientRect();
  if (!box.width || !box.height) return;
  const scale = Math.min(2, 1480 / box.width, 1024 / box.height);
  sizeCanvas(canvas, box.width * scale, box.height * scale);
  const { state, origin, subject, cursor, rot, close, editing, invalid, preview, hornBlocked, impacts, footprints, ghost, lit } = photo;
  const def = DEVICES[origin.type];
  const focus = { x: cursor.x + .5, y: cursor.y + .5 };
  const zoom = close ? Math.min(3.2, canvas.width / 315, canvas.height / 188)
    : Math.min(canvas.width / ((GRID_H + GRID_W - 8) * 32 + 58), canvas.height / ((GRID_H + GRID_W - 8) * 16 + 124));
  const view: View = { x: 0, y: 0, w: canvas.width, h: canvas.height, zoom, rot,
    cx: close ? focus.x : GRID_W / 2, cy: close ? focus.y : GRID_H / 2 };
  const centre = unproject(view, view.w / 2, view.h / 2 - (close ? 24 : 30) * zoom);
  const aim: View = { ...view, cx: centre.gx, cy: centre.gy };
  const camera = seen(aim);
  const point = project(camera, focus.x, focus.y);
  const ctx = canvas.getContext('2d')!;
  // What is drawn over the picture is as large as the words beside it.
  const ink = scale * magnified(canvas);
  // A horn can be hidden along with the posts enclosing it. Bring those posts
  // into the same inspection layer, with the selected mechanism painted last.
  const devices = state.yard.devices.map(d => {
    const selected = d.id === subject?.id;
    const post = hornBlocked && !!subject && !d.broken && d.type === 'fence' && Math.abs(d.x - subject.x) + Math.abs(d.y - subject.y) === 1;
    return { ...dayDeviceVisual(d, selected || d.id === lit), cutaway: selected || post };
  });
  if (hornBlocked) devices.sort((a, b) => Number(a.highlight) - Number(b.highlight));
  const scene = yardStill(state);
  const foreground = close ? inspectionForeground(camera, focus) : undefined;
  // What it covers is shown where the pointer would put it, as when it is built; without a pointer, where it stands.
  const active = ghost ? ghost.ok && ghost : subject && !subject.broken && subject;
  const changed = preview && preview.before.routes !== preview.after.routes && yardRouteChange(preview.before.routes, preview.after.routes);
  drawYardPicture(ctx, camera, state, {
    ...scene,
    inspectionSpot: ghost ? { x: ghost.x + .5, y: ghost.y + .5 } : focus, hoverCell: ghost ?? cursor,
    ...(ghost && { ghost, showBuildable: true }),
    ...(foreground && { inspectionForeground: foreground }),
    hoverRadius: active && isTrap(origin.type) && origin.type !== 'barrier' ? def.reach : 0,
    ...(active && origin.type === 'barrier' && { hoverBarrier: active.facing ?? 0 }),
    ...(editing && { workTarget: { ...point, depth: depthOf(rot, focus.x, focus.y) + .3 } }),
    ...(footprints ? { footprints } : preview && { routes: preview.after.routes, traffic: preview.after.traffic,
      ...(changed && { routeChange: changed }) }),
  }, { devices, particles: [] });
  // A chalk outline marks the actual cell, including on the far side of the house.
  ctx.save();
  ctx.lineJoin = 'round';
  const moved = origin.x !== cursor.x || origin.y !== cursor.y;
  function outline(colour: string) {
    ctx.strokeStyle = '#211006';
    ctx.lineWidth = ink * 4;
    ctx.stroke();
    ctx.strokeStyle = colour;
    ctx.lineWidth = ink * 1.8;
    ctx.stroke();
  }
  if (moved) {
    const start = project(camera, origin.x + .5, origin.y + .5);
    ctx.beginPath();
    ctx.ellipse(start.x, start.y, 23 * camera.zoom, 12 * camera.zoom, 0, 0, Math.PI * 2);
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(point.x, point.y);
    ctx.setLineDash([5 * ink, 4 * ink]);
    outline('#ffda88');
    ctx.setLineDash([]);
  }
  ctx.beginPath();
  const radius = Math.max(12 * ink, 32 * camera.zoom);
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
    const { gx, gy } = unproject(aim, x, y);
    const cell = { x: Math.floor(gx), y: Math.floor(gy) };
    const device = pickDevice(aim, devices, x, y, false, scene.houseHpRatio,
      { time: scene.time, ...(foreground && { revealedProps: foreground }) });
    return { cell, id: device?.id };
  };
}
