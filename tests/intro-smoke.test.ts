import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import manifest from '../public/assets/manifest.json';
import type { App } from '../src/engine/app';
import { audio } from '../src/engine/audio';
import type { Pieces } from '../src/render/cutout';
import { Exhale, SMOKE_ART, breathAt, hugoAt, type Pose } from '../src/render/intro-smoke';
import LAYOUT from '../src/render/intro-smoke.json';
import { NEWS_ART } from '../src/render/newscast';
import { IntroScene } from '../src/scenes/title';
import { outside, recorder, type Log } from './canvas';

const env = vi.hoisted(() => ({ hidden: new Set<string>(), calm: false, onAir: [] as number[] }));
type Key = keyof typeof manifest;
vi.mock('../src/engine/motion', async original => ({ ...await original<object>(), calmMotion: () => env.calm }));
vi.mock('../src/engine/assets', async original => ({
  ...await original<object>(),
  sprite: (key: Key) => (env.hidden.has(key) ? undefined : { ...manifest[key], img: { key, width: manifest[key].w, height: manifest[key].h } }),
}));
// The bulletin has its own tests: here it is enough to know which second of it is on.
vi.mock('../src/render/newscast', async original => ({
  ...await original<object>(),
  drawNewscast: (_tube: CanvasRenderingContext2D, t: number) => { env.onAir.push(t); },
}));
// A piece that is not in the sheet is not drawn, and nobody is told: here it is an error.
vi.mock('../src/render/cutout', async original => {
  const real = await original<typeof import('../src/render/cutout')>();
  const cut = <T extends unknown[]>(draw: (...given: T) => void) => (...given: T): void => {
    if (!given[2]) throw new Error('asks for a piece that was never cut');
    draw(...given);
  };
  return { ...real, place: cut(real.place), hinged: cut(real.hinged) };
});

interface Surface { readonly key: string; width: number; height: number; getContext(): CanvasRenderingContext2D }
/** The canvases that the shot is put together on, in the order they were asked for. */
const benches: { readonly surface: Surface; readonly log: Log }[] = [];
function bench(): Surface {
  const surface: Surface = { key: `bench ${benches.length}`, width: 0, height: 0, getContext: () => drawn.ctx };
  const drawn = recorder({ canvas: surface });
  benches.push({ surface, log: drawn.log });
  return surface;
}
vi.stubGlobal('document', { createElement: bench });
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  env.hidden.clear();
  env.calm = false;
  env.onAir.length = 0;
  benches.length = 0;
});
afterEach(() => vi.restoreAllMocks());

const pieces = LAYOUT.pieces as unknown as Pieces;
const cut = LAYOUT.cut as unknown as Pieces;
const SECONDS = 5;
const seconds = (step: number, from = 0, to = SECONDS): number[] => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);
const TUBE = { key: 'tube', width: 436, height: 314 };
const SET = { picture: TUBE as unknown as CanvasImageSource, color: [96, 120, 200], level: .9 } as const;

/** Everything that is asked for the picture of second `t`, on it and on the benches. */
function pictureAt(exhale: Exhale, t: number): Log {
  for (const { log } of benches) log.length = 0;
  const { ctx, log, depth } = recorder();
  expect(exhale.draw(ctx, t, SET), `${t} is drawn`).toBe(true);
  expect(depth(), `${t} leaves the canvas as it found it`).toBe(0);
  return [...log, ...benches.flatMap(({ log }) => log)];
}

type Box = readonly [x: number, y: number, w: number, h: number];
const within = ([x, y, w, h]: Box, wide: number, high: number): boolean => x >= -.01 && y >= -.01 && w > 0 && h > 0 && x + w <= wide + .01 && y + h <= high + .01;
/** What each picture is taken from, and where in it. */
const taken = (log: Log): { readonly from: Surface; readonly box: Box; readonly to: Box }[] =>
  log.filter(([name, , ...at]) => name === 'drawImage' && at.length === 8).map(([, img, ...at]) => ({
    from: img as Surface, box: at.slice(0, 4) as unknown as Box, to: at.slice(4) as unknown as Box,
  }));

describe('what was cut for the shot', () => {
  it('lies inside its sheet, and inside the canvas it is cut out on', () => {
    expect(outside(pieces, manifest.intro_smoke)).toEqual([]);
    const [w = 0, h = 0] = LAYOUT.cutSize;
    expect(outside(cut, { w, h })).toEqual([]);
  });

  it('has for each thing cut out of the painting a mask that covers it, no more and no less', () => {
    for (const [name, [, , w, h, left, top]] of Object.entries(cut)) {
      const [, , wide, high, x, y, fine = 1] = pieces[name]!;
      expect([x, y, wide / fine, high / fine], name).toEqual([left, top, w, h]);
      expect(within([left, top, w, h], manifest.plate_smoke.w, manifest.plate_smoke.h), `${name} is on the painting`).toBe(true);
    }
  });

  it('is all drawn, at one second or another', () => {
    const exhale = new Exhale(), unseen = new Set(Object.keys(pieces));
    for (const t of seconds(1 / 30)) for (const { from, box: [x, y, w, h] } of taken(pictureAt(exhale, t))) {
      if (from.key !== 'intro_smoke') continue;
      for (const name of unseen) {
        const [sx, sy, wide, high] = pieces[name]!;
        if (within([x - sx, y - sy, w, h], wide, high)) unseen.delete(name);
      }
      // The masks are used once, before the first picture is shown.
      if (t === 0) for (const name of Object.keys(cut)) unseen.delete(name);
    }
    expect([...unseen]).toEqual([]);
  });
});

describe('the shot', () => {
  it('draws every one of its seconds, always the same picture for the same one', () => {
    const exhale = new Exhale();
    pictureAt(exhale, 0);
    for (const t of seconds(.1)) expect(JSON.stringify(pictureAt(exhale, t)) === JSON.stringify(pictureAt(exhale, t)), String(t)).toBe(true);
  });

  it('takes nothing from outside its pictures', () => {
    const exhale = new Exhale();
    for (const t of seconds(1 / 30)) for (const { from, box } of taken(pictureAt(exhale, t))) {
      expect(within(box, from.width, from.height), `${from.key} at ${t}: ${box}`).toBe(true);
    }
  });

  it('cuts no smoke off at the edge of what it is put together on', () => {
    const exhale = new Exhale();
    pictureAt(exhale, 0);
    for (const t of seconds(1 / 30)) {
      pictureAt(exhale, t);
      for (const { surface, log } of benches) for (const { to } of taken(log)) {
        expect(within(to, surface.width, surface.height), `${surface.key} at ${t}: ${to}`).toBe(true);
      }
    }
  });

  it('has him breathe in one stream from his lips to the cloud, no more than a thread before the sigh', () => {
    const exhale = new Exhale();
    pictureAt(exhale, 0);
    const reach = LAYOUT.cone.at(-1)![0]! - LAYOUT.cone[0]![0]!;
    const { log } = benches.find(({ surface }) => surface.width === reach)!;
    /** How dense it is, and how high, slice by slice, clear of his lips and of where the cloud takes it over. */
    const streamAt = (t: number): { dense: number; high: number }[] => {
      pictureAt(exhale, t);
      let dense = 1;
      return log.flatMap(([name, ...given]) => {
        if (name === '=globalAlpha') dense = given[0] as number;
        const far = given[5] as number;
        return name === 'drawImage' && far > 12 && far < reach - 60 ? [{ dense, high: given[8] as number }] : [];
      });
    };
    const thickest = (t: number): number => Math.max(...streamAt(t).map(({ high }) => high));
    for (const t of seconds(.05, 0, 3.1)) expect(Math.min(...streamAt(t).map(({ dense }) => dense)), `no gap at ${t}`).toBeGreaterThan(.5);
    expect(thickest(1.95)).toBeLessThan(.5 * thickest(0));
    expect(Math.max(...seconds(.05, 2.5, 3.1).map(thickest))).toBeGreaterThan(.9 * thickest(0));
    expect(streamAt(3.9)).toEqual([]);
  });

  it('draws nothing at all without its sheet or the painting, and is there once they have come', () => {
    const exhale = new Exhale();
    for (const key of SMOKE_ART) {
      env.hidden.add(key);
      const { ctx, log } = recorder();
      expect(exhale.draw(ctx, 1, SET), key).toBe(false);
      expect(log, key).toEqual([]);
      env.hidden.clear();
    }
    pictureAt(exhale, 1);
  });
});

describe('Hugo', () => {
  const between = (from: number, to: number): Pose[] => seconds(1 / 60, from, to).map(hugoAt);

  it('runs out of breath while the ember crackles, and lets go of the rest when it is heard', () => {
    expect(breathAt(0)).toBeGreaterThan(.9);
    // In exhale.mp3 the ember is over at 1.4 s. He is heard from 2.05 s, at his loudest at 2.3 s, and no more after 3.5 s.
    for (const t of seconds(.02, 1.7, 2)) expect(breathAt(t), `held at ${t}`).toBeLessThan(.3);
    expect(breathAt(2.3)).toBeGreaterThan(.95);
    for (const t of seconds(.05, 2.5, 3.5)) expect(breathAt(t + .05), `less and less at ${t}`).toBeLessThanOrEqual(breathAt(t));
    for (const t of seconds(.1, 3.5)) expect(breathAt(t), `over at ${t}`).toBe(0);
  });

  it('parts his lips whenever much leaves them', () => {
    for (const t of seconds(1 / 60)) if (breathAt(t) > .5) expect(hugoAt(t).jaw, String(t)).toBeGreaterThan(.12);
    expect(hugoAt(1.8).jaw).toBe(0);
  });

  it('looks at the set once, then shuts his eyes on the sigh, and has opened them before the smoke closes over him', () => {
    expect(between(.6, 1.4).every(({ look, lids }) => look > .9 && lids === 0)).toBe(true);
    expect(between(1.75, SECONDS).every(({ look }) => look === 0)).toBe(true);
    expect(between(2.55, 3).every(({ lids }) => lids === 1)).toBe(true);
    // Never again as wide as he was painted: he is tired.
    expect(between(3.8, SECONDS).every(({ lids }) => lids > .05 && lids < .2)).toBe(true);
  });

  it('sinks as he empties, and brings his hand down from his mouth once and for all', () => {
    expect(hugoAt(3.2).sink).toBeGreaterThan(hugoAt(2).sink + 3);
    expect(hugoAt(3.2).tip).toBeLessThan(hugoAt(2).tip - .8);
    expect(hugoAt(0).arm).toBe(1);
    expect(between(1.3, SECONDS).every(({ arm }) => Math.abs(arm) < 1e-9)).toBe(true);
  });

  it('never jumps from one picture to the next', () => {
    const most: Pose = { lids: .25, look: .25, brows: .2, jaw: .1, tip: .05, sink: .15, arm: .05 };
    const poses = between(0, SECONDS);
    for (const part of Object.keys(most) as (keyof Pose)[]) {
      const steps = poses.slice(1).map((pose, i) => Math.abs(pose[part] - poses[i]![part]));
      expect(Math.max(...steps), part).toBeLessThan(most[part]);
    }
  });
});

describe('the opening, on him', () => {
  /** The opening `t` seconds after the cut to him. */
  function cutToHim(t = 0): IntroScene {
    const scene = new IntroScene({ sideRate: 1 } as unknown as App);
    Object.assign(scene, { phase: 'smoke', phaseTime: t, tube: bench() });
    return scene;
  }
  /** All that is asked for its picture, and the paintings and sheets that it is made of. */
  function shown(scene: IntroScene): { readonly art: readonly string[]; readonly log: Log } {
    const { ctx, log, depth } = recorder();
    scene.render(ctx);
    expect(depth()).toBe(0);
    return { art: log.filter(([name]) => name === 'drawImage').map(([, img]) => (img as Surface).key), log };
  }

  it('has the bulletin on behind him at the second that is heard', () => {
    const scene = cutToHim();
    const voice = vi.spyOn(audio, 'voiceTime');
    for (const heard of [7.2, 7.3, 7.4]) {
      voice.mockReturnValue(heard);
      scene.update(.1);
    }
    expect(shown(scene).art).toContain('intro_smoke');
    expect(env.onAir).toEqual([7.4]);
  });

  it('is the painting, and it is still, with reduced motion', () => {
    env.calm = true;
    const first = shown(cutToHim());
    expect(first.art).toEqual(['plate_smoke']);
    for (const t of [.5, 1, 2]) expect(shown(cutToHim(t)).log).toEqual(first.log);
    expect(env.onAir).toEqual([]);
  });

  it('is the painting when any piece of it is missing, hers as well as his', () => {
    for (const key of [...NEWS_ART, 'intro_smoke']) {
      env.hidden.add(key);
      for (const t of seconds(.5)) expect(shown(cutToHim(t)).art, key).toEqual(['plate_smoke']);
      env.hidden.clear();
    }
    env.hidden.add('plate_smoke');
    expect(shown(cutToHim(1)).art).toEqual([]);
  });

  it('stays the painting to the end when a piece comes too late for its first picture', () => {
    env.hidden.add('intro_smoke');
    const scene = cutToHim();
    shown(scene);
    env.hidden.clear();
    scene.update(.5);
    expect(shown(scene).art).not.toContain('intro_smoke');
  });
});
