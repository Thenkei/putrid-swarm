import type { SectorId } from './types';
import { smoothstep } from './math';

const moments = {
  3: { kind: 'breath', start: 2.7, length: 4.4 },
  5: { kind: 'visitor', start: 6.1, length: 4.1 },
  7: { kind: 'double', start: 4.4, length: 5.2 },
} as const;

const opposite = { portail: 'arriere', arriere: 'portail', grange: 'verger', verger: 'grange' } as const;

export interface Afterimage {
  kind: 'breath' | 'visitor' | 'double';
  sector: SectorId;
  age: number;
  length: number;
}

/** One exposure on a physical channel. Switching away leaves it on the thumbnail.
 * Never consumes a simulation random number, creates a contact or takes control. */
export class MonitorMemory {
  private readonly moment;
  private first?: SectorId;
  private spent = false;
  private elapsed = -1;
  constructor(night: number) {
    this.moment = night === 3 || night === 5 || night === 7 ? moments[night] : null;
  }

  update(time: number, watching: SectorId, clear: boolean): 'breath' | 'knock' | 'end' | undefined {
    const m = this.moment;
    if (!m || this.spent || time < m.start) return;
    const age = time - m.start;
    if (!clear || age >= m.length) {
      this.spent = true;
      return this.first ? 'end' : undefined;
    }
    this.first ??= watching;
    const previous = this.elapsed;
    this.elapsed = age;
    if (m.kind === 'breath' && (previous < 0 || (previous < 1.65 && age >= 1.65))) return 'breath';
    if (m.kind === 'visitor' && (previous < 0 || (previous < .86 && age >= .86))) return 'knock';
  }

  get active() { return !!this.first && !this.spent; }

  on(sector: SectorId): Afterimage | undefined {
    if (!this.moment || this.spent || !this.first) return;
    const { kind, length } = this.moment;
    if (sector !== this.first && (kind !== 'double' || sector !== opposite[this.first])) return;
    return { kind, sector, age: this.elapsed, length };
  }
}

/** The changed framing belongs to the view itself, so hit testing follows it too. */
export function displaced(image: Afterimage | undefined, still: boolean): number {
  if (still || image?.kind !== 'breath') return 0;
  return smoothstep(2.35, 2.58, image.age) * (1 - smoothstep(3.76, 4.4, image.age));
}
