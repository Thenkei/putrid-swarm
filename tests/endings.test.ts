import { beforeAll, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { ALL_ENDINGS, CHAPTERS, ENDINGS, REACHABLE_ENDINGS, RETIRED, endingId, mergeSeen, parseOrchardLegacy, parseSeen, tallyOf, withSeen, type EndingId } from '../src/core/endings';
import { newGame } from '../src/core/game';
import { isFate, type Ending } from '../src/core/orchard';
import { STAGE_H, STAGE_W, type App } from '../src/engine/app';
import { EndScene } from '../src/scenes/end';
import { recorder } from './canvas';

// The buttons of the end page lead to every other scene; its picture needs none of them.
vi.mock('../src/scenes/flow', () => ({}));
vi.mock('../src/scenes/finale', () => ({}));
vi.mock('../src/scenes/credits', () => ({}));
vi.mock('../src/scenes/rewind', () => ({}));

describe('the endings: one list for the whole game', () => {
  it('lists every chapter’s endings once, under the chapter’s name', () => {
    expect(new Set(ALL_ENDINGS).size).toBe(ALL_ENDINGS.length);
    expect(ALL_ENDINGS.length).toBe(CHAPTERS.reduce((sum, chapter) => sum + ENDINGS[chapter].length, 0));
    for (const id of ALL_ENDINGS) expect(CHAPTERS.some((chapter) => id.startsWith(`${chapter}.`))).toBe(true);
    expect(endingId('finale', 'dawn')).toBe('finale.dawn');
  });

  it('holds all five of the orchard’s, the three that end the run among them, and the last scene’s, the retired one included', () => {
    const orchard: readonly Ending[] = ENDINGS.orchard;
    expect(orchard).toHaveLength(5);
    expect(orchard.filter(isFate)).toEqual(['throat', 'turned', 'bled']);
    expect(ENDINGS.finale).toEqual(['desk', 'rampage', 'dawn', 'chord']);
  });
});

describe('the endings: reading what a browser kept', () => {
  it('keeps what it knows, once each, in the order of the list, and drops the rest', () => {
    expect(parseSeen(['finale.dawn', 'orchard.spared', 'finale.dawn', 'nope', 3, null, 'orchard.'])).toEqual(['orchard.spared', 'finale.dawn']);
    for (const garbage of [null, undefined, 'finale.dawn', 42, { 0: 'finale.dawn' }]) expect(parseSeen(garbage)).toEqual([]);
  });

  it('carries over what the orchard counted on its own, by bare name', () => {
    expect(parseOrchardLegacy(['maimed', 'spared', 'rabbit', 7])).toEqual(['orchard.spared', 'orchard.maimed']);
    expect(parseOrchardLegacy('spared')).toEqual([]);
    expect(mergeSeen(parseOrchardLegacy(['throat']), ['finale.desk', 'orchard.throat'])).toEqual(['orchard.throat', 'finale.desk']);
  });

  it('says when an ending is seen for the first time, and only then', () => {
    const once = withSeen([], 'finale.rampage');
    expect(once).toEqual({ seen: ['finale.rampage'], first: true });
    expect(withSeen(once.seen, 'finale.rampage')).toEqual({ seen: ['finale.rampage'], first: false });
    expect(withSeen(once.seen, 'orchard.bled').seen).toEqual(['orchard.bled', 'finale.rampage']);
  });

  it('counts per chapter and for the whole game', () => {
    const seen: EndingId[] = ['orchard.spared', 'orchard.maimed', 'finale.chord'];
    expect(tallyOf(seen)).toEqual({ seen: 3, total: REACHABLE_ENDINGS.length });
    expect(tallyOf(seen, 'orchard')).toEqual({ seen: 2, total: 5 });
    expect(tallyOf(seen, 'finale')).toEqual({ seen: 1, total: 3 });
    expect(tallyOf([])).toEqual({ seen: 0, total: REACHABLE_ENDINGS.length });
  });

  it('still reads the concert after a lost house from a browser that saw it, and counts it nowhere', () => {
    expect(RETIRED).toEqual(['finale.rampage']);
    expect(ALL_ENDINGS).toContain('finale.rampage');
    expect(REACHABLE_ENDINGS).not.toContain('finale.rampage');
    expect(REACHABLE_ENDINGS).toHaveLength(ALL_ENDINGS.length - 1);
    expect(parseSeen(['finale.rampage', 'finale.desk'])).toEqual(['finale.desk', 'finale.rampage']);
    // Seen or not, it is neither one more ending found nor one still missing.
    expect(tallyOf(['finale.rampage'])).toEqual({ seen: 0, total: REACHABLE_ENDINGS.length });
    expect(tallyOf(['finale.rampage', 'finale.desk'], 'finale')).toEqual({ seen: 1, total: 3 });
    expect(tallyOf(['finale.desk', 'finale.dawn', 'finale.chord'], 'finale')).toEqual({ seen: 3, total: 3 });
  });
});

describe('the last picture of a night lost under the moon', () => {
  const painting = { w: 0, h: 0 };
  beforeAll(async () => {
    const { width = 0, height = 0 } = await sharp('src/assets/moon-outside-barn.webp').metadata();
    Object.assign(painting, { w: width, h: height });
    vi.stubGlobal('Image', class { src = ''; complete = true; naturalWidth = width; naturalHeight = height; });
  });

  it.each(['outside', 'werewolves'] as const)('is the house in its own proportions, as large as the stage: %s', fate => {
    const state = { ...newGame(54), phase: 'lost' as const, fate };
    const scene = new EndScene({ state, history: () => [] } as unknown as App);
    const { ctx, log, depth } = recorder();
    scene.render(ctx);
    expect(depth()).toBe(0);
    const drawn = log.filter(([name]) => name === 'drawImage');
    expect(drawn).toHaveLength(1);
    const [x, y, w, h, ...on] = drawn[0]!.slice(2) as [number, number, number, number, ...number[]];
    expect(on).toEqual([0, 0, STAGE_W, STAGE_H]);
    expect(w / h).toBeCloseTo(STAGE_W / STAGE_H, 5);
    expect([x >= 0, y >= 0, x + w <= painting.w, y + h <= painting.h]).toEqual([true, true, true, true]);
  });
});
