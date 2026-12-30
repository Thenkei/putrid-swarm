import type { DaySign, YardSign } from '../core/day-signs';
import { smoothstep } from '../core/math';
import type { SectorId } from '../core/types';
import { sprite } from '../engine/assets';
import { hash2 } from './noise';
import { project, TH, TW, type Point, type View } from './projection';
import { carrier, neighbourStanding, RUN_STRIDE, type Neighbour } from './roadside-people';

type Pen = CanvasRenderingContext2D;

/** A grown-up of the neighbourhood, in pixels of the yard at its own size. */
const HEIGHT = 86;

/** Pixels covered on the screen by whoever goes from one cell to the next. */
const CELL = Math.hypot(TW, TH) / 2;
const WALK = { pace: 1.45, step: .56 } as const;
/** How each of them goes: cells covered in a second, and in one step. La Factrice runs, here as on the road. */
export const GAITS: Readonly<Record<Neighbour, { readonly pace: number; readonly step: number }>> = {
  mail: { pace: 3.1, step: HEIGHT * RUN_STRIDE / 2 / CELL }, camper: WALK, mechanic: WALK,
};

/** How far someone is into their walk. */
export interface Going {
  /** 0 to 1: from standing to their full stride. */
  readonly stride: number;
  /** Cells gone over since they were first seen: their legs go by it. */
  readonly trodden: number;
  /** Pixels down the screen for each pixel ahead of them. */
  readonly slope: number;
}

/** The same painted neighbours as on the road, here on foot in the yard, looking at the house. Nothing of them moves while `t` is 0. */
export function gateCaller(c: Pen, view: View, at: Point, who: Neighbour, t: number, { stride, trodden, slope }: Going) {
  const height = HEIGHT * view.zoom, { step } = GAITS[who];
  c.save();
  c.translate(at.x, at.y + 8 * view.zoom);
  // All are painted looking to the right. From the gate the house is on that side, from the wagon it is on the other.
  if ((who === 'mechanic') === (view.rot === 0)) c.scale(-1, 1);
  if (who === 'mail') carrier(c, { x: 0, y: 0, running: stride, facing: -1, covered: trodden * CELL * view.zoom, lean: 0 }, t, height);
  else neighbourStanding(c, who, height, t, 1 - stride, stride > 0 ? { steps: trodden / step, stride, reach: step * TW / 4 / HEIGHT, slope } : undefined);
  c.restore();
}

/** Pixels of `yard_signs` and `yard_flock` to one of the yard at its own size (tools/yard-signs.py). */
const DENSITY = 2.25;
/** The signs as they follow one another on their sheet. */
const PAINTED: readonly DaySign['id'][] = ['shutters', 'mower', 'birds', 'tyres', 'crowd', 'moon', 'bridge'];

/** On each approach, where a sign lies: open grass seen from both sides of the house. And the way to the house from there. */
export const SIGN_AT: Readonly<Record<SectorId, { readonly x: number; readonly y: number; readonly inward: Point }>> = {
  portail: { x: 8.3, y: 19.5, inward: { x: 0, y: -1 } },
  grange: { x: 19.7, y: 9.1, inward: { x: -1, y: 0 } },
  arriere: { x: 10.3, y: 2.1, inward: { x: 0, y: 1 } },
  verger: { x: 5.2, y: 14.4, inward: { x: 1, y: 0 } },
};

export interface GroundSign {
  readonly id: DaySign['id'];
  readonly sector: SectorId;
  /** 0 to 1: how much of it is seen. */
  readonly presence: number;
  /** When it came to the grass under Hugo's eyes, on the clock of the frame; none when nothing is to move. */
  readonly since?: number | undefined;
}

/** Seconds for a sign to come out of the grass, and to go back into it when the hour is taken back. */
const SIGN_SECONDS = .7;

/**
 * What is seen of the day's sign `dt` seconds later. Never one in place of another at once: what is there goes first.
 */
export function signSeen(seen: GroundSign | null, day: YardSign | undefined, dt: number): GroundSign | null {
  const step = dt / SIGN_SECONDS;
  if (seen && (seen.id !== day?.sign.id || seen.sector !== day.sector)) {
    return seen.presence > step ? { ...seen, presence: seen.presence - step } : null;
  }
  return day ? { id: day.sign.id, sector: day.sector, presence: Math.min(1, (seen?.presence ?? 0) + step) } : null;
}

/** What the day has left on the grass of an approach, flat on the ground: whatever stands before it hides it. */
export function groundSign(c: Pen, view: View, { id, sector, presence }: GroundSign): void {
  const art = sprite('yard_signs');
  if (!art || presence <= 0) return;
  // Each is painted with the house beyond it, then with the house before it. On the barn's side and the orchard's, the
  // ground runs the other way across the screen: they are the mirror of the gate's and the back garden's.
  const beyond = (sector === 'portail' || sector === 'grange') === (view.rot === 0);
  const w = art.w / PAINTED.length, h = art.h / 2, scale = view.zoom / DENSITY;
  const at = project(view, SIGN_AT[sector].x, SIGN_AT[sector].y);
  c.save();
  c.globalAlpha *= presence;
  c.translate(at.x, at.y);
  c.scale(sector === 'grange' || sector === 'verger' ? -scale : scale, scale);
  c.drawImage(art.img, PAINTED.indexOf(id) * w, beyond ? 0 : h, w, h, -w / 2, -h / 2, w, h);
  c.restore();
}

/** Birds in the flock, pictures to a beat of their wings, and seconds until the last of them is out of sight. */
const FLOCK = 9, BEATS = 10, FLIGHT = 5.6;
/** Where the body is on each picture of the bird, whatever the wings do. */
const BREAST = { x: .55, y: .6 };

/** One flock leaves the hedge as its branches break, and goes over the house. Only the feathers stay behind. */
export function liftingFlock(c: Pen, view: View, { id, sector, presence, since = Infinity }: GroundSign, time: number): void {
  const age = time - since;
  const art = id === 'birds' && age > 0 && age < FLIGHT ? sprite('yard_flock') : null;
  if (!art) return;
  const { x, y, inward } = SIGN_AT[sector];
  const w = art.w / BEATS, scale = view.zoom / DENSITY;
  // They are painted facing left.
  const facing = (inward.x - inward.y) * (view.rot ? -1 : 1) < 0 ? 1 : -1;
  for (let i = 0; i < FLOCK; i++) {
    const own = hash2(i, 3, 907), t = age - i * .06 - own * .06;
    if (t <= 0) continue;
    // From a standing start: the wings bite before the bird goes anywhere.
    const away = (t - .5 * (1 - Math.exp(-t / .5))) * (3.1 + .7 * own);
    // Spread so that no two are taken for one, on any approach and from either side of the house.
    const across = ((i * .3 + .1) % 1 - .5) * (4.2 + .5 * t);
    const out = away - .9 + .4 * ((FLOCK - 1) / 2 - i);
    const ground = project(view, x + inward.x * out - inward.y * across, y + inward.y * out + inward.x * across);
    const beat = t * (5.4 - .9 * smoothstep(0, 2.4, t)) + own;
    const height = 14 + 26 * own + (t - .3 * (1 - Math.exp(-t / .3))) * (112 + 24 * hash2(i, 8, 907)) - 2.2 * Math.cos(beat * 2 * Math.PI);
    c.save();
    c.globalAlpha *= presence * smoothstep(0, .16, t) * (1 - smoothstep(FLIGHT - 1.5, FLIGHT - .1, age));
    c.translate(ground.x, ground.y - height * view.zoom);
    c.scale(facing * scale, scale);
    c.rotate(.16 * smoothstep(0, .5, t));
    c.drawImage(art.img, Math.floor(beat * BEATS) % BEATS * w, 0, w, art.h, -w * BREAST.x, -art.h * BREAST.y, w, art.h);
    c.restore();
  }
}
