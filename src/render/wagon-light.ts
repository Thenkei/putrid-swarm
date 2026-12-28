import type { DepartingCar } from './car-departure';
import { smoothstep } from './noise';
import { wagonDetails } from './wagon-details';
import sweep from './wagon-turn.json';

type Driving = Extract<DepartingCar, { kind: 'driving' }>;
type Detail = (typeof wagonDetails)[string];
const panes = new Map<string, Path2D>();

// Light fades across the lens and then into a separate, much softer halo.
// A sliver of glass seen almost edge-on should never throw a full circular flare.
function glow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number,
  strength: number, hot: string, tint: string, slope = 0) {
  if (strength <= 0) return;
  ctx.save();
  ctx.transform(rx, rx * slope, 0, ry, x, y);
  ctx.globalAlpha *= strength;
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  light.addColorStop(0, hot);
  light.addColorStop(.42, tint);
  light.addColorStop(1, 'transparent');
  ctx.fillStyle = light;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

function lamps(ctx: CanvasRenderingContext2D, { head, tail }: Detail, car: Driving) {
  const night = car.headlights;
  const [left, right] = head;
  const slope = Math.max(-1.25, (right[1] - left[1]) / (right[0] - left[0]));
  for (const [x, y, rx, ry] of head) {
    // The paint gives the two lenses different widths in a three-quarter view.
    const facing = smoothstep(0, 14, rx);
    glow(ctx, x, y, 35 + rx, 45, (.04 + .54 * night) * facing, '#fff0b0', '#ffb85699');
    glow(ctx, x, y, rx * 1.12, ry * 1.15, (.14 + .84 * night) * (.42 + .58 * facing), '#ffffed', '#ffecb9', slope);
  }
  if (!tail) return;
  const [x, y, rx, ry, white] = tail;
  const visible = smoothstep(0, 4, rx);
  const running = .16 + .26 * night;
  const red = running + (1 - running) * car.brake;
  glow(ctx, x, y, 30, 34, visible * (.06 + .2 * night + .54 * car.brake), '#ff5225', '#ff2800b0');
  glow(ctx, x, y, rx * 1.22, ry * 1.16, visible * red, '#ffb057', '#ff3412');
  if (car.reverseLamp) {
    const reverse = car.reverseLamp * visible;
    glow(ctx, x, white, 24, 21, .5 * reverse, '#fffde4', '#d2e7ff87');
    glow(ctx, x, white, rx * 1.4, ry * .72, reverse, '#ffffff', '#fffde4');
  }
}

// The sky slides across the intact painted glass as the wagon turns. The
// window rubbers, pillars and mirror stay outside these inset shapes.
function reflections(ctx: CanvasRenderingContext2D, art: Detail, car: Driving, centre: number) {
  const daylight = 1 - .78 * car.headlights;
  const travel = car.distance * Math.sin(car.yaw + Math.PI / 4);
  const phase = .84 + travel * .115 + car.yaw * .37;
  if (typeof Path2D !== 'undefined') {
    let mask = panes.get(art.glass);
    if (!mask) {
      mask = new Path2D(art.glass);
      panes.set(art.glass, mask);
    }
    const x = centre + (phase - Math.floor(phase) - .5) * 1024;
    ctx.save();
    ctx.clip(mask);
    ctx.globalAlpha *= .16 * daylight;
    const sky = ctx.createLinearGradient(x - 100, 145, x + 70, 235);
    sky.addColorStop(0, 'transparent');
    sky.addColorStop(.34, '#9ccfe398');
    sky.addColorStop(.54, '#ffe6ad');
    sky.addColorStop(.6, '#f3faeda8');
    sky.addColorStop(.76, 'transparent');
    sky.addColorStop(.83, '#ffe4b9a3');
    sky.addColorStop(1, 'transparent');
    ctx.fillStyle = sky;
    ctx.fillRect(x - 220, 0, 440, 340);
    ctx.restore();
  }

  // The bumper's polished edge yields to the door handle in profile.
  const [u, v, s, t] = art.trim;
  const p = phase * 1.7 - Math.floor(phase * 1.7);
  const shine = Math.sin(p * Math.PI) ** 2;
  glow(ctx, u + (s-u)*p, v + (t-v)*p, Math.min(20, (s-u)*.3), 2.7,
    .82 * shine * daylight, '#fffdea', '#ffe6b7b0', (t-v)/(s-u));
}

/** In the same 384 × 304 body space as the turn atlas, after pitch and heave. */
export function drawWagonLight(ctx: CanvasRenderingContext2D, tag: string, car: Driving): void {
  const art = wagonDetails[tag];
  const place = (sweep.places as Record<string, number[]>)[tag];
  if (!art || !place) return;
  const [x, y, scale] = place as [number, number, number];
  ctx.save();
  ctx.transform(scale, 0, 0, scale, x, y);
  ctx.globalCompositeOperation = 'screen';
  reflections(ctx, art, car, (sweep.width / 2 - x) / scale);
  lamps(ctx, art, car);
  ctx.restore();
}
