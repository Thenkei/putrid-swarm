import { ENTRIES, sectorOf } from '../core/map';
import type { Enemy } from '../core/night';
import type { SectorId } from '../core/types';
import { audio, type Sfx } from '../engine/audio';
import { footstepSound } from '../render/hero-approach';
import { infectedStep } from '../render/infected';
import { project, type Point, type View } from '../render/projection';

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

  reset(): void { this.last = undefined; }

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
    if (!nearest) return this.reset();
    const phase = infectedStep(nearest);
    if (phase === undefined) return this.reset();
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
