import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/game';
import { BARRICADE } from '../src/core/data/devices';
import { NightSim } from '../src/core/night';
import type { Facing } from '../src/core/types';
import layout from '../src/render/defense-breaks.json';
import blastLayout from '../src/render/moped-blast.json';
import { breakFrame, breakLength, breakRoute, DefenseMotion, deviceArt, type BreakStrip } from '../src/render/defenses';
import { BLAST_CEL_TIMES, BLAST_SECONDS, blastCelAt } from '../src/render/moped';

const [manifest] = Object.values(import.meta.glob<Record<string, { w: number; h: number }>>('../public/assets/manifest.json', { eager: true, import: 'default' })) as [Record<string, { w: number; h: number }>];
const strips = layout as Record<string, BreakStrip>;
const door = (pose: string) => `dev_barricade_${pose}`;

describe('doors and fences giving way', () => {
  it('ships every strip with its atlas and the state paintings it starts and ends on', () => {
    for (const strip of Object.values(strips)) {
      expect(manifest[strip.sprite], strip.sprite).toBeDefined();
      expect(manifest[strip.sprite]!.w).toBe(strip.columns * strip.cellW);
      expect(manifest[strip.sprite]!.h).toBe(Math.ceil(strip.frames / strip.columns) * strip.cellH);
      expect(strip.keys).toHaveLength(strip.frames);
      expect(strip.keys[0]).not.toBeNull();
      expect(strip.keys.at(-1)).not.toBeNull();
      for (const key of strip.keys) if (key) expect(manifest[key], key).toBeDefined();
    }
  });

  it('finds a painted way down from every sound state, in every view of the fence and for the door', () => {
    expect(breakRoute(door('resting'), door('triggered'))).toHaveLength(1);
    expect(breakRoute(door('armed'), door('triggered'))[0]!.strip.sprite).toBe('break_door_strip');
    // A blow that takes a sound door straight down plays the crack, then the fall.
    expect(breakRoute(door('resting'), door('broken')).map(leg => leg.strip.sprite)).toEqual(['break_door_crack', 'break_door_fall']);
    expect(breakRoute(door('armed'), door('broken')).map(leg => leg.strip.sprite)).toEqual(['break_door_strip', 'break_door_fall']);
    // Repairs go back up without a passage.
    expect(breakRoute(door('triggered'), door('resting'))).toEqual([]);
    expect(breakRoute(door('broken'), door('triggered'))).toEqual([]);
    for (const facing of [0, 1, 2, 3] as Facing[]) {
      for (const rot of [0, 1] as const) {
        const key = (pose: 'resting' | 'triggered' | 'broken') => deviceArt('fence', facing, pose, rot).key;
        for (const [from, to] of [['resting', 'triggered'], ['triggered', 'broken'], ['resting', 'broken']] as const) {
          expect(breakRoute(key(from), key(to)), `${facing}/${rot} ${from}→${to}`).toHaveLength(1);
        }
      }
    }
  });

  it('plays from the blow itself and hands over to the new painting', () => {
    for (const [from, to] of [['resting', 'triggered'], ['triggered', 'broken'], ['resting', 'broken']] as const) {
      const route = breakRoute(door(from), door(to));
      const first = breakFrame(route, 0)!;
      // The old painting was the frame before the blow; the new one is drawn as itself once the passage is over.
      expect(first.frame).toBe(route[0]!.from + 1);
      expect(first.strip.keys[first.frame]).toBeNull();
      expect(breakFrame(route, breakLength(route))).toBeNull();
      const last = breakFrame(route, breakLength(route) - 1e-6)!;
      expect(last.strip).toBe(route.at(-1)!.strip);
      expect(last.frame).toBe(route.at(-1)!.to - 1);
      expect(breakLength(route)).toBeLessThan(1);
    }
  });

  it('notes the change of painting on the sample that changes the health, so nothing waits on the drawing', () => {
    const sim = new NightSim(1, { ...newGame(42).yard, devices: [] }, 42);
    const motion = new DefenseMotion();
    motion.update(sim);
    const board = sim.barricades.portail;
    const max = BARRICADE.maxHp[board.level];
    sim.step(1 / 60);
    board.hp = Math.floor(max * 0.45);
    motion.update(sim);
    const wear = motion.at('portail')!;
    expect(wear.poseAt).toBe(sim.time);
    expect(wear.poseFrom).toBe(board.level === 1 ? 'armed' : 'resting');
    expect(wear.pose).toBe('triggered');
  });

  it('starts each passage on the very pixels of the painting it leaves', async () => {
    for (const [name, strip] of Object.entries(strips)) {
      const key = strip.keys[0]!;
      const atlas = await sharp(`public/assets/sprites/${strip.sprite}.webp`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const art = await sharp(`public/assets/sprites/${key}.webp`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const { width: w, height: h } = art.info;
      // The first cel holds its painting at an offset of `left, top` in painting units.
      const ox = Math.round(-strip.left * w / 200), oy = Math.round(-strip.top * h / 200);
      let diff = 0, ink = 0;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const a = (y * w + x) * 4, b = ((y + oy) * atlas.info.width + x + ox) * 4;
          if (art.data[a + 3]! < 200) continue;
          ink++;
          for (let c = 0; c < 4; c++) diff += Math.abs(art.data[a + c]! - atlas.data[b + c]!);
        }
      }
      expect(diff / ink / 4, name).toBeLessThan(6);
    }
  });
});

describe('the moped blast', () => {
  it('paints a cel for every moment and dissolves only the smoke', () => {
    expect(BLAST_CEL_TIMES).toHaveLength(blastLayout.frames);
    expect(blastCelAt(0)).toEqual({ cel: 0, next: 0, mix: 0 });
    let previous = -1;
    for (let t = 0; t < BLAST_SECONDS; t += 1 / 60) {
      const { cel, next, mix } = blastCelAt(t);
      expect(cel).toBeGreaterThanOrEqual(previous);
      previous = cel;
      // The fire is a flipbook: one painting at a time.
      if (cel < 7) expect(mix).toBe(0);
      expect(next - cel).toBeLessThanOrEqual(1);
    }
    expect(blastCelAt(BLAST_SECONDS - 0.01).cel).toBe(blastLayout.frames - 1);
  });
});
