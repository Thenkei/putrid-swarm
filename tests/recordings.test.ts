import { describe, expect, it } from 'vitest';
import manifest from '../public/assets/audio/manifest.json';
import { VARIANTS } from '../src/engine/audio';

const recorded = new Map(Object.entries(manifest));
const files = Object.keys(import.meta.glob('../public/assets/audio/*.mp3')).map(path => path.split('/').at(-1));

describe('the recordings behind the effects', () => {
  // A take that is missing is not an error at run time: the synthesis answers for it, one time in three.
  it('has every take an effect is dealt from', () => {
    const missing = Object.values(VARIANTS).flat().filter(id => !recorded.has(id!));
    expect(missing).toEqual([]);
  });

  it('has a file for every sound it names', () => {
    expect([...recorded.values()].map(sound => sound.file).filter(file => !files.includes(file))).toEqual([]);
  });

  it('records what is made of wood, breath, gravel and water', () => {
    const made = ['wagon_gravel', 'rail_creak', 'wagon_spring', 'effort_breath', 'boot_open', 'stick_tap', 'marcel_cough', 'wiper', 'fuel_stroke', 'fuel_valve',
      'fuel_prime', 'river_ramp', 'river_splash', 'spring_snap', 'hedge_chimes', 'alarm_clock', 'stamp', 'shed_latch', 'relief_breath'];
    expect(made.filter(id => !recorded.has(id))).toEqual([]);
  });

  // Several of them come back every day: they follow a gesture, and are over with it.
  it('keeps each of them as short as the gesture it follows', () => {
    const longest = { wagon_gravel: 1, rail_creak: .6, wagon_spring: .6, effort_breath: .7, boot_open: 1, stick_tap: .35, stamp: .42, wiper: .6 } as const;
    for (const [name, seconds] of Object.entries(longest)) {
      for (const id of VARIANTS[name as keyof typeof longest]!) expect(recorded.get(id)!.seconds, id).toBeLessThanOrEqual(seconds);
    }
  });
});
