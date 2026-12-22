import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import manifest from '../public/assets/manifest.json';
import { ENEMIES } from '../src/core/data/enemies';
import { newGame } from '../src/core/game';
import { ENTRIES } from '../src/core/map';
import { HIT_REACTION_SECONDS, NightSim, type Enemy } from '../src/core/night';
import { SECTOR_IDS, type EnemyTypeId } from '../src/core/types';
import { DOOR_OUTWARD, THRESHOLDS, doorStance } from '../src/house-layout';
import { drawEnemy, drawFallen, shoulderAt } from '../src/render/infected';
import { mobCycle, mobGaitSheets } from '../src/render/mob-cycles';
import mobGaits from '../src/render/mob-gaits.json';
import mobFalls from '../src/render/mob-falls.json';
import mobRecoils from '../src/render/mob-recoils.json';
import mowerGait from '../src/render/mower-gait.json';
import { project, unproject, type Rot, type View } from '../src/render/projection';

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

const views = [0, 1] as const;
// How much of the lowest ink of a boss's painted recoil may stray from his stand's (see the recoil test). Wheels and
// cart hold to a fifth; the Mower's and the Mechanic's painter left their machines a pixel or two off the stand's,
// and the Mower's back boot lifts at the height of the blow; the Chief steps back on it, and the Factrice, struck
// mid-stride, sets her lifted boot down for a moment.
const RECOIL_STRAY: Partial<Record<EnemyTypeId, number>> = { mower: 0.3, mechanic: 0.25, chief: 0.3, mail: 0.5 };
const camera = (rot: Rot): View => ({ rot, zoom: rot ? 1.42 : .82, cx: 9, cy: 11, x: 40, y: 60, w: 720, h: 440 });
const frame = { time: 3, night: false, devices: [] };
const types = Object.keys(ENEMIES) as EnemyTypeId[];
const headings = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const;
function actor(type: EnemyTypeId): Enemy {
  const def = ENEMIES[type];
  return { id: 5, type, def, x: 9, y: 11, fx: 0, fy: 1, hp: def.hp, target: 'grange',
    action: 'walk', crawlLog: null, crawlDepth: 0, travel: 0, moveSpeed: def.speed, actionSeconds: .28,
    blowRecovery: 0, gripTarget: null, nettedFor: 0, stunnedFor: 0, hasteFor: 0, lureFor: 0, lureDevice: null,
    lit: false, shielded: false, windup: 0, cooldown: 0, hitFlash: 0, offsetX: 0, offsetY: 0, trampled: new Set(), boss: null, alive: true };
}

// Record the production blit, including all transforms between the painted pixel and screen.
type Matrix = [number, number, number, number, number, number];
function capture() {
  let m: Matrix = [1, 0, 0, 1, 0, 0];
  const stack: Matrix[] = [];
  const blits: { key: string; left: number; top: number; sw: number; sh: number; pixel: (x: number, y: number) => { x: number; y: number } }[] = [];
  const ctx = new Proxy({
    save() { stack.push([...m]); }, restore() { m = stack.pop()!; },
    translate(x: number, y: number) { m[4] += m[0] * x + m[2] * y; m[5] += m[1] * x + m[3] * y; },
    scale(x: number, y: number) { m[0] *= x; m[1] *= x; m[2] *= y; m[3] *= y; },
    transform(a: number, b: number, c: number, d: number, x: number, y: number) {
      const [u,v,w,z,tx,ty] = m;
      m = [u*a+w*b,v*a+z*b,u*c+w*d,v*c+z*d,tx+u*x+w*y,ty+v*x+z*y];
    },
    rotate(angle: number) {
      const [a, b, c, d, e, f] = m, cos = Math.cos(angle), sin = Math.sin(angle);
      m = [a * cos + c * sin, b * cos + d * sin, c * cos - a * sin, d * cos - b * sin, e, f];
    },
    drawImage(img: { key?: string }, left: number, top: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number) {
      if (!img.key) return;
      const [a, b, c, d, e, f] = m;
      blits.push({ key: img.key, left, top, sw, sh, pixel(x, y) {
        const u = dx + (x - left) * dw / sw, v = dy + (y - top) * dh / sh;
        return { x: e + a * u + c * v, y: f + b * u + d * v };
      } });
    },
  }, { get: (obj, key) => Reflect.get(obj, key) ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
  return { ctx, blits };
}

describe('infected registration on the yard', () => {
  it.each(['shambler', 'runner', 'brute'] as const)('keeps the feet and the hands planted while the %s leans into a rail', async type => {
    const e = actor(type);
    Object.assign(e, { action: 'attack', gripTarget: 3 });
    const { data, info } = await sharp(`public/assets/sprites/mob_strike_${type}.webp`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    // The furthest painted column of the upper body on the side the figure faces: its hands, once they are out.
    const reach = (cel: { left: number; top: number; sw: number; sh: number }, front: boolean) => {
      let far = front ? cel.sw : 0;
      for (let y = 30; y < 100; y++) for (let x = 0; x < cel.sw; x++) {
        if (data[((cel.top + y) * info.width + cel.left + x) * 4 + 3]! > 127) far = front ? Math.min(far, x) : Math.max(far, x);
      }
      return far;
    };
    for (const rot of views) {
      const draw = (seconds: number) => {
        e.actionSeconds = seconds;
        const sample = capture();
        drawEnemy(sample.ctx, camera(rot), frame, e);
        return sample.blits;
      };
      const [contact, ...rest] = draw(.31), [press] = draw(.49);
      expect(rest).toEqual([]);
      expect([contact!.key, press!.key]).toEqual([`mob_strike_${type}`, `mob_strike_${type}`]);
      // Two different paintings of the same bank, standing on the same spot of the screen.
      expect(press!.left).not.toBe(contact!.left);
      expect(press!.top < 2 * mobGaits.cellHeight).toBe(contact!.top < 2 * mobGaits.cellHeight);
      const sole = (cel: typeof contact) => cel!.pixel(cel!.left + cel!.sw / 2, cel!.top + cel!.sh);
      expect(sole(press)).toEqual(sole(contact));
      const front = contact!.top < 2 * mobGaits.cellHeight;
      expect(Math.abs(reach(press!, front) - reach(contact!, front))).toBeLessThan(8);
    }
    // At a door the hand itself must reach wood. Measure the actual
    // painted fingers on both camera banks, independently of stanceReach.
    for (const sector of SECTOR_IDS) {
      const door = THRESHOLDS[sector], view = camera(door.view.rot);
      const entry = ENTRIES[sector], [nx, ny] = DOOR_OUTWARD[sector];
      const centre = project(view, door.gx, door.gy);
      const palms: number[] = [];
      for (const side of [-.54, 0, .54]) {
        const x = entry.x + .5 + nx + side * ny, y = entry.y + .5 + ny - side * nx;
        const posed = doorStance({ ...e, x, y, target: sector, gripTarget: sector });
        const soles = [.04, .31, .49, .85].map(actionSeconds => {
          const sample = capture();
          drawEnemy(sample.ctx, view, frame, { ...posed, actionSeconds });
          const cel = sample.blits[0]!;
          if (actionSeconds === .49) {
            const finger = cel.pixel(cel.left + reach(cel, false), cel.top + 60);
            const offset = (finger.x - centre.x) / view.zoom;
            expect(Math.abs(offset)).toBeLessThan(door.width * .5);
            palms.push(offset);
          }
          return cel.pixel(cel.left + cel.sw / 2, cel.top + cel.sh);
        });
        for (const sole of soles) expect(sole).toEqual(soles[0]);
      }
      expect(Math.abs(palms[0]! - palms[2]!)).toBeGreaterThan(door.width * .6);
    }
    // With motion reduced, the older pose holds the board.
    motion.reduced = true;
    try {
      const sample = capture();
      drawEnemy(sample.ctx, camera(0), frame, e);
      expect(sample.blits[0]!.key).toBe('defense_mob_poses');
    } finally { motion.reduced = false; }
  });

  it.each(SECTOR_IDS)('knocks toward the painted %s door and walks away from its sill', sector => {
    const sim = new NightSim(5, newGame(421).yard, 421);
    const e = actor('mail'), entry = ENTRIES[sector], [nx, ny] = DOOR_OUTWARD[sector];
    e.x = entry.x + .5 + .8 * nx;
    e.y = entry.y + .5 + .8 * ny;
    e.target = sector;
    e.boss = { phase: 'advance', timer: 0, sector, knocks: 0, ability: 0, laneIndex: 0, waypoints: [], speechTarget: null };
    sim.barricades[sector].hp = 100;
    sim.enemies.push(e);
    let previous = doorStance(e), knocks = 0, gripping = false, departing = false;
    for (let tick = 0; tick < 480; tick++) {
      sim.step(1 / 60);
      const posed = doorStance(e), grip = e.gripTarget === sector;
      if (grip) {
        expect(posed.fx).toBeCloseTo(-nx, 8);
        expect(posed.fy).toBeCloseTo(-ny, 8);
      }
      if (!gripping && grip) {
        knocks++;
        for (const rot of views) {
          const view = camera(rot), actual = capture(), inward = capture();
          drawEnemy(actual.ctx, view, frame, posed);
          drawEnemy(inward.ctx, view, frame, { ...posed, fx: -nx, fy: -ny, gripTarget: null });
          const cel = actual.blits[0]!, reference = inward.blits[0]!;
          expect(cel.key).toBe(reference.key);
          expect(cel.pixel(cel.left, cel.top)).toEqual(reference.pixel(reference.left, reference.top));
        }
      }
      gripping = grip;
      if (e.target !== sector) {
        departing = true;
        const view = camera(0), p = project(view, posed.x, posed.y), last = project(view, previous.x, previous.y);
        expect(Math.hypot(p.x - last.x, p.y - last.y) / view.zoom).toBeLessThan(6);
        if (!posed.threshold) break;
      }
      previous = posed;
    }
    expect(knocks).toBe(2);
    expect(departing).toBe(true);
    expect(doorStance(e).threshold).toBeUndefined();
  });

  it.each(['stride', 'vault'] as const)('keeps the deer facing along its path through every %s pose', async action => {
    const e = actor('deer'), stride = mobCycle('deer')!.stride;
    // The vault is painted (src/render/infected-moves.ts): the gallop runs into and out of its own cels.
    const keys = action === 'stride' ? ['mob_gait_deer'] : ['mob_gait_deer', 'mob_vault_deer'];
    const images = new Map(await Promise.all(keys.map(async key => [key,
      await sharp('public/assets/sprites/' + key + '.webp').ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
    ] as const)));
    if (action === 'vault') e.vault = { start: 0, length: 1 };
    for (const rot of views) for (const [fx, fy] of [[0, 1], [1, 0]] as const) for (let step = 0; step < 16; step++) {
      Object.assign(e, { fx, fy, travel: (step + .5) / 16 * (action === 'vault' ? 1 : stride) });
      const { ctx, blits } = capture();
      drawEnemy(ctx, camera(rot), frame, e);
      const cel = blits[0]!, { data, info } = images.get(cel.key)!;
      const ink = (x: number, y: number) => data[4 * ((cel.top + y) * info.width + cel.left + x) + 3]! > 128;
      let top = 0;
      while (top < cel.sh && !Array.from({ length: cel.sw }, (_, x) => ink(x, top)).some(Boolean)) top++;
      const bandCentre = (from: number, to: number) => {
        let area = 0, sum = 0;
        for (let y = Math.round(top + from * (cel.sh - top)); y < top + to * (cel.sh - top); y++) {
          for (let x = 0; x < cel.sw; x++) if (ink(x, y)) { area++; sum += x; }
        }
        return cel.pixel(cel.left + sum / area, cel.top).x;
      };
      // The antlers always sit ahead of the torso. Compare on one scanline to exclude the vault's body lean.
      const forward = (fx - fy) * (rot ? -1 : 1);
      expect((bandCentre(0, .22) - bandCentre(.38, .68)) * forward, cel.key + ' at step ' + step).toBeGreaterThan(0);
    }
  });

  it.each(types)('%s retains every painted stride frame and its lead foot when the camera turns', async type => {
    const e = actor(type), mower = type === 'mower', key = mower ? 'boss_mower_gait' : 'mob_gait_' + type;
    const { data, info } = await sharp('public/assets/sprites/' + key + '.webp').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const used = new Set<number>();
    let lowest = 0;
    for (const action of (mower ? ['walk', 'charge'] as const : ['walk'] as const)) {
      e.action = action;
      const stride = mower ? action === 'charge' ? mowerGait.chargeStride : mowerGait.walkStride : mobCycle(type)!.stride;
      for (let step = 0; step < 16; step++) {
        e.travel = (step + .5) * stride / 16;
        const banks = views.map(rot => {
          const v = camera(rot);
          const directions = [[0, 1], [1, 0]].map(([fx, fy]) => {
            Object.assign(e, { fx, fy });
            const { ctx, blits } = capture();
            drawEnemy(ctx, v, frame, e);
            return blits[0]!;
          });
          const [cel, reflected] = directions;
          expect(cel!.key).toBe(key);
          expect([reflected!.key, reflected!.left, reflected!.top]).toEqual([key, cel!.left, cel!.top]);
          const across = (blit: typeof cel) => blit!.pixel(blit!.left + blit!.sw, blit!.top).x - blit!.pixel(blit!.left, blit!.top).x;
          expect(across(cel)).toBeCloseTo(-across(reflected), 7);
          const { left, top, sw, sh } = cel!;
          const index = top / sh * (info.width / sw) + left / sw;
          let foot = sh - 1;
          while (foot >= 0) {
            const row = ((top + foot) * info.width + left) * 4;
            let painted = 0;
            for (let x = 0; x < sw; x++) if (data[row + x * 4 + 3]! >= 160) painted++;
            if (painted >= 3) break;
            foot--;
          }
          // A sprint is painted off the ground in its flight; every other cel has a boot or a paw down.
          expect(foot / sh).toBeGreaterThan(mower || mobCycle(type)?.airborne ? .8 : .94);
          lowest = Math.max(lowest, foot / sh);
          expect(foot).toBeLessThan(sh - 1);
          used.add(index);
          return index;
        });
        expect(banks[1]! - banks[0]!).toBe(16);
      }
    }
    expect(used.size).toBe(mower ? 64 : 32);
    if (!mower) expect(lowest).toBeGreaterThan(.94);
  });

  it('holds each planted mower boot still on the yard through its stance in walk, charge and reduced motion', async () => {
    const { data, info } = await sharp('public/assets/sprites/boss_mower_gait.webp').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const { walkStride, chargeStride, cycleFrames, tracks } = mowerGait;
    const alpha = (cel: { left: number; top: number }, x: number, y: number) =>
      data[((cel.top + Math.round(y)) * info.width + cel.left + Math.round(x)) * 4 + 3]!;
    // A sole measured by tools/mower-walk.py on the painted cel: ink on it, nothing just under it.
    const sole = (cel: { left: number; top: number }, [x, y]: readonly number[]) => {
      let inked = false;
      for (let v = -2; v <= 1; v++) for (let u = -2; u <= 2; u++) inked ||= alpha(cel, x! + u, y! + v) >= 175;
      expect(inked).toBe(true);
      expect(alpha(cel, x!, y! + 3)).toBeLessThan(100);
    };
    const e = actor('mower');
    for (const rot of views) for (const bank of ['walk', 'charge'] as const) {
      const view = rot ? 'back' : 'front', charging = bank === 'charge', stride = charging ? chargeStride : walkStride;
      const stances = tracks[bank][view], down = new Set<number>();
      e.action = bank;
      for (const { from, points } of stances) {
        // A boot is down from its landing to its lift-off, over a good part of the cycle, not for a cel or two.
        expect(points.length).toBeGreaterThanOrEqual(cycleFrames * .45);
        const screen = points.map((point, i) => {
          // The figure keeps walking along its heading (0, 1) through the stance, across the loop point too.
          e.travel = (from + i + .5) * stride / cycleFrames;
          e.y = 11 + e.travel;
          const { ctx, blits } = capture();
          drawEnemy(ctx, camera(rot), frame, e);
          const cel = blits[0]!, step = (from + i) % cycleFrames;
          expect(cel.top / cel.sh * 8 + cel.left / cel.sw).toBe((charging ? 32 : 0) + rot * 16 + step);
          down.add(step);
          sole(cel, point);
          return cel.pixel(cel.left + point[0]!, cel.top + point[1]!);
        });
        // While the yard goes by under him, the planted boot stays on its spot of the yard.
        const mx = screen.reduce((sum, p) => sum + p.x, 0) / screen.length, my = screen.reduce((sum, p) => sum + p.y, 0) / screen.length;
        const slide = Math.max(...screen.map(p => Math.hypot(p.x - mx, p.y - my))) / camera(rot).zoom;
        expect(slide, `${bank} ${view} stance from cel ${from}`).toBeLessThan(1.5);
        // And it does go back across the cel: a sole that stood still in the painting would slide with him.
        const [first, last] = [points[0]!, points[points.length - 1]!];
        expect(Math.hypot(last[0]! - first[0]!, last[1]! - first[1]!)).toBeGreaterThan(stride * 20);
      }
      // Some boot is down on every cel.
      expect(down.size).toBe(cycleFrames);
    }
    // With motion reduced he holds the walk's first key, its two planted soles where the cycle has them.
    motion.reduced = true;
    try {
      for (const rot of views) for (const action of ['walk', 'charge'] as const) {
        Object.assign(e, { action, travel: .7 });
        const { ctx, blits } = capture();
        drawEnemy(ctx, camera(rot), frame, e);
        const cel = blits[0]!;
        expect(cel.top / cel.sh * 8 + cel.left / cel.sw).toBe(rot * 16);
        const planted = tracks.walk[rot ? 'back' : 'front'].flatMap(({ from, points }) => points.filter((_, i) => (from + i) % cycleFrames === 0));
        expect(planted.length).toBe(2);
        for (const point of planted) sole(cel, point);
      }
    } finally { motion.reduced = false; }
  });

  it.each(['runner', 'mail', 'dog', 'boar', 'deer'] as const)('%s plants a boot or paw when halted or restrained', async type => {
    const e = actor(type);
    const { data, info } = await sharp('public/assets/sprites/defense_mob_poses.webp').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    for (const rot of views) for (const state of ['idle', 'net', 'stun']) {
      e.action = 'idle'; e.nettedFor = state === 'net' ? 1 : 0; e.stunnedFor = state === 'stun' ? 1 : 0;
      const { ctx, blits } = capture();
      drawEnemy(ctx, camera(rot), frame, e);
      const cel = blits[0]!;
      // Under a net it struggles on its own painted cels (tests/infected-moves.test.ts).
      if (state === 'net' && type !== 'mail') {
        expect(cel.key).toBe('mob_struggle_' + type);
        continue;
      }
      expect([cel.key, cel.left, cel.top]).toEqual(['defense_mob_poses', rot * 224, types.indexOf(type) * 144]);
      let soles = 0;
      for (let y = cel.top + 137; y < cel.top + 144; y++) for (let x = cel.left; x < cel.left + 224; x++) {
        if (data[(y * info.width + x) * 4 + 3]! >= 160) soles++;
      }
      expect(soles).toBeGreaterThan(8);
    }
  });

  it.each(types)('%s lunges, recoils, slides and presents its shoulder along its grid heading', type => {
    const e = actor(type);
    for (const [fx, fy] of headings) for (const rot of views) {
      Object.assign(e, { fx, fy });
      const v = camera(rot);
      const aligned = (x: number, y: number, sign: number) => {
        const p = unproject(v, x, y), dx = p.gx - e.x, dy = p.gy - e.y;
        expect(dx * fy - dy * fx).toBeCloseTo(0, 6);
        expect((dx * fx + dy * fy) * sign).toBeGreaterThan(0);
      };
      const shoulder = shoulderAt(v, e);
      aligned(shoulder.x, shoulder.y, 1);
      for (const recoil of [false, true]) {
        e.action = 'attack';
        e.hitFlash = recoil ? HIT_REACTION_SECONDS * .8 : 0;
        const { ctx, blits } = capture();
        drawEnemy(ctx, v, frame, e);
        const [, x, y] = shadow.mock.lastCall!;
        const cel = blits[0]!;
        // A boss's painted blow carries its own swing: he stays on his ground point and the painting reaches out.
        if (!recoil && ENEMIES[type].boss && cel.key === 'mob_strike_' + type) {
          const p = unproject(v, x, y - v.zoom);
          expect(p.gx).toBeCloseTo(e.x, 6);
          expect(p.gy).toBeCloseTo(e.y, 6);
        } else aligned(x, y - v.zoom, recoil ? -1 : 1);
        // A painted blow keeps its ground line above the foot of its atlas cell, as a gait cel does.
        const inset = cel.key.startsWith('mob_strike_') ? mobGaits.groundInset : 0;
        const boot = cel.pixel(cel.left + cel.sw / 2, cel.top + cel.sh - inset);
        expect(boot.x).toBeCloseTo(x, 6);
        expect(boot.y).toBeCloseTo(y + 2 * v.zoom, 6);
      }
      drawFallen(capture().ctx, v, frame, { ...e, age: 1.2 });
      const [, x, y] = shadow.mock.lastCall!;
      aligned(x, y, -1);
    }
  });

  it('keeps painted crawl contacts on the ground through each stroke, restraint, impact and collapse', async () => {
    const { data, info } = await sharp('public/assets/sprites/defense_crawl.webp').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const dead = await sharp('public/assets/sprites/defense_mob_poses.webp').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    // Source columns through the front and back supporting limbs, in each stroke.
    const limbs = [
      [[64, 148], [66, 148], [68, 142], [53, 152]],
      [[60, 152], [46, 148], [50, 140], [34, 132]],
      [[39, 177], [35, 189], [83, 174], [40, 197]],
      [[68, 136], [35, 168], [53, 155], [34, 178]],
    ] as const;
    // The painted crawl (tests/infected-moves.test.ts) stands in for these with motion on: they hold with it reduced.
    motion.reduced = true;
    for (const type of ['runner', 'dog'] as const) for (const rot of views) {
      const v = camera(rot), e = actor(type), strokes = new Set<number>();
      Object.assign(e, { action: 'crawl', crawlDepth: 1 });
      const check = (fallen: boolean) => {
        const { ctx, blits } = capture();
        if (fallen) drawFallen(ctx, v, frame, { ...e, age: .15 });
        else drawEnemy(ctx, v, frame, e);
        const cel = blits[0]!;
        expect(cel.key).toBe('defense_crawl');
        const row = Math.floor(cel.top / 148), column = cel.left / 216;
        expect(row).toBe((type === 'dog' ? 2 : 0) + rot);
        const points = limbs[row]![column]!.map(x => {
          const sx = cel.left + x;
          let sy = (row + 1) * 148 - 1;
          while (sy >= row * 148 && data[(sy * info.width + sx) * 4 + 3]! < 172) sy--;
          expect(sy).toBeGreaterThanOrEqual(cel.top);
          return cel.pixel(sx, sy);
        });
        const mid = unproject(v, (points[0]!.x + points[1]!.x) / 2, (points[0]!.y + points[1]!.y) / 2);
        const [, x, y] = shadow.mock.lastCall!, ground = unproject(v, x, y - (fallen ? 0 : v.zoom));
        expect(Math.hypot(mid.gx - ground.gx, mid.gy - ground.gy)).toBeLessThan(.045);
        strokes.add(column);
      };
      for (let i = 0; i < 16; i++) { e.travel = i * .06; check(false); }
      expect(strokes.size).toBe(3);
      e.nettedFor = 1; check(false);
      e.hitFlash = HIT_REACTION_SECONDS * .5; check(false);
      check(true);
      const { ctx, blits } = capture();
      drawFallen(ctx, v, frame, { ...e, age: .241 });
      const cel = blits[0]!;
      expect(cel.key).toBe('defense_mob_poses');
      let mx = 0, my = 0, weight = 0;
      for (let y = cel.top; y < cel.top + cel.sh; y++) for (let x = cel.left; x < cel.left + cel.sw; x++) {
        const ink = dead.data[(y * dead.info.width + x) * 4 + 3]!;
        if (ink < 128) continue;
        weight += ink; mx += ink * x; my += ink * y;
      }
      const centre = cel.pixel(mx / weight, my / weight), [, x, y] = shadow.mock.lastCall!;
      expect(Math.hypot(centre.x - x, centre.y - y) / v.zoom).toBeLessThan(1);
    }
    motion.reduced = false;
  });

  it.each(Object.keys(mobFalls.types) as EnemyTypeId[])('%s goes down through its painted fall onto its resting painting', async type => {
    const key = 'mob_fall_' + type, { cellWidth: sw, cellHeight: sh, frames } = mobFalls;
    const { seconds } = (mobFalls.types as Record<string, { seconds: number }>)[type]!;
    const fall = await sharp(`public/assets/sprites/${key}.webp`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const poses = await sharp('public/assets/sprites/defense_mob_poses.webp').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const alpha = (image: typeof fall, x: number, y: number) => image.data[(y * image.info.width + x) * 4 + 3]!;
    const draw = (rot: Rot, fy: number, age: number) => {
      const { ctx, blits } = capture();
      drawFallen(ctx, camera(rot), frame, { id: 5, type, x: 9, y: 11, fx: 0, fy, age });
      expect(blits).toHaveLength(1);
      const [, x, y] = shadow.mock.lastCall!;
      return { cel: blits[0]!, x, y };
    };
    // Without its atlas, and with motion reduced, the older poses fall as they did.
    const atlas = assets.get(key)!;
    assets.delete(key);
    try { expect(draw(0, 1, seconds / 2).cel.key).toBe('defense_mob_poses'); } finally { assets.set(key, atlas); }
    motion.reduced = true;
    try { expect(draw(0, 1, seconds / 2).cel.key).toBe('defense_mob_poses'); } finally { motion.reduced = false; }

    for (const rot of views) for (const fy of [1, -1]) {
      const front = (fy > 0) === (rot === 0), v = camera(rot), row = front ? 0 : sh;
      // The first cel is the older recoil and the last the older resting painting, to the compression of the atlas.
      const unlike = (index: number, clip: number) => {
        let sum = 0;
        for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
          sum += Math.abs(alpha(fall, index * sw + x, row + y) - alpha(poses, (clip * 2 + (front ? 0 : 1)) * 224 + x, types.indexOf(type) * 144 + y));
        }
        return sum / (sw * sh);
      };
      expect(unlike(0, 3)).toBeLessThan(1);
      expect(unlike(frames - 1, 5)).toBeLessThan(1);
      // Where the painted keys meet the older paintings, nothing may pop: little of one cel's ink may lie farther than
      // six pixels from any solid pixel of the cel beside it (a machine that jumps elsewhere, or a body redrawn larger).
      const stray = (from: number, to: number) => {
        const near = new Uint8Array(sw * sh);
        for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
          if (alpha(fall, from * sw + x, row + y) <= 64) continue;
          for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
            const nx = x + dx, ny = y + dy;
            if (dx * dx + dy * dy <= 36 && nx >= 0 && ny >= 0 && nx < sw && ny < sh) near[ny * sw + nx] = 1;
          }
        }
        let away = 0, ink = 0;
        for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
          const a = alpha(fall, to * sw + x, row + y);
          ink += a;
          if (!near[y * sw + x]) away += a;
        }
        return away / ink;
      };
      // The ending is held tighter than the start: the last keys are painted into the very resting painting.
      for (const [at, bound] of [[0, 0.12], [frames - 3, 0.08], [frames - 2, 0.08]] as const) {
        expect(Math.max(stray(at, at + 1), stray(at + 1, at)), `cels ${at} and ${at + 1}`).toBeLessThan(bound);
      }
      const shown = new Set<number>();
      let previous = 0;
      for (let age = 0; age < seconds; age += seconds / 64) {
        const { cel } = draw(rot, fy, age);
        expect([cel.key, cel.top]).toEqual([key, row]);
        const index = cel.left / sw;
        expect(index).toBeGreaterThanOrEqual(previous);
        previous = index;
        shown.add(index);
        // Every drawing of the fall stands or lies on the ground row of its cell.
        let foot = sh - 1;
        const painted = (y: number) => Array.from({ length: sw }, (_, x) => alpha(fall, cel.left + x, row + y) >= 160).filter(Boolean).length;
        while (foot > 0 && painted(foot) < 3) foot--;
        expect(foot).toBeGreaterThan(sh - 6);
      }
      expect(shown.size).toBe(frames);
      // The blow finds the body standing where it stood, its boots on the anchor of the older poses.
      const start = draw(rot, fy, 0), p = project(v, 9, 11), sole = start.cel.pixel(start.cel.left + sw / 2, row + sh);
      expect(start.cel.left).toBe(0);
      expect(sole.x).toBeCloseTo(p.x, 6);
      expect(sole.y).toBeCloseTo(p.y + 3 * v.zoom, 6);
      // The last cel hands over to the resting painting on the same pixels, its centre on the shadow.
      const end = draw(rot, fy, seconds - 1e-6), rest = draw(rot, fy, seconds);
      expect([end.cel.left, rest.cel.key]).toEqual([(frames - 1) * sw, 'defense_mob_poses']);
      for (const [x, y] of [[0, 0], [sw, sh]] as const) {
        const a = end.cel.pixel(end.cel.left + x, end.cel.top + y), b = rest.cel.pixel(rest.cel.left + x, rest.cel.top + y);
        expect(a.x).toBeCloseTo(b.x, 6);
        expect(a.y).toBeCloseTo(b.y, 6);
      }
      expect(end.x).toBeCloseTo(rest.x, 6);
      expect(end.y).toBeCloseTo(rest.y, 6);
      let mx = 0, my = 0, weight = 0;
      for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
        const ink = alpha(fall, end.cel.left + x, row + y);
        if (ink < 128) continue;
        weight += ink; mx += ink * (end.cel.left + x); my += ink * (row + y);
      }
      const centre = end.cel.pixel(mx / weight, my / weight);
      expect(Math.hypot(centre.x - end.x, centre.y - end.y) / v.zoom).toBeLessThan(1);
    }
  });

  it.each((Object.keys(mobFalls.types) as EnemyTypeId[]).filter(type => !ENEMIES[type].boss))('%s reels through the head of its painted fall when a blow does not kill it', type => {
    const e = actor(type), key = 'mob_fall_' + type, { cellWidth: sw, cellHeight: sh } = mobFalls;
    const reel = (rot: Rot, seconds: number) => {
      e.hitFlash = seconds;
      const { ctx, blits } = capture();
      drawEnemy(ctx, camera(rot), frame, e);
      const [, x, y] = shadow.mock.lastCall!;
      return { cel: blits[0]!, x, y };
    };
    for (const rot of views) for (const [fx, fy] of [[0, 1], [0, -1]] as const) {
      Object.assign(e, { fx, fy });
      const front = (fy > 0) === (rot === 0), cels = new Set<number>();
      for (let i = 0; i < 24; i++) {
        const { cel, x, y } = reel(rot, HIT_REACTION_SECONDS * (1 - (i + .5) / 24));
        expect([cel.key, cel.top]).toEqual([key, front ? 0 : sh]);
        cels.add(cel.left / sw);
        // The boots stay where the older recoil had them: on the ground point the shadow is cast from.
        const sole = cel.pixel(cel.left + sw / 2, cel.top + sh);
        expect(sole.x).toBeCloseTo(x, 6);
        expect(sole.y).toBeCloseTo(y + 2 * camera(rot).zoom, 6);
      }
      expect([...cels]).toEqual([0, 1, 2]);
    }
    motion.reduced = true;
    try { expect(reel(0, HIT_REACTION_SECONDS / 2).cel.key).toBe('defense_mob_poses'); } finally { motion.reduced = false; }
  });

  it.each(['mechanic', 'mayor'] as const)('%s ends a painted blow on the very painting he stands in after it', type => {
    const { frames, groundInset, inkHeight } = mobGaits;
    const e = actor(type);
    const scale = (cel: ReturnType<typeof capture>['blits'][number]) => {
      const a = cel.pixel(cel.left, cel.top), b = cel.pixel(cel.left + 1, cel.top);
      return Math.hypot(b.x - a.x, b.y - a.y);
    };
    for (const rot of views) for (const [fx, fy] of [[0, 1], [0, -1]] as const) {
      const v = camera(rot), front = (fy > 0) === (rot === 0), view = front ? 'front' : 'back';
      // The last moment of the blow, then the stand that follows it.
      Object.assign(e, { fx, fy, action: 'attack', gripTarget: 'grange', blowRecovery: .002, cooldown: 1, hitFlash: 0 });
      const blow = capture();
      drawEnemy(blow.ctx, v, frame, e);
      Object.assign(e, { action: 'idle', gripTarget: null, blowRecovery: 0 });
      const stand = capture();
      drawEnemy(stand.ctx, v, frame, e);
      const a = blow.blits[0]!, b = stand.blits[0]!;
      const sw = mobGaits.strikeCellWidth, sh = mobGaits.cellHeight;
      const index = (front ? 0 : frames) + frames - 1;
      expect([a.key, a.left, a.top]).toEqual(['mob_strike_' + type, index % mobGaits.columns * sw, Math.floor(index / mobGaits.columns) * sh]);
      expect(b.key).toBe(`boss_${type}_${view}_p`);
      // The atlas holds that painting at inkHeight over a standing height (its `a` painting), on its ground line and
      // centre line: on screen the two lie at the same size and stand on the same point.
      const standing = assets.get(`boss_${type}_${view}_a`)!.h;
      expect(scale(a) * inkHeight / standing).toBeCloseTo(scale(b), 3);
      const ground = a.pixel(a.left + sw / 2, a.top + sh - groundInset), foot = b.pixel(b.left + b.sw / 2, b.top + b.sh);
      expect(ground.x).toBeCloseTo(foot.x, 6);
      expect(ground.y).toBeCloseTo(foot.y, 6);
    }
    // Reduced motion keeps the older poses.
    Object.assign(e, { fx: 0, fy: 1, action: 'attack', gripTarget: 'grange', blowRecovery: .1 });
    motion.reduced = true;
    try {
      const { ctx, blits } = capture();
      drawEnemy(ctx, camera(0), frame, e);
      expect(blits[0]!.key).not.toBe('mob_strike_' + type);
    } finally { motion.reduced = false; }
  });

  it.each((Object.keys(mobFalls.types) as EnemyTypeId[]).filter(type => ENEMIES[type].boss))('%s recoils on his own painted keys, from his stride and back to it', async type => {
    const key = 'mob_recoil_' + type, recoil = (mobRecoils.types as Record<string, { cellWidth: number; cellHeight: number }>)[type]!;
    const { cellWidth: sw, cellHeight: sh } = recoil, { frames, until } = mobRecoils;
    const e = actor(type);
    const draw = (rot: Rot, hitFlash: number) => {
      e.hitFlash = hitFlash;
      const { ctx, blits } = capture();
      drawEnemy(ctx, camera(rot), frame, e);
      const [, x, y] = shadow.mock.lastCall!;
      return { cel: blits[0]!, x, y };
    };
    for (const rot of views) for (const [fx, fy] of [[0, 1], [0, -1]] as const) for (const travel of [0, .37]) {
      Object.assign(e, { fx, fy, travel });
      const front = (fy > 0) === (rot === 0), cels = new Set<number>();
      // Unhurt, he would be on this cel of his stride: the reaction leaves it and returns to it.
      const walk = draw(rot, 0);
      for (let i = 0; i < 48; i++) {
        const t = (i + .5) / 48, { cel, x, y } = draw(rot, HIT_REACTION_SECONDS * (1 - t));
        const at = until.findIndex(end => t < end), index = at < 0 ? frames - 1 : at;
        cels.add(index);
        expect([x, y]).toEqual([walk.x, walk.y]);
        if (index === 0 || index === frames - 1) {
          expect([cel.key, cel.left, cel.top]).toEqual([walk.cel.key, walk.cel.left, walk.cel.top]);
        } else {
          expect([cel.key, cel.left, cel.top, cel.sw, cel.sh]).toEqual([key, index * sw, front ? 0 : sh, walk.cel.sw, walk.cel.sh]);
        }
        // Every painted key lies on the screen exactly where the walk cel lies: its ground, its wheels, its scale.
        for (const [u, v] of [[0, 0], [sw, sh]] as const) {
          const a = cel.pixel(cel.left + u, cel.top + v), b = walk.cel.pixel(walk.cel.left + u, walk.cel.top + v);
          expect(a.x).toBeCloseTo(b.x, 6);
          expect(a.y).toBeCloseTo(b.y, 6);
        }
      }
      expect([...cels]).toEqual([...Array(frames).keys()]);
    }
    // And in the painting, the lowest rows of every key (boots, wheels, the foot of a machine) lie on those of the
    // stand that opens and closes the row: little of their ink strays more than three pixels from it.
    const atlas = await sharp(`public/assets/sprites/${key}.webp`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const alpha = (x: number, y: number) => atlas.data[(y * atlas.info.width + x) * 4 + 3]!;
    for (const row of [0, sh]) {
      let bottom = sh - 1;
      while (bottom > 0 && Array.from({ length: sw }, (_, x) => alpha(x, row + bottom) > 128).filter(Boolean).length < 3) bottom--;
      const depth = Math.max(4, Math.round(sh / 10)), near = new Uint8Array(sw * sh);
      for (let y = bottom - depth; y <= bottom; y++) for (let x = 0; x < sw; x++) {
        if (alpha(x, row + y) <= 64) continue;
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < sw && ny < sh) near[ny * sw + nx] = 1;
        }
      }
      for (let cel = 1; cel < frames - 1; cel++) {
        let away = 0, ink = 0;
        for (let y = bottom - depth; y <= Math.min(sh - 1, bottom + 2); y++) for (let x = 0; x < sw; x++) {
          const a = alpha(cel * sw + x, row + y);
          ink += a;
          if (!near[y * sw + x]) away += a;
        }
        expect(away / ink, `${row ? 'back' : 'front'} cel ${cel}`).toBeLessThan(RECOIL_STRAY[type] ?? 0.2);
      }
    }
    // Reduced motion, and a missing atlas, keep the older recoil.
    Object.assign(e, { fx: 0, fy: 1, travel: 0 });
    motion.reduced = true;
    try { expect(draw(0, HIT_REACTION_SECONDS / 2).cel.key).toBe('defense_mob_poses'); } finally { motion.reduced = false; }
    const sheet = assets.get(key)!;
    assets.delete(key);
    try { expect(draw(0, HIT_REACTION_SECONDS / 2).cel.key).toBe('defense_mob_poses'); } finally { assets.set(key, sheet); }
  });
});
