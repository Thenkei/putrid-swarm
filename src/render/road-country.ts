// What a road runs through. Every ordinary outing crosses the woods of home. The convoy of the last day leaves them, and
// each of its stretches has a country of its own, on the way to the place painted at its end: the leaves and the mist of
// the fork, the pines, the village's orchards, the river.
//
// Lengths are in pixels of the road (render/country-road.ts): along it, or across it from its middle.

import { convoyLeg, type ConvoyRoad } from '../core/escape';
import type { GameState } from '../core/types';
import { WALL_ART } from './road-dressing';

/** A line of trees along one side. */
export interface Wood {
  readonly trees: readonly string[];
  /** From one to the next, and the share of them that is missing. */
  readonly step: number;
  readonly gaps: number;
  /** From the middle of the road to the nearest trunk, and how much deeper the others may stand. */
  readonly from: number;
  readonly depth: number;
  /** The smallest of them, and how much taller the others may be. */
  readonly height: number;
  readonly taller: number;
}

/** What grows or lies on the verge. */
export interface Plant {
  readonly key: string;
  /** Its share of the places. */
  readonly share: number;
  /** Before each one is made its own size, from two thirds of it to half as much again. */
  readonly height: number;
  /** The wind does not move it. */
  readonly still?: true;
}

export type Paint = 'forest' | 'grass' | 'path' | 'gravel' | 'asphalt' | 'mud';

export interface Ground {
  /** How much of the leaves the grass covers. */
  readonly grass: number;
  /** What the road is made of, from the bottom up: half its width, and how much shows. */
  readonly road: readonly (readonly [paint: Paint, half: number, cover: number])[];
  /** How dark the two ruts are. */
  readonly ruts: number;
  /** How little dust the wheels raise from it: 0 on dry earth, 1 on soaked ground or clean stone. */
  readonly damp?: number;
  /** Dry-stone walls, by where their foot is: negative along the far verge, positive along the near one. */
  readonly walls?: readonly number[];
  /** Where the river begins, beyond the far verge. */
  readonly river?: number;
  readonly litter: {
    readonly count: number;
    readonly colours: readonly string[];
    /** From the middle of the road, and how far from there. */
    readonly from: number;
    readonly reach: number;
  };
}

/** Something that stands by the road, told from where the stretch ends so that it is passed at the same moment every time. */
export interface Landmark {
  readonly key: string;
  /** How far ahead of the parked wagon it is; behind it when negative. */
  readonly ahead: number;
  /** Negative on the far side. */
  readonly across: number;
  readonly height: number;
}

export interface Country {
  /** The one of the painted headings of the wagon (render/wagon-turn.json) the road is laid in: 45 is the grid's own axis. */
  readonly heading: number;
  /** How far it swings to either side, once and twice over the length of the painted ground. */
  readonly bends: readonly [once: number, twice: number];
  readonly far: Wood;
  readonly near: Wood;
  readonly plants: readonly Plant[];
  readonly landmarks?: readonly Landmark[];
  readonly ground: Ground;
}

const LEAVES = ['#7b321bb5', '#b8541da8', '#ebb24cb8', '#301c17a8', '#a2944e96'] as const;
const HOME_TREES = ['forest_stands_beech', 'forest_stands_birch', 'forest_stands_oak', 'forest_stands_firpair'] as const;

export const HOME: Country = {
  heading: 45,
  bends: [0, 0],
  far: { trees: HOME_TREES, step: 230, gaps: 0, from: 416, depth: 67, height: 320, taller: 152 },
  near: { trees: HOME_TREES, step: 230, gaps: .38, from: 416, depth: 67, height: 224, taller: 67 },
  plants: [
    { key: 'obj_props2_bush', share: .72, height: 66 },
    { key: 'obj_props2_rock', share: .28, height: 35, still: true },
  ],
  ground: {
    grass: .42,
    road: [['gravel', 151, .6], ['path', 132, .97], ['gravel', 130, .34]],
    ruts: 1,
    litter: { count: 6200, colours: LEAVES, from: 107, reach: 180 },
  },
};

const CONVOY: Readonly<Record<ConvoyRoad, Country>> = {
  // Out of the valley, through the same woods as every day.
  valley: { ...HOME, bends: [34, 8] },
  // Left at the fork: two fresh ruts under the leaves of the old oaks.
  ruts: {
    heading: 39,
    bends: [30, 12],
    far: { trees: ['forest_stands_oak', 'forest_stands_beech', 'forest_stands_oak', 'forest_stands_coppice'], step: 176, gaps: 0, from: 280, depth: 130, height: 310, taller: 150 },
    near: { trees: ['forest_stands_beech', 'forest_stands_oak', 'forest_stands_coppice'], step: 230, gaps: .25, from: 404, depth: 60, height: 230, taller: 70 },
    plants: [
      { key: 'yard_scatter_fern', share: .4, height: 40 },
      { key: 'obj_props2_bush', share: .16, height: 60 },
      { key: 'yard_flora_hazel', share: .16, height: 58 },
      { key: 'obj_props2_rock', share: .28, height: 40, still: true },
    ],
    ground: {
      grass: .16,
      road: [['forest', 150, .5], ['mud', 118, .9], ['gravel', 112, .2]],
      ruts: 2.4,
      damp: .7,
      litter: { count: 7600, colours: LEAVES, from: 84, reach: 260 },
    },
  },
  // Right at the fork: the departmental road, wide and grey, between its old walls.
  main: {
    heading: 55,
    bends: [44, 6],
    far: { trees: ['forest_stands_oak', 'forest_stands_birch', 'obj_trees_oak'], step: 300, gaps: .12, from: 268, depth: 80, height: 260, taller: 90 },
    near: { trees: ['forest_stands_birch', 'forest_stands_beech'], step: 330, gaps: .4, from: 452, depth: 60, height: 200, taller: 50 },
    plants: [
      { key: 'yard_flora_foxtail', share: .4, height: 46 },
      { key: 'yard_scatter_yarrow', share: .2, height: 32 },
      { key: 'yard_flora_bramble', share: .24, height: 48 },
      { key: 'obj_props2_rock', share: .16, height: 30, still: true },
    ],
    ground: {
      grass: .66,
      road: [['gravel', 160, .8], ['asphalt', 142, 1]],
      ruts: .3,
      damp: .85,
      walls: [-186, 226],
      litter: { count: 4200, colours: LEAVES, from: 96, reach: 170 },
    },
  },
  // Behind the wall: the lane of the postal round, grass between the wheels and a box here and there.
  round: {
    heading: 49.25,
    bends: [40, 16],
    far: { trees: ['obj_trees_apple', 'forest_stands_coppice', 'forest_stands_beech'], step: 262, gaps: .1, from: 272, depth: 90, height: 230, taller: 110 },
    near: { trees: ['forest_stands_coppice', 'forest_stands_birch'], step: 262, gaps: .4, from: 420, depth: 60, height: 200, taller: 60 },
    plants: [
      { key: 'yard_flora_hazel', share: .42, height: 64 },
      { key: 'yard_flora_bramble', share: .24, height: 52 },
      { key: 'yard_flora_nettle', share: .2, height: 52 },
      { key: 'obj_props2_rock', share: .14, height: 32, still: true },
    ],
    landmarks: [
      { key: 'obj_props2_mailbox', ahead: -1180, across: -146, height: 96 },
      { key: 'obj_props2_mailbox', ahead: -330, across: -146, height: 92 },
    ],
    ground: {
      grass: .6,
      road: [['gravel', 126, .55], ['path', 108, .9], ['gravel', 106, .3], ['forest', 24, .8], ['grass', 24, .5]],
      ruts: 1.2,
      walls: [-172],
      litter: { count: 4600, colours: LEAVES, from: 90, reach: 190 },
    },
  },
  // From the Pines to Fernand's: dark firs down to a damp grey road.
  pines: {
    heading: 41.5,
    bends: [38, 10],
    far: { trees: ['forest_stands_fir', 'forest_stands_firpair', 'obj_trees_pine', 'forest_stands_fir'], step: 118, gaps: .05, from: 262, depth: 180, height: 330, taller: 190 },
    near: { trees: ['forest_stands_fir', 'obj_trees_pine', 'forest_stands_firpair'], step: 164, gaps: .2, from: 420, depth: 90, height: 240, taller: 70 },
    plants: [
      { key: 'yard_scatter_fern', share: .56, height: 42 },
      { key: 'yard_flora_bramble', share: .12, height: 44 },
      { key: 'obj_props2_rock', share: .32, height: 42, still: true },
    ],
    landmarks: [{ key: 'obj_props_woodpile', ahead: -560, across: -214, height: 142 }],
    ground: {
      grass: .3,
      road: [['gravel', 146, .85], ['asphalt', 126, .82], ['gravel', 124, .34]],
      ruts: .7,
      damp: .85,
      litter: { count: 6400, colours: ['#4a2c1ab8', '#7d4a24b0', '#5b5a2ea0', '#2a2018b0', '#a0672c96'], from: 70, reach: 230 },
    },
  },
  // The railway's service road round the fallen tree: ballast, and what grows on it.
  siding: {
    heading: 52.5,
    bends: [12, 4],
    far: { trees: ['forest_stands_birch', 'forest_stands_fir', 'forest_stands_coppice', 'forest_stands_firpair'], step: 176, gaps: .12, from: 288, depth: 120, height: 280, taller: 140 },
    near: { trees: ['forest_stands_birch', 'forest_stands_fir'], step: 230, gaps: .4, from: 430, depth: 60, height: 200, taller: 60 },
    plants: [
      { key: 'yard_flora_nettle', share: .36, height: 50 },
      { key: 'yard_scatter_stones', share: .3, height: 26, still: true },
      { key: 'yard_flora_bramble', share: .2, height: 46 },
      { key: 'yard_scatter_straw', share: .14, height: 34 },
    ],
    ground: {
      grass: .36,
      road: [['gravel', 158, 1], ['gravel', 130, .5]],
      ruts: .9,
      litter: { count: 3000, colours: LEAVES, from: 110, reach: 180 },
    },
  },
  // Out of the woods, down to the village: orchards, tall grass and the sun on a pale road.
  orchards: {
    heading: 51,
    bends: [40, 10],
    far: { trees: ['obj_trees_apple'], step: 246, gaps: .08, from: 276, depth: 34, height: 222, taller: 44 },
    near: { trees: ['obj_trees_apple', 'forest_stands_coppice'], step: 268, gaps: .3, from: 436, depth: 40, height: 200, taller: 44 },
    plants: [
      { key: 'yard_flora_foxtail', share: .34, height: 50 },
      { key: 'yard_flora_knapweed', share: .14, height: 44 },
      { key: 'yard_flora_chicory', share: .14, height: 44 },
      { key: 'yard_scatter_yarrow', share: .2, height: 34 },
      { key: 'yard_flora_clover', share: .18, height: 32 },
    ],
    ground: {
      grass: .86,
      road: [['gravel', 150, .7], ['path', 130, .8], ['gravel', 128, .42]],
      ruts: .9,
      litter: { count: 2200, colours: ['#7b7a2ab0', '#a9973db0', '#c9a94ca8', '#5a5b22a8', '#b8541d80'], from: 112, reach: 200 },
    },
  },
  // Down to the river: birches, boulders and wet ground.
  river: {
    heading: 36.5,
    bends: [36, 12],
    far: { trees: ['forest_stands_birch', 'forest_stands_coppice'], step: 300, gaps: .3, from: 250, depth: 40, height: 300, taller: 90 },
    near: { trees: ['forest_stands_birch', 'forest_stands_beech', 'forest_stands_coppice'], step: 230, gaps: .3, from: 420, depth: 70, height: 230, taller: 70 },
    plants: [
      { key: 'obj_props2_rock', share: .46, height: 46, still: true },
      { key: 'yard_scatter_fern', share: .24, height: 38 },
      { key: 'yard_flora_foxtail', share: .3, height: 44 },
    ],
    ground: {
      grass: .5,
      road: [['gravel', 146, .8], ['path', 124, .74], ['gravel', 122, .4]],
      ruts: 1.3,
      river: 292,
      litter: { count: 4600, colours: LEAVES, from: 96, reach: 200 },
    },
  },
};

/** The country the road crosses just now. */
export function countryOf(state: GameState | null | undefined): Country {
  const leg = state && convoyLeg(state);
  return leg ? CONVOY[leg.road] : HOME;
}

/** Every painting that stands beside it, and the stones of its walls. */
export const countryArt = ({ far, near, plants, landmarks = [], ground }: Country): string[] =>
  [...far.trees, ...near.trees, ...[...plants, ...landmarks].map(({ key }) => key), ...(ground.walls ? WALL_ART : [])];
