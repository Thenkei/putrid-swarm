import { expect, it, vi } from 'vitest';
import manifest from '../public/assets/manifest.json';

const shipped = manifest as unknown as Record<string, unknown>;

// Every painting that ships counts as loaded.
vi.mock('../src/engine/assets', async (original) => ({
  ...await original<typeof import('../src/engine/assets')>(),
  sprite: (key: string) => (key in shipped ? { img: null, w: 1, h: 1 } : undefined),
}));

const { heroArt, ONE_ARMED_TWINS, plateArt } = await import('../src/scenes/common');
const { SWARMED } = await import('../src/scenes/finale');

it('has both pictures of every painting he is in', () => {
  for (const key of ONE_ARMED_TWINS) {
    expect(shipped, key).toHaveProperty(key);
    expect(shipped, `${key}_one_arm`).toHaveProperty(`${key}_one_arm`);
    expect(heroArt(key, false)).toBe(key);
    expect(heroArt(key, true)).toBe(`${key}_one_arm`);
  }
});

it('shows him as he is in the last picture of the game', () => {
  expect(heroArt(SWARMED.plate, true)).toBe('plate_finale_swarmed_dawn_one_arm');
  expect(plateArt(SWARMED.plate, true)).toEqual(['plate_finale_swarmed_dawn_one_arm']);
});

it('knows every one-armed plate that ships, but for the evening version of the last picture', () => {
  const twins = Object.keys(shipped).filter(key => /^plate_.*_one_arm$/.test(key)).map(key => key.replace(/_one_arm$/, ''));
  expect(twins.filter(key => !ONE_ARMED_TWINS.has(key))).toEqual(['plate_finale_swarmed']);
});
