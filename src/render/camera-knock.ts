import { sectorOf } from '../core/map';
import type { SimEvent } from '../core/night';
import type { SectorId } from '../core/types';
import { calmMotion } from '../engine/motion';
import { TH, type View } from './projection';

// The four cameras are screwed to the walls of the refuge, so a weight landing near one goes through its bracket: the
// picture drops a few pixels, springs back, and is still again in a third of a second. Only the framing moves. The
// monitor, its captions and the keys around it stay where the hand and the eye expect them.

/** How fast it dies down, how long one swing takes, and when it is over: a pixel's twentieth is left by then. */
const DECAY = 0.085, SWING = 0.11, STILL = 0.4;
/** What the three other cameras feel of it, through the walls. */
const NEXT_WALL = 0.35;
/** A blow on a door weighs something from here up: a ram, a charge, a hoist. Fists only make the signal slip (night.ts). */
const RAM = 20;

/** How hard the camera of that side is knocked, in pixels at zoom 1; nothing at all for what weighs nothing. */
export function knockOf(event: SimEvent): { readonly sector: SectorId; readonly force: number } | null {
  switch (event.type) {
    // A timber that swings through the empty air pulls on its own frame only.
    case 'log_contact': return event.target ? { sector: sectorOf(Math.floor(event.x), Math.floor(event.y)), force: 3 } : null;
    case 'barricade_hit': return event.damage >= RAM ? { sector: event.sector, force: Math.min(4, 1.4 + event.damage * .045) } : null;
    case 'breach': return { sector: event.sector, force: 4.2 };
    // The mower into the raised planks, or whoever has just finished them off.
    case 'device_broken': return event.device === 'barrier' ? { sector: sectorOf(event.x, event.y), force: 3 } : null;
    case 'house_shot': return { sector: event.sector, force: 2 };
    case 'moped_blast': return { sector: event.sector, force: 8 };
    default: return null;
  }
}

/** Where the picture stands `age` seconds after a knock of 1: down at once, then a swing that dies down. */
export const swing = (age: number): number =>
  age < 0 || age >= STILL ? 0 : Math.exp(-age / DECAY) * Math.cos(age / SWING * Math.PI * 2);

export class CameraKnock {
  private last: { readonly at: number; readonly sector: SectorId; readonly force: number } | null = null;

  /** A weaker knock never cuts short what is left of a stronger one: several victims of one log are one blow. */
  feel(event: SimEvent, at: number): void {
    const knock = knockOf(event);
    if (!knock) return;
    const left = this.last ? this.last.force * Math.exp(-Math.max(0, at - this.last.at) / DECAY) : 0;
    if (knock.force > left) this.last = { ...knock, at };
  }

  /** The framing of `sector` at that instant. The offset is in the yard's own units, so every size of picture moves alike. */
  frame(view: View, sector: SectorId, time: number): View {
    if (!this.last || calmMotion()) return view;
    const drop = this.last.force * swing(time - this.last.at) * (this.last.sector === sector ? 1 : NEXT_WALL);
    if (!drop) return view;
    // Down the screen is both axes of the grid at once, seen from the gate side; the other way round from the back.
    const cells = drop / TH * (view.rot ? 1 : -1);
    return { ...view, cx: view.cx + cells, cy: view.cy + cells };
  }
}
