// The corner of its place's painting that a search is played in front of. The scene is drawn to the scale of what is
// seen there, so that what was cut out of that painting lies exactly over itself: the player goes on looking at the
// thing they pointed at, from nearer.

import type { LocationId } from '../core/types';
import { assetUrl, sprite } from '../engine/assets';
import type { SearchSpot } from '../core/data/locations';

export interface Room {
  readonly painting: { readonly href: string; readonly width: number; readonly height: number };
  /** The middle of the view in that painting: across and down, from 0 to 1. */
  readonly x: number;
  readonly y: number;
  /** How much of the painting's width is in sight. */
  readonly share: number;
}

/** A padlock fills the picture: what it locks is seen from almost as near. */
const CLOSE = 0.2;
/** A pile is seen from above: it lies on the nearest stretch of bare floor, about twice as wide as its planks are long. */
export const VIEWS: Readonly<Partial<Record<LocationId, Readonly<Record<string, readonly [x: number, y: number, share: number]>>>>> = {
  shed: { planks: [0.4967, 0.7549, 0.306], mesh: [0.6735, 0.4839, 0.4705], 'parcel-cache': [0.4036, 0.7646, 0.3125] },
  garage: { storeroom: [0.68, 0.27, 0.62] },
  hardware: { timber: [0.5273, 0.5, 0.28], meshrolls: [0.4574, 0.3902, 0.2885] },
  grocery: { crates: [0.4, 0.72, 0.8], fridge: [0.3244, 0.26, 0.4265], backroom: [0.371, 0.665, 0.26] },
  post: { string: [0.6956, 0.5714, 0.2885], sacks: [0.42, 0.42, 0.78] },
  // The five radios in their chargers, left of the casing that feeds them.
  police: { barriers: [0.36, 0.868, 0.36], radios: [0.216, 0.36, 0.3] },
  townhall: { boards: [0.29, 0.74, 0.5], chairs: [0.24, 0.6, 0.39] },
};

/** Null where the painting is missing: scenes then fall back on a piece of floor. */
export function roomOf(plate: string, { key, x, y }: SearchSpot): Room | null {
  const painting = sprite(plate), href = assetUrl(plate);
  if (!painting || !href) return null;
  const place = (Object.keys(VIEWS) as LocationId[]).find(id => plate.includes(`_${id}`));
  const [across, down, share] = (place && VIEWS[place]![key]) ?? [x, y, CLOSE];
  return { painting: { href, width: painting.w, height: painting.h }, x: across, y: down, share };
}

/** Where a view of the painting starts, as a share of what it leaves out on either side: 0 is one edge, 1 the other. */
const start = (middle: number, share: number): number => share >= 1 ? 0 : Math.min(1, Math.max(0, (middle - share / 2) / (1 - share)));

/** The same view as a CSS background, for a box that is `ratio` times as high as it is wide. */
export function roomBackground({ painting: { href, width, height }, x, y, share }: Room, ratio: number): string {
  const down = share * ratio * width / height;
  return `${(start(x, share) * 100).toFixed(2)}% ${(start(y, down) * 100).toFixed(2)}% / ${(100 / share).toFixed(2)}% auto no-repeat url("${href}")`;
}

/** Where to draw the painting for that view to fill a frame of this size. Never past its edges, wherever the spot is. */
export function roomFrame({ painting, x, y, share }: Room, frame: { readonly width: number; readonly height: number }): { x: number; y: number; width: number; height: number } {
  const width = frame.width / share, height = width * painting.height / painting.width;
  return { x: -start(x, share) * (width - frame.width), y: -start(y, frame.height / height) * (height - frame.height), width, height };
}
