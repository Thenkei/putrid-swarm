import { sprite } from '../engine/assets';
import { line } from '../engine/i18n';
import { smoothstep } from './noise';

const WIDTH = 960, HEIGHT = 412;
export const VHS_STREET_SECONDS = 7;
export const VHS_TRACKING_SECONDS = .32;
let raster: CanvasPattern | null | undefined;
// Vanishing points are measured on the four paintings. The shooting plane and the art
// share each shot's optical centre, including during the slow push down the street.
const STREETS = [
  { id: 'market', names: ['Les halles', 'Market hall'], x: .516, y: .548, zoom: 1.39, skyline: 160 },
  { id: 'cinema', names: ['Le cinéma', 'The cinema'], x: .500, y: .490, zoom: 1.26, skyline: 158 },
  { id: 'underpass', names: ['Sous les rails', 'Under the tracks'], x: .491, y: .646, zoom: 1.51, skyline: 195 },
  { id: 'garage', names: ['Le garage', 'The garage'], x: .497, y: .456, zoom: 1.19, skyline: 151 },
] as const;
export const VHS_DURATION = VHS_STREET_SECONDS * STREETS.length;

export function vhsStreet(elapsed: number, lane: number, still: boolean) {
  const camera = Math.min(STREETS.length - 1, Math.floor(elapsed / VHS_STREET_SECONDS));
  const street = STREETS[camera]!;
  const phase = elapsed / VHS_STREET_SECONDS - camera;
  const zoom = street.zoom * (1 + (still ? 0 : .045 * phase));
  const center = WIDTH / 2 - (still ? 0 : 5 * lane);
  return { street, camera, phase, center, zoom, left: center - street.x * WIDTH * zoom,
    top: street.skyline - street.y * HEIGHT * zoom };
}

type StreetFrame = ReturnType<typeof vhsStreet>;

const perspective = (depth: number) => .11 + .89 * depth * (.40 + .60 * depth);
export const vhsHeight = (depth: number) => 138 * perspective(depth);
export const vhsFoot = (frame: StreetFrame, depth: number) =>
  frame.street.skyline + (HEIGHT - 24 - frame.street.skyline) * perspective(depth);
export const vhsAcross = (frame: StreetFrame, lane: number, depth: number) =>
  frame.center + (WIDTH / 2 + lane * 243 - frame.center) * perspective(depth);

type RoadTarget = { lane: number; depth: number; kind: 'runner' | 'brute' | 'mail' | 'cart' };

/** A press on an actor follows its painted lane, even near the vanishing
 * point. Open asphalt keeps the three broad steering zones. This only
 * moves the player, so the first body or cart in that lane still blocks fire. */
export function vhsLaneAt(frame: StreetFrame, targets: readonly RoadTarget[], x: number, y: number): number {
  let lane = Math.max(-1, Math.min(1, Math.floor(3 * x / WIDTH) - 1));
  let best = Infinity;
  for (const t of targets) {
    const size = vhsHeight(t.depth);
    const height = size * (t.kind === 'cart' ? .68 : .95);
    const halfWidth = size * (t.kind === 'cart' || t.kind === 'mail' ? .46 : .26);
    const dx = x - vhsAcross(frame, t.lane, t.depth);
    const dy = y - (vhsFoot(frame, t.depth) - height / 2);
    if (Math.abs(dx) > halfWidth + 7 || Math.abs(dy) > height / 2 + 5) continue;
    const distance = dx * dx + dy * dy;
    if (distance < best) {
      best = distance;
      lane = Math.round(t.lane);
    }
  }
  return lane;
}

/** The next street is already live while the tape head catches up. The readouts are laid on top afterwards. */
export function drawVhsRaster(ctx: CanvasRenderingContext2D, frame: StreetFrame, still: boolean): void {
  const age = frame.phase * VHS_STREET_SECONDS;
  ctx.save();
  if (!still && frame.camera > 0 && age < VHS_TRACKING_SECONDS) {
    const progress = age / VHS_TRACKING_SECONDS;
    const envelope = 1 - smoothstep(.08, VHS_TRACKING_SECONDS, age);
    const seam = Math.round(HEIGHT * (.89 - .46 * progress));
    const drift = Math.round(envelope * (10 + 3 * (Math.floor(age * 24) % 3)));
    for (const [offset, height, shift] of [[-8, 8, drift], [3, 5, -Math.round(drift * .53)]] as const) {
      const row = seam + offset;
      if (!shift) continue;
      ctx.drawImage(ctx.canvas, 0, row, WIDTH, height, shift, row, WIDTH, height);
      ctx.fillStyle = '#211c28';
      ctx.fillRect(shift > 0 ? 0 : WIDTH + shift, row, Math.abs(shift), height);
    }
    const band = ctx.createLinearGradient(0, seam - 24, 0, seam + 25);
    band.addColorStop(0, '#23213100');
    band.addColorStop(.36, `rgba(27,25,40,${.33 * envelope})`);
    band.addColorStop(.50, `rgba(159,180,167,${.25 * envelope})`);
    band.addColorStop(.57, `rgba(45,34,52,${.37 * envelope})`);
    band.addColorStop(1, '#23213100');
    ctx.fillStyle = band;
    ctx.fillRect(0, seam - 24, WIDTH, 49);
  }
  if (raster === undefined) {
    const tile = document.createElement('canvas');
    tile.width = 1; tile.height = 4;
    const ink = tile.getContext('2d');
    if (ink) {
      ink.fillStyle = '#1b152321';
      ink.fillRect(0, 3, 1, 1);
    }
    raster = ctx.createPattern(tile, 'repeat');
  }
  if (raster) {
    ctx.fillStyle = raster;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }
  ctx.restore();
}

export function streetName(frame: StreetFrame) {
  const [fr, en] = frame.street.names;
  return line(fr, en);
}

export function drawVhsStreet(ctx: CanvasRenderingContext2D, frame: StreetFrame, time: number, still: boolean) {
  const { street, zoom, left, top } = frame;
  const back = sprite('epic_vhs_' + street.id);
  if (back) ctx.drawImage(back.img, left, top, WIDTH * zoom, HEIGHT * zoom);
  else {
    // The tape stays readable if an individual background could not be loaded.
    ctx.fillStyle = '#323040';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = '#30292a';
    ctx.fillRect(0, street.skyline, WIDTH, HEIGHT - street.skyline);
  }
  if (still || !back) return;
  if (street.id === 'underpass') {
    // Leaking bridge joints form rings on the painted road beside the central lane.
    for (const [x, y, offset] of [[.33,.78,0],[.69,.83,.37],[.58,.71,.81]] as const) {
      const age = (time * .78 + offset) % 1;
      ctx.beginPath();
      ctx.ellipse(left + x * WIDTH * zoom, top + y * HEIGHT * zoom,
        1 + age * 10, .5 + age * 2.2, 0, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(171,196,205,' + .37 * (1 - age) + ')';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
}
