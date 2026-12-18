import { NIGHT_LEAD_IN } from './data/waves';
import { NightSim, type SimEvent } from './night';
import { SECTOR_IDS, type SectorId, type YardState } from './types';
import type { Trail } from './yard-forecast';

export const DRILL_SIZE = 3;
export const DRILL_STEP = 1 / 60;
type Phase = 'ready' | 'running' | 'paused' | 'aim' | 'reached' | 'clear' | 'timeout';

/** A repeatable practice file, not a forecast of the night's waves. Nothing here
 * receives the campaign, its random seed, its journal or the player's storage. */
export class YardDrill {
  readonly sim: NightSim;
  readonly trail: Trail;
  phase: Phase = 'ready';
  door: SectorId | null = null;
  aim: number | null = null;
  guided = true;
  private coached = false;
  private readonly impacts: SimEvent[] = [];
  stopped = 0;
  missed = false;

  constructor(private readonly yard: YardState, readonly sector: SectorId) {
    this.trail = { sector, type: 'shambler', approach: 'file' };
    const group = { ...this.trail, count: DRILL_SIZE, every: 1.65, delay: 0 };
    const practice = { breath: 0, hold: 0, dawn: 55, waves: [{ groups: [group] }] };
    this.sim = new NightSim(practice, yard, 0);
    this.sim.time = NIGHT_LEAD_IN;
  }

  get finished() { return this.phase === 'clear' || this.phase === 'reached' || this.phase === 'timeout'; }

  play() {
    if (this.finished) return;
    this.aim = null;
    this.phase = 'running';
  }

  pause() {
    if (this.phase === 'running') this.phase = 'paused';
  }

  fire(id: number): boolean {
    if (this.phase !== 'running' && this.phase !== 'aim') return false;
    if (this.aim !== null && this.aim !== id) return false;
    if (!this.sim.manualDevicesIn(this.sector).some(device => device.id === id)) return false;
    if (!this.sim.trigger(id).ok) return false;
    if (this.sim.device(id)?.type === 'log') this.missed = false;
    this.play();
    return true;
  }

  /** Match the desk's timing: a log hit is visible when the timber reaches its target. */
  step(): SimEvent[] {
    if (this.phase !== 'running') return [];
    const sim = this.sim;
    sim.step(DRILL_STEP);
    this.impacts.push(...sim.drainEvents());
    const due: SimEvent[] = [];
    for (let i = 0; i < this.impacts.length;) {
      const event = this.impacts[i]!;
      if (event.showAt !== undefined && event.showAt > sim.time) { i++; continue; }
      this.impacts.splice(i, 1);
      due.push(event);
      if (event.type === 'enemy_dead') this.stopped++;
      if (event.type === 'log_contact') this.missed = !event.target;
      if (event.type === 'entered') this.door = event.sector;
    }
    // Continuous blows do not emit a hit event. Stop at first contact, not at a breach.
    this.door ??= SECTOR_IDS.find(s => sim.barricades[s].hp < this.yard.barricades[s].hp) ?? null;
    if (this.door) this.phase = 'reached';
    else if (sim.outcome !== 'ongoing') this.phase = this.stopped === DRILL_SIZE ? 'clear' : 'timeout';
    else if (!this.coached && this.guided) {
      const log = sim.manualDevicesIn(this.sector).find(d => d.type === 'log' && sim.opportunity(d.id).now);
      if (log) {
        this.coached = true;
        this.aim = log.id;
        this.phase = 'aim';
      }
    }
    return due;
  }
}
