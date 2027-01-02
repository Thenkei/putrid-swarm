import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import manifest from '../public/assets/manifest.json';
import { ORCHARD, startOrchard, type Orchard } from '../src/core/orchard';
import type { App } from '../src/engine/app';
import { CANOPY_PIECES, CANOPY_SPRITE, drawApple, drawHanging, gaze, type Stroke } from '../src/render/orchard-canopy';
import layout from '../src/render/orchard-canopy.json';
import { OrchardScene } from '../src/scenes/orchard';
import { outside, recorder, type Log } from './canvas';

// What hangs over him while he saws (tools/orchard-canopy.py), and how the scene shows it.

const env = vi.hoisted(() => ({ hidden: new Set<string>(), calm: false }));
vi.mock('../src/engine/motion', () => ({ calmMotion: () => env.calm }));
vi.mock('../src/engine/app', () => ({ STAGE_W: 1280, STAGE_H: 720 }));
vi.mock('../src/engine/assets', () => ({
  sprite: (key: keyof typeof manifest) => (!env.hidden.has(key) && manifest[key] ? { ...manifest[key], img: { key } } : undefined),
  warmArt: () => Promise.resolve(),
}));
vi.mock('../src/engine/audio', () => ({ audio: {} }));
vi.mock('../src/engine/dom', () => ({ el: () => ({}) }));
vi.mock('../src/engine/voice', () => ({ hush() {}, say() {} }));
vi.mock('../src/render/orchard-infection', () => ({ drawArmInfection() {} }));
vi.mock('../src/scenes/flow', () => ({}));
beforeEach(() => {
  env.calm = false;
  env.hidden.clear();
});

const FRAME = 1 / 60;
const sheet = { img: { key: CANOPY_SPRITE } as unknown as CanvasImageSource };
const listing = manifest as unknown as Record<string, { file: string; w: number; h: number }>;
const names = Object.keys(layout.hung);
const parentOf = (name: string): string | undefined => (layout.hung as unknown as Record<string, { on?: string }>)[name]!.on;
const nameAt = new Map(Object.entries(CANOPY_PIECES).map(([name, [x, y]]) => [`${x},${y}`, name]));
const times = (from: number, to: number, every = FRAME): number[] => Array.from({ length: Math.round((to - from) / every) }, (_, i) => from + i * every);

type Matrix = readonly [number, number, number, number, number, number];
const then = ([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix =>
  [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
/** One picture the canvas was given: what it shows, where its middle is, how far it was turned in all and last, and how much of it is seen through. */
interface Laid { readonly key: string; readonly x: number; readonly y: number; readonly turn: number; readonly own: number; readonly alpha: number; readonly matrix: Matrix }

function laid(log: Log): Laid[] {
  const out: Laid[] = [], kept: { matrix: Matrix; turn: number; alpha: number }[] = [];
  let now: { matrix: Matrix; turn: number; alpha: number } = { matrix: [1, 0, 0, 1, 0, 0], turn: 0, alpha: 1 }, above = 0;
  for (const [name, ...args] of log) {
    const [a = 0, b = a] = args as number[];
    if (name === 'save') { kept.push(now); above = now.turn; }
    if (name === 'restore') now = kept.pop()!;
    if (name === '=globalAlpha') now = { ...now, alpha: a };
    if (name === 'translate') now = { ...now, matrix: then(now.matrix, [1, 0, 0, 1, a, b]) };
    if (name === 'scale') now = { ...now, matrix: then(now.matrix, [a, 0, 0, b, 0, 0]) };
    if (name === 'rotate') now = { ...now, turn: now.turn + a * 180 / Math.PI, matrix: then(now.matrix, [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]) };
    if (name === 'transform') now = { ...now, matrix: then(now.matrix, args as unknown as Matrix) };
    if (name !== 'drawImage') continue;
    const [img, ...numbers] = args as [{ key?: string }, ...number[]];
    const [x, y, w = 0, h = 0] = numbers.length > 4 ? numbers.slice(4) : numbers;
    const [, , , , e, f] = then(now.matrix, [1, 0, 0, 1, x! + w / 2, y! + h / 2]);
    const key = img.key === CANOPY_SPRITE ? nameAt.get(`${numbers[0]},${numbers[1]}`)! : img.key ?? 'a canvas';
    out.push({ key, x: e, y: f, turn: now.turn, own: now.turn - above, alpha: now.alpha, matrix: now.matrix });
  }
  return out;
}

/** What hangs there `time` seconds in, when he looked up at 0 and sawed at `strokes`. */
function hanging(time: number, strokes: readonly Stroke[] = []): Map<string, Laid> {
  const { ctx, log, depth } = recorder();
  drawHanging(ctx, sheet, time, strokes, time);
  expect(depth(), `at ${time}`).toBe(0);
  return new Map(laid(log).map(one => [one.key, one]));
}

describe('what hangs over him while he saws', () => {
  it('is, laid down where it was painted, the painting he looked up at before', async () => {
    const art = listing[CANOPY_SPRITE]!, plate = listing.plate_orchard_canopy!;
    expect(outside(CANOPY_PIECES, art)).toEqual([]);
    const rgba = (file: string) => sharp(`public/assets/${file}`).ensureAlpha().raw().toBuffer();
    const [painted, pieces] = await Promise.all([rgba(plate.file), rgba(art.file)]);
    const now = Float32Array.from(painted);
    for (const name of [...names.map(one => `${one}_behind`), ...names]) {
      const [sx, sy, w, h, left, top] = CANOPY_PIECES[name]!;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const from = ((sy + y) * art.w + sx + x) * 4, to = ((top + y) * plate.w + left + x) * 4, cover = pieces[from + 3]! / 255;
        for (let c = 0; c < 3; c++) now[to + c] = pieces[from + c]! * cover + now[to + c]! * (1 - cover);
      }
    }
    let apart = 0, furthest = 0;
    for (let i = 0; i < painted.length; i += 4) {
      const gap = (Math.abs(now[i]! - painted[i]!) + Math.abs(now[i + 1]! - painted[i + 1]!) + Math.abs(now[i + 2]! - painted[i + 2]!)) / 3;
      apart += gap;
      furthest = Math.max(furthest, gap);
    }
    // Most of it is not touched. Where it is, its own file is some five levels from the painting; a twig a pixel aside is a hundred.
    expect(apart / (painted.length / 4)).toBeLessThan(.3);
    expect(furthest).toBeLessThan(40);
  });

  it('hardly stirs until he saws', () => {
    const rest = hanging(0);
    for (const t of times(0, 40, .1)) for (const [name, now] of hanging(t)) {
      if (name.startsWith('leaf_falling')) continue;
      expect(Math.abs(now.turn), `${name} at ${t}`).toBeLessThan(9);
      if (name === 'twig_1_apple') expect(Math.hypot(now.x - rest.get(name)!.x, now.y - rest.get(name)!.y), `at ${t}`).toBeLessThan(2);
    }
  });

  it('is shaken to the side of each stroke, and has settled a second later', () => {
    for (const side of ['left', 'right'] as const) {
      const aside = (since: number): number => hanging(5 + since, [{ at: 5, side }]).get('twig_1_apple')!.x - hanging(5 + since).get('twig_1_apple')!.x;
      const swing = times(0, .5).map(aside).sort((a, b) => Math.abs(b) - Math.abs(a))[0]!;
      expect(Math.sign(swing)).toBe(side === 'left' ? -1 : 1);
      expect(Math.abs(swing)).toBeGreaterThan(5);
      expect(Math.abs(aside(1))).toBeLessThan(1);
    }
  });

  it('reaches what hangs on a twig after the twig', () => {
    const at = 5, hit: Stroke[] = [{ at, side: 'left' }];
    const answers = new Map<string, number>();
    for (const t of times(at, at + .4, 1 / 240)) {
      const quiet = hanging(t);
      for (const [name, now] of hanging(t, hit)) if (!answers.has(name) && Math.abs(now.own - quiet.get(name)!.own) > .02) answers.set(name, t);
    }
    const carried = names.filter(parentOf);
    expect(carried.length).toBeGreaterThan(10);
    for (const name of carried) expect(answers.get(name), name).toBeGreaterThan(answers.get(parentOf(name)!)!);
  });

  it('turns nothing past thirteen degrees and throws nothing about, however fast he saws', () => {
    for (const every of [.06, .12, .2, .345]) {
      const strokes = Array.from({ length: ORCHARD.sawStrokes }, (_, i): Stroke => ({ at: 2 + i * every, side: i % 2 ? 'right' : 'left' }));
      let before = hanging(2);
      for (const t of times(2 + FRAME, 3 + ORCHARD.sawStrokes * every)) {
        const now = hanging(t, strokes.filter(({ at }) => at <= t));
        for (const [name, { x, y, turn }] of now) {
          if (name.startsWith('leaf_falling')) continue;
          expect(Math.abs(turn), `${name} at ${t}`).toBeLessThanOrEqual(13.001);
          expect(Math.hypot(x - before.get(name)!.x, y - before.get(name)!.y), `${name} at ${t}`).toBeLessThan(8);
        }
        before = now;
      }
    }
  });

  it('lets the leaf that was painted in mid-air come down past where it was, and out of the picture', () => {
    const leaf = (t: number): Laid | undefined => hanging(t).get('leaf_falling');
    const [, , w, h, left, top] = CANOPY_PIECES.leaf_falling!;
    const painted = leaf(.5)!;
    expect([painted.x, painted.y]).toEqual([expect.closeTo(left + w / 2, 6), expect.closeTo(top + h / 2, 6)]);
    expect(painted.matrix.slice(0, 4)).toEqual([1, 0, 0, 1].map(one => expect.closeTo(one, 9)));
    const fall = times(0, 4).map(t => leaf(t)!);
    for (const [i, now] of fall.slice(1).entries()) {
      expect(now.y).toBeGreaterThan(fall[i]!.y - .1);
      expect(Math.hypot(now.x - fall[i]!.x, now.y - fall[i]!.y)).toBeLessThan(6);
    }
    // Nothing of the plate is seen under here.
    expect(fall.at(-1)!.y).toBeGreaterThan(705);
    // Others follow, none of them on the heels of the last.
    const comes = times(4, 90, .1).filter((t, i, all) => i > 0 && (leaf(t)?.y ?? -1) > 150 && !((leaf(all[i - 1]!)?.y ?? -1) > 150));
    expect(comes.length).toBeGreaterThan(4);
    for (const [i, t] of comes.slice(1).entries()) expect(t - comes[i]!).toBeGreaterThan(4);
    expect(new Set(comes.slice(1).map((t, i) => (t - comes[i]!).toFixed(1))).size).toBeGreaterThan(3);
  });

  it('is the same picture at the same second', () => {
    const strokes: Stroke[] = [{ at: 2, side: 'left' }, { at: 2.2, side: 'right' }];
    const at = (t: number): Log => {
      const { ctx, log } = recorder();
      drawHanging(ctx, sheet, t, strokes, t);
      return log;
    };
    for (const t of [0, 2.31, 7, 600.1]) expect(at(t)).toEqual(at(t));
  });
});

describe('looking up at the branches', () => {
  /** The branches as they were before they moved: the whole painting, and the camera of somebody who has asked for less motion. */
  const TODAY: Matrix = [1.2, 0, 0, 1.2, 640 - 1.2 * 640, 360 - 1.2 * 360];
  const PLATE = listing.plate_orchard_canopy!, BARE = 'the painting with nothing hanging in it';

  /** A canvas the scene makes for itself. The one the branches are painted in is the painting with nothing hanging in it. */
  function canvas() {
    const { ctx, log } = recorder();
    const branches = () => log.some(([name, img]) => name === 'drawImage' && (img as { key?: string }).key === 'plate_orchard_canopy');
    return { width: 0, height: 0, dataset: {}, get key() { return branches() ? BARE : 'a canvas'; }, getContext: () => ctx };
  }
  const made: ReturnType<typeof canvas>[] = [];

  /** The scene while he saws, its private parts within reach. */
  function sawing(orchard: Partial<Orchard>, parts: Record<string, unknown>): OrchardScene {
    made.length = 0;
    vi.stubGlobal('document', { createElement: () => made[made.push(canvas()) - 1] });
    return Object.assign(new OrchardScene({} as App), {
      orchard: { ...startOrchard(), beat: 'sawing', place: 'tree', infection: .5, rope: true, tied: true, saw: true, ...orchard },
      phase: 'play', time: 30, canopy: 1, lookedUp: 3, ...parts,
    });
  }
  const seen = (scene: OrchardScene): Laid[] => {
    const { ctx, log, depth } = recorder({ createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }) });
    scene.render(ctx);
    expect(depth()).toBe(0);
    return laid(log);
  };
  const ofBranches = (all: readonly Laid[]): Laid[] => all.filter(({ key }) => key === 'plate_orchard_canopy' || key === BARE || key in CANOPY_PIECES);
  const strokes: Stroke[] = [{ at: 29.8, side: 'left' }];

  it('shows the painting alone, where it always was, with motion reduced', () => {
    env.calm = true;
    for (const canopy of [.4, 1]) {
      const [plate, ...more] = ofBranches(seen(sawing({ strokes: 9 }, { canopy, strokes })));
      expect(more).toEqual([]);
      expect(plate!.key).toBe('plate_orchard_canopy');
      expect(plate!.alpha).toBe(canopy);
      for (const [i, value] of plate!.matrix.entries()) expect(value).toBeCloseTo(TODAY[i]!, 9);
    }
  });

  it('goes to the apple as he kneels, and stays where it was when what hangs in the painting did not load', () => {
    const shown = (hidden: readonly string[]): { keys: Set<string>; went: number } => {
      env.hidden = new Set(hidden);
      const scene = sawing({ strokes: 0 }, { canopy: 0, lookedUp: 0, opening: { dialog: { open: false } }, play() {}, syncHud() {} });
      // Where a corner of the plate lies on the stage, without the slow drift of his head.
      const corner = (): number => { scene['time'] = 0; return ofBranches(seen(scene))[0]!.matrix[4]; };
      scene.update(FRAME);
      const before = corner();
      for (let i = 0; i < 100; i++) scene.update(FRAME);
      const after = corner();
      return { keys: new Set(ofBranches(seen(scene)).map(({ key }) => key)), went: before - after };
    };
    expect(shown([]).went).toBeCloseTo(80 * 1.2, 0);
    const missing = shown([CANOPY_SPRITE]);
    expect([...missing.keys]).toEqual(['plate_orchard_canopy']);
    expect(missing.went).toBeCloseTo(0, 6);
  });

  it('comes up over the grass with nothing in it seen twice, and takes the painting apart only once', () => {
    const scene = sawing({ strokes: 0 }, { canopy: .4, lookedUp: .2 });
    for (let i = 0; i < 5; i++) {
      const [painting, ...hung] = ofBranches(seen(scene));
      expect([painting!.key, painting!.alpha]).toEqual([BARE, .4]);
      expect(hung.map(({ key }) => key).sort()).toEqual([...names].sort());
      for (const { key, alpha } of hung) expect(alpha, key).toBe(.4);
    }
    expect(made.filter(({ key }) => key === BARE).length).toBe(1);
  });

  it('goes to the apple without ever coming to the end of the painting', () => {
    expect(gaze(0, 0)).toBe(0);
    expect(gaze(1.5, 0)).toBe(80);
    for (const t of times(0, 40, 1.07)) for (const shake of [0, 12, 30]) for (const sawSide of ['left', 'right'] as const) for (const clock of [null, 1.5, 3, 6]) {
      const scene = sawing(clock === null ? {} : { beat: 'bleeding', clock }, { time: t, shake, sawSwing: shake ? 1 : 0, sawSide, lookedUp: 9 });
      const [a, b, c, d, e, f] = ofBranches(seen(scene))[0]!.matrix;
      for (const [x, y] of [[0, 54], [1280, 54], [1280, 666], [0, 666]] as const) {
        // Back from a corner of the stage, between the bars, to the plate.
        const det = a * d - b * c, u = (d * (x - e) - c * (y - f)) / det, v = (a * (y - f) - b * (x - e)) / det;
        expect(u, `corner ${x},${y} at ${t}, shaken ${shake}`).toBeGreaterThanOrEqual(-.01);
        expect(u, `corner ${x},${y} at ${t}, shaken ${shake}`).toBeLessThanOrEqual(1280.01);
        expect(v).toBeGreaterThanOrEqual(-.01);
        expect(v).toBeLessThanOrEqual(PLATE.h + .01);
      }
    }
  });

  it('keeps the apple clear over the red and the white, on the very apple that hangs there, until the dark takes it', () => {
    const apples = (orchard: Partial<Orchard>, parts: Record<string, unknown> = {}): [Laid, Laid | undefined] => {
      const all = seen(sawing(orchard, { strokes, ...parts }));
      return [all.find(({ key }) => key === 'twig_1_apple')!, all.find(({ key }) => key === 'apple_alone')];
    };
    expect(apples({ strokes: 0 })[1]).toBeUndefined();
    let before = 0;
    for (const count of [1, 4, 8, 13]) {
      const [apple, clear] = apples({ strokes: count });
      expect(clear!.alpha).toBeGreaterThan(before);
      before = clear!.alpha;
      for (const [i, value] of clear!.matrix.entries()) expect(value).toBeCloseTo(apple.matrix[i]!, 6);
    }
    const white = apples({ beat: 'over', strokes: 14 }, { phase: 'outro', ending: 'maimed', phaseTime: 1.2 })[1]!;
    expect(white.alpha).toBeGreaterThan(.8);
    expect(apples({ beat: 'over', strokes: 14 }, { phase: 'outro', ending: 'maimed', phaseTime: 3 })[1]!.alpha).toBe(0);
    expect(apples({ beat: 'bleeding', strokes: 14, clock: ORCHARD.bleedSeconds })[1]!.alpha).toBe(0);
    // He may turn with the saw in his hand: his eyes come down, and no apple is left hanging over the grass.
    const turning = (canopy: number) => seen(sawing({ beat: 'over', strokes: 9 }, { strokes, canopy, phase: 'outro', ending: 'turned', phaseTime: .1 })).find(({ key }) => key === 'apple_alone');
    expect(turning(.2)!.alpha).toBeLessThan(.15);
    expect(turning(0)).toBeUndefined();
  });

  it('lays the clear apple exactly where the other hangs', () => {
    for (const t of times(5, 6, .07)) {
      const { ctx, log } = recorder();
      drawApple(ctx, sheet, t, [{ at: 5, side: 'right' }]);
      const [clear] = laid(log), hangs = hanging(t, [{ at: 5, side: 'right' }]).get('twig_1_apple')!;
      for (const [i, value] of clear!.matrix.entries()) expect(value).toBeCloseTo(hangs.matrix[i]!, 9);
    }
  });
});
