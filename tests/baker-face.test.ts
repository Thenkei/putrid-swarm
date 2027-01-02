import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import manifest from '../public/assets/manifest.json';
import { fr } from '../src/i18n/fr';
import type { App } from '../src/engine/app';
import LAYOUT from '../src/render/baker-face.json';
import { BakerFace, FACE_SPRITE, LINES, drawFaceOver, drawWater, type Around } from '../src/render/baker-face';
import type { Pieces } from '../src/render/cutout';
import LIPS from '../src/render/lips.json';
import { BAKER, LOOPS, pathBetween, sequence, sipping, type BakerFrame, type Beast } from '../src/render/shed-baker';
import { ShedScene } from '../src/scenes/shed';
import { outside, recorder, type Log } from './canvas';

const env = vi.hoisted(() => ({ hidden: new Set<string>(), calm: false }));
type Key = keyof typeof manifest;
vi.mock('../src/engine/motion', async original => ({ ...await original<object>(), calmMotion: () => env.calm }));
vi.mock('../src/engine/assets', async original => ({
  ...await original<object>(),
  sprite: (key: Key) => (env.hidden.has(key) ? undefined : { ...manifest[key], img: { key } }),
}));

beforeEach(() => {
  env.hidden.clear();
  env.calm = false;
});

const pieces = LAYOUT.pieces as unknown as Pieces;
const tracks = LIPS.lines as Readonly<Record<string, { readonly seconds: number; readonly mouth: string }>>;
const SAID_SITTING = Object.keys(fr.voice).filter(id => /^vo_baker_(?!drift|freed)/.test(id));
const QUIET: Around = { himself: true, heard: null, spokenTo: false, held: null };
const BODY = { img: { key: 'body' } as unknown as CanvasImageSource }, ART = { img: { key: 'art' } as unknown as CanvasImageSource };
const TALL = 560, CLENCHED = { mouth: 'a', mumble: 0, snarl: 0 };

/** Steps a face for `seconds`, and hands it over after each frame. */
function play(face: BakerFace, seconds: number, around: Partial<Around> = {}, each: (at: number) => void = () => {}): void {
  for (let frame = 1; frame <= seconds * 60; frame++) {
    face.step(1 / 60, { ...QUIET, ...around });
    each(frame / 60);
  }
}

function pictureOf(face: BakerFace): Log {
  const { ctx, log, depth } = recorder();
  face.draw(ctx, BODY, ART, 235.5, TALL, TALL);
  expect(depth()).toBe(0);
  return log;
}

/** Where the top left corner of each thing drawn lands, and how far it is turned (radians). */
function landed(log: Log): { from: readonly number[]; x: number; y: number; turn: number }[] {
  const drawn: { from: readonly number[]; x: number; y: number; turn: number }[] = [], saved: number[][] = [];
  let m = [1, 0, 0, 1, 0, 0];
  const then = ([a, b, c, d, e, f]: number[]) => {
    const [A, B, C, D, E, F] = m as [number, number, number, number, number, number];
    m = [A * a! + C * b!, B * a! + D * b!, A * c! + C * d!, B * c! + D * d!, A * e! + C * f! + E, B * e! + D * f! + F];
  };
  for (const [name, ...args] of log) {
    const [p = 0, q = 0] = args as number[];
    if (name === 'save') saved.push(m);
    if (name === 'restore') m = saved.pop()!;
    if (name === 'translate') then([1, 0, 0, 1, p, q]);
    if (name === 'scale') then([p, 0, 0, q, 0, 0]);
    if (name === 'transform') then(args as number[]);
    if (name === 'rotate') then([Math.cos(p), Math.sin(p), -Math.sin(p), Math.cos(p), 0, 0]);
    if (name !== 'drawImage') continue;
    const [, sx, sy, , , x, y] = args as number[], [a, b, c, d, e, f] = m as [number, number, number, number, number, number];
    drawn.push({ from: [(args[0] as { key: string }).key === 'art' ? 1 : 0, sx!, sy!], x: a * x! + c * y! + e, y: b * x! + d * y! + f, turn: Math.atan2(b, a) });
  }
  return drawn;
}

const isOf = (name: string) => ({ from }: { readonly from: readonly number[] }): boolean => from[0] === 1 && from[1] === pieces[name]![0] && from[2] === pieces[name]![1];

describe('what was cut from the painting of the baker', () => {
  it('lies inside its sheet', () => {
    expect(outside(pieces, manifest[FACE_SPRITE])).toEqual([]);
  });

  it('has an acting for every line he says sitting, and none that outlasts its recording', () => {
    expect(Object.keys(LINES).sort()).toEqual([...SAID_SITTING].sort());
    for (const [line, { looks, brows = [], bow = [], no = [], shut = [] }] of Object.entries(LINES)) {
      const { seconds } = tracks[line]!;
      for (const track of [looks, brows, bow, shut]) {
        const when = (track as readonly (readonly [number, unknown])[]).map(([from]) => from);
        expect([...when].sort((a, b) => a - b), line).toEqual(when);
      }
      for (const at of [...looks, ...brows, ...bow, ...shut].map(([from]) => from).concat(no)) expect(at, line).toBeLessThan(seconds);
    }
  });

  it('has the lips of his last line on every cel it is said on', () => {
    const up = sequence('rise')!.frames.at(-1)!, away = sequence('walk')!.frames;
    for (const { cel } of [up, ...away]) {
      const { ctx, log } = recorder();
      drawFaceOver(ctx, ART, cel!, { ...CLENCHED, mouth: 'j' }, 0, 0, 1);
      expect(log.map(([name]) => name), `cel ${cel}`).toEqual(['drawImage']);
      // His lips shut, and a cel he never speaks on, are left as they were painted.
      drawFaceOver(ctx, ART, cel!, CLENCHED, 0, 0, 1);
      drawFaceOver(ctx, ART, 30, { ...CLENCHED, mouth: 'j' }, 0, 0, 1);
      expect(log).toHaveLength(1);
    }
  });

  it('has the eye he should have for the cels that were painted with two alike: looking up from his dough, and getting up', () => {
    const laid = (name: string): unknown[] => sequence(name)!.frames.flatMap(({ pose, cel }) => {
      const { ctx, log } = recorder();
      drawFaceOver(ctx, ART, pose ?? cel!, CLENCHED, 0, 0, 1);
      return log.length ? [cel] : [];
    });
    expect([laid('knead_lucid'), laid('rise')]).toEqual([[72, 73], [5]]);
  });

  it('has his jaw on its way up for every picture of the loop he mumbles in', () => {
    for (const { pose, cel } of sequence(LOOPS.drift!.sequence)!.frames) {
      const { ctx, log } = recorder();
      for (let mumble = 0; mumble <= 1; mumble += .05) drawFaceOver(ctx, ART, pose ?? cel!, { ...CLENCHED, mumble }, 0, 0, 1);
      expect(new Set(log.map(([, , sx, sy]) => `${sx} ${sy}`)).size, pose ?? `cel ${cel}`).toBe(3);
      log.length = 0;
      drawFaceOver(ctx, ART, pose ?? cel!, CLENCHED, 0, 0, 1);
      expect(log).toEqual([]);
    }
  });
});

describe('the baker, himself for a minute', () => {
  it('is his painting until he is there, and again before he is anything else', () => {
    const face = new BakerFace();
    const still = (): void => {
      for (const { from, x, y, turn } of landed(pictureOf(face))) {
        const piece = Object.values(pieces).find(([sx, sy, w, h]) => from[0] === 1 && from[1] === sx && from[2]! >= sy && from[2]! < sy + h && w > 0);
        const [left, top] = piece ? [piece[4], piece[5] + from[2]! - piece[1]] : [from[1]!, from[2]!];
        expect(Math.hypot(x - left, y - top), String(from)).toBeLessThan(.35);
        expect(Math.abs(turn)).toBeLessThan(.002);
      }
    };
    still();
    face.says('vo_baker_first_1', 6.22);
    play(face, 4.3);
    // Two frames of his painting show before the first cel of a change.
    face.cut();
    play(face, 3 / 60, { himself: false });
    still();
  });

  it('says every line of his with lips that part and meet, and has the picture for each moment of it', () => {
    for (const line of SAID_SITTING) {
      const face = new BakerFace(), mouths = new Set<string>();
      play(face, 1);
      face.says(line, tracks[line]!.seconds);
      play(face, tracks[line]!.seconds - .1, {}, () => {
        mouths.add(face.mouth);
        const drawn = landed(pictureOf(face));
        for (const name of ['head', 'face', 'mouth-' + face.mouth, 'moustacheLeft', 'moustacheRight', 'browLeft', 'browRight', 'shoulders']) expect(drawn.some(isOf(name)), `${line}: ${name}`).toBe(true);
        expect(drawn.some(({ from }) => Object.keys(pieces).some(name => name.startsWith('eye-') && isOf(name)({ from }))), line).toBe(true);
      });
      expect(mouths.size, line).toBeGreaterThan(4);
      play(face, .3);
      expect([face.saying, face.mouth], line).toEqual([null, 'a']);
    }
  });

  it('never turns his head further than his neck was cut for', () => {
    for (const line of SAID_SITTING) {
      const face = new BakerFace();
      play(face, 2);
      face.says(line, tracks[line]!.seconds);
      play(face, tracks[line]!.seconds, {}, () => {
        const head = landed(pictureOf(face)).find(isOf('head'))!;
        expect(Math.hypot(head.x - pieces.head![4], head.y - pieces.head![5]), line).toBeLessThan(13);
        expect(Math.abs(head.turn), line).toBeLessThan(.055);
      });
    }
  });

  it('nods on a syllable he leans on, and his head never jumps, not even as his line ends', () => {
    for (const line of SAID_SITTING) {
      const face = new BakerFace(), rows: number[] = [];
      play(face, 1);
      face.says(line, tracks[line]!.seconds);
      play(face, tracks[line]!.seconds + 1, {}, () => rows.push(landed(pictureOf(face)).find(isOf('head'))!.y));
      rows.slice(2).forEach((row, i) => expect(Math.abs(row - 2 * rows[i + 1]! + rows[i]!), `${line}, frame ${i + 2}`).toBeLessThan(.15));
      // « Le *Chef* ? »
      if (line === 'vo_baker_chief') expect(rows[30]! - rows[13]!).toBeGreaterThan(1.5);
    }
  });

  it('shuts his mouth with his voice, wherever he is cut off', () => {
    const open = (face: BakerFace): void => {
      face.says('vo_baker_chief', 5.88);
      let at = 0;
      while (face.mouth !== 'k' && at < 5) face.step(1 / 60, { ...QUIET, heard: at += 1 / 60 });
      expect(face.mouth).toBe('k');
    };
    const cut = new BakerFace();
    open(cut);
    cut.cut();
    expect(cut.mouth).toBe('a');
    const hushed = new BakerFace();
    open(hushed);
    hushed.step(1 / 60, QUIET);
    expect(hushed.mouth).toBe('a');
  });

  it('keeps what he has just said on his face a moment, and then looks at Hugo again; cut off, he keeps nothing of it', () => {
    const face = new BakerFace();
    play(face, 1);
    face.says('vo_baker_lucid_3', 2.01);
    play(face, 2.6, { spokenTo: true });
    expect([face.saying, face.eye.look]).toEqual([null, 'Down']);
    play(face, .8, { spokenTo: true });
    expect(face.eye.look).toBe('At');
    face.says('vo_baker_lucid_3', 2.01);
    play(face, 1.9);
    expect(face.eye.look).toBe('Down');
    face.cut();
    play(face, .1, { spokenTo: true });
    expect(face.eye.look).toBe('At');
  });

  it('brings the ends of his moustache down to speak, and is not seen to smile once he has', () => {
    const face = new BakerFace();
    const curl = (): number => {
      const drawn = landed(pictureOf(face));
      return drawn.find(isOf('moustacheRight'))!.turn - drawn.find(isOf('head'))!.turn;
    };
    play(face, 1);
    expect(curl()).toBeCloseTo(0);
    face.says('vo_baker_lucid_3', 2.01);
    play(face, 2.01);
    let was = curl();
    expect(was).toBeGreaterThan(.1);
    play(face, 9, {}, () => {
      const now = curl();
      expect(was - now).toBeLessThan(.0025);
      was = now;
    });
    expect(was).toBeLessThan(.01);
  });

  it('presses his lips', () => {
    const face = new BakerFace(), mouths = new Set<string>();
    for (const line of SAID_SITTING) {
      face.says(line, tracks[line]!.seconds);
      play(face, tracks[line]!.seconds, {}, () => mouths.add(face.mouth));
    }
    expect(mouths).toContain('b');
  });

  it('looks at what is held out to him, then at Hugo again, and up at his padlock while the key is in it', () => {
    const face = new BakerFace();
    play(face, 1);
    play(face, .6, { held: 'bowl' });
    expect(face.eye.look).toBe('Held');
    play(face, 1.2, { held: 'bowl', spokenTo: true });
    expect(face.eye.look).toBe('At');
    play(face, 2, { held: 'key' });
    expect(face.eye.look).toBe('Up');
  });

  it('blinks at no fixed beat', () => {
    const face = new BakerFace(), shut: number[] = [];
    let was = false;
    play(face, 60, {}, at => {
      const is = face.eye.lid > .9;
      if (is && !was) shut.push(at);
      was = is;
    });
    expect(shut.length).toBeGreaterThan(12);
    const between = shut.slice(1).map((at, i) => at - shut[i]!);
    expect(Math.max(...between) - Math.min(...between)).toBeGreaterThan(1.5);
  });

  it('breathes faster when he has just come back than once he has got his breath', () => {
    const face = new BakerFace(), top: number[] = [];
    play(face, 50, {}, () => top.push(landed(pictureOf(face)).find(isOf('shoulders'))!.y));
    const breaths = (from: number, to: number): number => top.slice(from * 60, to * 60).filter((y, i, all) => i > 0 && i < all.length - 1 && y < all[i - 1]! && y <= all[i + 1]!).length;
    expect(breaths(0, 10)).toBeGreaterThan(breaths(30, 40));
    expect(breaths(30, 50)).toBeGreaterThan(2);
  });

  it('plays the same way twice', () => {
    const [one, two] = [new BakerFace(), new BakerFace()].map(face => {
      play(face, 3.1, { held: 'flour' });
      face.says('vo_baker_tonight', 4.23);
      play(face, 2.2);
      return pictureOf(face);
    });
    expect(one).toEqual(two);
  });
});

describe('the baker, away with himself', () => {
  it('draws his hanging jaw up to mumble, and lets it fall between two words and after the last', () => {
    for (const line of Object.keys(fr.voice).filter(id => id.startsWith('vo_baker_drift'))) {
      const face = new BakerFace(), up: number[] = [];
      face.says(line, tracks[line]!.seconds);
      play(face, tracks[line]!.seconds, { himself: false }, () => up.push(face.mumble));
      expect(Math.min(...up), line).toBeGreaterThan(-.05);
      expect(Math.max(...up), line).toBeGreaterThan(.5);
      expect(Math.max(...up), line).toBeLessThan(1.05);
      play(face, .3, { himself: false });
      expect(face.mumble, line).toBeLessThan(.01);
    }
  });
});

describe('the bowl he is given', () => {
  const water = (left: number) => {
    const { ctx, log, target, depth } = recorder();
    drawWater(ctx, ART, left);
    expect([depth(), target.globalAlpha]).toEqual([0, 1]);
    const sized = log.find(([name]) => name === 'scale')!, drawn = landed(log);
    return { size: sized[1] as number, drawn, top: drawn.find(isOf('bowlWater'))!.y, order: drawn.map(({ from }) => Object.keys(pieces).find(name => isOf(name)({ from }))) };
  };

  it('is the painting of it full when nothing has been drunk', () => {
    const { drawn } = water(1);
    for (const name of ['bowlBare', 'bowlWater', 'bowlRim']) {
      const { x, y } = drawn.find(isOf(name))!;
      expect([x, y], name).toEqual([expect.closeTo(pieces[name]![4]), expect.closeTo(pieces[name]![5])]);
    }
  });

  it('shows less and less water, lower and lower, behind its near rim', () => {
    let last = water(1);
    for (let left = .99; left >= 0; left -= .01) {
      const now = water(left);
      expect(now.order).toEqual(['bowlBare', 'bowlWater', 'bowlRim']);
      expect(now.size, `${left}`).toBeLessThan(last.size);
      expect(now.top, `${left}`).toBeGreaterThan(last.top);
      expect(now.top - last.top, `${left}`).toBeLessThan(1.2);
      last = now;
    }
  });
});

describe('the baker in the shed', () => {
  beforeEach(() => {
    for (const name of ['Image', 'Path2D']) vi.stubGlobal(name, class {});
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
  });
  afterEach(() => vi.unstubAllGlobals());

  type Inside = { readonly beast: Beast; readonly shed: object; propsOf(place: 'post'): (ctx: CanvasRenderingContext2D) => void };

  /** What the scene draws at the post, from which sheet and where in it, with him as `him` says and after what `act` does to him. */
  function atThePost(him: object, act: (beast: Beast) => void = () => {}): string[] {
    const { ctx, log, depth } = recorder({ canvas: { width: 1280, height: 720 } });
    const scene = new ShedScene({ ctx, state: null } as unknown as App) as unknown as Inside;
    Object.assign(scene, { phase: 'play', ...him, shed: { ...scene.shed, beat: 'play', ...('shed' in him ? him.shed as object : {}) } });
    act(scene.beast);
    scene.propsOf('post')(ctx);
    expect(depth()).toBe(0);
    return log.filter(([name]) => name === 'drawImage').map(([, img, sx, sy]) => `${(img as { key?: string }).key} ${sx} ${sy}`);
  }
  const sheets = (drawn: readonly string[]): string[] => [...new Set(drawn.map(one => one.split(' ')[0]!))].filter(key => key.startsWith('shed_baker'));
  const from = (name: string): string => `${FACE_SPRITE} ${pieces[name]![0]} ${pieces[name]![1]}`;

  const HIMSELF = { pose: 'lucid', shown: 'lucid', shed: { presence: .7 } };
  const CHAINED = { pose: 'feral', shown: 'feral', shed: { presence: .1 } };
  const pullAndSnarl = (beast: Beast): void => {
    beast.pulls();
    for (let t = 0; t < .3; t += 1 / 60) beast.step(1 / 60, true);
    beast.snarls();
    for (let t = 0; t < .3; t += 1 / 60) beast.step(1 / 60, true);
  };

  it('has a face of his own, and is the older painting when it is missing or motion is reduced', () => {
    expect(sheets(atThePost(HIMSELF))).toContain(FACE_SPRITE);
    env.hidden.add(FACE_SPRITE);
    expect(sheets(atThePost(HIMSELF))).toEqual(['shed_baker_lucid']);
    env.hidden.clear();
    env.calm = true;
    expect(sheets(atThePost(HIMSELF))).toEqual(['shed_baker_lucid']);
  });

  it('has his own lips from the first word he says as himself, or nearly, whatever he was doing when he came to', () => {
    const { ctx } = recorder({ canvas: { width: 1280, height: 720 } });
    const scene = new ShedScene({ ctx, state: null } as unknown as App) as unknown as Inside & { animate(dt: number): void; frameNow(): BakerFrame | null };
    for (const shown of ['drift', 'drink', 'knead', 'slump'] as const) for (let loopTime = 0; loopTime < 3.2; loopTime += .05) {
      Object.assign(scene, { pose: 'lucid', shown, loopTime, stepTime: 0, steps: pathBetween(shown, 'lucid'), shed: { ...scene.shed, beat: 'flash' } });
      // His line begins a quarter of a second after he has come to.
      let late = -.25;
      for (; scene.frameNow()!.pose !== 'lucid' && late < 9; late += 1 / 60) scene.animate(1 / 60);
      expect(late, `${shown}, ${loopTime} s into it`).toBeLessThan(.32);
    }
  });

  it('pulls on his chain with his jaw open, and knocks his padlock; the plate keeps its own once it has settled, or is off', () => {
    expect(sheets(atThePost(CHAINED))).toEqual(['shed_baker_feral']);
    const pulled = atThePost(CHAINED, pullAndSnarl);
    expect(pulled).toContain(from('lock'));
    expect(pulled.some(one => Object.keys(pieces).some(name => /^snarl-2[67]-/.test(name) && one === from(name)))).toBe(true);
    expect(sheets(atThePost(CHAINED, beast => {
      pullAndSnarl(beast);
      for (let t = 0; t < 3; t += 1 / 60) beast.step(1 / 60, true);
    }))).toEqual(['shed_baker_feral']);
    expect(atThePost({ ...CHAINED, ending: 'freed' }, pullAndSnarl)).not.toContain(from('lock'));
  });

  it('still pulls when only the sheet of his face is missing, and is the older painting when motion is reduced', () => {
    env.hidden.add(FACE_SPRITE);
    expect(sheets(atThePost(CHAINED, pullAndSnarl))).toEqual([BAKER.sprite]);
    env.hidden.clear();
    env.calm = true;
    expect(sheets(atThePost(CHAINED, pullAndSnarl))).toEqual(['shed_baker_feral']);
  });

  it('drinks the bowl dry in sips, and it stays empty until it is filled again', () => {
    const { ctx, log } = recorder({ canvas: { width: 1280, height: 720 } });
    const scene = new ShedScene({ ctx, state: null } as unknown as App) as unknown as Inside & { waterSeen: number; loopTime: number; drain(dt: number): void; drawBody(ctx: CanvasRenderingContext2D): void };
    const left = (water: number, more: object = {}): void => { Object.assign(scene, { shed: { ...scene.shed, holding: 'bowl', water, ...more } }); };
    const bowl = (): string[] => {
      log.length = 0;
      scene.drawBody(ctx);
      return log.filter(([name]) => name === 'drawImage').map(([, img, ...at]) => Object.keys(pieces).find(name => isOf(name)({ from: [1, ...at as number[]] })) ?? (img as { key: string }).key);
    };
    Object.assign(scene, { shown: 'drink', lastDoing: 'drinking', handReach: 1, hand: { tip: { x: 690, y: 240 }, lean: -.55, art: 'shed_hands_bowl' } });
    expect(bowl()).toEqual(['shed_hands_bowl']);

    let falls = 0, was = 1;
    for (let t = 0; t < 4; t += 1 / 60) {
      left(1 - t / 4);
      scene.loopTime = t;
      scene.drain(1 / 60);
      expect(scene.waterSeen).toBeLessThanOrEqual(was);
      if (scene.waterSeen < was - 1e-4 && sipping(t) > 0 && sipping(t - 1 / 60) === 0) falls++;
      was = scene.waterSeen;
    }
    expect(falls).toBe(3);

    Object.assign(scene, { lastDoing: null });
    left(0);
    for (let t = 0; t < 2; t += 1 / 60) scene.drain(1 / 60);
    expect(scene.waterSeen).toBeLessThan(.001);
    expect(bowl()).toEqual(['shed_hands_bowl', 'bowlBare', 'bowlWater', 'bowlRim']);
    env.calm = true;
    expect(bowl()).toEqual(['shed_hands_bowl']);
    env.calm = false;
    env.hidden.add(FACE_SPRITE);
    expect(bowl()).toEqual(['shed_hands_bowl']);
    env.hidden.clear();

    left(1);
    for (let t = 0; t < 2; t += 1 / 60) scene.drain(1 / 60);
    expect(bowl()).toEqual(['shed_hands_bowl']);
    // Dropped full, it is not seen to empty on its way out.
    left(0, { holding: null });
    scene.drain(1);
    expect(bowl()).toEqual(['shed_hands_bowl']);
  });

  it('is bowed at the door until Hugo speaks, and then looks up', () => {
    const atTheDoor = (time: number): object => ({ time, pose: 'feral', shown: 'feral', shed: { beat: 'arrive' } });
    const bowed = BAKER.cels[sequence('lunge')!.frames[2]!.cel!]!;
    expect(atThePost(atTheDoor(0))).toContain(`${BAKER.sprite} ${bowed[0]} ${bowed[1]}`);
    expect(sheets(atThePost(atTheDoor(2.6)))).toEqual(['shed_baker_feral']);
    env.calm = true;
    expect(sheets(atThePost(atTheDoor(0)))).toEqual(['shed_baker_feral']);
  });
});
