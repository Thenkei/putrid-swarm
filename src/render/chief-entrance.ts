import { sprite, type Sprite } from '../engine/assets';
import cels from './chief-cels.json';
import { lightPool, patrolCel } from './epic-night-light';
import gait from './mob-gaits.json';
import { applyCctv } from './lighting';
import { smoothstep } from './noise';
import type { View } from './projection';

type Screen = Pick<View, 'x' | 'y' | 'w' | 'h'>;

export const CHIEF_ENTRANCE = { watch: .42, signal: 1.36, formed: 4.15 } as const;

const W = 884, H = 497;
const FILE = [
  { x: 339, y: 338, toX: 513, toY: 328, h: 153, hears: 1.48, stops: 2.92, facing: -1 },
  { x: 811, y: 295, toX: 438, toY: 298, h: 125, hears: 2.02, stops: 3.64, facing: 1 },
  { x: 273, y: 253, toX: 372, toY: 271, h: 104, hears: 2.58, stops: CHIEF_ENTRANCE.formed, facing: -1 },
] as const;

/** The signal painting catches a boot in mid-stride. Plant that leg from his standing watch pose
 * under the tunic so his silhouette can hold the order as long as the player wants. */
function plantedSignal(raised: Sprite, watch: Sprite) {
  const cel = document.createElement('canvas');
  cel.width = raised.w;
  cel.height = raised.h + 9;
  const ink = cel.getContext('2d');
  if (!ink) return raised.img;
  ink.save();
  ink.translate(3, 9);
  ink.beginPath();
  ink.moveTo(110, 140); ink.lineTo(155, 138); ink.lineTo(185, 153);
  ink.lineTo(185, 260); ink.lineTo(112, 260); ink.lineTo(99, 196);
  ink.closePath(); ink.clip(); ink.drawImage(watch.img, 0, 0);
  ink.restore();
  ink.beginPath();
  ink.moveTo(0, 0); ink.lineTo(228, 0); ink.lineTo(228, 145);
  ink.lineTo(154, 148); ink.lineTo(116, 149); ink.lineTo(104, 197);
  ink.lineTo(100, 260); ink.lineTo(0, 260);
  ink.closePath(); ink.clip(); ink.drawImage(raised.img, 0, 0);
  return cel;
}

/**
 * The signal's painted cels (tools/chief-cels.py): watching, the hand leaving the watch, the arm swinging out, the
 * reach on planted boots, the palm rising, the raised palm. The first and last are the pictures held before and
 * after it, so those are drawn from their own sprites. `at` is when each cel comes on.
 */
const SIGNAL_CELS = [0, .86, .98, 1.1, 1.23, CHIEF_ENTRANCE.signal] as const;
/** The cel of the reach, where the older reaching painting stood. */
const REACH = 3;

export function signalCel(action: number): number {
  let cel = 0;
  while (cel + 1 < SIGNAL_CELS.length && action >= SIGNAL_CELS[cel + 1]!) cel++;
  return cel;
}

/** A straggler turning round on the spot to face the other way takes this long, on two painted cels. */
export const FOLLOWER_TURN = .2;

/** Where a straggler is in a turn: the way it faced before, and the painted turn cel (0 or 1), or null when not turning. */
export function followerTurn(rank: number, t: number): { from: number; cel: number } | null {
  const f = FILE[rank]!;
  const crossing = Math.sign(f.toX - f.x);
  // It turns from its wander to the crossing when it hears the order, and to the front when it takes its place.
  for (const [at, from, to] of [[f.hears, f.facing, crossing], [f.stops, crossing, 1]] as const) {
    if (from !== to && t >= at && t < at + FOLLOWER_TURN) return { from, cel: t - at < FOLLOWER_TURN / 2 ? 0 : 1 };
  }
  return null;
}

let gradedTurn: HTMLCanvasElement | undefined;

/** A turn cel, graded and laid out as patrolCel lays the walk it turns from. */
function turnCel(ctx: CanvasRenderingContext2D, x: number, y: number, height: number, facing: number, cel: number) {
  const art = sprite('chief_turn_atlas');
  if (!art) return false;
  if (!gradedTurn) {
    const graded = document.createElement('canvas');
    graded.width = art.img.naturalWidth;
    graded.height = art.img.naturalHeight;
    const ink = graded.getContext('2d');
    if (!ink) return false;
    ink.filter = 'saturate(.23) brightness(.92)';
    ink.drawImage(art.img, 0, 0);
    ink.filter = 'none';
    ink.globalCompositeOperation = 'source-atop';
    ink.fillStyle = '#516b772e';
    ink.fillRect(0, 0, graded.width, graded.height);
    gradedTurn = graded;
  }
  const { cellW, cellH } = cels.turn;
  const scale = height / gait.inkHeight;
  ctx.save();
  // Painted turning from facing screen left to screen right; mirrored for the other way, as the walk is.
  ctx.translate(x, y); ctx.scale(-facing * scale, scale);
  ctx.drawImage(gradedTurn, cel * cellW, 0, cellW, cellH, -cellW / 2, -(cellH - gait.groundInset), cellW, cellH);
  ctx.restore();
  return true;
}

function groundShadow(ctx: CanvasRenderingContext2D, x: number, y: number, height: number) {
  lightPool(ctx, x, y, height * .23, height * .045, 'rgba(5, 9, 14, .72)');
}

function follower(ctx: CanvasRenderingContext2D, rank: number, elapsed: number, calm: boolean) {
  const f = FILE[rank]!;
  const t = calm ? (elapsed < f.stops ? 0 : f.stops) : elapsed;
  const starts = f.hears + .18;
  // Before their turn each wanders past the order for another pace. Then the feet stop,
  // the shoulders turn and only then does the walker cross to its place behind the shield.
  const approach = smoothstep(starts, f.stops, t);
  const wander = calm ? 0 : (Math.min(t, f.hears) - f.hears) * 11 * f.facing;
  const x = f.x + wander + (f.toX - f.x) * approach;
  const y = f.y + (f.toY - f.y) * approach;
  const crossing = Math.sign(f.toX - f.x);
  const face = t < f.hears ? f.facing : t < f.stops ? crossing : 1;
  let distance: number | null = null;
  if (!calm && t < f.hears) distance = t * 11 + rank * f.h * .24;
  if (!calm && t >= starts && t < f.stops) distance = Math.hypot(x - f.x, y - f.y);
  const height = f.h + (y - f.y) * .48;
  groundShadow(ctx, x, y, height);
  // Reduced motion keeps the locked shots: no turn is played between them.
  const turn = calm ? null : followerTurn(rank, t);
  if (turn && turnCel(ctx, x, y, height, turn.from, turn.cel)) return;
  patrolCel(ctx, x, y, height, face, turn ? null : distance);
}

/** A real-time gate-camera insert. The simulation owns its own actors and remains held. */
export function chiefEntranceShot() {
  const road = sprite('plate_crossbow_road');
  const watch = sprite('chief_watch_pose_front');
  const reach = sprite('boss_chief_front_a');
  const raised = sprite('boss_chief_front');
  if (!road || !watch || !reach || !raised || !sprite('mob_gait_shambler')) return undefined;
  const planted = plantedSignal(raised, watch);
  const moving = sprite('chief_signal_atlas');

  return (ctx: CanvasRenderingContext2D, rect: Screen, elapsed: number, calm: boolean) => {
    const t = Math.min(elapsed, CHIEF_ENTRANCE.formed);
    // Reduced motion gets locked shots: the dial, the raised palm, then each additional rank in place.
    const action = calm && t < CHIEF_ENTRANCE.signal ? 0 : t;
    const wide = calm ? Number(action >= CHIEF_ENTRANCE.signal) : smoothstep(.83, 1.64, t);
    const zoom = 2.32 - 1.32 * wide;
    const centreX = 649 + (W / 2 - 649) * wide;
    const centreY = 207 + (H / 2 - 207) * wide;

    ctx.save();
    ctx.beginPath();
    ctx.rect(rect.x, rect.y, rect.w, rect.h);
    ctx.clip();
    ctx.translate(rect.x, rect.y);
    ctx.scale(rect.w / W, rect.h / H);
    ctx.translate(W / 2, H / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-centreX, -centreY);
    // The part of the lane below the rear-view mirror and above the dashboard.
    ctx.drawImage(road.img, road.w * .17, road.h * .17, road.w * .66, road.h * .55, 0, 0, W, H);
    // The distant haze stays anchored to the bend during the pullback. A lower sheet
    // drifts across the followers' boots and stays behind the Chief and his shield.
    const drift = calm ? 0 : t;
    lightPool(ctx, 445 + drift * 3, 227, 247, 105, 'rgba(127, 163, 183, .28)');
    for (let rank = FILE.length - 1; rank >= 0; rank--) follower(ctx, rank, action, calm);
    lightPool(ctx, 434 + drift * 12, 306, 242, 50, 'rgba(149, 181, 194, .19)');
    lightPool(ctx, 564 + drift * 8, 328, 144, 32, 'rgba(164, 184, 187, .12)');

    // The painted cels carry the arm from the watch to the raised palm. Reduced motion cuts from one to the other
    // (its action jumps), and without the cels the older reaching painting stands between them.
    const last = SIGNAL_CELS.length - 1;
    const cel = moving ? signalCel(action) : action >= CHIEF_ENTRANCE.signal ? last : action < 1.12 ? 0 : REACH;
    groundShadow(ctx, 650, 388, 310);
    if (cel === last) {
      groundShadow(ctx, 585, 380, 110);
      groundShadow(ctx, 722, 388, 138);
    }
    // The cels share the camera's units, so each is drawn at the box it was baked in.
    if (cel === 0) ctx.drawImage(watch.img, 560, 134);
    else if (cel === last) ctx.drawImage(planted, 560, 126);
    else if (moving) {
      const { x, y, cellW, cellH } = cels.signal;
      ctx.drawImage(moving.img, cel * cellW, 0, cellW, cellH, x, y, cellW, cellH);
    } else ctx.drawImage(reach.img, 518, 134);
    ctx.fillStyle = 'rgba(24, 42, 60, .15)';
    ctx.fillRect(0, 0, W, H);

    if (!calm && t < .8) {
      // The crystal catches the gate lamp as he tips it. Keep the reflection inside the painted bezel.
      const flash = Math.max(0, 1 - Math.abs(t - CHIEF_ENTRANCE.watch) / .22);
      ctx.fillStyle = `rgba(255,235,174,${flash * .83})`;
      ctx.beginPath(); ctx.ellipse(709, 200, 3.7, 1.25, -.78, 0, 2 * Math.PI); ctx.fill();
    }
    ctx.restore();
    applyCctv(ctx, rect, action, .82);
  };
}
