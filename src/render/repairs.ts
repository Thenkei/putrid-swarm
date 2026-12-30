import { HOUSE_CENTER, sectorOf } from '../core/map';
import type { RepairKey } from '../core/repairs';
import type { GameState } from '../core/types';
import { THRESHOLDS } from '../house-layout';
import { sizeCanvas, type Seen } from './photo-camera';
import { depthOf, project, sectorRotation, unproject, type View } from './projection';
import { dayDeviceVisual } from './world';
import { drawYardPicture, yardStill } from './yard-picture';

/** The same centre and side of the house in the estimate and when returning to work. */
export function repairView(state: GameState, key: RepairKey) {
  if (key === 'house') return { rot: 0 as const, zoom: 1, cx: HOUSE_CENTER.x - 2, cy: HOUSE_CENTER.y - 2 };
  if (typeof key === 'number') {
    const d = state.yard.devices.find(d => d.id === key)!;
    return { rot: sectorRotation(sectorOf(d.x, d.y)), zoom: 1.4, cx: d.x + .5, cy: d.y + .5 };
  }
  const sill = THRESHOLDS[key];
  return { rot: sectorRotation(key), zoom: 1.25, cx: sill.gx, cy: sill.gy };
}

/** Put the selected job just above the tappable gain label. Use the resulting
 * yard, including its later sun, broken boards, repaired sprites and door bars.
 * `seen` moves the camera on its way to the job. */
export function paintRepair(canvas: HTMLCanvasElement, state: GameState, key: RepairKey, seen: Seen = aim => aim) {
  const { width, height } = canvas.getBoundingClientRect();
  if (!width || !height) return;
  const scale = Math.min(2, 1280 / width, 960 / height);
  sizeCanvas(canvas, width * scale, height * scale);
  const target = repairView(state, key);
  const house = key === 'house', device = typeof key === 'number';
  const base: View = { ...target, x: 0, y: 0, w: canvas.width, h: canvas.height,
    zoom: Math.min(3.2, canvas.width / (house ? 350 : 245), (canvas.height - 44 * scale) / (house ? 288 : device ? 120 : 160)) };
  const top = house ? 88 : device ? 27 : 45;
  const centre = unproject(base, base.w / 2, base.h / 2 - top * base.zoom + 16 * scale);
  const view = seen({ ...base, cx: centre.gx, cy: centre.gy });
  const point = project(view, target.cx, target.cy);
  const scene = yardStill(state);
  const devices = state.yard.devices.map(d => dayDeviceVisual(d, d.id === key));
  drawYardPicture(canvas.getContext('2d')!, view, state, {
    ...scene,
    doorHighlight: device || house ? null : key,
    ...(device && {
      inspectionSpot: { x: target.cx, y: target.cy },
      workTarget: { ...point, depth: depthOf(view.rot, target.cx, target.cy) + .3 },
    }),
  }, { devices, particles: [] });
}
