import { describe, expect, it } from 'vitest';
import type { YardSign } from '../src/core/day-signs';
import { signInYard } from '../src/core/day-signs';
import { newGame } from '../src/core/game';
import { GRID_H, GRID_W, isStaticBlocked, sectorOf } from '../src/core/map';
import { SECTOR_IDS } from '../src/core/types';
import { SIGN_AT, signSeen, type GroundSign } from '../src/render/yard-visits';

const FRAME = 1 / 60;
const feathers = signInYard({ ...newGame(11), day: 3, hoursLeft: 5 })!;

/** Every picture of the grass for a second, one frame after the other. */
function watched(seen: GroundSign | null, day: YardSign | undefined): (GroundSign | null)[] {
  const pictures = [seen];
  for (let t = 0; t < 1; t += FRAME) pictures.push(signSeen(pictures.at(-1)!, day, FRAME));
  return pictures;
}

const softly = (pictures: (GroundSign | null)[]) => pictures.slice(1).every((picture, i) =>
  Math.abs((picture?.presence ?? 0) - (pictures[i]?.presence ?? 0)) < .03);

describe('what the day leaves on the grass', () => {
  it('is there at once when the yard is first seen, and comes little by little under his eyes', () => {
    expect(signSeen(null, feathers, Infinity)).toEqual({ id: 'birds', sector: feathers.sector, presence: 1 });
    const pictures = watched(null, feathers);
    expect(softly(pictures)).toBe(true);
    expect(pictures.at(-1)!.presence).toBe(1);
  });

  it('goes as softly when the hour is taken back', () => {
    const pictures = watched(signSeen(null, feathers, Infinity), undefined);
    expect(softly(pictures)).toBe(true);
    expect(pictures.at(-1)).toBeNull();
  });

  it('never passes from one approach to another at once', () => {
    const elsewhere: YardSign = { ...feathers, sector: feathers.sector === 'verger' ? 'grange' : 'verger' };
    const pictures = [...watched(signSeen(null, feathers, Infinity), elsewhere)];
    pictures.push(...watched(pictures.at(-1)!, elsewhere));
    expect(softly(pictures)).toBe(true);
    expect(pictures.at(-1)).toMatchObject({ sector: elsewhere.sector, presence: 1 });
  });

  it.each(SECTOR_IDS)('lies on open ground of the approach it speaks of (%s), the way to the house from there', sector => {
    const { x, y, inward } = SIGN_AT[sector];
    expect(sectorOf(Math.floor(x), Math.floor(y))).toBe(sector);
    for (let across = -1; across <= 1; across++) for (let along = -1; along <= 1; along++) {
      expect(isStaticBlocked(Math.floor(x + across), Math.floor(y + along))).toBe(false);
    }
    // Ten cells further on, straight ahead, is the other half of the lot.
    expect(Math.sign(GRID_W / 2 - x) * inward.x + Math.sign(GRID_H / 2 - y) * inward.y).toBe(1);
  });
});
