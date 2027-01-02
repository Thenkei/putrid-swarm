import { beforeEach, describe, expect, it, vi } from 'vitest';
import manifest from '../public/assets/manifest.json';
import recordings from '../public/assets/audio/manifest.json';
import type { Pieces } from '../src/render/cutout';
import { mobGaitSheets } from '../src/render/mob-cycles';
import { cubCrossing, DEN, FRAME, onScreen, stragglers, WIDE, type HollowRoute } from '../src/render/moon-hollow';
import { attending, bearing, cubListens, howlCel, MOON_HOWL } from '../src/render/pack-howl';
import LAYOUT from '../src/render/pack-howl.json';
import { drawRescue, PACK_GONE_AT, RESCUE, rescueMoment, rescueShot, type RescueStart } from '../src/render/pack-rescue';
import { outside, recorder, type Log } from './canvas';

const env = vi.hoisted(() => ({ hidden: new Set<string>(), calm: false }));
const sheets = { ...manifest, ...mobGaitSheets };
vi.mock('../src/engine/motion', () => ({ calmMotion: () => env.calm }));
vi.mock('../src/engine/assets', () => ({
  sprite: (key: keyof typeof sheets) => (env.hidden.has(key) ? undefined : { ...sheets[key], img: { key } }),
}));
// The stragglers are put in the moonlight on a canvas of the page, which a test has not.
vi.mock('../src/render/moonlight', () => ({ moonlit: ({ sheet }: { sheet: string }) => ({ img: { key: sheet }, left: 0, top: 0 }) }));

beforeEach(() => {
  env.hidden.clear();
  env.calm = false;
});

const SHEET = 'epic_wolf_howl', ROUTES = ['track', 'noise'] as const, CAST = ['father', 'mother', 'cub'] as const;
const START: Readonly<Record<HollowRoute, RescueStart>> = {
  track: { bodies: stragglers('track', 7.2, 0), cub: cubCrossing(1) },
  noise: { bodies: stragglers('noise', 7.2, .99), cub: { ...DEN, scale: .72 } },
};
const moments = (from: number, to: number, step = 1 / 60): number[] => Array.from({ length: Math.ceil((to - from) / step) }, (_, i) => from + i * step);

function pictureAt(route: HollowRoute, moment: number, clock = 20 + moment): Log {
  const { ctx, log, depth } = recorder();
  drawRescue(ctx, { naturalWidth: 1640 } as HTMLImageElement, START[route], moment, clock);
  expect(depth(), `${moment} leaves the canvas as it found it`).toBe(0);
  return log;
}
/** The widest step between two numbers that follow each other. */
const widest = (path: readonly number[]): number => Math.max(...path.map((v, i) => (i ? Math.abs(v - path[i - 1]!) : 0)));
const artIn = (log: Log): string[] => log.flatMap(([name, img]) => (name === 'drawImage' ? [(img as { key: string }).key] : []));

describe('the cels of the howl', () => {
  it('lie inside their sheet', () => {
    expect(outside(LAYOUT as unknown as Pieces, manifest[SHEET])).toEqual([]);
  });

  it('are shown from his coming to his post, and leave the three as they were painted before the close-up', () => {
    for (const who of CAST) {
      const shown = moments(0, PACK_GONE_AT).filter(t => howlCel(who, t));
      expect(shown[0]).toBeGreaterThan(RESCUE.gather + .85);
      expect(shown.at(-1)).toBeLessThan(RESCUE.close);
    }
    for (const { tall, lean, open = 0 } of [bearing(RESCUE.close), attending(RESCUE.close)]) {
      expect(tall).toBeCloseTo(1);
      expect(lean).toBeCloseTo(0);
      expect(open).toBeCloseTo(0);
    }
  });

  it('each stay a twentieth of a second, which is long enough to be seen, and give a figure back to its painting only once', () => {
    for (const who of CAST) {
      const cels = moments(0, RESCUE.close, 1 / 240).map(t => howlCel(who, t));
      const changes = cels.flatMap((cel, i) => (i && cel !== cels[i - 1] ? [i / 240] : []));
      expect(Math.min(...changes.slice(1).map((at, i) => at - changes[i]!)), who).toBeGreaterThan(.045);
      expect(cels.filter((cel, i) => !cel && cels[i - 1])).toHaveLength(1);
    }
  });

  it('settle one after the other: the cub turns back to its mother, he shuts his mouth, and she comes down to it last', () => {
    const late = moments(MOON_HOWL.held, MOON_HOWL.over);
    const hops = late.find(t => cubListens(t, true)?.lift)!;
    const lowers = late.find(t => howlCel('mother', t) !== howlCel('mother', MOON_HOWL.held))!;
    expect(hops).toBeLessThan(MOON_HOWL.shuts);
    expect(lowers).toBeGreaterThan(MOON_HOWL.shuts + .2);
  });
});

describe('the father', () => {
  const jaws = (from: number, to: number) => new Set(moments(from, to).map(t => howlCel('father', MOON_HOWL.voice + t)));

  it('opens his mouth with the recording, widest where it is loudest, and has shut it when it dies away', () => {
    // Heard in wolf_howl.mp3: it swells for .3 s, is at its loudest from 1.9 to 2.6, and is gone at 3.3.
    expect(recordings.wolf_howl.seconds).toBeGreaterThan(3.3);
    for (const cel of jaws(.5, 2.6)) expect(cel).toMatch(/^howl/);
    expect([...jaws(1.9, 2.5)].sort()).toEqual(['howl3', 'howl4']);
    for (const cel of [...jaws(.5, 1.6), ...jaws(2.65, 2.9)]) expect(cel).not.toMatch(/howl[34]/);
    for (const cel of [...jaws(0, .15), ...jaws(3.05, 3.9)]) expect(cel ?? 'rest').not.toMatch(/^howl|^rise[45]$/);
  });

  it('draws breath over his feet before he is thrown back, and goes from one to the other without a jump', () => {
    const leans = moments(RESCUE.gather + .9, MOON_HOWL.over).map(t => bearing(t).lean);
    const over = leans.indexOf(Math.max(...leans)), back = leans.indexOf(Math.min(...leans));
    expect(leans[over]).toBeGreaterThan(0);
    expect(leans[back]).toBeLessThan(0);
    expect(back).toBeGreaterThan(over);
    expect(widest(leans)).toBeLessThan(.006);
  });

  it('opens his hands at his sides once his head is back, wider with his voice, and lets them fall before he gives his painting back', () => {
    const open = (from: number, to: number) => moments(from, to).map(t => bearing(t).open);
    expect(Math.max(...open(0, MOON_HOWL.opens))).toBeLessThan(.02);
    expect(Math.min(...open(4.4, 6.3))).toBeGreaterThan(.08);
    expect(Math.max(...open(5.6, 6.2))).toBeGreaterThan(1.3 * Math.max(...open(4.5, 5)));
    expect(widest(open(0, MOON_HOWL.over))).toBeLessThan(.02);
    const last = moments(0, MOON_HOWL.over).filter(t => howlCel('father', t)).at(-1)!;
    expect(bearing(last).open).toBeCloseTo(0, 3);
  });
});

describe('the mother', () => {
  it('sways with his voice while she listens, after him and without a jump', () => {
    const during = moments(MOON_HOWL.opens, MOON_HOWL.over), lean = (of: typeof attending) => during.map(t => of(t).lean);
    const his = lean(bearing), hers = lean(attending);
    expect(Math.min(...hers)).toBeLessThan(-.02);
    expect(hers.indexOf(Math.min(...hers))).toBeGreaterThan(his.indexOf(Math.min(...his)));
    expect(widest(hers)).toBeLessThan(.003);
  });
});

describe('the cub', () => {
  it('hops round to him when it has its back to him, and back to its mother before the close-up, off the ground while it turns', () => {
    const seen = moments(0, MOON_HOWL.over).flatMap(t => cubListens(t, true) ?? []);
    const turns = seen.flatMap((now, i) => (i && now.face !== seen[i - 1]!.face ? [now] : []));
    expect(turns.map(({ face }) => face)).toEqual([-1, 1]);
    for (const { lift } of turns) expect(lift).toBeGreaterThan(3);
    expect([seen[0]!, seen.at(-1)!].map(({ face, lift }) => [face, Math.round(lift)])).toEqual([[1, 0], [1, 0]]);
    expect(moments(0, MOON_HOWL.over).filter(t => cubListens(t, false)?.lift)).toEqual([]);
  });

  it('throws its own head back after him, and not for as long', () => {
    const tries = moments(0, MOON_HOWL.over).filter(t => howlCel('cub', t)?.startsWith('try'));
    expect(tries[0]).toBeGreaterThan(MOON_HOWL.opens + 1);
    expect(tries.at(-1)).toBeLessThan(MOON_HOWL.shuts);
  });
});

describe('the picture of the howl', () => {
  it('has the whole moon over the three of them, and their feet in it, once the camera is up', () => {
    // The moon of moon-hollow.webp: its disc is 17 across from its centre, in the units of the clearing.
    const moon = { x: 523.5, y: 27 }, disc = 17, { w, h } = FRAME;
    for (const route of ROUTES) for (const t of moments(MOON_HOWL.arrives, MOON_HOWL.over)) {
      const shot = rescueShot(START[route], t, WIDE), at = onScreen(shot, moon);
      expect(at.y - disc * shot.zoom).toBeGreaterThan(0);
      for (const feet of [{ x: 428, y: 332 }, { x: 606, y: 322 }]) {
        const on = onScreen(shot, feet);
        expect(on.y).toBeLessThan(h);
        expect(Math.abs(on.x - w / 2)).toBeLessThan(w / 2);
      }
    }
  });

  it('is the same for the same second, and never draws from a number that is none', () => {
    for (const route of ROUTES) {
      for (const t of moments(0, RESCUE.gone + 1, .1)) pictureAt(route, t);
      for (const t of [3.5, 4.05, 5.5, 6.5]) expect(JSON.stringify(pictureAt(route, t))).toBe(JSON.stringify(pictureAt(route, t)));
    }
  });

  it('is held when movement is reduced: the family, then his head thrown back', () => {
    env.calm = true;
    for (const route of ROUTES) {
      const held = [...new Set(moments(0, RESCUE.close, .05).map(t => rescueMoment(t, true)))];
      expect(held.slice(-2)).toEqual([MOON_HOWL.gathered, MOON_HOWL.held]);
      expect(held.map(t => artIn(pictureAt(route, t, 0)).includes(SHEET))).toEqual(held.map(t => t === MOON_HOWL.held));
    }
  });

  it('is the family at rest when its sheet has not come', () => {
    env.hidden.add(SHEET);
    for (const route of ROUTES) for (const t of moments(MOON_HOWL.opens, RESCUE.close, .1)) {
      const art = artIn(pictureAt(route, t));
      expect(art).not.toContain(SHEET);
      expect(art.filter(key => key === 'epic_pack_art')).toHaveLength(2);
      expect(art.filter(key => key === 'epic_cub_moves')).toHaveLength(1);
    }
  });
});
