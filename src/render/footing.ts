import type { Enemy } from '../core/night';
import type { SectorId } from '../core/types';
import { doorStance } from '../house-layout';

// Whoever is at a door is painted a step away from where the simulation has him, his palms on the boards
// (house-layout.ts). That step is worth up to two cells and it can be given or taken back between two frames: a log
// lands on him, he drops under a timber, he turns on a palisade, he falls. Drawn as it comes, he vanishes from the
// doorstep and is somewhere else. Here the step he has just lost is carried over, and runs out in a quarter of a second.
//
// Whoever gives up and turns back loses it too, but he is walking: he makes it good as he goes, from his first stride.
// Tied to his distance from the door instead, he would tread on the spot in front of it for a cell and more.

/** What is left of a lost step, in grid cells, and the doorstep it was lost on. */
export interface Carry {
  readonly x: number;
  readonly y: number;
  readonly threshold?: SectorId;
}

interface Placed {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly threshold?: SectorId;
}

/** Stiffness of the critically damped return: under a tenth of the step is left after a quarter of a second. */
const RETURN = 16;
/** Walking up to a door changes the step by a few times the ground covered. Anything past that is a cut. */
const CUT = { least: 0.08, perCell: 3 } as const;
/** Under this many cells nobody can see the difference: about a pixel on the main camera. */
const SPENT = 0.015;
/** While this much is left he still belongs to the doorstep, in front of the wall. */
const ON_THE_STEP = 0.2;
/** Longer without a picture than this, and whoever is on the next one was simply not being filmed. */
const BLINK = 0.25;
/** Turning back, he makes good this share of what is left of the step for each cell he walks. */
const WALKED_OFF = 0.9;

interface Track {
  /** Where the simulation has him, and the step the doorstep adds to it. */
  x: number;
  y: number;
  stepX: number;
  stepY: number;
  /** The carry-over, and its speed. */
  restX: number;
  restY: number;
  speedX: number;
  speedY: number;
  /** Ground he has covered on the picture and not in the simulation, making good a step. His feet count it too. */
  extra: number;
  threshold: SectorId | undefined;
  body: boolean;
  leaving: boolean;
  seenAt: number;
}

/** What the desk knows of him that the simulation does not keep on him. */
interface Filmed {
  readonly carry?: Carry;
  /** He has turned his back on the door: nothing holds him to it. */
  readonly leaving?: boolean;
  /** The door he is going for no longer holds. */
  readonly unbarred?: boolean;
}

/** Where he is painted: on the doorstep when he is at one, and with what he still carries of a step he has lost. */
export function standing(enemy: Enemy & Filmed): Enemy & { threshold?: SectorId } {
  const foot: Enemy & { threshold?: SectorId } = enemy.leaving ? { ...enemy } : doorStance(enemy);
  const { carry } = enemy;
  if (!carry) return foot;
  const threshold = foot.threshold ?? carry.threshold;
  return { ...foot, x: foot.x + carry.x, y: foot.y + carry.y, ...(threshold && { threshold }) };
}

/** One for the whole desk: asked again for the same instant, by the next camera, it gives the same answer. */
export class Footing {
  private readonly tracks = new Map<number, Track>();
  private time = -Infinity;
  private dt = 0;

  /**
   * The infected as filmed at `time`. Those still finishing a step come back with what is left of it, and those for whom
   * it changes where they stand are told that their door is open.
   */
  enemies(enemies: readonly Enemy[], time: number, open: (sector: SectorId) => boolean = () => false): readonly Enemy[] {
    this.advance(time);
    let placed: Enemy[] | undefined;
    enemies.forEach((enemy, index) => {
      if (!enemy.alive) return;
      const leaving = enemy.ebb === true && (enemy.action === 'walk' || this.tracks.get(enemy.id)?.leaving === true);
      const unbarred = enemy.type === 'brute' && open(enemy.target);
      const foot: Enemy & { threshold?: SectorId } = leaving ? enemy : doorStance(unbarred ? { ...enemy, unbarred } : enemy);
      const carry = this.follow(enemy, foot.x - enemy.x, foot.y - enemy.y, foot.threshold, false, leaving);
      const extra = this.tracks.get(enemy.id)!.extra;
      if (!carry && !unbarred && !leaving && !extra) return;
      (placed ??= [...enemies])[index] = Object.assign({ ...enemy }, carry && { carry }, unbarred && { unbarred }, leaving && { leaving },
        extra > 0 && { travel: enemy.travel + extra, ...(enemy.vault && { vault: { ...enemy.vault, start: enemy.vault.start + extra } }) });
    });
    return placed ?? enemies;
  }

  /**
   * Whoever the simulation has done with, given where he goes from there: a body where it comes to rest, someone on his
   * way in through a door. Each one sets out from where he was last seen standing.
   */
  bodies<T extends Placed>(bodies: readonly T[], time: number): readonly T[] {
    this.advance(time);
    let placed: T[] | undefined;
    bodies.forEach((body, index) => {
      const carry = this.follow(body, 0, 0, body.threshold, true);
      if (!carry) return;
      const threshold = body.threshold ?? carry.threshold;
      (placed ??= [...bodies])[index] = { ...body, x: body.x + carry.x, y: body.y + carry.y, ...(threshold && { threshold }) };
    });
    return placed ?? bodies;
  }

  private advance(time: number): void {
    if (time === this.time) return;
    this.dt = time - this.time;
    if (!(this.dt > 0 && this.dt < BLINK)) this.tracks.clear();
    for (const [id, track] of this.tracks) if (track.seenAt !== this.time) this.tracks.delete(id);
    this.time = time;
  }

  private follow(at: { readonly id: number; readonly x: number; readonly y: number }, stepX: number, stepY: number,
    threshold: SectorId | undefined, body: boolean, leaving = false): Carry | undefined {
    const track = this.tracks.get(at.id);
    if (!track || (track.body && !body)) {
      this.tracks.set(at.id, { x: at.x, y: at.y, stepX, stepY, restX: 0, restY: 0, speedX: 0, speedY: 0, extra: 0, threshold, body, leaving, seenAt: this.time });
      return undefined;
    }
    if (track.seenAt === this.time && track.body === body) return carried(track);
    if (leaving) walkOff(track, at);
    else if (track.seenAt !== this.time) settle(track, this.dt);
    if (body && !track.body) {
      // He falls from where the last picture had him, wherever the blow has sent the body.
      track.restX += track.x + track.stepX - at.x;
      track.restY += track.y + track.stepY - at.y;
    } else {
      const lostX = track.stepX - stepX, lostY = track.stepY - stepY;
      const walked = Math.hypot(at.x - track.x, at.y - track.y);
      if (leaving || Math.hypot(lostX, lostY) > CUT.least + CUT.perCell * walked) {
        track.restX += lostX;
        track.restY += lostY;
      }
    }
    const left = Math.hypot(track.restX, track.restY);
    if (left < SPENT && Math.hypot(track.speedX, track.speedY) < SPENT * RETURN) track.restX = track.restY = track.speedX = track.speedY = 0;
    Object.assign(track, { x: at.x, y: at.y, stepX, stepY, body, leaving, seenAt: this.time,
      threshold: threshold ?? (left > ON_THE_STEP ? track.threshold : undefined) });
    return carried(track);
  }
}

/** Critically damped, so that it neither starts with a jerk nor swings past the place he is going to. */
function settle(track: Track, dt: number): void {
  const fade = Math.exp(-RETURN * dt);
  const pullX = track.speedX + RETURN * track.restX, pullY = track.speedY + RETURN * track.restY;
  track.restX = (track.restX + pullX * dt) * fade;
  track.restY = (track.restY + pullY * dt) * fade;
  track.speedX = (track.speedX - RETURN * pullX * dt) * fade;
  track.speedY = (track.speedY - RETURN * pullY * dt) * fade;
}

/** What he makes good on the way is ground his feet do cover. */
function walkOff(track: Track, at: { readonly x: number; readonly y: number }): void {
  const dx = at.x - track.x, dy = at.y - track.y, walked = Math.hypot(dx, dy), left = Math.exp(-WALKED_OFF * walked);
  track.extra += Math.hypot(dx - track.restX * (1 - left), dy - track.restY * (1 - left)) - walked;
  track.restX *= left;
  track.restY *= left;
  track.speedX = track.speedY = 0;
}

function carried(track: Track): Carry | undefined {
  if (track.restX === 0 && track.restY === 0) return undefined;
  return { x: track.restX, y: track.restY, ...(track.threshold && { threshold: track.threshold }) };
}
