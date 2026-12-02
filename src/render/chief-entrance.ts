import { sprite } from '../engine/assets';
import { patrolCel } from './epic-night-light';
import { applyCctv } from './lighting';
import { smoothstep } from './noise';
import type { View } from './projection';

type Screen = Pick<View, 'x' | 'y' | 'w' | 'h'>;

// Boot positions on the painted lane, from the front of the file to the back.
const FILE = [
  { fromX: 351, fromY: 343, toX: 503, toY: 332, height: 146 },
  { fromX: 685, fromY: 304, toX: 461, toY: 301, height: 119 },
  { fromX: 283, fromY: 259, toX: 423, toY: 273, height: 98 },
] as const;

/** The gate camera cuts down the lane. The tableau borrows no time or actors from the night simulation. */
export function chiefEntranceShot() {
  const road = sprite('plate_crossbow_road');
  const watch = sprite('chief_watch_pose_front');
  const reach = sprite('boss_chief_front_a');
  const raised = sprite('boss_chief_front');
  if (!road || !watch || !reach || !raised || !sprite('mob_gait_shambler')) return undefined;

  return (ctx: CanvasRenderingContext2D, rect: Screen, elapsed: number, calm: boolean) => {
    // Three held compositions replace the walk and the in-between arm pose under reduced motion.
    const t = calm ? (elapsed < 1 ? 0 : elapsed < 1.65 ? 1.4 : 3.2) : Math.min(elapsed, 3.2);
    ctx.save();
    ctx.translate(rect.x, rect.y);
    ctx.scale(rect.w / 884, rect.h / 497);
    // Only the lane through the windscreen, framed below the mirror and above the dashboard.
    ctx.drawImage(road.img, road.w * .17, road.h * .17, road.w * .66, road.h * .55, 0, 0, 884, 497);

    for (let rank = FILE.length - 1; rank >= 0; rank--) {
      const { fromX, fromY, toX, toY, height } = FILE[rank]!;
      const start = 1.38 + rank * .18;
      const move = smoothstep(start, start + 1.32, t);
      const x = fromX + (toX - fromX) * move;
      const y = fromY + (toY - fromY) * move;
      groundShadow(ctx, x, y, height);
      const stride = calm ? 0 : Math.max(0, Math.min(t - start, 1.32));
      const facing = fromX > toX && move < .96 ? -1 : 1;
      patrolCel(ctx, x, y, height, facing, stride + rank * .18);
    }

    const pose = t < 1 ? watch : t < 1.28 ? reach : raised;
    const h = 253;
    const w = pose.w * h / pose.h;
    // Anchor the shield-side boot across poses, independently of the width of the raised arm.
    const boot = pose === watch ? .47 : pose === reach ? .33 : .37;
    groundShadow(ctx, 585, 389, h);
    ctx.drawImage(pose.img, 565 - w * boot, 389 - h, w, h);
    ctx.fillStyle = 'rgba(24, 42, 60, .18)';
    ctx.fillRect(0, 0, 884, 497);
    ctx.restore();
    applyCctv(ctx, rect, t, .85);
  };
}

function groundShadow(ctx: CanvasRenderingContext2D, x: number, y: number, height: number) {
  ctx.fillStyle = 'rgba(8, 12, 16, .43)';
  ctx.beginPath();
  ctx.ellipse(x, y - 2, height * .21, height * .032, -.06, 0, 2 * Math.PI);
  ctx.fill();
}
