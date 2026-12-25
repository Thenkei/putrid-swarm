import { describe, expect, it } from 'vitest';
import list from '../docs/ART_SEARCH.md?raw';
import { LOCATIONS } from '../src/core/data/locations';
import { scavengeEn } from '../src/i18n/scavenge-en';
import { scavengeFr } from '../src/i18n/scavenge-fr';
import { CONTAINERS, floorOf, HELD, PIN_BODIES, prop, RING_BODIES, wheelOf } from '../src/scenes/search-props';

const files = Object.keys(import.meta.glob('../src/assets/search/*')).map(path => path.split('/').pop()!.replace('.webp', '')).sort();
const spots = Object.values(scavengeFr.spots).flatMap(book => Object.entries(book));

describe('the things searches are played with', () => {
  it('gives every rummage its six containers, every held catch its object and every lock its body', () => {
    for (const [key, puzzle] of spots) {
      if (puzzle.kind === 'rummage') for (const name of CONTAINERS[key]!) expect(prop(name), key).toBeTruthy();
      if (puzzle.kind === 'timing' && puzzle.motion !== 'spin') expect(prop(HELD[key]!.art), key).toBeTruthy();
      if (puzzle.kind === 'rings') expect(prop(RING_BODIES[key]!), key).toBeTruthy();
      if (puzzle.kind === 'pins') expect(prop(PIN_BODIES[key]!), key).toBeTruthy();
    }
    // Nothing is listed for a spot that no longer plays that game.
    const played = (kind: string) => spots.filter(([, puzzle]) => puzzle.kind === kind).map(([key]) => key);
    for (const key of Object.keys(CONTAINERS)) expect(played('rummage')).toContain(key);
    for (const key of Object.keys(HELD)) expect(played('timing')).toContain(key);
    expect(Object.keys(RING_BODIES).sort()).toEqual(played('rings').sort());
    expect(Object.keys(PIN_BODIES).sort()).toEqual(played('pins').sort());
  });

  it('names the containers in the same order in both languages', () => {
    // The pictures go by place in the list: a tin has to be a tin in English too.
    expect(scavengeFr.spots.shed.bench).toMatchObject({ items: ['Boîte en fer', 'Bocal en verre', 'Boîte à cigares', 'Boîte à chaussures', 'Sac en toile', 'Pochette en carton'] });
    expect(scavengeEn.spots.shed.bench).toMatchObject({ items: ['Tin box', 'Glass jar', 'Cigar box', 'Shoebox', 'Canvas bag', 'Card folder'] });
  });

  it('lays things on the floor of the place searched', () => {
    for (const { plate } of Object.values(LOCATIONS)) {
      expect(prop(floorOf(plate))).toBeTruthy();
      expect(prop(wheelOf(plate))).toBeTruthy();
    }
    expect(floorOf(LOCATIONS.police.plate)).toBe('ground-police');
    expect(floorOf(LOCATIONS.post.plate)).toBe('ground-counter');
  });

  it('lists every picture with its prompt, and no picture that is gone', () => {
    const listed = [...list.matchAll(/^\| `([a-z-]+)` \|/gm)].map(match => match[1]!).sort();
    expect(listed).toEqual(files);
  });
});
