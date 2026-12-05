import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import manifest from '../public/assets/manifest.json';
import { ENEMIES } from '../src/core/data/enemies';
import type { Enemy } from '../src/core/night';
import type { EnemyTypeId } from '../src/core/types';
import { BOSS } from '../src/core/data/enemies';
import { ENTRIES } from '../src/core/map';
import { BLOW_RECOVERY_SECONDS } from '../src/core/night';
import { DOOR_REACH } from '../src/house-layout';
import { arrivalTravel, BRACE_SECONDS, hasBossAct, JAM_SECONDS, OFFER_SECONDS, paintsBossAct, type BossActName } from '../src/render/boss-acts';
import { mobCycle } from '../src/render/mob-cycles';
import { drawEnemy } from '../src/render/infected';
import { mobGaitSheets } from '../src/render/mob-cycles';
import mobGaits from '../src/render/mob-gaits.json';
import mowerGait from '../src/render/mower-gait.json';
import { NEIGHBOR_ENTRANCES, neighborEntranceAt, type EntrancePerformance } from '../src/render/neighbor-entrance';
import type { View } from '../src/render/projection';

const assets = vi.hoisted(() => new Map<string, { w: number; h: number; img: { key: string; naturalWidth: number; naturalHeight: number } }>());
const shadow = vi.hoisted(() => vi.fn<(ctx: unknown, x: number, y: number) => void>());
const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock('../src/engine/assets', () => ({ sprite: (key: string) => assets.get(key) }));
vi.mock('../src/render/shadows', () => ({ contactShadow: shadow }));
vi.mock('../src/render/lighting', () => ({ calmMotion: () => motion.reduced }));
beforeAll(() => {
  for (const [key, entry] of Object.entries({ ...manifest, ...mobGaitSheets })) {
    assets.set(key, { ...entry, img: { key, naturalWidth: entry.w, naturalHeight: entry.h } });
  }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
});
afterAll(() => vi.unstubAllGlobals());

const view: View = { rot: 0, zoom: 2.6, cx: 9, cy: 11, x: 0, y: 0, w: 900, h: 600 };
const frame = { time: 3, night: false, devices: [] };
function actor(type: EnemyTypeId, fy: number): Enemy {
  const def = ENEMIES[type];
  return { id: 5, type, def, x: 9, y: 11, fx: 0, fy, hp: def.hp, target: 'portail',
    action: 'idle', crawlLog: null, crawlDepth: 0, travel: .04, moveSpeed: def.speed, actionSeconds: 0,
    blowRecovery: 0, gripTarget: null, nettedFor: 0, stunnedFor: 0, hasteFor: 0, lureFor: 0, lureDevice: null,
    lit: false, shielded: false, windup: 0, cooldown: 0, hitFlash: 0, offsetX: 0, offsetY: 0, trampled: new Set(), boss: null, alive: true };
}
type Blit = { key: string; left: number; top: number; sw: number; sh: number; pixel: (x: number, y: number) => { x: number; y: number } };
function capture() {
  let m = [1, 0, 0, 1, 0, 0];
  const stack: number[][] = [];
  const blits: Blit[] = [];
  const ctx = new Proxy({
    save() { stack.push([...m]); }, restore() { m = stack.pop()!; },
    translate(x: number, y: number) { m[4]! += m[0]! * x + m[2]! * y; m[5]! += m[1]! * x + m[3]! * y; },
    scale(x: number, y: number) { m[0]! *= x; m[1]! *= x; m[2]! *= y; m[3]! *= y; },
    rotate(angle: number) {
      const [a, b, c, d, e, f] = m as [number, number, number, number, number, number], cos = Math.cos(angle), sin = Math.sin(angle);
      m = [a * cos + c * sin, b * cos + d * sin, c * cos - a * sin, d * cos - b * sin, e, f];
    },
    drawImage(img: { key?: string }, left: number, top: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number) {
      if (!img.key) return;
      const [a, b, c, d, e, f] = m as [number, number, number, number, number, number];
      blits.push({ key: img.key, left, top, sw, sh, pixel(x, y) {
        const u = dx + (x - left) * dw / sw, v = dy + (y - top) * dh / sh;
        return { x: e + a * u + c * v, y: f + b * u + d * v };
      } });
    },
  }, { get: (obj, key) => Reflect.get(obj, key) ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
  return { ctx, blits };
}
const draw = (e: Enemy, entrance?: EntrancePerformance) => {
  const { ctx, blits } = capture();
  drawEnemy(ctx, view, { ...frame, ...(entrance && { entrance }) }, e);
  return blits[0]!;
};
const scaleOf = (cel: Blit) => {
  const a = cel.pixel(cel.left, cel.top), b = cel.pixel(cel.left + 1, cel.top);
  return Math.hypot(b.x - a.x, b.y - a.y);
};
const braced = (['mower', 'mechanic', 'mail', 'mayor'] as const).filter(type => paintsBossAct('brace', type));

describe('bosses\' painted acts', () => {
  it.each(braced)('%s stops on his painted keys from the walk cel the close-up ends on', type => {
    const { frames, inkHeight, strikeCellWidth: sw, cellHeight: sh, groundInset } = mobGaits;
    for (const fy of [1, -1]) {
      const front = fy > 0;
      if (!hasBossAct('brace', type, front)) continue;
      const e = actor(type, fy);
      // The staged approach ends on the walk's first cel.
      const { approach, stride } = NEIGHBOR_ENTRANCES[type];
      const arrived = arrivalTravel(type, e.id, e.travel + stride);
      expect(neighborEntranceAt(type, e, { x: 9, y: 13 }, approach + .01, false).performance.walking).toBe(false);
      expect(neighborEntranceAt(type, e, { x: 9, y: 13 }, approach - 1e-4, false).actor.travel).toBeCloseTo(arrived, 3);
      const walk = draw({ ...e, travel: arrived, action: 'walk' });
      const index = (gaitCell: Blit, width: number, perRow: number) => (gaitCell.top / gaitCell.sh) * perRow + gaitCell.left / width;
      if (type === 'mower') {
        const cw = mowerGait.cellWidth * mowerGait.atlasScale;
        expect([walk.key, index(walk, cw, mowerGait.columns) % mowerGait.cycleFrames]).toEqual(['boss_mower_gait', 0]);
      } else expect([walk.key, index(walk, mobGaits.cellWidth, mobGaits.columns) % frames]).toEqual([`mob_gait_${type}`, 0]);
      // Its first cel lies that walk cel on the screen as it was, at its size: the act's ground line three pixels of
      // zoom lower than the walk's, as the walk cel stands in it that much higher.
      const at = (age: number): EntrancePerformance => ({ id: e.id, walking: false, bracing: 1, age });
      const first = draw(e, at(0));
      const bank = front ? 0 : frames;
      expect([first.key, first.left, first.top]).toEqual([`mob_brace_${type}`, bank % mobGaits.columns * sw, Math.floor(bank / mobGaits.columns) * sh]);
      const ground = first.pixel(first.left + sw / 2, first.top + sh - groundInset);
      const walkGround = type === 'mower'
        ? walk.pixel(walk.left + walk.sw / 2, walk.top + walk.sh - mowerGait.groundPadding * mowerGait.atlasScale)
        : walk.pixel(walk.left + walk.sw / 2, walk.top + walk.sh - groundInset);
      // (to half a pixel: the walk leans and bobs a little on its first cel)
      expect(ground.x).toBeCloseTo(walkGround.x, 0);
      expect(ground.y - walkGround.y).toBeCloseTo(3 * view.zoom, 0);
      const walkUnit = type === 'mower' ? mowerGait.standingHeight * mowerGait.atlasScale : inkHeight;
      expect(scaleOf(first) * inkHeight).toBeCloseTo(scaleOf(walk) * walkUnit, 3);
      // It plays through its cels and hands over to the picture he holds, on the same ground point.
      const cels = new Set<number>();
      for (let i = 0; i < 40; i++) {
        const cel = draw(e, at(BRACE_SECONDS * i / 40));
        expect(cel.key).toBe(`mob_brace_${type}`);
        cels.add(cel.left + cel.top * 100);
      }
      expect(cels.size).toBeGreaterThan(12);
      const held = draw(e, at(BRACE_SECONDS + .01));
      expect(held.key).not.toBe(`mob_brace_${type}`);
    }
    // Reduced motion keeps the older arrival.
    motion.reduced = true;
    try {
      const e = actor(type, -1);
      expect(draw(e, { id: e.id, walking: false, bracing: 1, age: .1 }).key).not.toBe(`mob_brace_${type}`);
    } finally { motion.reduced = false; }
  });

  it('revs the Mower and has la Maire harangue in whole rounds that start and end on their pictures', () => {
    for (const [type, action, name] of [['mower', 'rev', 'rev'], ['mayor', 'speech', 'speech'], ['mayor', 'windup', 'speech']] as const) {
      if (!paintsBossAct(name, type)) continue;
      const e = actor(type, 1);
      const duration = e.def.windupSeconds;
      const cel = (seconds: number) => {
        Object.assign(e, { action, actionSeconds: seconds, windup: Math.max(0, duration - seconds) });
        return draw(e);
      };
      const start = name === 'rev' ? 0 : .13 * duration + 1e-6;
      const end = action === 'windup' ? duration - .2 : duration;
      for (const seconds of [start, end]) {
        const c = cel(seconds);
        expect(c.key).toBe(`mob_${name}_${type}`);
        expect(c.left).toBe(0);
      }
      const seen = new Set<number>();
      for (let i = 0; i < 60; i++) seen.add(cel(start + (end - start) * i / 60).left);
      expect(seen.size).toBeGreaterThan(5);
      // La Maire rises to her megaphone on painted keys, from the stand she was in to the speech's first cel.
      if (type === 'mayor' && paintsBossAct('rise', type)) {
        expect([cel(0).key, cel(0).left]).toEqual(['mob_rise_mayor', 0]);
        const last = cel(.13 * duration - 1e-4);
        expect([last.key, last.left]).toEqual(['mob_rise_mayor', (mobGaits.frames - 1) % mobGaits.columns * mobGaits.strikeCellWidth]);
      }
    }
    // The last moment of the wind-up is the blow's first cel, from the same picture.
    const mayor = actor('mayor', 1);
    Object.assign(mayor, { action: 'windup', actionSeconds: mayor.def.windupSeconds - .199, windup: .199 });
    expect(draw(mayor).key).toBe('mob_strike_mayor');
  });

  it('hauls, recovers, whistles and holds out a hand on painted keys from and to the pictures around them', () => {
    const boss = (patch: object) => ({ phase: 'advance', timer: 0, sector: 'portail' as const, laneIndex: 0, waypoints: [], knocks: 0,
      ability: 5, speechTarget: null, ...patch });
    const lastCel = [(mobGaits.frames - 1) % mobGaits.columns * mobGaits.strikeCellWidth, Math.floor((mobGaits.frames - 1) / mobGaits.columns) * mobGaits.cellHeight];
    const cases: [EnemyTypeId, BossActName, (e: Enemy, k: number) => void][] = [
      ['mechanic', 'haul', (e, k) => Object.assign(e, { action: 'windup', actionSeconds: k * BOSS.mechanic.chainSeconds,
        windup: e.def.windupSeconds - k * BOSS.mechanic.chainSeconds })],
      ['mower', 'jam', (e, k) => Object.assign(e, { action: 'jam', actionSeconds: k * JAM_SECONDS })],
      ['chief', 'whistle', (e, k) => Object.assign(e, { boss: boss({ ability: BOSS.chief.whistleEvery - k * 0.7 }) })],
      ['mail', 'offer', (e, k) => Object.assign(e, { action: 'idle',
        boss: boss({ phase: 'signature', timer: BOSS.mail.signatureSeconds - BLOW_RECOVERY_SECONDS - k * OFFER_SECONDS }) })],
    ];
    for (const [type, name, at] of cases) {
      if (!hasBossAct(name, type, true)) continue;
      const cel = (k: number) => {
        const e = actor(type, 1);
        at(e, k);
        return draw(e);
      };
      expect([cel(0).key, cel(0).left, cel(0).top]).toEqual([`mob_${name}_${type}`, 0, 0]);
      expect([cel(.5).key]).toEqual([`mob_${name}_${type}`]);
      expect([cel(1 - 1e-4).key, cel(1 - 1e-4).left, cel(1 - 1e-4).top]).toEqual([`mob_${name}_${type}`, ...lastCel]);
      // Reduced motion keeps the older poses.
      motion.reduced = true;
      try { expect(cel(.5).key).not.toBe(`mob_${name}_${type}`); } finally { motion.reduced = false; }
    }
  });

  it('runs the Factrice into her first knock and out of her last on painted keys, each from or to a cel 0 of her run', () => {
    if (!paintsBossAct('settle', 'mail') || !paintsBossAct('depart', 'mail')) return;
    const stride = mobCycle('mail')!.stride;
    const e = actor('mail', -1);
    const entry = ENTRIES.portail;
    Object.assign(e, { action: 'walk', target: 'portail', boss: { phase: 'advance', timer: 0, sector: 'portail', laneIndex: 0,
      waypoints: [], knocks: 0, ability: 5, speechTarget: null } });
    // Running straight at the door from three strides away.
    const reach = (travel: number) => {
      const away = DOOR_REACH + 3 * stride - travel;
      Object.assign(e, { travel, x: entry.x + .5, y: entry.y + .5 + away });
      return draw(e);
    };
    const keys: string[] = [];
    for (let i = 0; i < 60; i++) keys.push(reach(3 * stride * i / 60).key);
    const settle = keys.indexOf('mob_settle_mail');
    expect(settle).toBeGreaterThan(0);
    expect(keys.slice(settle).every(k => k === 'mob_settle_mail')).toBe(true);
    // It starts on a cel 0 of her run (the cel before it is the run's last) and reaches its last cel at the door.
    expect(reach(3 * stride - 1e-4).left).toBe((mobGaits.frames - 1) % mobGaits.columns * mobGaits.strikeCellWidth);
    // A knock, then off she runs on her painted start.
    Object.assign(e, { action: 'attack', blowRecovery: .1, cooldown: .3 });
    draw(e);
    // (in the view, on her way to her next door, which is not the one she stands nearest)
    e.boss!.sector = 'grange';
    Object.assign(e, { action: 'walk', blowRecovery: 0, travel: 10, x: 9, y: 11 });
    const first = draw(e);
    expect([first.key, first.left, first.top]).toEqual(['mob_depart_mail', 0, mobGaits.cellHeight * 2]);
    let travel = 10;
    while (draw(Object.assign(e, { travel })).key === 'mob_depart_mail') travel += .01;
    // ...and hands over to her run on its first cel, at least most of a stride on.
    const run = draw(e);
    const index = (run.top / run.sh) * mobGaits.columns + run.left / mobGaits.cellWidth;
    expect([run.key, index % mobGaits.frames]).toEqual(['mob_gait_mail', 0]);
    expect(travel - 10).toBeGreaterThanOrEqual(.6 * stride - .02);
  });
});
