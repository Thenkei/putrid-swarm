import { sprite } from '../engine/assets';
import type { DepartingCar } from './car-departure';

type Driving = Extract<DepartingCar, { kind: 'driving' }>;

/** Paint inside the sprung body transform. The separate hand is always
 * Hugo's right one, so the folded left sleeve stays in the original cel. */
export function drawWagonMotion(ctx: CanvasRenderingContext2D, tag: string, car: Driving): void {
  const row = tag === 'c00' ? 0 : tag === 'c03' ? 1 : tag === 'c02' ? 2 : -1;
  if (row < 0) return;
  const art = sprite('wagon_motion');
  if (!art) return;
  const { distance, shake, pitch, steer } = car;
  const layer = (r: number, col: number, dx = 0, dy = 0) => {
    const top = r < 3 && col >= 2 ? 24 : 100;
    ctx.drawImage(art.img, col * 360, r * 150, 360, 150, 72 + dx, top + dy, 240, 100);
  };

  // The head turns before the tyres move. Once clear, he leans forward
  // to look through the windscreen, crossing behind the painted pillar.
  const look = row === 0 ? car.lookBack ?? 0 : 0;
  const lean = row === 0 && (distance < -.93 || steer > .29);
  const crossing = distance < 0 ? distance > -1.08 : steer < .37;
  const road = Math.sin(distance * 1.7);
  const bump = Math.sin(distance * 5.2);
  if (look > .12) layer(3, Math.min(3, Math.floor(look * 4)));
  else if (lean) layer(4, crossing ? 1 : 0);
  else layer(row, 0, .66 * road - 2 * pitch, -.55 * shake - .66 * bump - 12 * pitch);

  // The wrist follows a short arc along the rim, independently of his gaze.
  const grip = .7 * road + 2.8 * steer;
  layer(row, 1, grip, -.56 * grip + .32 * bump);

  // The rack is fixed. The load lifts a fraction on the bumps, then the
  // leather flexes under tension and settles a little later than the boards.
  const heave = -.45 * shake - 13 * pitch - .48 * bump;
  const rebound = .38 * Math.sin(distance * 8.4) + .22 * shake;
  layer(row, 2, 0, heave);
  layer(row, 3, 0, heave + rebound);
}
