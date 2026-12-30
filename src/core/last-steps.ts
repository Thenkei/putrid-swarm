import { DOOR_REACH } from '../house-layout';
import { COMBAT, DEVICES } from './data/devices';
import { BOSS } from './data/enemies';
import { ENTRIES, idx, SPAWN_CELLS } from './map';
import { smoothstep } from './math';
import type { Enemy, NightSim, SimEvent } from './night';
import { computeField, nextStep, type Field } from './pathing';
import { SECTOR_IDS, type EnemyTypeId, type SectorId } from './types';

// The night is settled the instant the light comes or the house falls, and so is everything the morning will read of it:
// the simulation stops there (core/night.ts). The cameras stay on for a few seconds more. At dawn whoever is left in the
// yard gives up, one after the other, and goes back to the trees; once the house has fallen they keep coming, and go in.
// Nobody is hurt, nothing is struck and none of it is counted: only the places of the infected change here.

/** Not everyone understands at once: seconds before the first of them stops, and between the first and the last. */
const GIVING_UP = { first: 0.25, spread: 1 } as const;
/** How long he stands there, done with what he was doing, before he turns round. */
const STANDSTILL = 0.45;
/** Seconds to come to a stop, and to get under way again. */
const EASE = 0.4;
/** Nobody runs home. Cells a second at the most. */
const STROLL = { walker: 1.1, animal: 1.9 } as const;
const ANIMALS: readonly EnemyTypeId[] = ['dog', 'boar', 'deer'];
/** A blow already raised comes down this much faster than it went up. */
const LOWERING = 1.8;

/** Spreads consecutive arrivals evenly between 0 and 1. */
const turnOf = (id: number): number => (id * 0.618034) % 1;

export class LastSteps {
  /** Palisades and raised barriers, as the night left them. */
  private readonly shut: ReadonlySet<number>;
  private readonly fields = new Map<string, Field>();
  /** How fast each of them was going as the light came. */
  private readonly paces = new Map<number, number>();
  private age = 0;

  constructor(private readonly sim: NightSim, private readonly lost: boolean) {
    this.shut = new Set(sim.devices
      .filter(d => d.state !== 'broken' && (DEVICES[d.type].blocks || (d.type === 'barrier' && d.state === 'active')))
      .map(d => idx(d.x, d.y)));
    if (lost) return;
    for (const e of sim.enemies) {
      // It is over for them as it is for the stragglers of a spent wave: no blow is coming, and nobody is counting theirs.
      e.ebb = true;
      e.hp = e.def.hp;
      this.paces.set(e.id, e.moveSpeed);
    }
  }

  /** Returns those the lot has seen the last of in this step: gone into the trees, or in through a door left open. */
  step(dt: number): SimEvent[] {
    this.age += dt;
    const gone: SimEvent[] = [];
    for (const e of this.sim.enemies) {
      if (!e.alive) continue;
      recover(e, dt);
      const doing = e.action;
      const exit = e.nettedFor > 0 || e.stunnedFor > 0 ? undefined : this.lost ? this.comeIn(e, dt) : this.goHome(e, dt);
      e.actionSeconds = e.action === doing ? e.actionSeconds + dt : 0;
      if (!exit) continue;
      gone.push(exit);
      e.alive = false;
    }
    this.sim.separate();
    return gone;
  }

  private goHome(e: Enemy, dt: number): SimEvent | undefined {
    const since = this.age - GIVING_UP.first - GIVING_UP.spread * turnOf(e.id);
    if (e.windup > 0) {
      lower(e, dt);
    } else if (since < 0) {
      if (e.action === 'walk' || e.action === 'charge') this.follow(e, this.toDoor(doorOf(e)), (this.paces.get(e.id) ?? 0) * (1 - smoothstep(-EASE, 0, since)), dt);
    } else if (since < STANDSTILL) {
      letGo(e);
    } else {
      letGo(e);
      const pace = Math.min(e.def.speed, ANIMALS.includes(e.type) ? STROLL.animal : STROLL.walker);
      const field = this.home(Boolean(e.def.jumps));
      // Even if the light found him there, standing still: the trees are a few steps further, and he has to take them.
      if (field[idx(Math.floor(e.x), Math.floor(e.y))] === 0) return { type: 'left', enemy: { ...e, moveSpeed: pace } };
      this.follow(e, field, pace * smoothstep(0, EASE, since - STANDSTILL), dt);
    }
    return undefined;
  }

  private comeIn(e: Enemy, dt: number): SimEvent | undefined {
    const sector = doorOf(e), entry = ENTRIES[sector];
    if (Math.hypot(e.x - entry.x - 0.5, e.y - entry.y - 0.5) <= DOOR_REACH) {
      if (this.sim.barricades[sector].hp <= 0) return { type: 'crossed', sector, enemy: { ...e } };
      if (e.action === 'walk' || e.action === 'charge') e.action = 'idle';
    } else if (e.action === 'walk' || e.action === 'crawl' || e.action === 'charge') {
      this.follow(e, this.toDoor(sector), e.moveSpeed, dt);
    }
    // The blow on its way when the house fell is his last: there is nothing left to break open.
    if (e.windup > 0) {
      e.windup = Math.max(0, e.windup - dt);
      if (e.windup === 0) e.action = 'idle';
    }
    return undefined;
  }

  /** One pace along a field. Whoever has no way through stays where he is. */
  private follow(e: Enemy, field: Field, pace: number, dt: number): void {
    const cx = Math.floor(e.x), cy = Math.floor(e.y);
    const next = Number.isFinite(field[idx(cx, cy)]) ? nextStep(field, cx, cy, e.def.jumps ? undefined : this.shut) : null;
    if (!next) {
      e.action = 'idle';
      return;
    }
    const dx = next.x + 0.5 + e.offsetX * 0.6 - e.x, dy = next.y + 0.5 + e.offsetY * 0.6 - e.y;
    const left = Math.hypot(dx, dy);
    if (left < 1e-4 || pace <= 0) return;
    if (this.shut.has(idx(next.x, next.y)) && !(e.vault && e.travel < e.vault.start + e.vault.length)) {
      e.vault = { start: e.travel, length: left + 0.52 };
    }
    if (e.action !== 'charge') e.action = 'walk';
    const walked = Math.min(left, pace * dt);
    e.moveSpeed = pace;
    e.travel += walked;
    e.x += dx / left * walked;
    e.y += dy / left * walked;
    e.fx = dx / left;
    e.fy = dy / left;
  }

  /** The way back to the nearest trees, wherever he came from. */
  private home(jumps: boolean): Field {
    return this.field(`home:${jumps}`, () => computeField(SECTOR_IDS.flatMap(sector => SPAWN_CELLS[sector]),
      jumps ? { costly: this.shut, costlyPenalty: 3 } : { blocked: this.shut }));
  }

  private toDoor(sector: SectorId): Field {
    return this.field(sector, () => computeField(ENTRIES[sector], { blocked: this.shut }));
  }

  private field(key: string, compute: () => Field): Field {
    let field = this.fields.get(key);
    if (!field) this.fields.set(key, field = compute());
    return field;
  }
}

/** The Mower has his own idea of which door is next. */
const doorOf = (e: Enemy): SectorId => (e.type === 'mower' && e.boss ? e.boss.sector : e.target);

/** What he was going through runs its course: a hit, a net, a swing of a log. */
function recover(e: Enemy, dt: number): void {
  e.hitFlash = Math.max(0, e.hitFlash - dt);
  e.blowRecovery = Math.max(0, e.blowRecovery - dt);
  e.nettedFor = Math.max(0, e.nettedFor - dt);
  if (e.nettedFor === 0) delete e.netCatch;
  e.stunnedFor = Math.max(0, e.stunnedFor - dt);
  if (e.stunnedFor === 0) delete e.hedgeCatch;
  if (e.nettedFor > 0 || e.stunnedFor > 0) return;
  if (e.hitFlash === 0) delete e.hitCrawlDepth;
  if (e.action !== 'crawl') e.crawlDepth = Math.max(0, e.crawlDepth - dt / COMBAT.logCrawlLowerSeconds);
}

function lower(e: Enemy, dt: number): void {
  e.windup += dt * LOWERING;
  // The clock of the gesture runs backwards; the step adds `dt` to it afterwards.
  e.actionSeconds = Math.max(0, e.actionSeconds - dt * (LOWERING + 1));
  if (e.windup < e.def.windupSeconds) return;
  e.windup = 0;
  e.action = 'idle';
}

/** Hands off the boards, the machine stopped, the speech left where it was. */
function letGo(e: Enemy): void {
  if (e.action !== 'walk') e.action = 'idle';
  e.gripTarget = null;
  e.crawlLog = null;
  e.lureDevice = null;
  e.lureFor = e.hasteFor = 0;
  e.shielded = false;
  delete e.burst;
  if (!e.boss) return;
  e.boss.phase = 'home';
  // The Chief puts his watch and his whistle away: there is no eleventh second left to count.
  if (e.type === 'chief') e.boss.ability = BOSS.chief.whistleEvery / 2;
}
