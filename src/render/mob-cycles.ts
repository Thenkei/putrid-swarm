import type { EnemyTypeId } from '../core/types';
import layout from './mob-gaits.json';

interface MobCycle {
  readonly timing: readonly (readonly [number, 'a' | 'b' | 'p'])[];
  readonly stride: number;
  readonly flex: number;
  readonly lean: number;
  readonly lift: number;
  readonly drag: number;
  readonly mirrorFront?: boolean;
  /** The phase each painted key of the cycle sits on (tools/gait-inbetween.py); without it the cycle is baked from `timing`. */
  readonly keys?: readonly number[];
  /** Per view, the painted keys in the order of `keys`, when the picture starts the cycle elsewhere. */
  readonly order?: Readonly<Record<'front' | 'back', readonly number[]>>;
  /** Share of the painted lift kept in the cels: a sprint leaves the ground in its own painting. */
  readonly airborne?: number;
  /** Each key is shown as painted, with nothing drawn between two of them. */
  readonly hold?: boolean;
  /** The drawing between each key and the next is painted too, in a sheet of its own (`gait_<character>_<view>_mid`). */
  readonly mids?: boolean;
  /** The blow against a board, painted and baked as the gait is: the phase of each key, which painted key it is,
   * and the one whose hands are on the board. The phases follow `attackBeat` in infected.ts. */
  readonly strike?: { readonly keys: readonly number[]; readonly order: readonly number[]; readonly contact: number };
}

const profiles = import.meta.glob<MobCycle>('./mob-cycles/*.json', { eager: true, import: 'default' });

export const mobCycle = (type: EnemyTypeId): MobCycle | undefined => profiles[`./mob-cycles/${type}.json`];

export const mobGaitAssetKey = (type: string): string => `mob_gait_${type}`;
export const mobStrikeAssetKey = (type: string): string => `mob_strike_${type}`;

const { columns, frames, cellWidth, cellHeight, strikeCellWidth } = layout;
export const mobGaitSheets = Object.fromEntries(Object.entries(profiles).flatMap(([path, profile]) => {
  const type = path.slice('./mob-cycles/'.length, -'.json'.length);
  const h = Math.ceil(2 * frames / columns) * cellHeight;
  const sheets: (readonly [string, number])[] = [[mobGaitAssetKey(type), cellWidth]];
  if (profile.strike) sheets.push([mobStrikeAssetKey(type), strikeCellWidth]);
  return sheets.map(([key, width]) => [key, { file: `sprites/${key}.webp`, w: columns * width, h }]);
}));
