import { daylightAfter, hasDaylight } from './calendar';
import type { Enemy, SimEvent } from './night';
import { SECTOR_IDS, type Cost, type GameState, type SectorId } from './types';
import { gain, spend } from './yard';
import { tonightPlan } from './week';

export const rigs = {
  wire: { stops: 'runner', cost: { springs: 1, wire: 1 } },
  chimes: { stops: 'dog', cost: { scrap: 1, wire: 1 } },
} as const satisfies Record<string,{ stops: string; cost: Cost }>;
export type Rig = keyof typeof rigs;
type Watch = { kind: Rig; sector: SectorId };
export type SetRig = Watch & { left: number; struckAt?: number };
export type HedgeCatch = Watch & { at: number };
export const holdSeconds = 3;
export type WatchReport = { rig: Watch | null; stopped: number; sprints: number; packs: number };
export type Burst = { entry: SectorId; stage: 'ready' | 'signal' | 'running'; left: number };
type Campaign = Pick<GameState,'flags'>;
export const charges = 3;
export const rigHours = .25;
export const watchEnabled = (night: number, s?: Campaign) =>
  s?.flags['week.version'] === 1 && night >= 2 && night <= 7;

export function watchFor(s: Campaign, night: number): Watch | null {
  const code = s.flags['watch.' + night];
  if (!code || !Number.isInteger(code) || code < 1 || code > 8 || !watchEnabled(night,s)) return null;
  return { kind: code <= 4 ? 'wire' : 'chimes', sector: SECTOR_IDS[(code-1)%4]! };
}

export function approachCounts(s: GameState) {
  const groups = tonightPlan(s.day, s).waves.flatMap(w => w.groups);
  return (sector: SectorId, kind: Rig) => groups.reduce((n,g) =>
    g.type === rigs[kind].stops && g.sector === sector ? n + g.count : n, 0);
}

export function prepareWatch(s: GameState, kind: Rig, sector: SectorId): GameState | null {
  if (s.phase !== 'day' || s.where !== 'home' || !watchEnabled(s.day,s) || watchFor(s,s.day)
    || !hasDaylight(s, rigHours) || !approachCounts(s)(sector,kind)) return null;
  const paid = spend(s.inventory, rigs[kind].cost);
  if (!paid.ok) return null;
  const code = SECTOR_IDS.indexOf(sector) + (kind === 'wire' ? 1 : 5);
  return { ...s, inventory: paid.value, hoursLeft: daylightAfter(s, rigHours), flags: { ...s.flags, ['watch.'+s.day]: code } };
}

/** Like the tins, a hedge rig can be taken down in the yard until dark.
 * An incident may have diverted the only runners away from this hedge. */
export function removeWatch(s: GameState): GameState | null {
  const rig = watchFor(s, s.day);
  if (!rig || s.phase !== 'day' || s.where !== 'home') return null;
  const { ['watch.' + s.day]: _removed, ...flags } = s.flags;
  return { ...s, flags, inventory: gain(s.inventory, rigs[rig.kind].cost), hoursLeft: s.hoursLeft + rigHours };
}

export function validWatchReport(value: WatchReport | undefined): boolean {
  if (!value || ![value.stopped,value.sprints,value.packs].every(n => Number.isSafeInteger(n) && n >= 0)) return false;
  return value.rig === null ? value.stopped === 0 : value.stopped <= charges &&
    (value.rig?.kind === 'wire' || value.rig?.kind === 'chimes') && SECTOR_IDS.includes(value.rig.sector);
}

const free = (e: Enemy) => e.alive && e.hp > 0 && !e.ebb && !e.lit && !e.dazzledFor && !e.nettedFor &&
  !e.stunnedFor && !e.lureFor && !e.crawlLog && e.action !== 'windup' && !e.waitFor && !e.shielded && !e.vault;

/** Each runner gets one start, each dog can take part in one pair. Lighting
 * the cue breaks the charge. The trap catches them before a dog can flank. */
export class HedgeWatch {
  private readonly report: WatchReport;
  private readonly alerts = new Set<'sprint' | 'pack'>();
  private struckAt: number | null = null;

  constructor(rig: Watch | null) {
    this.report = { rig, stopped: 0, sprints: 0, packs: 0 };
  }

  get installed(): SetRig | null {
    const { rig, stopped } = this.report;
    return rig && { ...rig, left: charges - stopped, ...(this.struckAt !== null && { struckAt: this.struckAt }) };
  }

  snapshot(): WatchReport { return { ...this.report }; }

  private signal(cue: 'sprint' | 'pack', sector: SectorId, events: SimEvent[]) {
    if (this.alerts.has(cue)) return;
    this.alerts.add(cue);
    events.push({ type: 'hedge', cue, sector });
  }

  enter(e: Enemy, entry: SectorId, time: number, events: SimEvent[]) {
    if (e.type !== 'runner' && e.type !== 'dog') return;
    const { rig, stopped } = this.report;
    if (rig?.sector === entry && rigs[rig.kind].stops === e.type && stopped < charges) {
      this.report.stopped++;
      this.struckAt = time;
      e.hedgeCatch = { ...rig, at: time };
      e.stunnedFor = Math.max(holdSeconds, e.stunnedFor);
      // One warning per behaviour, but the mechanism fires on every catch.
      events.push({ type: 'hedge', cue: rig.kind, sector: entry, left: charges - this.report.stopped });
    } else e.burst = { entry, stage: 'ready', left: 0 };
  }

  tick(e: Enemy, dt: number) {
    const b = e.burst;
    if (!b || b.stage === 'ready') return;
    b.left -= dt;
    if (!free(e) || (b.stage === 'running' && b.left <= 0)) delete e.burst;
  }

  holdForSignal(e: Enemy, enemies: readonly Enemy[], events: SimEvent[]): boolean {
    const b = e.burst;
    if (!b || b.stage === 'running' || !free(e) || e.travel < 2.5 || e.action === 'attack') return false;
    const dog = e.type === 'dog';
    const partner = dog && enemies.find(other => other !== e && other.type === 'dog' &&
      other.burst?.stage === 'ready' && free(other) && other.action !== 'attack' &&
      Math.hypot(e.x-other.x,e.y-other.y) <= 6.5);
    if (dog && !partner) {
      if (b.stage === 'signal') delete e.burst;
      return false;
    }
    if (b.stage === 'ready') {
      b.stage = 'signal';
      b.left = .6;
      this.signal(dog ? 'pack' : 'sprint', b.entry, events);
    }
    if (b.left > 0) {
      e.action = 'idle';
      return true;
    }
    b.stage = 'running';
    b.left = 2;
    if (partner && partner.burst) {
      partner.burst.stage = 'running';
      partner.burst.left = b.left;
      this.report.packs++;
    } else this.report.sprints++;
    return false;
  }
}
