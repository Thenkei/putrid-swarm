import { describe, expect, it } from 'vitest';
import { DEGREE, hinged, place, type Piece, type Sheet } from '../src/render/cutout';
import { outside, recorder } from './canvas';

const art = { img: { key: 'sheet' } } as unknown as Sheet;
const piece: Piece = [10, 20, 30, 40, 500, 300];

describe('a piece of a painting', () => {
  it('is drawn where it was', () => {
    const { ctx, log } = recorder();
    place(ctx, art, piece);
    expect(log).toEqual([['drawImage', art.img, 10, 20, 30, 40, 500, 300, 30, 40]]);
  });

  it('is drawn at its size on the painting when its sheet is finer', () => {
    const { ctx, log } = recorder();
    place(ctx, art, [...piece, 2] as unknown as Piece, 3, -4);
    expect(log).toEqual([['drawImage', art.img, 10, 20, 30, 40, 503, 296, 15, 20]]);
  });

  it('turns about its hinge and leaves the canvas as it found it', () => {
    const { ctx, log, depth } = recorder();
    hinged(ctx, art, piece, [510, 340], 3 * DEGREE, 2, 1);
    expect(depth()).toBe(0);
    expect(log).toEqual([
      ['save'], ['translate', 512, 341], ['rotate', 3 * DEGREE], ['translate', -510, -340],
      ['drawImage', art.img, 10, 20, 30, 40, 500, 300, 30, 40], ['restore'],
    ]);
  });

  it('that was never cut draws nothing', () => {
    const { ctx, log } = recorder();
    place(ctx, art, undefined);
    hinged(ctx, art, undefined, [0, 0], 1);
    expect(log).toEqual([]);
  });

  it('is told apart when it lies outside its sheet', () => {
    expect(outside({ in: piece, out: [90, 0, 20, 10, 0, 0], flat: [0, 0, 0, 5, 0, 0] }, { w: 100, h: 100 })).toEqual(['out', 'flat']);
  });
});
