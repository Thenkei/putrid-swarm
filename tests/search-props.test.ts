import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import list from '../docs/ART_SEARCH.md?raw';
import frames from '../tools/search-frames.json';
import { LOCATIONS } from '../src/core/data/locations';
import { scavengeEn } from '../src/i18n/scavenge-en';
import { scavengeFr } from '../src/i18n/scavenge-fr';
import { CONTAINER_SIZES, CONTAINERS, floorOf, PIN_BODIES, prop, RING_BODIES } from '../src/scenes/search-props';

const files = Object.keys(import.meta.glob('../src/assets/search/*')).map(path => path.split('/').pop()!.replace('.webp', '')).sort();
const scenes = import.meta.glob<string>('../src/scenes/*.ts', { eager: true, import: 'default', query: '?raw' });
const spots = Object.values(scavengeFr.spots).flatMap(book => Object.entries(book));

describe('the things searches are played with', () => {
  it('gives every rummage its six containers and every lock its body', () => {
    for (const [key, puzzle] of spots) {
      if (puzzle.kind === 'rummage') for (const name of CONTAINERS[key]!) expect(prop(name), key).toBeTruthy();
      if (puzzle.kind === 'rings') expect(prop(RING_BODIES[key]!), key).toBeTruthy();
      if (puzzle.kind === 'pins') expect(prop(PIN_BODIES[key]!), key).toBeTruthy();
    }
    // Nothing is listed for a spot that no longer plays that game.
    const played = (kind: string) => spots.filter(([, puzzle]) => puzzle.kind === kind).map(([key]) => key);
    for (const key of Object.keys(CONTAINERS)) expect(played('rummage')).toContain(key);
    expect(Object.keys(RING_BODIES).sort()).toEqual(played('rings').sort());
    expect(Object.keys(PIN_BODIES).sort()).toEqual(played('pins').sort());
  });

  it('names the containers in the same order in both languages', () => {
    // The pictures go by place in the list: a tin has to be a tin in English too.
    expect(scavengeFr.spots.shed.bench).toMatchObject({ items: ['Boîte en fer', 'Bocal en verre', 'Boîte à cigares', 'Boîte à chaussures', 'Sac en toile', 'Pochette en carton'] });
    expect(scavengeEn.spots.shed.bench).toMatchObject({ items: ['Tin box', 'Glass jar', 'Cigar box', 'Shoebox', 'Canvas bag', 'Card folder'] });
  });

  it('lays things on the floor of the place searched', () => {
    for (const { plate, spots: found } of Object.values(LOCATIONS)) for (const { key } of found) expect(prop(floorOf(plate, key))).toBeTruthy();
    expect(floorOf(LOCATIONS.police.plate, 'locker')).toBe('ground-police');
    expect(floorOf(LOCATIONS.post.plate, 'parcels')).toBe('ground-counter');
    expect(floorOf(LOCATIONS.shed.plate, 'bench')).toBe('ground-counter');
  });

  it('shows containers at their size next to each other', () => {
    const size = (name: keyof typeof CONTAINER_SIZES) => CONTAINER_SIZES[name] ?? 1;
    const used = new Set(Object.values(CONTAINERS).flat());
    for (const name of Object.keys(CONTAINER_SIZES)) expect([...used], name).toContain(name);
    expect(size('box-jar')).toBeLessThan(size('box-tin'));
    expect(size('box-tin')).toBeLessThan(size('box-cigars'));
    expect(size('box-cigars')).toBeLessThan(size('box-shoebox'));
  });

  it('gives each of the six containers in a rummage a distinct painting', () => {
    for (const [spot, names] of Object.entries(CONTAINERS)) expect(new Set(names).size, spot).toBe(6);
  });

  it('keeps five different silhouettes in both poses in the street', async () => {
    for (const pose of ['away', 'turned']) {
      const strip = sharp(`src/assets/search/street-${pose}.webp`);
      const cells: Uint8Array[] = await Promise.all(Array.from({ length: 5 }, (_, i) =>
        strip.clone().extract({ left: i * 155, top: 0, width: 155, height: 130 }).extractChannel('alpha').raw().toBuffer()));
      for (const [i, cell] of cells.entries()) {
        expect(cell.some(value => value > 200)).toBe(true);
        for (const other of cells.slice(0, i)) {
          const difference = cell.filter((alpha, j) => (alpha > 128) !== (other[j]! > 128));
          expect(difference.length, pose).toBeGreaterThan(100);
        }
      }
    }
  });

  it('shows a hand only in the searches where the hand is what is risked', () => {
    const drawn = Object.entries(scenes).filter(([, source]) => /'hand-(open|shut)'/.test(source)).map(([path]) => path.split('/').pop());
    // search-props.ts names it, reach-board.ts draws it.
    expect(drawn.sort()).toEqual(['reach-board.ts', 'search-props.ts']);
    expect(files.filter(name => name.includes('hand'))).toEqual(['hand-open', 'hand-shut']);
  });

  it('has a painting for every frame and keeps each playable picture at its documented size', async () => {
    const sources = Object.keys(import.meta.glob('../art/raw/search/*.png')).map(path => path.split('/').pop()!.replace('.png', ''));
    const expected = [...new Set(files.map(name => name === 'bag-front' || name === 'bag-back' ? 'bag' : name))].sort();
    expect(sources.sort()).toEqual(expected);
    expect(Object.keys(frames).sort()).toEqual(expected);
    for (const name of files) {
      const { width, height } = await sharp(`src/assets/search/${name}.webp`).metadata();
      const key = name.startsWith('bag-') ? 'bag' : name;
      expect([width, height], name).toEqual(frames[key as keyof typeof frames].slice(0, 2));
      expect(list).toContain(`| \`${name}\` | ${width}×${height} |`);
    }
  });

  it('lists every picture with its prompt, and no picture that is gone', () => {
    const listed = [...list.matchAll(/^\| `([a-z-]+)` \|/gm)].map(match => match[1]!).sort();
    expect(listed).toEqual(files);
  });
});
