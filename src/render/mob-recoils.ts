import type { EnemyTypeId } from '../core/types';
import layout from './mob-recoils.json';

/**
 * The painted hit reactions of the bosses (tools/mob-recoils.py): per boss, one row of cels per view, laid out like
 * the cels of his walk so that they are drawn with its registration. The first and last cels are the stand he
 * walks on; the game draws the live walk cel there instead, so that the reaction leaves the stride and returns to it.
 */
interface RecoilCels { readonly cellWidth: number; readonly cellHeight: number }

const { frames, until } = layout;
const types: Partial<Record<EnemyTypeId, RecoilCels>> = layout.types;

export const mobRecoilAssetKey = (type: EnemyTypeId): string => `mob_recoil_${type}`;
export const mobRecoilFrames = frames;
export const mobRecoilCels = (type: EnemyTypeId): RecoilCels | undefined => types[type];

/**
 * The cel of a boss's painted recoil at progress `t` (0 when the blow lands, 1 when he is steady again), or
 * undefined for a boss without one. 0 and `frames - 1` mean the walk cel itself.
 */
export function bossRecoilFrame(type: EnemyTypeId, t: number): number | undefined {
  if (!types[type]) return;
  const cel = until.findIndex(end => t < end);
  return cel < 0 ? frames - 1 : cel;
}
