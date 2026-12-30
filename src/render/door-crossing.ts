import { smoothstep } from '../core/math';
import type { Enemy } from '../core/night';
import type { SectorId } from '../core/types';
import { DOOR_OPENINGS, DOOR_OUTWARD, doorStance, THRESHOLDS } from '../house-layout';
import type { Fallen } from './infected';
import { unproject } from './projection';

// The night counts someone as inside from the instant he is on the doorstep of a door that no longer holds, and the
// blast that waits for him in the corridor can go off within that same instant (core/night.ts enterHouse). The cameras
// still owe him the steps and the sill. Here he walks them, and the dark of the house takes him; shot before he is
// through, he falls where he stood. Nothing in the simulation waits for any of it.

/** Someone on his way in. */
export interface Crossing {
  readonly id: number;
  readonly sector: SectorId;
  /** How he was painted on the doorstep. */
  readonly from: Enemy;
  readonly way: WayIn;
  age: number;
  /** When the blast from the corridor caught him, on the clock of `age`. */
  shotAt?: number;
}

/** Short straight steps in grid cells, each with the distance covered to get to it. */
interface WayIn {
  readonly steps: readonly { readonly x: number; readonly y: number; readonly at: number }[];
  /** The distance at which he is on the sill. */
  readonly sill: number;
  /** Where he goes over it, in pixels along it from its middle, at zoom 1. */
  readonly along: number;
}

export interface CrossingPose {
  readonly id: number;
  readonly sector: SectorId;
  readonly threshold: SectorId;
  readonly x: number;
  readonly y: number;
  /** Him as he is to be painted at `x`, `y`. */
  readonly enemy: Enemy;
  /** Cells past the sill; negative while he is still on the steps. */
  readonly inside: number;
  readonly along: number;
  /** What the dark has not taken of him. */
  readonly presence: number;
}

/** Cells a second: quicker than he came up the lane, as anyone is who has a door give way under his hands. */
const PACE = { own: 1.5, least: 1.25, most: 2.6 } as const;
/** Seconds to get going. */
const GATHER = 0.1;
/** Cells past the sill over which he goes from lit to gone. The jamb has hidden him by the last of them. */
const DARK = { from: 0.2, to: 1 } as const;
/** How far he heads for the middle of the opening, and how far from it he may still be, in widths of the door. */
const FUNNEL = { pull: 0.7, widest: 0.2 } as const;
/** He comes at the opening from the front, even when he was working on it from beside the steps. */
const SQUARE_ON = 0.55;
/** Up to this far past the sill, whoever is shot still falls in sight of the camera. */
const IN_THE_DOORWAY = 0.12;
/** Caught further in, he is a shape against the blast, then nothing. */
const BLAST_SECONDS = 0.3;
/** With reduced motion he does not walk: he fades from the doorstep. */
const FADE_SECONDS = 0.35;
const CURVE_STEPS = 12;

/** Which side of the picture this door opens to: the left-hand wall of either view falls away to the right. */
export const doorFacing = (sector: SectorId): 1 | -1 => (DOOR_OPENINGS[sector].rise > 0 ? -1 : 1);

function wayIn(from: { readonly x: number; readonly y: number }, sector: SectorId): WayIn {
  const door = THRESHOLDS[sector], [nx, ny] = DOOR_OUTWARD[sector], facing = doorFacing(sector);
  // Read against the painted sill, which is not quite on the grid's own slope: a step outward is 32 pixels across and
  // 16 down, and what is left of his place on the picture is how far along the sill he stands.
  const dx = from.x - door.gx, dy = from.y - door.gy, sign = door.view.rot ? -1 : 1;
  const px = sign * (dx - dy) * 32, py = sign * (dx + dy) * 16;
  const aside = px - 32 * facing * (py - door.slope * px) / (16 - 32 * facing * door.slope);
  const widest = FUNNEL.widest * door.width;
  const along = Math.max(-widest, Math.min(widest, aside * (1 - FUNNEL.pull)));

  const sill = unproject(door.view, door.sx + along, door.sy + along * door.slope);
  const front = Math.min(SQUARE_ON, 0.6 * Math.hypot(from.x - sill.gx, from.y - sill.gy));
  const steps = [{ x: from.x, y: from.y, at: 0 }];
  const walk = (x: number, y: number) => {
    const last = steps[steps.length - 1]!;
    steps.push({ x, y, at: last.at + Math.hypot(x - last.x, y - last.y) });
  };
  for (let i = 1; i <= CURVE_STEPS; i++) {
    const t = i / CURVE_STEPS, a = (1 - t) ** 2, b = 2 * t * (1 - t), c = t ** 2;
    walk(a * from.x + b * (sill.gx + nx * front) + c * sill.gx, a * from.y + b * (sill.gy + ny * front) + c * sill.gy);
  }
  const atSill = steps[steps.length - 1]!.at;
  walk(sill.gx - nx * DARK.to * 1.5, sill.gy - ny * DARK.to * 1.5);
  return { steps, sill: atSill, along };
}

export function setOut(enemy: Readonly<Enemy>, sector: SectorId): Crossing {
  // Whoever walks right up to it finds the door open already. The others were at work on it when it gave way.
  const from = doorStance({ ...enemy, unbarred: enemy.action === 'walk' });
  return { id: enemy.id, sector, from, way: wayIn(from, sector), age: 0 };
}

export function crossingPose(crossing: Crossing, still: boolean): CrossingPose {
  const { from, sector, age, shotAt, way: { steps, sill, along } } = crossing;
  const walking = Math.min(age, shotAt ?? Infinity);
  const pace = Math.min(PACE.most, Math.max(PACE.least, from.def.speed * PACE.own));
  const walked = still ? 0 : pace * (walking - GATHER * (1 - Math.exp(-walking / GATHER)));

  const next = steps.findIndex(step => step.at > walked);
  const b = steps[next < 0 ? steps.length - 1 : next]!, a = steps[(next < 0 ? steps.length - 1 : next) - 1]!;
  const length = b.at - a.at, t = Math.min(1, (walked - a.at) / length);
  const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
  // He turns from the boards to where he is going over his first step.
  const turned = smoothstep(0, 0.3, walked);
  const fx = from.fx + ((b.x - a.x) / length - from.fx) * turned, fy = from.fy + ((b.y - a.y) / length - from.fy) * turned;

  const inside = walked - sill;
  const taken = still ? smoothstep(0, FADE_SECONDS, age) : smoothstep(DARK.from, DARK.to, inside);
  const shot = shotAt === undefined ? 0 : smoothstep(0, BLAST_SECONDS, age - shotAt);
  return {
    id: crossing.id, sector, threshold: sector, x, y, inside, along, presence: (1 - taken) * (1 - shot),
    enemy: {
      ...from, x, y, fx, fy, travel: from.travel + walked, moveSpeed: still ? 0 : pace, action: still ? 'idle' : 'walk',
      // What he was in the middle of on the boards is over, and there is nothing left to aim at.
      blowRecovery: 0, windup: 0, gripTarget: null, hp: from.def.hp, hitFlash: Math.max(0, from.hitFlash - age),
    },
  };
}

/** The blast meant for him. He falls on the steps if the camera can still see him; further in, the dark keeps him. */
export function shotDown(crossing: Crossing, still: boolean): Fallen | undefined {
  const pose = crossingPose(crossing, still);
  if (pose.inside > IN_THE_DOORWAY) {
    crossing.shotAt ??= crossing.age;
    return undefined;
  }
  const { type, fx, fy, crawlDepth } = pose.enemy;
  return { id: crossing.id, type, x: pose.x, y: pose.y, fx, fy, crawlDepth, threshold: pose.sector, age: 0 };
}

export const throughTheDoor = (crossing: Crossing, still: boolean): boolean => crossingPose(crossing, still).presence <= 0;
