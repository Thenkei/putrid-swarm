// What each part of the game is about to draw, named before it draws it, so that its art is decoded off the main
// thread (engine/assets.ts warmArt). A name missing here costs a stutter the first time it is drawn, never a picture.

import { GATE_CROWD, MIGRATION_NIGHT, planForNight } from '../core/data/waves';
import type { EnemyTypeId } from '../core/types';
import { spriteKeys } from '../engine/assets';
import type { ApproachShot } from './hero-approach';

const named = (...prefixes: string[]): string[] => [...spriteKeys()].filter(key => prefixes.some(prefix => key.startsWith(prefix)));

/** What the ground and the woods are painted from: the first thing any view of the yard needs. */
export const groundArt = (): string[] => named('tex_ground_', 'forest_', 'yard_rear_', 'obj_trees', 'obj_props');

/** The yard at home, by day or by night. */
export const yardArt = (): string[] => [
  ...groundArt(),
  ...named('obj_', 'dev_', 'yard_', 'fence_', 'rattle_', 'village_', 'dawn_wildlife', 'fx_', 'moon_laundry', 'stove_'),
  'wagon_front', 'wagon_back',
];

/** The yard as it is played by day, with the neighbours who come to it on foot. */
export const dayArt = (): string[] => [...yardArt(), ...named('road_mail', 'road_camper', 'road_mechanic')];

/** Every sheet that shows this kind of infected. */
const infectedArt = (type: EnemyTypeId): string[] =>
  [...spriteKeys()].filter(key => /^(mob|en|boss|chief)_/.test(key) && key.split('_').includes(type));

export function enemiesOf(night: number): Set<EnemyTypeId> {
  const types = new Set<EnemyTypeId>(planForNight(night).waves.flatMap(wave => wave.groups.map(group => group.type)));
  if (night === MIGRATION_NIGHT && GATE_CROWD.walkers + GATE_CROWD.runners > 0) types.add('shambler').add('runner');
  return types;
}

export const nightArt = (night: number): string[] => [
  ...yardArt(), 'defense_mob_poses', 'defense_crawl', ...named('fx_'),
  ...[...enemiesOf(night)].flatMap(infectedArt),
  ...named('break_', 'night_owl', 'epic_cub_', 'epic_moped_art'),
];

/** The full moon, played over the live yard: the pack, and him out on foot. Added to the night it interrupts. */
export const moonArt = (night: number): string[] => [
  ...nightArt(night), 'hero_walk', 'hero_halt', 'hero_tin', ...named('hero_departure', 'epic_pack', 'epic_wolf'),
  'hero_run', 'hero_pivots', 'hero_between', 'hero_fall', 'desk_hand_open', 'orchard_fg_grass_a', 'orchard_fg_grass_b',
  // The stragglers of the clearing are the night's own infected; these are only seen there.
  'chief_turn_atlas', 'epic_thrown_shambler', 'epic_fallen',
];

/** The wagon leaving the yard or coming back to it, whoever waits by the road, and him walking to it when that is shown. */
export const travelArt = (approach?: ApproachShot | null): string[] => [
  'car_turn_sweep', 'wagon_tyres', 'wagon_motion', 'wagon_board', 'wagon_board_ink', 'wagon_board_turn', 'wagon_sill', ...named('road_'),
  ...(approach ? [
    ...named('hero_departure'), 'hero_walk', 'hero_halt', 'hero_pivots', 'hero_between',
    ...(approach.window ? ['hero_window'] : []), ...(approach.descent ? ['hero_window_descent'] : []),
    ...(approach.climbs.length ? ['hero_climb'] : []),
  ] : []),
];

/** The paintings and cels of a place or a chapter, by the word all their files carry. */
export const artOf = (word: string): string[] => [...spriteKeys()].filter(key => key.split('_').includes(word));
