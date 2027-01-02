import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import type { Pieces, Sheet } from '../src/render/cutout';
import { crowdAt, cutRoom, KNOCK_EVERY, knockAt, lidJumps, Pane, PANE, readGlass, ROOM, SECOND_KNOCK, shakeRoom, type Glass, type Pixels, type Stance } from '../src/render/kitchen-glass';
import LAYOUT from '../src/render/kitchen-glass.json';
import { outside, recorder, type Log } from './canvas';

const env = vi.hoisted(() => ({ calm: false, heard: [] as number[], sheet: { naturalWidth: 0, naturalHeight: 0 } }));
vi.mock('../src/engine/motion', () => ({ calmMotion: () => env.calm }));
vi.mock('../src/engine/audio', () => ({ audio: { play: (_name: string, level: number) => { env.heard.push(level); } } }));
vi.mock('../src/engine/assets', () => ({ pictureFor: () => env.sheet }));

const PIECES = LAYOUT as unknown as Pieces;
/** The six paintings of the kitchen at night, and whether the gas bottle stands before the door. */
const PLATES = [
  ['epic-kitchen', false], ['epic-kitchen-night-empty', false], ['epic-kitchen-night-stove-door', false],
  ['epic-kitchen-night-rig-bottle', true], ['epic-kitchen-night-rig-rod', true], ['epic-kitchen-night-rig-lance', true],
] as const;
/** Long after they began to move. */
const AWAKE = 9;

async function pixelsOf(name: string, box?: typeof PANE): Promise<Pixels> {
  const whole = sharp(`src/assets/${name}.webp`).ensureAlpha();
  const { data, info } = await (box ? whole.extract({ left: box.x, top: box.y, width: box.w, height: box.h }) : whole).raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

let sheet: Pixels, glass: Glass, painted: Map<string, Pixels>;
beforeAll(async () => {
  sheet = await pixelsOf('kitchen-glass');
  glass = readGlass(sheet)!;
  painted = new Map(await Promise.all(PLATES.map(async ([name]) => [name, await pixelsOf(name, PANE)] as const)));
});
beforeEach(() => { Object.assign(env, { calm: false, heard: [], sheet: { naturalWidth: sheet.width, naturalHeight: sheet.height } }); });

const paneOf = (name: string, seen = glass): Pane => new Pane(seen, painted.get(name)!, PLATES.some(([plate, bottled]) => plate === name && bottled));
/** How light a part of the pane is (pixels of the pane). */
function lightOf({ picture }: Pane, [left, top, wide, tall]: readonly [number, number, number, number]): number {
  let sum = 0;
  for (let y = top; y < top + tall; y++) for (let x = left; x < left + wide; x++) for (let c = 0; c < 3; c++) sum += picture[(y * PANE.w + x) * 4 + c]!;
  return sum / wide / tall / 3;
}
/** The most two panes differ by, where both are seen. */
function apart(a: Pane, b: Pane): number {
  let worst = 0;
  for (let i = 0; i < a.picture.length; i++) if (i % 4 < 3 && a.picture[i - i % 4 + 3]! > 250 && b.picture[i - i % 4 + 3]! > 250) worst = Math.max(worst, Math.abs(a.picture[i]! - b.picture[i]!));
  return worst;
}
const times = (from: number, to: number, step: number): number[] => Array.from({ length: Math.ceil((to - from) / step) }, (_, i) => from + i * step);
const blows = Array.from({ length: 9 }, (_, nth) => nth * KNOCK_EVERY);

describe('the pane of the kitchen door', () => {
  it('has every one of its pieces inside its sheet', () => {
    expect(outside(PIECES, { w: sheet.width, h: sheet.height })).toEqual([]);
  });

  it.each(PLATES)('is the painting itself before anybody moves: %s', name => {
    const pane = paneOf(name), { data } = painted.get(name)!;
    pane.paint(-.5, 0);
    let worst = 0;
    for (let i = 0; i < data.length; i++) if (i % 4 < 3 && pane.picture[i - i % 4 + 3]) worst = Math.max(worst, Math.abs(pane.picture[i]! - data[i]!));
    expect(worst).toBeLessThanOrEqual(1);
  });

  it('shows the same picture at the same second, whatever it has shown before', () => {
    const pane = paneOf('epic-kitchen'), jumped = paneOf('epic-kitchen'), other = paneOf('epic-kitchen');
    for (const t of times(5.2, 7.3, 1 / 20)) pane.paint(t, AWAKE);
    for (const t of [1, 3.3, 3.45, 20]) jumped.paint(t, AWAKE, -5, -3);
    for (const each of [pane, jumped, other]) each.paint(7.3, AWAKE);
    expect(pane.picture.every((level, i) => level === other.picture[i])).toBe(true);
    expect(jumped.picture.every((level, i) => level === other.picture[i])).toBe(true);
  });

  it('lets them go from the painting to where they are without a jump', () => {
    const pane = paneOf('epic-kitchen'), seen = times(0, .6, 1 / 30).map(awake => {
      pane.paint(1 + awake, awake);
      return lightOf(pane, [60, 60, 60, 120]);
    });
    for (let i = 1; i < seen.length; i++) expect(Math.abs(seen[i]! - seen[i - 1]!)).toBeLessThan(4);
  });

  it('keeps the night and the strokes of its own painting for good, and of those painted in it nothing', () => {
    for (const [name] of PLATES) {
      const pane = paneOf(name), { data } = painted.get(name)!;
      pane.paint(1.5, AWAKE);
      let off = 0;
      // Above their heads.
      for (let y = 28; y < 56; y++) for (let x = 12; x < 80; x++) off += Math.abs(pane.picture[(y * PANE.w + x) * 4 + 1]! - data[(y * PANE.w + x) * 4 + 1]!) / 28 / 68;
      expect(off, name).toBeLessThan(4.5);
    }
    const plain = painted.get('epic-kitchen')!, pane = paneOf('epic-kitchen');
    // Somebody painted another way, from the shoulders down.
    const stained = new Pane(glass, { ...plain, data: Uint8Array.from(plain.data, (level, i) => Math.min(255, level + 30 * Math.min(1, Math.max(0, i / 4 / PANE.w - 90) / 40))) }, false);
    for (const each of [stained, pane]) each.paint(1.5, AWAKE);
    expect(apart(stained, pane)).toBeLessThan(6);
  });

  it('gives behind the gas bottle, which stays where it is in the room', () => {
    const pane = paneOf('epic-kitchen-night-rig-lance');
    /** What shows of the pane at each place of the room, about the bottle. */
    const shows = (shift: number, lift: number): number[] => {
      pane.paint(0, AWAKE, shift, lift);
      return times(90, 200, 1).flatMap(y => times(1000, 1124, 1).map(x => pane.picture[((y - PANE.y - lift) * PANE.w + x - PANE.x - shift) * 4 + 3]!));
    };
    const rest = shows(0, 0);
    expect([rest.includes(0), rest.includes(255)]).toEqual([true, true]);
    for (const [shift, lift] of [[-5, -3], [-3, -2], [0, 0]] as const) expect(shows(shift, lift)).toEqual(rest);
  });

  it('shows them round the gas bottle as it does without it, however far the door gives', () => {
    const plain = painted.get('epic-kitchen')!;
    for (const [shift, lift] of [[0, 0], [-1, -1], [-3, -2], [-5, -3]] as const) {
      const [behindIt, clear] = [new Pane(glass, plain, true), new Pane(glass, plain, false)];
      for (const each of [behindIt, clear]) each.paint(0, AWAKE, shift, lift);
      expect(apart(behindIt, clear), `${shift}, ${lift}`).toBeLessThan(30);
    }
  });

  it('is not read from pixels that a browser has scrambled', () => {
    expect(readGlass({ ...sheet, data: Uint8Array.from(sheet.data, (_, i) => i * 7919 % 256) })).toBeUndefined();
  });
});

describe('those behind the door', () => {
  it('are somewhere at every second of a long night', () => {
    for (const t of times(-.6, 240, .31)) {
      for (const [who, at] of Object.entries(crowdAt(t))) for (const [what, value] of Object.entries(at)) expect(Number.isFinite(value), `${what} of ${who} at ${t}`).toBe(true);
    }
  });

  it('have the big one on the glass at both kicks of each blow, and a good step back before the next', () => {
    for (const blow of blows) {
      expect(crowdAt(blow).big.head).toBeLessThan(.02);
      expect(crowdAt(blow + SECOND_KNOCK).big.head).toBeLessThan(.02);
      expect(Math.max(...times(blow + 2, blow + KNOCK_EVERY, .05).map(t => crowdAt(t).big.head))).toBeGreaterThan(1.4);
    }
  });

  it('are dark against the glass and pale away from it', () => {
    const pane = paneOf('epic-kitchen'), chest = [82, 130, 30, 50] as const;
    pane.paint(KNOCK_EVERY, AWAKE);
    const hitting = lightOf(pane, chest);
    pane.paint(KNOCK_EVERY - .4, AWAKE);
    expect(lightOf(pane, chest)).toBeGreaterThan(hitting + 12);
  });

  it('are broken up by the relief, the more so the farther they stand from it', () => {
    const smooth = { ...glass, slopes: glass.slopes.map(() => 0) };
    const broken = (t: number): number => {
      const [pane, other] = [paneOf('epic-kitchen'), paneOf('epic-kitchen', smooth)];
      for (const each of [pane, other]) each.paint(t, AWAKE);
      // About the head of the big one.
      let sum = 0;
      for (let y = 60; y < 115; y++) for (let x = 64; x < 124; x++) sum += Math.abs(pane.picture[(y * PANE.w + x) * 4 + 1]! - other.picture[(y * PANE.w + x) * 4 + 1]!) / 55 / 60;
      return sum;
    };
    const hitting = broken(KNOCK_EVERY), away = broken(KNOCK_EVERY - .4);
    expect(hitting).toBeGreaterThan(.2);
    expect(away).toBeGreaterThan(hitting);
  });

  it('never stop between two blows, and never jump', () => {
    const far = (a: Stance, b: Stance): number => Math.hypot(a.x - b.x, a.y - b.y) + Math.abs(a.bend - b.bend) + Math.abs(a.head - b.head) * 5;
    for (const [who, rests] of [['big', .5], ['left', .5], ['right', .5], ['highHand', 2]] as const) {
      for (const t of times(0, 40, .5)) expect(far(crowdAt(t)[who], crowdAt(t + rests)[who]), `${who} at ${t}`).toBeGreaterThan(.1);
    }
    for (const t of times(-.6, 40, 1 / 60)) {
      const now = crowdAt(t), next = crowdAt(t + 1 / 60);
      for (const who of ['big', 'left', 'right', 'highHand', 'lowHand', 'small'] as const) {
        if (now[who].there && next[who].there) expect(Math.hypot(now[who].x - next[who].x, now[who].y - next[who].y), `${who} at ${t}`).toBeLessThan(5);
        expect(Math.abs(now[who].there - next[who].there), `${who} at ${t}`).toBeLessThan(.3);
      }
    }
  });

  it('have a hand that comes back flat with the second kick, and slides down', () => {
    for (const blow of blows) {
      const lands = crowdAt(blow + SECOND_KNOCK + .01).lowHand, slid = crowdAt(blow + 2.3).lowHand;
      expect(Math.max(lands.head, slid.head)).toBeLessThan(.05);
      expect(slid.y - lands.y).toBeGreaterThan(12);
      expect(crowdAt(blow + 3.2).lowHand.head).toBeGreaterThan(.7);
    }
  });

  it('leave the glass damp where that hand has slid: more of the night comes through', () => {
    const { lowHand } = glass.figures, dry = { ...glass, figures: { ...glass.figures, lowHand: { ...lowHand, wet: lowHand.wet.map(() => 0) } } };
    const gone = KNOCK_EVERY + 3.1, wetPane = paneOf('epic-kitchen'), dryPane = paneOf('epic-kitchen', dry);
    wetPane.paint(gone, AWAKE);
    dryPane.paint(gone, AWAKE);
    const slid = [lowHand.left + 8, lowHand.top - 4, 30, 30] as const, away = [110, 20, 50, 60] as const;
    expect(lightOf(wetPane, slid)).toBeGreaterThan(lightOf(dryPane, slid) + 2);
    expect(lightOf(wetPane, away)).toBe(lightOf(dryPane, away));
  });

  it('have a small one among them, who is not always there', () => {
    const there = times(0, 30, .1).map(t => crowdAt(t).small.there);
    expect(Math.max(...there)).toBe(1);
    expect(there.filter(seen => seen === 0).length).toBeGreaterThan(there.length / 4);
  });

  it('let the small one up to the glass only while the big one is back from it, and he never hits it', () => {
    const close = times(0, 60, .05).filter(t => crowdAt(t).small.there && crowdAt(t).small.head < .6);
    expect(close.length).toBeGreaterThan(60 / KNOCK_EVERY / 3 * 10);
    for (const t of close) expect(crowdAt(t).big.head, `at ${t}`).toBeGreaterThan(1.2);
    for (const { small } of blows.slice(1).map(crowdAt)) expect(small.there * (small.head < 1.3 ? 1 : 0)).toBe(0);
  });

  it('show a face in it close to the glass, and none from farther', () => {
    const { face } = glass, blank = { ...glass, face: { ...face, within: face.within.map(() => -127) } };
    const faces = (t: number): boolean => {
      const [pane, other] = [paneOf('epic-kitchen'), paneOf('epic-kitchen', blank)];
      for (const each of [pane, other]) each.paint(t, AWAKE);
      return pane.picture.some((level, i) => level !== other.picture[i]);
    };
    const nearest = times(0, 3 * KNOCK_EVERY, .05).reduce((best, t) => (crowdAt(t).small.head < crowdAt(best).small.head ? t : best));
    expect([faces(nearest), faces(2)]).toEqual([true, false]);
  });
});

describe('what a blow shakes in the room', () => {
  const art = { img: 'sheet' } as unknown as Sheet, cuts = { img: 'cut' } as unknown as Sheet;
  const at = (since: number, atTheWall = true): { shakes: boolean; log: Log } => {
    const { ctx, log, depth } = recorder(), shakes = shakeRoom(ctx, art, cuts, since, atTheWall);
    expect(depth(), `${since} leaves the canvas as it found it`).toBe(0);
    return { shakes, log };
  };
  const turnsOf = (log: Log): number[] => log.filter(([name]) => name === 'rotate').map(([, turn]) => Math.abs(turn as number));

  it('moves with the blow and hangs still again before the next', () => {
    for (const since of times(0, KNOCK_EVERY, 1 / 60)) {
      const { shakes, log } = at(since);
      expect(shakes).toBe(log.length > 0);
    }
    expect(Math.min(...turnsOf(at(.3).log))).toBeGreaterThan(0);
    expect(Math.max(...turnsOf(at(2.1).log))).toBe(0);
    expect(at(0).shakes || at(2.5).shakes).toBe(false);
  });

  it('lifts the lid of the stove off its slit at each kick, where the stove is at its wall', () => {
    const lid = PIECES.lid!, lids = (log: Log): number[] => log.filter(([name, , x, y]) => name === 'drawImage' && x === lid[0] && y === lid[1]).map(([, , , , , , , top]) => top as number);
    expect(lids(at(.1).log)).toEqual([lid[5] - lidJumps(.1)]);
    expect(lidJumps(.1)).toBeGreaterThan(2);
    expect(lidJumps(SECOND_KNOCK + .1)).toBeGreaterThan(1.5);
    expect(lidJumps(1.2)).toBe(0);
    expect(lids(at(.1, false).log)).toEqual([]);
  });

  it('takes light from the lamp that is all back before the edge of the canvas', () => {
    const { log } = at(.05), [, x, y, , , , reach] = log.find(([name]) => name === 'createRadialGradient') as [string, ...number[]];
    expect([x! + reach! <= ROOM.w, y! + reach! <= ROOM.h]).toEqual([true, true]);
    expect(log.filter(([name]) => name === 'stop').at(-1)).toEqual(['stop', 1, expect.stringMatching(/, 0\.000\)$/)]);
  });

  it('is cut out of the painting that is shown', () => {
    const { ctx, log, depth } = recorder();
    cutRoom(ctx, 'sheet' as unknown as CanvasImageSource, 'plate' as unknown as CanvasImageSource);
    expect(depth()).toBe(0);
    expect(log.filter(([name]) => name === 'drawImage').map(([, from]) => from)).toEqual(['board', 'colander', 'pan', 'lid'].flatMap(() => ['sheet', 'plate']));
  });
});

describe('the door of the kitchen page', () => {
  const plate = { naturalWidth: 1280, naturalHeight: 540, after: () => {} } as unknown as HTMLImageElement;
  let laid: { log: Log; target: Record<string, unknown> }[] = [];
  /** A page that gives back the sheet, or the pane of the painting, when it is asked for its pixels. */
  function page(read: (width: number) => ArrayLike<number> = width => (width === sheet.width ? sheet : painted.get('epic-kitchen')!).data): void {
    laid = [];
    vi.stubGlobal('ImageData', class { constructor(readonly data: Uint8ClampedArray) {} });
    vi.stubGlobal('document', { createElement: () => {
      const canvas = { style: {}, hidden: false, width: 0, height: 0, className: '', setAttribute: () => {}, getContext: () => held.ctx };
      const held = recorder({ canvas, getImageData: (_x: number, _y: number, width: number, height: number) => ({ data: read(width), width, height }) });
      laid.push(held);
      return canvas;
    } });
  }
  async function opened() {
    vi.resetModules();
    const { watchKitchenDoor } = await import('../src/scenes/kitchen-bolts'), { update } = watchKitchenDoor(plate, 'wall'), [door, room] = laid as [typeof laid[0], typeof laid[0]];
    return { update, door, room };
  }
  async function watch(seconds: number): Promise<{ door: Log; room: Log; hidden: boolean }> {
    const { update, door, room } = await opened();
    for (let i = 0; i < seconds * 60; i++) update(1 / 60);
    return { door: door.log, room: room.log, hidden: (room.target.canvas as { hidden: boolean }).hidden };
  }
  const drawn = (log: Log): unknown[] => log.filter(([name]) => name === 'drawImage').map(([, from]) => from);
  /** The pane as it was painted, stretched by the blow: the door of a page that cannot show them move. */
  const surges = (log: Log): number => log.filter(([name, from, x, y]) => name === 'drawImage' && from === plate && x === 966 && y === 7).length;
  afterEach(() => { vi.unstubAllGlobals(); });

  it('shows them before the first blow, and shakes the room when that is heard', async () => {
    page();
    const before = await watch(.3);
    expect(drawn(before.door).some(from => from !== plate)).toBe(true);
    expect([env.heard, before.hidden]).toEqual([[], true]);
    page();
    const after = await watch(.7);
    expect([env.heard.length, after.hidden]).toEqual([1, false]);
    expect(surges(after.door)).toBe(0);
  });

  it('gives on the very picture where the blow is heard', async () => {
    page();
    const { update, door } = await opened();
    for (let i = 0; i < 4 * KNOCK_EVERY * 60; i++) {
      const heard = env.heard.length, before = door.log.length;
      update(1 / 60);
      if (env.heard.length > heard) expect(drawn(door.log.slice(before)), `sound ${env.heard.length}`).toContain(plate);
    }
    expect(env.heard.length).toBe(8);
  });

  it('is heard twice a blow, and no more often for being watched', async () => {
    page();
    await watch(.55 + 2 * KNOCK_EVERY + 1);
    expect(env.heard).toEqual([.29, .19, .29, .19, .29, .19]);
  });

  it('draws nothing over the painting for somebody who asked for less motion, and is heard all the same', async () => {
    env.calm = true;
    page();
    const { door, room, hidden } = await watch(2);
    expect([drawn(door), drawn(room), hidden]).toEqual([[], [], true]);
    expect(env.heard).toEqual([.29, .19]);
  });

  it.each([
    ['its sheet never comes', () => { env.sheet = { naturalWidth: 0, naturalHeight: 0 }; page(); }],
    ['the browser scrambles what it reads', () => page(width => new Uint8Array(width * 1000 * 4).fill(200))],
  ])('still gives under the blow as it was painted when %s', async (_why, prepare) => {
    prepare();
    const { door, hidden } = await watch(2);
    expect(surges(door)).toBeGreaterThan(3);
    expect(drawn(door).every(from => from === plate)).toBe(true);
    expect(hidden).toBe(true);
  });
});

describe('a blow', () => {
  it('pushes the door twice, less the second time, and lets go of it each time', () => {
    const gives = [0, .3, SECOND_KNOCK, .8, KNOCK_EVERY - .01].map(knockAt);
    expect(gives[0]).toBeGreaterThan(gives[2]!);
    expect(gives[2]).toBeGreaterThan(.5);
    expect([gives[1], gives[3], gives[4]]).toEqual([0, 0, 0]);
    for (const since of times(0, KNOCK_EVERY, .01)) expect(knockAt(since)).toBeLessThanOrEqual(1);
  });
});
