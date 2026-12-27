import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { LOCATIONS } from '../src/core/data/locations';
import { LOCATION_IDS } from '../src/core/types';
import { placeOf, searchView } from '../src/scenes/search-views';
import manifest from '../tools/search-views.json';

const sheets: Record<string, string[]> = manifest;
const bespoke = new Set(['garage.wreck', 'grocery.records', 'grocery.vachette']);
const dir = 'src/assets/search-views';

describe('the painting behind each search', () => {
  it('gives every other board its own portrait and preserves it when a room changes', () => {
    const expected: string[] = [];
    const urls = new Set<string>();
    for (const id of LOCATION_IDS) {
      const room = LOCATIONS[id];
      for (const { key } of room.spots) {
        const name = id + '.' + key;
        const view = searchView(room.plate, key);
        if (bespoke.has(name)) {
          expect(view).toBeUndefined();
          continue;
        }
        expect(view, name).toBeDefined();
        urls.add(view!.src);
        expected.push(name);
      }
    }
    expect(searchView('plate_loc_shed_mower', 'planks')).toEqual(searchView(LOCATIONS.shed.plate, 'planks'));
    expect(searchView('plate_loc_garage_one_arm', 'locker')).toEqual(searchView(LOCATIONS.garage.plate, 'locker'));
    expect(urls.size).toBe(expected.length);
    expect(Object.values(sheets).flat().sort()).toEqual(expected.sort());
    const files = Object.keys(import.meta.glob('../src/assets/search-views/*.webp'));
    expect(files.sort()).toEqual(expected.map(k => `../${dir}/${k}.webp`).sort());
  });

  it('matches each room to three equally sized window scenes and one shared diversion', async () => {
    const root = 'src/assets/search-street/';
    for (const id of LOCATION_IDS) {
      expect(placeOf(LOCATIONS[id].plate)).toBe(id);
      expect(placeOf(LOCATIONS[id].plate + '_one_arm')).toBe(id);
      const file = id === 'hardware' ? 'src/assets/search/at-the-window.webp' : root + id + '.webp';
      const { width, height } = await sharp(file).metadata();
      expect(width! * 3).toBe(height! * 2);
    }
    expect(await sharp(root + 'lure.webp').metadata()).toMatchObject({ width: 560, height: 280 });
  });

  it.each(Object.keys(sheets))('keeps four clean portrait crops of %s', async sheet => {
    const source = await sharp('art/raw/search-views/' + sheet + '.png').metadata();
    expect(source.width! * 2).toBe(source.height! * 3);
    expect(sheets[sheet]).toHaveLength(4);
    for (const key of sheets[sheet]!) {
      expect(await sharp(dir + '/' + key + '.webp').metadata()).toMatchObject({ width: 304, height: 851, format: 'webp' });
    }
  });
});
