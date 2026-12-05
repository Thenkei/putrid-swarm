import { describe, expect, it } from 'vitest';
import { BarnMoth, MOTH_CONTACT } from '../src/render/house-reactions';
import { owlMotion } from '../src/render/night-owl';
import { NightWildlife, OWL_LANDS_AT } from '../src/scenes/night-wildlife';

describe('the night watch wildlife', () => {
  it('only calls after planting its feet and naturally leaves a quiet post', () => {
    const yard = new NightWildlife(() => .5);
    expect(yard.step(.30, 0, null, false)).toBeUndefined();
    expect(owlMotion(yard.owl!).phase).toBe('landing');
    expect(yard.step(OWL_LANDS_AT - .30 + .015, 0, null, false)).toBeUndefined();
    const perched = owlMotion(yard.owl!);
    expect(perched.phase).toBe('perch');
    expect(Math.hypot(perched.x, perched.y, perched.lift)).toBe(0);
    expect(yard.step(.1, 0, null, false)).toBe('owl_call');
    expect(yard.owl?.calledAt).toBe(yard.owl?.age);
    yard.step(5.2, 0, null, false);
    yard.step(.1, 0, null, false);
    expect(yard.owl?.flightAge).toBe(.1);
  });

  it('turns an interrupted landing into a departure at its current position', () => {
    const yard = new NightWildlife(() => .5);
    yard.step(.3, 0, null, false);
    const approach = owlMotion(yard.owl!);
    expect(approach.lift).toBeGreaterThan(0);
    expect(yard.step(0, 1, null, false)).toBeUndefined();
    expect(yard.owl?.calledAt).toBeNull();
    expect(owlMotion(yard.owl!)).toMatchObject({ x: approach.x, y: approach.y, lift: approach.lift, phase: 'flight' });
    yard.step(.1, 1, null, false);
    expect(owlMotion(yard.owl!).lift).toBeGreaterThan(approach.lift);
    expect(owlMotion(yard.owl!).x).toBeLessThan(approach.x);
  });

  it('calls once in a three-second lull, leaves at the first enemy and waits between visits', () => {
    const yard = new NightWildlife(() => .5);
    const sounds = Array.from({ length: 179 }, (_, i) => yard.step(1 / 60, 0, 3 - i / 60, false));
    expect(sounds.filter(sound => sound === 'owl_call')).toHaveLength(1);
    expect(yard.owl?.opacity).toBe(1);
    const launchAge = yard.owl?.flightAge;
    expect(launchAge).toBeGreaterThan(0);
    yard.step(1 / 60, 1, null, false);
    expect(yard.owl?.flightAge).toBeGreaterThan(launchAge!);
    expect(yard.step(.6, 0, 2, false)).not.toBe('owl_call');
    yard.step(2, 0, 2, false);
    expect(yard.owl).toBeNull();
    for (let i = 0; i < 24; i++) expect(yard.step(1, 1, null, false)).not.toBe('owl_call');
    expect(yard.step(.6, 0, 2, false)).toBe('owl_call');
  });

  it('launches on an unexpected arrival and finishes its flight during a quieted watch', () => {
    const yard = new NightWildlife(() => .5);
    yard.step(.5, 0, null, false);
    expect(yard.owl?.flightAge).toBeNull();
    yard.step(.05, 1, null, false);
    expect(yard.owl?.flightAge).toBe(.05);
    yard.hush(.2);
    expect(yard.owl?.flightAge).toBe(.25);
    yard.hush(3);
    expect(yard.owl).toBeNull();
  });

  it('clears the post when the moped starts and leaves it quiet through the blast', () => {
    const yard = new NightWildlife(() => .5);
    yard.step(.6, 0, null, false);
    expect(yard.owl?.flightAge).toBeNull();
    yard.startle();
    expect(yard.owl?.flightAge).toBe(0);
    yard.step(1.65, 0, null, false);
    expect(owlMotion(yard.owl!).phase).toBe('flight');
    yard.step(2, 0, null, false);
    expect(yard.owl).toBeNull();
    const emptyLot = new NightWildlife(() => .5);
    emptyLot.startle();
    emptyLot.step(3, 0, null, false);
    expect(emptyLot.owl).toBeNull();
  });

  it('keeps the hedge quiet during speech and crowds, and spaces the little sounds apart', () => {
    const yard = new NightWildlife(() => 0);
    for (let i = 0; i < 30; i++) expect(yard.step(1, 1, null, true)).toBeUndefined();
    for (let i = 0; i < 30; i++) expect(yard.step(1, 6, null, false)).toBeUndefined();
    const heard = Array.from({ length: 30 }, () => yard.step(1, 1, null, false)).filter(Boolean);
    expect(heard).toContain('hedge_twig');
    expect(heard).toContain('hedge_leaves');
    expect(heard.length).toBeLessThanOrEqual(5);
    expect(yard.hush()).toBe(true);
    expect(yard.hush()).toBe(false);
  });

  it('times the rare fox to a twig snap and spaces out visits', () => {
    const yard = new NightWildlife(() => 0);
    expect(yard.step(4, 1, null, false)).toBe('hedge_twig');
    expect(yard.foxAge).toBe(0);
    yard.hush(.5);
    expect(yard.foxAge).toBe(.5);
    yard.hush(1.5);
    expect(yard.foxAge).toBeNull();
    for (let i = 0; i < 44; i++) {
      yard.step(1, 1, null, false);
      expect(yard.foxAge).toBeNull();
    }
    const busy = new NightWildlife(() => 0);
    expect(busy.step(4, 2, null, false)).toBe('hedge_twig');
    expect(busy.foxAge).toBeNull();
  });

  it('taps the glass once per visit and waits for the door to settle before returning', () => {
    const moth = new BarnMoth();
    expect(moth.step(MOTH_CONTACT - .01)).toBe(false);
    expect(moth.step(MOTH_CONTACT)).toBe(true);
    expect(moth.step(4)).toBe(false);
    moth.knock(5);
    moth.knock(6);
    expect(moth.flight).toBe(5);
    expect(moth.step(21)).toBe(false);
    expect(moth.flight).toBe(5);
    expect(moth.step(21.1)).toBe(false);
    expect(moth.flight).toBeNull();
    expect(moth.step(24)).toBe(true);
    const startled = new BarnMoth();
    startled.knock(.4);
    expect(startled.step(MOTH_CONTACT)).toBe(false);
  });

  it('starts the moth from the lantern and carries its swing through a second knock', () => {
    const visitor = new BarnMoth();
    const hovering = visitor.pose(2.4, false)!;
    visitor.knock(2.4);
    expect(visitor.pose(2.4, false)).toMatchObject({ x: hovering.x, y: hovering.y });
    const first = visitor.lantern(2.47, false);
    const leaving = visitor.pose(2.47, false);
    expect(Math.abs(first.angle)).toBeGreaterThan(.1);
    visitor.knock(2.47);
    expect(visitor.lantern(2.47, false)).toMatchObject({ x: first.x, y: first.y, angle: first.angle });
    expect(visitor.pose(2.47, false)).toEqual(leaving);
    expect(visitor.pose(2.47, true)).toBeNull();
    expect(visitor.lantern(2.47, true)).toMatchObject({ angle: 0, intensity: 1 });
    expect(visitor.lantern(5, false).angle).toBe(0);
  });
});
