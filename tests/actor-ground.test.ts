import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { mopedPath } from '../src/core/epics';
import { SECTOR_IDS, type EnemyTypeId } from '../src/core/types';
import { drawFallen } from '../src/render/infected';
import blastLayout from '../src/render/moped-blast.json';
import { BLAST_CEL_TIMES, mopedBlastDrawable, mopedMount, SMOKE_FROM } from '../src/render/moped';
import { hitsMopedWreck } from '../src/render/moped-wreck';
import * as masks from '../src/render/painted-pixel';
import { depthOf, project, unproject, type Rot, type View } from '../src/render/projection';
import { windAt } from '../src/render/wind';

vi.mock('../src/engine/assets', () => ({
  sprite: (key: string) => key === 'defense_mob_poses' ? { w: 2688, h: 1584, img: {} }
    : key === 'epic_moped_art' ? { w: 480, h: 320, img: {} } : undefined,
}));
vi.mock('../src/render/shadows', () => ({ contactShadow() {} }));
vi.hoisted(() => vi.stubGlobal('Image', class { naturalWidth = 768; complete = true; }));
beforeAll(async () => {
  // Node has no canvas. For the skid hit test, read the cropped chassis and the
  // reflected lower tyre directly from the same painting as the browser.
  const pixels = await sharp('public/assets/sprites/epic_moped_art.webp')
    .resize(480, 320, { fit: 'fill' }).ensureAlpha().raw().toBuffer();
  const ink = {
    beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, clip() {}, drawImage() {},
    fillRect() {}, translate() {}, save() {}, scale() {}, ellipse() {}, restore() {}, arc() {}, fill() {},
    createLinearGradient: () => ({ addColorStop() {} }),
  };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ink }) });
  vi.spyOn(masks, 'paintedSource').mockImplementation((source, u, v) => {
    const wheel = (source as HTMLCanvasElement).width === 160;
    const x = Math.floor(wheel ? 401 + (u - .5) * 160 : u * 370);
    const y = Math.floor(wheel ? 232 + Math.abs(v - .5) * 160 : v * 320);
    return x >= 0 && x < 480 && y >= 0 && y < 320 && pixels[(y * 480 + x) * 4 + 3]! > 64;
  });
});
afterAll(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const camera = (rot: Rot): View => ({ rot, zoom: rot ? 1.48 : .72, cx: 13, cy: 8, x: 32, y: 40, w: 920, h: 550 });
const sides = [0, 1] as const;

describe('actor and vehicle contacts under a camera turn', () => {
  it.each(SECTOR_IDS)('keeps both moped tyres on the %s track at the same world coordinates', async sector => {
    const { data, info } = await sharp('public/assets/sprites/epic_moped_art.webp')
      .resize(480, 320, { fit: 'fill' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const [from, to] = mopedPath(sector);
    const contacts = sides.map(rot => {
      const v = camera(rot), root = project(v, from.x, from.y), end = project(v, to.x, to.y);
      const [a, b, , , e, f] = mopedMount(Math.atan2(end.y - root.y, end.x - root.x), true);
      return [86, 401].map(x => {
        let y = 319;
        while (y >= 0 && data[(y * info.width + x) * 4 + 3]! < 160) y--;
        const u = -31 + x * 62 / 480, w = -34 + y * 41.33 / 320;
        const result = unproject(v, root.x + (a * u + e) * v.zoom, root.y + (b * u + w + f) * v.zoom);
        const distance = Math.hypot(to.x - from.x, to.y - from.y);
        expect(Math.abs((result.gx - from.x) * (to.y - from.y) - (result.gy - from.y) * (to.x - from.x)) / distance).toBeLessThan(.025);
        return result;
      });
    });
    for (const [i, contact] of contacts[0]!.entries()) {
      expect(Math.hypot(contact.gx - contacts[1]![i]!.gx, contact.gy - contacts[1]![i]!.gy)).toBeLessThan(.04);
    }
  });

  it.each(SECTOR_IDS)('keeps the freed wheel inspectable on the %s skid', sector => {
    const [from, end] = mopedPath(sector);
    const distance = Math.hypot(end.x - from.x, end.y - from.y);
    const wreck = { x: end.x + 1.05 * (end.x - from.x) / distance, y: end.y + 1.05 * (end.y - from.y) / distance };
    for (const rot of sides) {
      const v = camera(rot), root = project(v, wreck.x, wreck.y), start = project(v, from.x, from.y);
      const angle = Math.atan2(root.y - start.y, root.x - start.x);
      const x = root.x + 20 * Math.cos(angle) * v.zoom, y = root.y + (20 * Math.sin(angle) - 12 * .36) * v.zoom;
      expect(hitsMopedWreck(v, sector, x, y)).toBe(true);
      // A gap between two spokes at (440,265) in the original painting.
      const turn = 7 * 6.5, sx = 39.5 * 24 / 160, sy = 33.5 * 24 / 160;
      const gapX = (sx * Math.cos(turn) - sy * Math.sin(turn)) * Math.sign(Math.cos(angle));
      const gapY = (sx * Math.sin(turn) + sy * Math.cos(turn)) * .36;
      expect(hitsMopedWreck(v, sector, x + gapX * v.zoom, y + gapY * v.zoom)).toBe(false);
      expect(hitsMopedWreck(v, sector, x + 22 * Math.cos(angle) * v.zoom, y + 22 * Math.sin(angle) * v.zoom)).toBe(false);
    }
  });

  it('sorts fire and smoke at impact and keeps the ground flash below the gate mailbox', async () => {
    const path = mopedPath('portail'), impact = path[1];
    const ride = { sector: 'portail' as const, path, impact, start: 0, blastAt: 1, departed: true,
      hit: new Set<number>(), bladeKills: 0, blastKills: 0 };
    // Every painted cel stands its fire on one foot point of its cell (tools/moped-blast.py); the smoke rises in the painting.
    const { columns, footX, footY } = blastLayout;
    const atlas = await sharp('src/render/epic-moped-blast-cels.webp').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const inkOf = (left: number, top: number, sw: number, sh: number) => {
      let mass = 0, px = 0, py = 0;
      for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
        const ink = atlas.data[((top + y) * atlas.info.width + left + x) * 4 + 3]!;
        mass += ink; px += x * ink; py += y * ink;
      }
      return { mass, x: px / mass, y: py / mass };
    };
    const seen = new Set<number>();
    // Where the drawn ink sits against the impact point, in painting units, per age and camera side.
    const ink = new Map<number, { x: number; height: number }[]>();
    const ages = [.02, .2, .62, 1.05, 1.6, 1.7, 2.5];
    for (const age of ages) for (const rot of sides) {
      const v = { ...camera(rot), cx: impact.x, cy: impact.y }, centre = project(v, impact.x, impact.y);
      let scaleX = 1, scaleY = 1, tx = 0, ty = 0;
      const stack: [number, number, number, number][] = [];
      let groundFills = 0, paintedCels = 0, mass = 0, inkX = 0, inkY = 0;
      const ctx = { globalAlpha: 1, fillRect() { groundFills++; }, createRadialGradient: () => ({ addColorStop() {} }),
        save() { stack.push([scaleX, scaleY, tx, ty]); }, restore() { [scaleX, scaleY, tx, ty] = stack.pop()!; },
        translate(x: number, y: number) { tx += scaleX * x; ty += scaleY * y; }, scale(x: number, y: number) { scaleX *= x; scaleY *= y; },
        drawImage(_: unknown, left: number, top: number, sw: number, sh: number, x: number, y: number, w: number, h: number) {
          paintedCels++;
          const cel = left / sw + columns * top / sh;
          const breeze = windAt(ride.blastAt + age - .18, impact.x, impact.y, .41, 0);
          const drift = Math.max(0, age - BLAST_CEL_TIMES[SMOKE_FROM]!) * (3 + breeze * 18);
          expect(Math.abs((tx + scaleX * (x + footX * w / sw) - centre.x) / v.zoom - (rot ? -drift : drift))).toBeLessThan(4);
          expect(Math.abs((ty + scaleY * (y + footY * h / sh) - centre.y) / v.zoom)).toBeLessThan(3);
          const painted = inkOf(left, top, sw, sh), weight = painted.mass * ctx.globalAlpha;
          mass += weight;
          inkX += weight * (tx + scaleX * (x + painted.x * w / sw));
          inkY += weight * (ty + scaleY * (y + painted.y * h / sh));
          seen.add(cel);
        } };
      const blast = mopedBlastDrawable(ctx as unknown as CanvasRenderingContext2D, v, ride, 1 + age)!;
      const mailboxDepth = depthOf(rot, 12.5, 19.5);
      expect(blast.depth < mailboxDepth).toBe(rot === 0);
      blast.drawGround();
      expect(groundFills).toBe(age < 1.1 ? 1 : 0);
      expect(paintedCels).toBe(0);
      blast.draw();
      expect(paintedCels).toBeGreaterThan(0);
      ink.set(age, [...(ink.get(age) ?? []), { x: (inkX / mass - centre.x) / v.zoom, height: (centre.y - inkY / mass) / v.zoom }]);
    }
    // The flash, the fireball, the fire sinking, the smoke dissolving from cel to cel, and the last wisp.
    expect([...seen].sort((a, b) => a - b)).toEqual([0, 3, 6, 8, 10, 11, 14]);
    const heights = ages.map(age => ink.get(age)![0]!.height);
    for (let i = 1; i < heights.length; i++) expect(heights[i]!, `ink at ${ages[i]} s`).toBeGreaterThan(heights[i - 1]!);
    expect(heights.at(-1)!).toBeGreaterThan(3 * heights[1]!);
    for (const age of ages) {
      const [front, back] = ink.get(age)!;
      // Turning the camera mirrors the plume about the impact point; it does not move it up or down.
      expect(Math.abs(front!.x + back!.x)).toBeLessThan(.5);
      expect(Math.abs(front!.height - back!.height)).toBeLessThan(.5);
    }
    // By the end the smoke has left on the wind, downwind on one side and mirrored on the other.
    const breeze = windAt(ride.blastAt + 2.5 - .18, impact.x, impact.y, .41, 0);
    expect((2.5 - BLAST_CEL_TIMES[SMOKE_FROM]!) * (3 + breeze * 18)).toBeGreaterThan(4);
  });

  it('draws the settled silhouettes over the same patch for every species from both sides', async () => {
    const types: EnemyTypeId[] = ['shambler', 'runner', 'brute', 'dog', 'boar', 'deer', 'mower', 'mechanic', 'mail', 'chief', 'mayor'];
    const { data, info } = await sharp('public/assets/sprites/defense_mob_poses.webp').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    for (const type of types) {
      const footprints = sides.map(rot => {
        const v = camera(rot);
        let sx = 1, sy = 1, tx = 0, ty = 0;
        let foot = { gx: Infinity, gy: Infinity };
        const ctx = { save() {}, restore() {}, translate(x: number, y: number) { tx += sx * x; ty += sy * y; },
          scale(x: number, y: number) { sx *= x; sy *= y; },
          drawImage(_: unknown, left: number, top: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number) {
            let px = 0, py = 0, mass = 0;
            for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
              const ink = data[((top + y) * info.width + left + x) * 4 + 3]!;
              if (ink < 128) continue;
              mass += ink; px += x * ink; py += y * ink;
            }
            foot = unproject(v, tx + sx * (dx + dw * px / (sw * mass)), ty + sy * (dy + dh * py / (sh * mass)));
          } };
        drawFallen(ctx as unknown as CanvasRenderingContext2D, v, { time: 5, night: false },
          { type, id: 5, x: 8.5, y: 13.5, fx: 1, fy: 0, age: 1.5 });
        return foot;
      });
      expect(Math.hypot(footprints[0]!.gx - footprints[1]!.gx, footprints[0]!.gy - footprints[1]!.gy), type).toBeLessThan(.055);
    }
  });
});
