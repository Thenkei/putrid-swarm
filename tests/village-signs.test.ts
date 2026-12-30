import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCATIONS } from '../src/core/data/locations';
import { FLOWERS } from '../src/core/flowers';
import { newGame } from '../src/core/game';
import type { GameState } from '../src/core/types';
import { residentsOf } from '../src/render/village-life';
import { drawVillageWeek, weekSigns } from '../src/render/village-week';

const env = vi.hoisted(() => ({ sheet: { complete: true, naturalWidth: 512 } }));

vi.mock('../src/engine/assets', () => ({ pictureFor: () => env.sheet, warmPictures: async () => {} }));
vi.mock('../src/render/village-access', () => ({ drawVillageAccess() {}, dancePoster() {} }));
vi.mock('../src/render/life-art', () => ({ drawAnimal() {} }));

const day = (day: number, more: Partial<GameState> = {}): GameState => ({...newGame(11), day, hoursLeft:12, ...more});

describe('what the week leaves on the village map', () => {
  it('follows the day and what the player has done there', () => {
    const onDays = (sign: string) => [1, 2, 3, 4, 5, 6, 7].filter(n => weekSigns(day(n)).some(laid => laid === sign));
    expect(weekSigns(day(1))).toEqual(['home-1', 'truck']);
    expect(weekSigns(day(1, {hoursLeft:4}))).toEqual(['home-2', 'marks']);
    expect(onDays('crooked')).toEqual([2]);
    expect(onDays('trail')).toEqual([3, 4, 5, 6, 7]);
    expect(onDays('shop')).toEqual([4, 5, 6, 7]);
    expect(onDays('letters')).toEqual([6, 7]);
    expect(onDays('station')).toEqual([7]);
    expect(onDays('chairs')).toEqual([7]);
    expect(onDays('daisies-fresh')).toEqual([3, 4, 5]);
    expect(onDays('daisies-faded')).toEqual([6, 7]);
    const laid = weekSigns(day(6, {flags:{[FLOWERS.laid]:4}}));
    expect(laid).toContain('daisies-whole');
    expect(laid).not.toContain('daisies-faded');
    const { locations } = newGame(11), without = (id: 'hardware' | 'grocery', key: string) => weekSigns(day(3, {locations:{
      ...locations, [id]:{...locations[id], searched:[LOCATIONS[id].spots.findIndex(spot => spot.key === key)]}}}));
    expect(weekSigns(day(3))).not.toContain('rack');
    expect(without('hardware', 'timber')).toContain('rack');
    expect(without('grocery', 'crates')).toContain('crates');
  });

  it('opens a window for everybody seen there, and turns them once they have been met', () => {
    const seen = residentsOf(day(3, {flags:{'met:chief:3':1, 'met:mail:2':1}}));
    expect(seen.map(({ open, figure }) => [open, figure])).toEqual(expect.arrayContaining([
      [undefined, 'gerard'], ['post-1', 'mail-1'], ['police-1', 'chief-1-back']]));
    expect(seen).toHaveLength(3);
    expect(weekSigns(day(3))).toEqual(expect.arrayContaining(['post-1', 'police-1']));
    expect(residentsOf(day(3, {hoursLeft:4})).map(({ open }) => open)).toEqual(expect.arrayContaining(['post-1', 'police-2']));
  });
});

describe('the sheet of the signs', () => {
  /** A canvas that keeps count of what is laid on it. */
  const board = () => {
    const laid: unknown[] = [];
    const context = new Proxy({}, {
      get: (_, name) => name === 'drawImage' ? (picture: unknown) => laid.push(picture) : () => ({ addColorStop() {} }),
      set: () => true,
    }) as CanvasRenderingContext2D;
    return { laid, context, canvas: { width: 0, height: 0, getContext: () => context } };
  };
  const layers: ReturnType<typeof board>[] = [];
  beforeEach(() => vi.stubGlobal('document', { createElement: () => { layers.push(board()); return layers.at(-1)!.canvas; } }));
  afterEach(() => vi.unstubAllGlobals());

  it('is waited for to its last pixel, then drawn from once for each state of the game', () => {
    const map = board(), state = day(1);
    const draw = (shown = state) => drawVillageWeek(map.context, {x:0, y:0, w:1280, h:853}, shown, 0);
    // Its header is in, so its width is known, but not its pixels.
    env.sheet.complete = false;
    draw();
    expect(map.laid).toEqual([]);
    expect(layers).toEqual([]);
    env.sheet.complete = true;
    draw();
    const once = layers[0]!.laid.length;
    expect(once).toBeGreaterThan(0);
    expect(map.laid).toContain(layers[0]!.canvas);
    draw();
    expect(layers[0]!.laid).toHaveLength(once);
    draw({...state, hoursLeft:4});
    expect(layers).toHaveLength(1);
    expect(layers[0]!.laid.length).toBeGreaterThan(once);
  });
});
