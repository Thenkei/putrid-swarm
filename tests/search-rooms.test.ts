import { describe, expect, it } from 'vitest';
import { LOCATIONS } from '../src/core/data/locations';
import { STACK_FLOOR } from '../src/core/stack';
import type { LocationId } from '../src/core/types';
import { scavengeFr } from '../src/i18n/scavenge-fr';
import { roomBackground, roomFrame, VIEWS, type Room } from '../src/scenes/search-rooms';

const PAINTING = { href: 'place.webp', width: 1280, height: 853 };
const SCENE = { width: 480, height: 168 };
const BOOKS: Readonly<Record<string, Readonly<Record<string, { readonly kind: string }>>>> = scavengeFr.spots;
const framed = Object.entries(VIEWS).flatMap(([place, views]) =>
  Object.entries(views!).map(([key, [x, y, share]]) => ({ place: place as LocationId, key, room: { painting: PAINTING, x, y, share } satisfies Room, kind: BOOKS[place]![key]!.kind })));

describe('the room behind a search', () => {
  it('frames spots that exist, in games that show it', () => {
    for (const { place, key, kind } of framed) {
      expect(LOCATIONS[place].spots.map(spot => spot.key), place).toContain(key);
      expect(['stack', 'haul', 'scale', 'timing', 'circuit'], `${place}/${key}`).toContain(kind);
    }
  });

  it('never has to slide a chosen view back into its painting: what is drawn over it would no longer lie on itself', () => {
    for (const { place, key, room, kind } of framed) {
      // A pile shows more of the floor than the scenes do.
      const scene = kind === 'stack' ? { width: SCENE.width, height: SCENE.width * STACK_FLOOR.height / STACK_FLOOR.width } : SCENE;
      const { x, y, width, height } = roomFrame(room, scene);
      expect(x + room.x * width, `${place}/${key} across`).toBeCloseTo(scene.width / 2, 0);
      expect(y + room.y * height, `${place}/${key} down`).toBeCloseTo(scene.height / 2, 0);
      expect(width).toBeCloseTo(scene.width / room.share);
      expect(width / height).toBeCloseTo(PAINTING.width / PAINTING.height);
    }
  });

  it('stays inside the painting wherever the spot is, by both ways of drawing it', () => {
    for (const x of [0, 0.02, 0.5, 0.97, 1]) for (const y of [0, 0.5, 1]) for (const share of [0.2, 0.6, 1]) {
      const room: Room = { painting: PAINTING, x, y, share };
      const at = roomFrame(room, SCENE);
      expect(at.x).toBeLessThanOrEqual(0);
      expect(at.y).toBeLessThanOrEqual(0);
      expect(at.x + at.width).toBeGreaterThanOrEqual(SCENE.width - 1e-9);
      expect(at.y + at.height).toBeGreaterThanOrEqual(SCENE.height - 1e-9);
      const [across, down, size] = roomBackground(room, SCENE.height / SCENE.width).match(/[\d.]+(?=%)/g)!.map(Number) as [number, number, number];
      // A percentage places the same share of the picture and of its box on each other.
      expect(size).toBeCloseTo(100 / share, 1);
      expect(across / 100 * (SCENE.width - at.width)).toBeCloseTo(at.x, 0);
      expect(down / 100 * (SCENE.height - at.height)).toBeCloseTo(at.y, 0);
    }
  });
});
