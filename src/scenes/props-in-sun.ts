// Two things of the village lie over the canvas of their room as pictures of the page: the rack of seized goods at the
// police station, and the boot of the wagon once Gérard's moped is in it. Each was painted with a piece of the room
// round it, in the sun of the morning. Once that sun moves, the piece has to let the room itself be seen instead.

import { smoothstep } from '../render/noise';
import { paintedSun } from '../render/room-sun';

/** A picture that is black where `path` is, soft at its edge, for a picture of `w` by `h` pixels. */
const matte = (w: number, h: number, path: string): string => `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><filter id="s"><feGaussianBlur stdDeviation=".7"/></filter><path filter="url(#s)" fill-rule="evenodd" d="${path}"/></svg>`,
)}") 0 0 / 100% 100% no-repeat`;

/** In pixels of police-rack.webp, all of it but the sunny floor: left of the rack, between its post and the first parcel, and in front of it. */
const RACK = 'M-20 -20H142V158H-20Z M-9 46H17V92L8 97V106L90 124L101 114L113 117L131 112V147H-9Z M24 46H29L20 88H19Z';
/** And the floor seen through the gap each of the four parcels can leave. */
const GAPS = ['M26 70H38L34 91L26 88Z', 'M36 73H56L52 92L34 88Z', 'M55 73H75L72 97L53 93Z', 'M74 77H92V104L72 97Z'];
const RACKS = ['', ...GAPS].map(gap => matte(122, 138, RACK + gap));

/** In pixels of the stage, the open boot in garage-loaded-moped.webp: all the rest is in the painting of the garage, at the same place. */
const BOOT = matte(472, 265, 'M243 152L262 125L290 121L314 120L332 134L346 160L362 200L368 222L300 245L268 258L266 225L250 170Z');
/** The soft edges that picture has in garage-keys.css. */
const BOOT_EDGES = ['linear-gradient(to right, #000 89%, #0000)', 'linear-gradient(to bottom, #0000, #000 12% 96%, #0000)'];

/** Shows as much of what is round a thing as the sun of the room is still that of the painting. `edges` cut the whole of it. */
function inSun(thing: HTMLElement, matted: string, edges: readonly string[] = []): void {
  const sun = paintedSun().toFixed(2);
  if (thing.dataset.sun === sun) return;
  thing.dataset.sun = sun;
  thing.style.mask = sun === '1.00' ? '' : [...edges.map(edge => `${edge} intersect`), `linear-gradient(rgb(0 0 0 / ${sun}) 0 0)`, matted].join(', ');
}

/** Gives the pictures laid over a room the light it was last drawn in. `dusk` is 0 at dawn and 1 at the end of the day. */
export function propsInSun(hud: HTMLElement, dusk: number): void {
  const rack = hud.querySelector<HTMLElement>('.police-rack');
  if (rack) inSun(rack, RACKS[rack.dataset.gap ? Number(rack.dataset.gap) + 1 : 0]!);
  const boot = hud.querySelector<HTMLElement>('.garage-loaded-moped img');
  if (!boot) return;
  inSun(boot, BOOT, BOOT_EDGES);
  // The canvas is darker by the evening, and this picture is not under its veil.
  const light = (1 - .32 * smoothstep(.4, 1, dusk)).toFixed(2);
  boot.style.filter = light === '1.00' ? '' : `brightness(${light})`;
}
