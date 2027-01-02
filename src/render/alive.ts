// What a body does without deciding to: it sways, breathes, blinks, nods with its own words. And what a hung thing does
// once it has been knocked. Each is a function of the second it is given: the same one gives the same pose on every
// screen, and a picture held still is a pose like another.

import { hash2, smoothstep } from './noise';

/** -1 to 1, never still and never twice the same: two slow waves that do not meet. `rate` is in waves a second. */
export const sway = (t: number, rate: number, seed: number): number =>
  (Math.sin(Math.PI * 2 * rate * t + seed * 1.7) + .6 * Math.sin(Math.PI * 2 * rate * 1.73 * t + seed * 4.1)) / 1.6;

/** 0 to 1. A nod starts a little before the syllable it leans on, `since` seconds ago, and takes its time to come back. */
export const nod = (since: number): number => smoothstep(-.1, .05, since) * (1 - smoothstep(.05, .5, since));

/** How far lids are down, `since` seconds after the middle of a blink: they fall faster than they rise. */
export const lidsDown = (since: number): number => (since < 0 ? smoothstep(-.09, -.01, since) : 1 - smoothstep(.05, .15, since));

/** 0 open to 1 shut. Somebody blinks once in every `every` seconds (1.5 at least), at no fixed beat, now and then twice in a row. */
export function blink(t: number, seed: number, every = 4): number {
  const nth = Math.floor(t / every);
  const since = t - nth * every - .1 - hash2(nth, seed, 71) * (every - .7);
  return Math.max(lidsDown(since), hash2(nth, seed, 72) > .8 ? lidsDown(since - .32) : 0);
}

/** 0 breathed out to 1 breathed in: in quickly, out slowly, and a rest before the next. */
export function breath(t: number, seconds = 4): number {
  const at = t / seconds - Math.floor(t / seconds);
  return smoothstep(0, .38, at) * (1 - smoothstep(.42, .9, at));
}

/** -1 to 1. Something hung, `since` seconds after a knock: it swings `rate` times a second and settles. */
export const swung = (since: number, rate = 1.02, settles = 1.05): number =>
  (since <= 0 ? 0 : Math.exp(-settles * since) * Math.sin(Math.PI * 2 * rate * since));
