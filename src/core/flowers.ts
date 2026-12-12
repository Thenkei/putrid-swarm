import { BOSS_NIGHT, LOCATIONS } from './data/locations';
import type { GameState } from './types';

// Thirteen daisies in the rectangle where the mower stood. The fourteenth is still in her satchel.
export const FLOWERS = { seen: 'flowers:seen', asked: 'flowers:asked', laid: 'flowers:laid' } as const;
export const FLOWER_HOURS = .25;
export type FlowerAction = keyof typeof FLOWERS;

export function flowerAction(state: GameState): FlowerAction | null {
  const { day, flags } = state;
  if (day <= BOSS_NIGHT.mower || day > BOSS_NIGHT.mail || flags[FLOWERS.laid]) return null;
  if (!flags[FLOWERS.seen]) return 'seen';
  return flags[FLOWERS.asked] ? 'laid' : 'asked';
}

/** Free to look or ask. Straightening the row takes a quarter hour, with the drive home protected. */
export function tendFlowers(state: GameState, action: FlowerAction): GameState {
  const place = action === 'asked' ? 'post' : 'shed';
  if (state.phase !== 'day' || state.where !== place || state.outing?.to !== place || flowerAction(state) !== action) return state;
  const cost = action === 'laid' ? FLOWER_HOURS : 0;
  if (state.hoursLeft + 1e-9 < LOCATIONS[place].travelHours + cost) return state;
  return { ...state, hoursLeft: state.hoursLeft - cost, flags: { ...state.flags, [FLOWERS[action]]: state.day } };
}
