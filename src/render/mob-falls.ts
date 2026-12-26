// The painted falls of the common infected (tools/mob-falls.py). Each atlas holds one fall per camera view, front
// cels on its first row and back cels on its second, every cel shaped like a cell of the pose atlas so that it is
// drawn where the older `hit`, `fall` and `dead` paintings were. Its first cel is the older `hit` painting and its
// last the older `dead` one: a body leaves the painted fall on exactly the picture it then rests in.

import type { EnemyTypeId } from '../core/types';
import layout from './mob-falls.json';

interface FallProfile {
  /** How long the body takes from the blow to rest. */
  readonly seconds?: number;
  /** Per view and per cel, the share of the way to the resting registration (RESTING_CENTRES) the cel is baked for. */
  readonly prone?: Readonly<Record<'front' | 'back', readonly number[]>>;
}

const { cellWidth, cellHeight, frames } = layout;
const profiles: Partial<Record<EnemyTypeId, FallProfile>> = layout.types;

export const mobFallAssetKey = (type: EnemyTypeId): string => `mob_fall_${type}`;
export const mobFallLayout = { cellWidth, cellHeight, frames } as const;

/** The shoulder reaches the ground in the tenth painting. */
export function groundContactAge(type: EnemyTypeId, age: number): number {
  const duration = profiles[type]?.seconds;
  return duration ? age - duration * 9 / frames : -1;
}

export interface FallCel {
  /** Index of the cel in its view's row. */
  readonly frame: number;
  readonly prone: number;
}

/** The painted cel of a fall at this age, or undefined once the body is at rest or when it has no painted fall. */
export function fallCel(type: EnemyTypeId, front: boolean, age: number): FallCel | undefined {
  const profile = profiles[type];
  const prone = profile?.prone?.[front ? 'front' : 'back'];
  if (!profile?.seconds || !prone || prone.length !== frames || !(age >= 0) || age >= profile.seconds) return;
  // Each cel is held for an equal share of the fall; the last one is the resting picture that then takes over.
  const frame = Math.min(frames - 1, Math.floor(age / profile.seconds * frames));
  return { frame, prone: prone[frame]! };
}

// A blow that does not kill plays the head of the fall: the struck painting, the half step back, then the reel
// with the knees softening, which is held until the walk takes over again (it stands nearer a stride than the
// arms-flung recoil does).
const RECOIL: readonly (readonly [number, number])[] = [[0.22, 0], [0.45, 1]];

/** The cel of the fall a struck figure shows a share `t` into its hit reaction, or undefined when it has no painted fall. */
export function recoilFrame(type: EnemyTypeId, t: number): number | undefined {
  if (!profiles[type]?.prone) return;
  return RECOIL.find(([until]) => t < until)?.[1] ?? 2;
}
