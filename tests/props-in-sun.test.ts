import { expect, it, vi } from 'vitest';
import { propsInSun } from '../src/scenes/props-in-sun';

const sun = vi.hoisted(() => ({ left: 1 }));
vi.mock('../src/render/room-sun', () => ({ paintedSun: () => sun.left }));

interface Thing { readonly dataset: Record<string, string>; readonly style: { mask?: string; filter?: string } }
const thing = (gap?: string): Thing => ({ dataset: gap === undefined ? {} : { gap }, style: {} });
const room = (selector: string, found: Thing) => ({ querySelector: (asked: string) => (asked === selector ? found : null) }) as unknown as HTMLElement;
const RACK = '.police-rack', BOOT = '.garage-loaded-moped img';

it('leaves the pictures as they were painted in the sun of the morning', () => {
  sun.left = 1;
  const rack = thing(), boot = thing();
  propsInSun(room(RACK, rack), .17);
  propsInSun(room(BOOT, boot), .17);
  expect(rack.style.mask).toBe('');
  expect(boot.style).toEqual({ mask: '', filter: '' });
});

it('lets the floor of the room through as the sun goes, and takes it back once a cloud has passed', () => {
  const rack = thing();
  const seen = [1, .4, 0, 1].map(left => {
    sun.left = left;
    propsInSun(room(RACK, rack), .5);
    return rack.style.mask!;
  });
  expect(seen[1]).toContain('0.40');
  expect(seen[2]).toContain('0.00');
  expect(seen[3]).toBe(seen[0]);
});

it('opens the gap of the parcel that is gone, and of no other', () => {
  sun.left = 0;
  const masks = [undefined, '0', '1', '2', '3'].map(gap => {
    const rack = thing(gap);
    propsInSun(room(RACK, rack), 1);
    return rack.style.mask;
  });
  expect(new Set(masks).size).toBe(masks.length);
});

it('darkens the loaded boot with the evening, and keeps its soft edges', () => {
  sun.left = 0;
  const boot = thing();
  const light = [.3, .7, 1].map(dusk => {
    propsInSun(room(BOOT, boot), dusk);
    return Number(/[\d.]+/.exec(boot.style.filter!)?.[0] ?? 1);
  });
  expect(light).toEqual([...light].sort((a, b) => b - a));
  expect(light[2]).toBeLessThan(.8);
  expect(boot.style.mask!.match(/intersect/g)).toHaveLength(2);
});
