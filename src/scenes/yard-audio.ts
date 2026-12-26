import { ENTRIES, sectorOf } from '../core/map';
import type { Enemy, NightSim } from '../core/night';
import type { SectorId } from '../core/types';
import { audio, type Sfx } from '../engine/audio';
import { THRESHOLDS, VISIBLE_DOORS } from '../house-layout';
import type { DefenseMotion } from '../render/defenses';
import { footstepSound } from '../render/hero-approach';
import { infectedStep } from '../render/infected';
import { inView, project, type Point, type View } from '../render/projection';

/** Pan within the picture itself, including when a camera faces the opposite
 * way. Keep remote sounds audible in mono and conceal bearings on a dead feed. */
export function yardSound(view: View, source: Point, sound: Sfx, volume = 1, rate = 1,
  feed: 'live' | 'remote' | 'lost' = 'live'): void {
  const p = project(view, source.x, source.y);
  const side = 2 * (p.x - view.x) / view.w - 1;
  const distance = Math.max(Math.abs(side), Math.abs(2 * (p.y - view.y) / view.h - 1));
  const remote = feed !== 'live' || distance > 1;
  const pan = Math.max(-1, Math.min(1, side)) * (feed === 'lost' ? 0 : remote ? .32 : .72);
  const level = remote ? .74 : 1 - .09 * distance;
  audio.play(sound, volume * level, rate, 0, remote ? { pan, lowpass: 1700 } : { pan });
}

/** Follow just the nearest moving gait on the live microphone. Switching
 * subjects, pausing, a vault or a snare cannot manufacture a footfall. */
export class NightTreads {
  private last: { id: number; phase: number; travel: number; sector: SectorId } | undefined;
  private board: { target: number | SectorId; load: number; armed: boolean; at: number } | undefined;
  private nextStrain = 0;

  reset(): void {
    this.last = undefined;
    this.board = undefined;
  }

  /** Listen to the strongest visible timber, once as the pull peaks.
   * DefenseMotion already sums attackBeat along each rail, including
   * opposed pushes. Heavy telegraphed hits have their own impact cues. */
  strain(sim: Pick<NightSim, 'time' | 'enemies' | 'device' | 'cameraLost' | 'awayFromDesk'>,
    sector: SectorId, view: View, motion: DefenseMotion) {
    if (sim.cameraLost === sector || sim.awayFromDesk || !VISIBLE_DOORS[view.rot].includes(sector)) {
      this.board = undefined;
      return;
    }
    let best: { target: number | SectorId; source: Point; load: number } | undefined;
    for (const e of sim.enemies) {
      const target = e.gripTarget;
      if (target === null || !e.alive || e.action !== 'attack' || e.def.boss || e.def.windupSeconds ||
          e.hitFlash > 0 || e.stunnedFor > 0 || e.nettedFor > 0 ||
          sectorOf(Math.floor(e.x), Math.floor(e.y)) === sim.cameraLost) continue;
      const wear = motion.at(target);
      if (!wear || wear.hp <= 0) continue;
      let source: Point;
      if (typeof target === 'number') {
        const d = sim.device(target);
        if (!d || sectorOf(d.x, d.y) !== sector || !(d.type === 'fence' || (d.type === 'barrier' && d.state === 'active'))) continue;
        source = { x: d.x + .5, y: d.y + .5 };
      } else {
        if (target !== sector) continue;
        source = { x: THRESHOLDS[target].gx, y: THRESHOLDS[target].gy };
      }
      const low = typeof target === 'string' && e.type === 'dog';
      const load = low ? Math.hypot(wear.lowPullX, wear.lowPullY) : Math.hypot(wear.pullX, wear.pullY);
      if (best && load <= best.load) continue;
      const p = project(view, source.x, source.y);
      if (inView(view, p.x, p.y)) best = { target, source, load };
    }
    const before = this.board;
    if (!best) {
      this.board = undefined;
      return;
    }
    const { target, source, load } = best;
    // Arriving on an already bent rail is silent. It has to relax first.
    const same = before?.target === target;
    const armed = load < .24 || (same && before.armed);
    this.board = { target, load, armed, at: sim.time };
    if (!same || !before.armed || before.load < .56 || load > before.load || sim.time <= before.at) return;
    this.board.armed = false;
    if (sim.time < this.nextStrain) return;
    this.nextStrain = sim.time + 1.65;
    return { source, sound: 'rail_creak' as const, level: .12 + .29 * before.load, rate: 1.42 - .42 * before.load };
  }

  sample(enemies: readonly Enemy[], sector: SectorId) {
    const door = ENTRIES[sector];
    let nearest: Enemy | undefined;
    let distance = 6 ** 2;
    for (const e of enemies) {
      if (!e.alive || e.def.boss || e.fileRank || e.hitFlash > 0 || e.stunnedFor > 0 || e.nettedFor > 0 ||
          (e.action !== 'walk' && e.action !== 'charge') || (e.vault && e.travel < e.vault.start + e.vault.length)) continue;
      const d = (e.x - door.x - .5) ** 2 + (e.y - door.y - .5) ** 2;
      if (d >= distance || sectorOf(Math.floor(e.x), Math.floor(e.y)) !== sector) continue;
      nearest = e;
      distance = d;
    }
    const phase = nearest && infectedStep(nearest);
    if (!nearest || phase === undefined) {
      this.last = undefined;
      return;
    }
    const before = this.last;
    this.last = { id: nearest.id, phase, travel: nearest.travel, sector };
    if (!before || before.id !== nearest.id || before.sector !== sector ||
        phase >= before.phase || nearest.travel <= before.travel) return;
    const weight = nearest.type === 'brute' || nearest.type === 'boar' ? 1 : nearest.type === 'shambler' ? .6 : .25;
    const level = (.10 + .14 * weight) * (1 - .7 * distance / 36);
    const rate = 1.21 - .47 * weight + .04 * Math.sin(nearest.id);
    return { source: nearest, sound: footstepSound(nearest), level, rate };
  }
}
