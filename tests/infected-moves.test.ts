import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import manifest from '../public/assets/manifest.json';
import { ENEMIES } from '../src/core/data/enemies';
import type { Enemy } from '../src/core/night';
import type { EnemyTypeId } from '../src/core/types';
import { drawEnemy } from '../src/render/infected';
import { CHIEF_POSTURE_SECONDS, CRAWL_COLUMNS, CRAWL_CYCLE, CRAWL_DOWN, CRAWL_SLOTS } from '../src/render/infected-moves';
import { mobGaitSheets } from '../src/render/mob-cycles';
import mobGaits from '../src/render/mob-gaits.json';
import type { MoonLot } from '../src/render/moon-yard';
import type { View } from '../src/render/projection';

// The painted moves of tools/infected-moves.py, read the way the game reads them: which atlas and which cel each
// moment of a move is drawn from, and where.
const assets = vi.hoisted(() => new Map<string, { w: number; h: number; img: { key: string; width: number; height: number } }>());
const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock('../src/engine/assets', () => ({ sprite: (key: string) => assets.get(key) }));
vi.mock('../src/render/shadows', () => ({ contactShadow: () => {} }));
vi.mock('../src/render/lighting', () => ({ calmMotion: () => motion.reduced }));
beforeAll(() => {
  for (const [key, entry] of Object.entries({ ...manifest, ...mobGaitSheets })) {
    assets.set(key, { ...entry, img: { key, width: entry.w, height: entry.h } });
  }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
});
afterAll(() => vi.unstubAllGlobals());

const view: View = { rot: 0, zoom: 1.2, cx: 9, cy: 11, x: 0, y: 0, w: 760, h: 300 };
let nextId = 100;
function actor(type: EnemyTypeId, over: Partial<Enemy> = {}): Enemy {
  const def = ENEMIES[type];
  return { id: nextId++, type, def, x: 9, y: 11, fx: -1, fy: 0, hp: def.hp, target: 'grange',
    action: 'walk', crawlLog: null, crawlDepth: 0, travel: 0, moveSpeed: def.speed, actionSeconds: 0,
    blowRecovery: 0, gripTarget: null, nettedFor: 0, stunnedFor: 0, hasteFor: 0, lureFor: 0, lureDevice: null,
    lit: false, shielded: false, windup: 0, cooldown: 0, hitFlash: 0, offsetX: 0, offsetY: 0, trampled: new Set(), boss: null, alive: true, ...over };
}

// The first painted blit of a draw: its atlas and its cel, and where its ground point lands on screen.
function blit(e: Enemy, time: number, chief?: Enemy) {
  const blits: { key: string; sx: number; sy: number; x: number; y: number }[] = [];
  let m = [1, 0, 0, 1, 0, 0];
  const stack: number[][] = [];
  const ctx = new Proxy({
    save() { stack.push([...m]); }, restore() { m = stack.pop()!; },
    translate(x: number, y: number) { m[4]! += m[0]! * x + m[2]! * y; m[5]! += m[1]! * x + m[3]! * y; },
    scale(x: number, y: number) { m[0]! *= x; m[1]! *= x; m[2]! *= y; m[3]! *= y; },
    rotate(a: number) {
      const [p, q, r, s, e2, f] = m as [number, number, number, number, number, number], c = Math.cos(a), n = Math.sin(a);
      m = [p * c + r * n, q * c + s * n, r * c - p * n, s * c - q * n, e2, f];
    },
    drawImage(img: { key?: string }, sx: number, sy: number, _sw: number, _sh: number, dx: number, dy: number, dw: number, dh: number) {
      if (!img.key) return;
      const u = dx + dw / 2, v = dy + dh;
      blits.push({ key: img.key, sx, sy, x: m[4]! + m[0]! * u + m[2]! * v, y: m[5]! + m[1]! * u + m[3]! * v });
    },
  }, { get: (obj, key) => Reflect.get(obj, key) ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
  drawEnemy(ctx, view, { time, night: false, devices: [] }, e, chief);
  return blits[0]!;
}

describe('the Chief in a floodlight', () => {
  it('walks on his own strides shading his eyes, through a painted halfway posture both ways', () => {
    const chief = actor('chief');
    const step = 1 / 30;
    const seen: string[] = [];
    let previous: ReturnType<typeof blit> | undefined;
    for (let t = 0; t < 3; t += step) {
      chief.lit = t >= 1 && t < 2;
      chief.travel += chief.def.speed * step;
      const cel = blit(chief, t);
      if (seen.at(-1) !== cel.key) seen.push(cel.key);
      if (previous && previous.key !== cel.key) {
        // A change of posture keeps the stride: the same cel of the cycle, standing on the same ground point.
        const index = (c: typeof cel) => c.sy / mobGaits.cellHeight * mobGaits.columns + c.sx / mobGaits.cellWidth;
        expect((index(cel) - index(previous) + mobGaits.frames) % mobGaits.frames).toBeLessThanOrEqual(1);
        expect(Math.abs(cel.y - previous.y)).toBeLessThan(3);
      }
      previous = cel;
    }
    expect(seen).toEqual(['mob_gait_chief', 'mob_gait_chief_raise', 'mob_gait_chief_exposed', 'mob_gait_chief_raise', 'mob_gait_chief']);
  });

  it('holds each posture of the passage for about a third of it', () => {
    const chief = actor('chief', { lit: false });
    blit(chief, 5);
    chief.lit = true;
    const at = (dt: number) => blit(chief, 5 + dt).key;
    expect(at(0.02)).toBe('mob_gait_chief');
    expect(at(CHIEF_POSTURE_SECONDS / 2)).toBe('mob_gait_chief_raise');
    expect(at(CHIEF_POSTURE_SECONDS + 0.01)).toBe('mob_gait_chief_exposed');
  });

  it('stands dazzled on the passing key of that walk, and holds it still with motion reduced', () => {
    const chief = actor('chief', { action: 'idle', lit: true });
    expect(blit(chief, 0).key).toBe('mob_gait_chief_exposed');
    motion.reduced = true;
    try {
      const walking = actor('chief', { lit: true });
      const a = blit(walking, 0);
      walking.travel += 0.4;
      expect(blit(walking, 0.5)).toMatchObject({ key: 'mob_gait_chief_exposed', sx: a.sx, sy: a.sy });
    } finally { motion.reduced = false; }
  });
});

describe("the deer's leap over a fence", () => {
  it('gallops into the cel it leaves the ground from, leaps on painted cels and lands on a cel of its gallop', () => {
    const deer = actor('deer', { vault: { start: 1, length: 1.3 } });
    const cel = (c: ReturnType<typeof blit>) => c.sy / mobGaits.cellHeight * mobGaits.columns + c.sx / mobGaits.cellWidth;
    const seen: { key: string; cel: number; y: number }[] = [];
    for (let travel = 0.6; travel < 2.6; travel += 0.004) {
      deer.travel = travel;
      const c = blit(deer, travel);
      seen.push({ key: c.key, cel: cel(c), y: c.y });
    }
    const leap = seen.filter(s => s.key === 'mob_vault_deer');
    expect(leap.length).toBeGreaterThan(30);
    const first = seen.findIndex(s => s.key === 'mob_vault_deer'), last = seen.length - 1 - [...seen].reverse().findIndex(s => s.key === 'mob_vault_deer');
    // The vault's first and last cels are the gallop's own (6 and 0; seen from behind here, the second row of 16):
    // the gallop runs into the first from the cel before it, and on out of the last.
    expect(seen[first - 1]).toMatchObject({ key: 'mob_gait_deer', cel: mobGaits.frames + 5 });
    expect(seen[last + 1]).toMatchObject({ key: 'mob_gait_deer', cel: mobGaits.frames });
    expect(seen.slice(last + 1).every(s => s.key === 'mob_gait_deer')).toBe(true);
    // The leap goes up and comes down: the top of the arc well above where it took off and landed.
    const top = Math.min(...leap.map(s => s.y));
    expect(seen[first]!.y - top).toBeGreaterThan(20);
    expect(Math.abs(seen[last]!.y - seen[first]!.y)).toBeLessThan(25);
  });
});

describe('crawling under a log', () => {
  it.each(['runner', 'dog'] as const)('the %s goes down from its run, crawls and gets back up into it on painted cels', type => {
    const e = actor(type);
    const step = 1 / 30;
    const seen: { key: string; cel: number }[] = [];
    for (let t = 0; t < 3; t += step) {
      const under = t > 0.5 && t < 2;
      e.action = under ? 'crawl' : 'walk';
      e.travel += e.def.speed * (under ? 0.58 : 1) * step;
      e.crawlDepth = under ? Math.min(1, e.crawlDepth + step / 0.23) : Math.max(0, e.crawlDepth - step / 0.23);
      const c = blit(e, t);
      const width = c.key.startsWith('mob_crawl') ? mobGaits.strikeCellWidth : mobGaits.cellWidth;
      const cel = c.sy / mobGaits.cellHeight * (c.key.startsWith('mob_crawl') ? CRAWL_COLUMNS : mobGaits.columns) + c.sx / width;
      if (seen.at(-1)?.key !== c.key || seen.at(-1)?.cel !== cel) seen.push({ key: c.key, cel });
    }
    const keys = seen.map(s => s.key).filter((k, i, all) => k !== all[i - 1]);
    expect(keys).toEqual(['mob_gait_' + type, 'mob_crawl_' + type, 'mob_gait_' + type]);
    // Seen from behind (the second block of cels): it goes down, crawls on the cycle and gets up, in that order.
    const crawl = seen.filter(s => s.key === 'mob_crawl_' + type).map(s => s.cel - CRAWL_SLOTS);
    const part = (cel: number) => cel < CRAWL_DOWN ? 'down' : cel < CRAWL_DOWN + CRAWL_CYCLE ? 'cycle' : 'up';
    expect(crawl.map(part).filter((p, i, all) => p !== all[i - 1])).toEqual(['down', 'cycle', 'up']);
    expect(crawl.filter(cel => part(cel) === 'cycle').length).toBeGreaterThan(8);
  });
});

describe('flinching from a floodlight', () => {
  it.each(['shambler', 'runner', 'brute'] as const)('the %s shields its eyes on painted cels from the walk cel nearest its stride', type => {
    const e = actor(type);
    const cel = (c: ReturnType<typeof blit>) => c.sy / mobGaits.cellHeight * mobGaits.columns + c.sx / mobGaits.cellWidth;
    // Halfway through a stride (walk cel 8) the other foot is forward: the flinch takes the second walk cel (cels 4 to 7).
    while (cel(blit(e, 1)) % mobGaits.frames !== 8) e.travel += 0.01;
    Object.assign(e, { lit: true, glareAt: 2 });
    const seen: { key: string; cel: number }[] = [];
    for (let t = 2; t < 2.5; t += 1 / 60) {
      const c = blit(e, t);
      if (seen.at(-1)?.key !== c.key || seen.at(-1)?.cel !== cel(c)) seen.push({ key: c.key, cel: cel(c) });
    }
    const flinch = seen.filter(s => s.key === 'mob_flinch_' + type);
    expect(seen.map(s => s.key).filter((k, i, all) => k !== all[i - 1]).at(-1)).toBe('mob_gait_' + type);
    expect(flinch.length).toBeGreaterThanOrEqual(3);
    expect(new Set(flinch.map(s => s.cel >= mobGaits.frames + 4 || (s.cel >= 4 && s.cel < 8)))).toEqual(new Set([true]));
  });

  it('keeps the older recoil with motion reduced', () => {
    motion.reduced = true;
    try {
      expect(blit(actor('shambler', { lit: true, glareAt: 2 }), 2.1).key).not.toBe('mob_flinch_shambler');
    } finally { motion.reduced = false; }
  });
});

describe('struggling under a net', () => {
  it.each(['shambler', 'dog'] as const)('the %s stops short, then struggles on a painted loop until the net lets go', type => {
    const e = actor(type, { action: 'idle', nettedFor: 2 });
    const cel = (c: ReturnType<typeof blit>) => c.sy / mobGaits.cellHeight * mobGaits.columns + c.sx / mobGaits.cellWidth;
    const seen: number[] = [];
    for (let t = 0; t < 2.2; t += 1 / 30) {
      e.nettedFor = Math.max(0, 2 - t);
      // Let go, it walks on.
      if (e.nettedFor === 0) e.action = 'walk';
      const c = blit(e, t);
      if (e.nettedFor > 0) {
        expect(c.key).toBe('mob_struggle_' + type);
        seen.push(cel(c) % mobGaits.frames);
      } else expect(c.key).toBe('mob_gait_' + type);
    }
    expect(seen[0]).toBe(1);
    expect(seen.at(-1)).toBe(1);
    // The loop goes round more than once over its twelve cels.
    expect(new Set(seen.filter(c => c >= 2)).size).toBe(12);
  });

  it('holds the Chief in his dazzled posture under a net', () => {
    expect(blit(actor('chief', { action: 'idle', nettedFor: 2 }), 30).key).toBe('mob_gait_chief_exposed');
  });
});

describe("the shamblers of the Chief's file", () => {
  const boss = { phase: 'walk', timer: 0, sector: 'grange', laneIndex: 0, waypoints: [], knocks: 0, ability: 5, speechTarget: null };
  const file = () => {
    const chief = actor('chief', { boss: { ...boss } as Enemy['boss'] });
    const follower = actor('shambler', { fileRank: 1, shielded: true });
    const draw = (time: number) => blit(follower, time, chief);
    return { chief, follower, draw };
  };

  it('brace behind his shield on painted cels while he watches', () => {
    const { chief, draw } = file();
    expect(draw(1).key).toBe('mob_gait_shambler');
    chief.boss!.ability = 0.85 - 0.3;
    expect(draw(1.1).key).toBe('mob_file_shambler');
  });

  it('turn round on two painted cels when he turns, then walk on in the new view', () => {
    const { chief, follower, draw } = file();
    const seen: string[] = [];
    for (let t = 0; t < 1; t += 1 / 30) {
      // He turns from walking toward the camera to walking away from it.
      const away = t >= 0.4;
      chief.fx = follower.fx = away ? 1 : -1;
      chief.fy = follower.fy = 0;
      const c = draw(t);
      const label = c.key === 'mob_file_shambler' ? `turn${c.sy / mobGaits.cellHeight >= 2 ? 'B' : 'F'}${(c.sx / mobGaits.cellWidth) % 8}` : c.key;
      if (seen.at(-1) !== label) seen.push(label);
    }
    expect(seen).toEqual(['mob_gait_shambler', expect.stringMatching(/^turn.5$/), expect.stringMatching(/^turn.6$/), 'mob_gait_shambler']);
  });
});

describe('a hurt boar about to charge a door', () => {
  /** What is drawn above it: the two rectangles of the life bar, the lozenge of the countdown and its exclamation mark. */
  const marks = (yard: { moonLot?: MoonLot } = {}) => {
    const seen = { fillRect: 0, fillText: 0 };
    const ctx = new Proxy({ fillRect() { seen.fillRect++; }, fillText() { seen.fillText++; } },
      { get: (obj, key) => Reflect.get(obj, key) ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
    drawEnemy(ctx, view, { time: 1, night: false, devices: [], ...yard }, actor('boar', { hp: 40, windup: .5, action: 'windup' }));
    return seen;
  };
  it('carries its life bar and its countdown in play, and neither in the yard of the full-moon story', () => {
    expect(marks()).toEqual({ fillRect: 3, fillText: 1 });
    expect(marks({ moonLot: { hero: null, elapsed: 0, held: true, struck: null, spoor: [], cubAge: 0, fresh: [0, 0, 0] } })).toEqual({ fillRect: 0, fillText: 0 });
  });
});
