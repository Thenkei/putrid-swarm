// The night defense simulation. One authoritative, deterministic state: cameras only look at it.
// Mutable on purpose (it steps 60 times a second); everything it reports back is a snapshot.

import { COMBAT, DEVICES, isAuto, isManual, isTrap } from './data/devices';
import { blocksCharge, doorPressure, mowerSpeed } from './door-pressure';
import { BOSS, ENEMIES, type EnemyDef } from './data/enemies';
import { BOSS_NIGHT } from './data/locations';
import { NightTracks, type CorridorEntry, type MopedHit, type MopedPass, type YardKill } from './night-tracks';
import { HedgeWatch, holdSeconds, watchEnabled, watchFor, type Burst, type HedgeCatch, type Rig } from './watch';
import { tonightPlan } from './week';
import { NIGHT_LEAD_IN, PACING, sirenPackFor, type NightPlan, type SirenSector, type SpawnGroup } from './data/waves';
import type { DefenseTake } from './cassette';
import { ENTRIES, GRID_H, GRID_W, LANES, SPAWN_CELLS, idx, inGrid, isStaticBlocked, sectorOf } from './map';
import type { CameraOutage } from './orchard';
import { RATTLE, fallsAtDusk, wireCrossing, type RattleWire } from './rattle';
import type { Ally } from './radio';
import { LAST_WATCH, obeysWhistle, type RelayWatch } from './last-watch';
import { CUB_REACHES_WOOD, planCubRun, type CubPose, type PackChoice } from './moon-pack';
import { computeField, doorFields, flankScore, FLANK_VARIATION, HornPaths, nextStep, walkingDoor, type Field } from './pathing';
import { MOON_NIGHT, MOON_WAVE, bladeContact, mopedLane, mopedPath, MOPED_BLAST_RADIUS, MOPED_EXIT_SECONDS, MOPED_RUN_SECONDS } from './epics';
import { createRng, type Rng } from './rng';
import { DOOR_REACH, doorFoot, doorStance } from '../house-layout';
import type { Cell, Decal, DeviceLoss, DeviceTypeId, EnemyTypeId, Facing, GroundContact, NeighborId, NightHighlight, NightReport, Result, SectorId, TrapSighting, WireFate, YardState } from './types';
import { SECTOR_IDS, err, ok } from './types';

export const NIGHT_STEP = 1 / 60;

export interface MopedForecast {
  /** Live actor IDs in order of contact, once even if both blades and blast connect. */
  readonly targets: readonly number[];
  /** Fatal trap contacts within the lane or blast area, before the moped gets them. */
  readonly traps: readonly ('spikes' | 'log' | 'barrier')[];
  readonly risksLetter: boolean;
}

export type DeviceRuntimeState = 'passive' | 'armed' | 'active' | 'rearming' | 'broken';

/** Only the latest activation is needed on the monitor. The sets stay in
 * the simulation, never in the yard or the saved morning report. */
export interface TrapActivation {
  readonly auto: boolean;
  readonly refused: boolean;
  readonly hits: number;
  kills: number;
  updatedAt: number;
  readonly contacts?: Set<number>;
}

export interface DeviceRuntime {
  readonly id: number;
  readonly type: DeviceTypeId;
  readonly x: number;
  readonly y: number;
  readonly facing: Facing;
  hp: number;
  state: DeviceRuntimeState;
  /** Seconds left in `active` or `rearming`. */
  timer: number;
  activation?: TrapActivation;
  /** The nearest shoulder caught by this release, recorded before any victim is shoved. */
  logTarget?: LogTarget;
}

interface LightDetours {
  readonly lights: readonly DeviceRuntime[];
  readonly fences: ReadonlySet<number>;
  readonly blocked: ReadonlySet<number>;
  readonly fields: Map<SectorId, Field | null>;
}

export type EnemyAction = 'walk' | 'crawl' | 'attack' | 'windup' | 'charge' | 'rev' | 'jam' | 'speech' | 'idle';

export const HIT_REACTION_SECONDS = 0.36;
export const BLOW_RECOVERY_SECONDS = 0.32;
/** How long a burst of flame from the doorstep keeps the infected slowed, as the floodlight does. */
export const FLAME_DAZZLE_SECONDS = 2.5;
/** One burst of the stove's lance: whoever walks or runs falls to it; a brute or a neighbour takes several. */
export const FLAME_BURST_DAMAGE = 70;
/** How far from a door the stove's own spit carries when its gas is opened in the doorway, in cells: the doorstep and its steps. */
export const DOORSTEP_SPIT_CELLS = 2.4;
/** Beyond the spit, how far its glare makes them give ground, and by how many cells. */
export const DOORSTEP_GLARE_CELLS = 5;
export const DOORSTEP_RECOIL_CELLS = 1.6;
/** Time from releasing the rope to the bottom of the timber's swing. */
export const LOG_CONTACT_SECONDS = 0.20;
/** How long a flinch at the lamp is left to settle before the edge of the beam can start another. */
export const GLARE_SETTLE_SECONDS = 0.64;

interface BossRuntime {
  phase: string;
  timer: number;
  sector: SectorId;
  laneIndex: number;
  waypoints: Cell[];
  knocks: number;
  ability: number;
  speechTarget: SectorId | null;
  /** He has done, once tonight, what he came to do: a bolt in him now drops him at once. */
  gesture?: true;
}

/**
 * What a crossbow bolt did: an infected dropped; a neighbour's first bolt planted in him (he stops, then walks on);
 * his second, marking him to fall once his gesture is done, or felling him at once; or nothing.
 */
export type BoltHit = 'killed' | 'planted' | 'marked' | 'felled' | 'none';
/** A neighbour takes two bolts to fall; an ordinary infected, one. */
export const NEIGHBOUR_BOLTS = 2;
/** How long the first bolt in a neighbour holds him where he stands, as a log's swing does but longer. */
export const BOLT_STOP_SECONDS = 10;
/** La Factrice turns from the door with the letter under it and falls a few strides down the lane. */
const MAIL_LANE_SECONDS = 0.6;

export interface Enemy {
  readonly id: number;
  readonly type: EnemyTypeId;
  readonly def: EnemyDef;
  x: number;
  y: number;
  /** Last movement direction in grid space, for sprite facing. */
  fx: number;
  fy: number;
  hp: number;
  target: SectorId;
  action: EnemyAction;
  /** The rig being crossed. A second, nearby log still sweeps this enemy from the side. */
  crawlLog: DeviceRuntime | null;
  /** 0 standing, 1 belly-down. Vulnerable while lowering or climbing back up. */
  crawlDepth: number;
  /** Animation clocks use simulation time. Shoves and knockback do not count as steps. */
  travel: number;
  moveSpeed: number;
  /** Distance interval for rendering a fence vault. Collision stays on the route. */
  vault?: { readonly start: number; readonly length: number };
  /** Painted sill offset at the start of the postman's stride to his next door. */
  mailExit?: { readonly sector: SectorId; readonly dx: number; readonly dy: number; readonly atTravel: number };
  actionSeconds: number;
  blowRecovery: number;
  /** The door or device actually being gripped, including the recovery from a single blow. */
  gripTarget: SectorId | number | null;
  burst?: Burst;
  hedgeCatch?: HedgeCatch;
  nettedFor: number;
  /** The reel that first caught this enemy during its current restraint. */
  netCatch?: { readonly x: number; readonly y: number; readonly at: number };
  stunnedFor: number;
  hasteFor: number;
  lureFor: number;
  lureDevice: number | null;
  lit: boolean;
  /** First contact with the lamp, held briefly to let a flinch settle across the edge of its beam. */
  glareAt?: number;
  /** Seconds left after a burst of flame: light bothers them, so they walk as if lit. */
  dazzledFor?: number;
  /** Standing still after one blast of the whistle, until the second. */
  waitFor?: number;
  shielded: boolean;
  /** Position in the three-person column entering with the Chief. */
  fileRank?: number;
  windup: number;
  cooldown: number;
  hitFlash: number;
  /** Posture when a hit landed, even if a stun interrupts the crawl on the next tick. */
  hitCrawlDepth?: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly trampled: Set<number>;
  boss: BossRuntime | null;
  alive: boolean;
  /**
   * Bolts in him, kept for his night only as his gesture is. Below `NEIGHBOUR_BOLTS` he walks on with them; at it he
   * falls at `fallAt`, or once his gesture is done while it is null.
   */
  bolt?: { hits: number; fallAt: number | null };
  /** When his first bolt stopped him: the cameras show that stop by the bolt in him, not by a log's stars. */
  boltStoppedAt?: number;
  /** His wave is spent: he goes back to the hedge he came through, and off the lot. */
  ebb?: true;
}

export type TelegraphKind = 'mower' | 'ram' | 'hoist' | 'speech' | 'watch' | 'whistle' | 'boar';

/** Elapsed time in a blow that the log can still interrupt. */
export function hoistAge(e: Enemy): number | null {
  return e.alive && e.type === 'mechanic' && e.action === 'windup' && e.windup > 0
    ? e.def.windupSeconds - e.windup : null;
}

/** Still standing, and not yet holding all the bolts he can take. */
export function takesBolt(e: Pick<Enemy, 'alive' | 'bolt'>): boolean {
  return e.alive && (e.bolt?.hits ?? 0) < NEIGHBOUR_BOLTS;
}

/** Position and approach at the instant of impact, before a shove or the end-of-step sweep. */
export type EnemyImpact = Pick<Enemy, 'x' | 'y' | 'fx' | 'fy' | 'type' | 'def' | 'target' | 'action' | 'offsetX' | 'offsetY' | 'lureDevice' | 'crawlDepth' | 'mailExit'>
  & Partial<Pick<Enemy, 'travel' | 'gripTarget' | 'nettedFor'>>;

const clearsLog = (e: Enemy, log: DeviceRuntime): boolean =>
  e.action === 'crawl' && e.crawlLog === log && e.crawlDepth >= 1 && e.nettedFor <= 0 && e.stunnedFor <= 0;

/** Physical sweep shared by the lever, the letter warning and the door alert. */
export function catchesEnemy(device: DeviceRuntime, e: Enemy): boolean {
  if (!e.alive) return false;
  if (device.type === 'spikes') {
    // At a door the feet have already left the approach tile where pathfinding stops.
    const foot = doorFoot(e);
    const half = DEVICES.spikes.radius;
    return Math.abs(foot.x - device.x - .5) <= half && Math.abs(foot.y - device.y - .5) <= half;
  }
  return Math.hypot(e.x - device.x - .5, e.y - device.y - .5) <= DEVICES[device.type].radius + e.def.size * .15 &&
    !(device.type === 'log' && clearsLog(e, device));
}

export interface LogSweep {
  readonly before: Enemy;
  readonly landingX: number;
  readonly landingY: number;
}

export type LogTarget = EnemyImpact & Pick<Enemy, 'id'>;

export type LetterCarrier = Readonly<Pick<Enemy, 'id' | 'x' | 'y' | 'fx' | 'fy'>> & { readonly offer: number };

function impactPose(enemy: Enemy): EnemyImpact {
  const { x, y, fx, fy, type, def, action, offsetX, offsetY, lureDevice, crawlDepth } = enemy;
  const target = type === 'mower' && enemy.boss ? enemy.boss.sector : enemy.target;
  return { x, y, fx, fy, type, def, action, offsetX, offsetY, lureDevice, crawlDepth, target,
    ...(enemy.nettedFor > 0 && { nettedFor: enemy.nettedFor }),
    ...(enemy.mailExit && { mailExit: enemy.mailExit, travel: enemy.travel, gripTarget: enemy.gripTarget }) };
}

function letterCarrier(enemy: Enemy, offer: number, contact = impactPose(enemy)): LetterCarrier {
  const { x, y, fx, fy } = doorStance(contact);
  return { id: enemy.id, x, y, fx, fy, offer };
}

export type SimEvent = (
  | { readonly type: 'wave'; readonly index: number; readonly total: number }
  /** The yard has settled after an assault: wave `next` comes in `seconds` unless someone comes back to a door. */
  | { readonly type: 'breath'; readonly next: number; readonly seconds: number }
  /** Someone came back to a door during the breath: it starts again once the yard settles. */
  | { readonly type: 'stir'; readonly next: number }
  /** The last few of a spent wave give up and turn back to the hedge: `count` of them. Once per gap between two waves. */
  | { readonly type: 'ebb'; readonly count: number }
  /** One of them has got back to the hedge and is off the lot. `enemy` is how he was as he reached it. */
  | { readonly type: 'left'; readonly enemy: Readonly<Enemy> }
  | { readonly type: 'hedge'; readonly cue: 'sprint' | 'pack'; readonly sector: SectorId }
  | { readonly type: 'hedge'; readonly cue: Rig; readonly sector: SectorId; readonly left: number }
  | { readonly type: 'spawn'; readonly enemy: EnemyTypeId; readonly sector: SectorId }
  /**
   * The tins on the wire (core/rattle.ts): `ring` for someone who walks, `count` rings so far; `torn` when something that
   * runs takes the wire along; `nobody` for the wire strung too low, brought down at dusk with no one on the picture.
   */
  | { readonly type: 'rattle'; readonly sector: SectorId; readonly kind: 'ring' | 'torn' | 'nobody'; readonly count: number }
  | { readonly type: 'moped_blast'; readonly sector: SectorId; readonly kills: number }
  | { readonly type: 'moped_departure' }
  | { readonly type: 'moped_blade_contact' }
  | { readonly type: 'boss_spawn'; readonly boss: NeighborId; readonly sector: SectorId }
  | { readonly type: 'boss_dead'; readonly boss: NeighborId; readonly x: number; readonly y: number }
  /** A neighbour with a bolt in him has finished his gesture and falls. */
  | { readonly type: 'bolt_fell'; readonly id: number; readonly boss: NeighborId; readonly x: number; readonly y: number }
  | { readonly type: 'trigger'; readonly deviceId: number; readonly device: DeviceTypeId; readonly x: number; readonly y: number; readonly hits: number; readonly kills: number; readonly auto: boolean; /** This is the blow that refused the registered letter. */ readonly refused?: true }
  | { readonly type: 'log_release'; readonly contactAt: number; readonly sweeps: readonly LogSweep[] }
  | { readonly type: 'log_contact'; readonly deviceId: number; readonly x: number; readonly y: number; readonly target?: LogTarget }
  | { readonly type: 'trigger_denied'; readonly deviceId: number; readonly reason: TriggerError }
  | { readonly type: 'device_ready'; readonly deviceId: number; readonly device: DeviceTypeId; readonly x: number; readonly y: number }
  | { readonly type: 'device_broken'; readonly deviceId: number; readonly device: DeviceTypeId; readonly x: number; readonly y: number }
  | { readonly type: 'enemy_hit'; readonly x: number; readonly y: number; readonly amount: number; readonly pose: EnemyImpact; /** A crossbow bolt: its own sound has already been heard at the opening. */ readonly bolt?: true }
  | { readonly type: 'enemy_dead'; readonly id: number; readonly enemy: EnemyTypeId; readonly x: number; readonly y: number; readonly fx: number; readonly fy: number; readonly pose: EnemyImpact; readonly stain?: Decal }
  | { readonly type: 'barricade_hit'; readonly sector: SectorId; readonly damage: number }
  | { readonly type: 'breach'; readonly sector: SectorId }
  | { readonly type: 'house_defense'; readonly sector: SectorId }
  /** One blast, one shell, one of them down: `shells` is what is left after it. */
  | { readonly type: 'house_shot'; readonly sector: SectorId; readonly shells: number; readonly enemyId: number }
  /** The trigger on an empty chamber, as someone gets in: the house is theirs. */
  | { readonly type: 'house_dry'; readonly sector: SectorId }
  | { readonly type: 'desk_return'; readonly spent: number }
  /** Someone goes in through a door that no longer holds. He counts as inside from here on; `enemy` is how he stood on the doorstep. */
  | { readonly type: 'crossed'; readonly sector: SectorId; readonly enemy: Readonly<Enemy> }
  | { readonly type: 'entered'; readonly sector: SectorId; readonly enemy: EnemyTypeId; readonly damage: number }
  | { readonly type: 'telegraph'; readonly kind: TelegraphKind; readonly enemyId: number; readonly x: number; readonly y: number; readonly sector: SectorId; readonly seconds: number }
  | { readonly type: 'interrupt'; readonly x: number; readonly y: number; readonly pose: EnemyImpact }
  | { readonly type: 'registered_letter'; readonly stage: 'knock' | 'waiting' }
  | { readonly type: 'registered_letter'; readonly stage: 'delivered' | 'missed'; readonly at: number; readonly from: LetterCarrier }
  | { readonly type: 'reinforcements'; readonly sector: SectorId }
  | { readonly type: 'jump'; readonly x: number; readonly y: number }
  | { readonly type: 'camera_lost'; readonly sector: SectorId }
  /** Whoever was holding a door has turned, at the start of a wave: the door loses part of its barricade and is held no more. */
  | { readonly type: 'ally_turned'; readonly sector: SectorId }
  /** The desk now shows this camera. */
  | { readonly type: 'look'; readonly sector: SectorId }
  /** A press has to wait for the one hand to get to its row; it will be done in `seconds`. */
  | { readonly type: 'hand_wait'; readonly row: HandRow; readonly seconds: number }
  /** A press the hand had no room left for. */
  | { readonly type: 'hand_full' }
  | { readonly type: 'outcome'; readonly survived: boolean }
) & { /** A log captures its victims on release. Its impact is shown when the timber reaches them. */ readonly showAt?: number };

export type TriggerError = 'unknown' | 'passive' | 'automatic' | 'broken' | 'busy' | 'rearming' | 'no_energy' | 'away' | 'over';

// ───────────────────────────── The desk ─────────────────────────────

/** The two rows of keys a hand works at the desk: the trap row, and the camera keys. */
export type HandRow = 'traps' | 'cameras';

/** What the desk is asked to do: fire a trap picked in the feed, fire whatever a trap key stands for, show a camera. */
export type DeskPress =
  | { readonly kind: 'fire'; readonly deviceId: number }
  /** A trap key: the `slot`-th hand-fired trap of the camera on screen when the press is carried out. */
  | { readonly kind: 'key'; readonly slot: number }
  | { readonly kind: 'look'; readonly sector: SectorId };

/** Done now; waiting for the hand; or refused because too much is already waiting for it. */
export type DeskOutcome = 'done' | 'waiting' | 'refused';

/** The desk with a single hand. Passed in by whoever runs the night, like the outage; null is two hands. */
export interface OneHand {
  readonly crossSeconds: number;
  readonly queueLimit: number;
}

/** The one hand as the desk shows it. */
export interface HandView {
  /** The row it last pressed on; null before the first press. */
  readonly row: HandRow | null;
  /** 0 right after a press, 1 once the other row can be reached. */
  readonly ready: number;
  /** Presses waiting for it, in the order they will be carried out. */
  readonly queue: readonly DeskPress[];
}

export const rowOf = (press: DeskPress): HandRow => (press.kind === 'look' ? 'cameras' : 'traps');
/** The camera the desk will show once it has carried out all waiting camera changes. */
export const cameraAwaitingHand = (hand: Pick<HandView, 'queue'> | null): SectorId | null =>
  hand?.queue.reduce<SectorId | null>((last, press) => press.kind === 'look' ? press.sector : last, null) ?? null;

const CHIEF_FOOTSTEP = 0.45;

/** What firing a manual trap right now would catch. `now` is the desk's cue: enough is under it to be worth it. */
export interface Opportunity {
  readonly targets: number;
  readonly now: boolean;
  /** This log's cue is for the bodies under it while the mechanic is on the approach. */
  readonly group?: true;
}

export type Outcome = 'ongoing' | 'survived' | 'overrun';

interface PendingSpawn {
  time: number;
  readonly wave: number;
  /** When its pack is due in the wave: the packs due after a neighbour's own come in after him. */
  readonly delay: number;
  readonly sector: SectorId;
  readonly type: EnemyTypeId;
  readonly approach?: SpawnGroup['approach'];
  readonly fileRank?: number;
}

export interface SectorThreat {
  readonly count: number;
  readonly atDoor: number;
  readonly boss: NeighborId | null;
  /** The neighbour himself is at the door, not only in the sector. */
  readonly bossAtDoor: boolean;
  readonly breached: boolean;
}

const SECTOR_CYCLE: readonly SectorId[] = ['portail', 'grange', 'arriere', 'verger'];
const CORNER_AFTER: Readonly<Record<SectorId, Cell>> = {
  portail: { x: GRID_W - 1, y: GRID_H - 1 },
  grange: { x: GRID_W - 1, y: 0 },
  arriere: { x: 0, y: 0 },
  verger: { x: 0, y: GRID_H - 1 },
};
const nextSector = (sector: SectorId): SectorId => SECTOR_CYCLE[(SECTOR_CYCLE.indexOf(sector) + 1) % SECTOR_CYCLE.length] as SectorId;

export { DOOR_REACH };
const FENCE_BLOW_FACTOR = 2.5;
const TRAMPLE_DAMAGE = 45;
const LURE_GNAW_DPS = 2;
const GRACE_AFTER_CLEAR = 2;
const MAX_DECALS = 90;

/** A sortie: he is in the corridor this long after he got up, and that is its first blast. One shell puts one down. */
const HOUSE_FIRST_BLAST = 2.5;
/** The pump worked between two blasts. */
const HOUSE_PUMP_SECONDS = 0.85;
/** The stairs, from the corridor empty to the desk. */
const HOUSE_CLIMB_SECONDS = 0.75;
/** The shortest sortie: up to three met, and back. A longer one lasts as long as someone is in the house. */
export const HOUSE_RETURN_SECONDS = 4.95;
/**
 * How many he faces at once. In the corridor: one more than that pays the house before his turn comes. At the desk:
 * that many waiting in the house cut his breath short.
 */
export const HOUSE_FACED = 3;
/** Someone this close to a door that no longer holds is about to walk in: he does not climb the stairs for that. */
const HOUSE_WATCH_CELLS = 3;
/** How long he watches an empty corridor for them at most: whoever dawdles on the doorstep does not keep the desk empty. */
export const HOUSE_WATCH_SECONDS = 4;
/** His breath back at the desk between two sorties. Whoever gets in meanwhile waits in the house for the next one; three of them cut it short. */
export const DESK_RECOVERY_SECONDS = 12;

interface Intruder { id: number; type: EnemyTypeId; sector: SectorId; entry: CorridorEntry | undefined }

interface HouseDefense {
  readonly shotsBefore: number;
  readonly started: number;
  /** The earliest the next blast can go: he is not down yet, or the pump is being worked. */
  nextShotAt: number;
  /** In the corridor with him, not shot yet. */
  readonly intruders: Intruder[];
  /** Since when the corridor has stood empty; null while someone is in it. */
  clearSince: number | null;
  /** He has turned for the stairs: at the desk then, unless someone walks in behind him. */
  backAt: number | null;
}

export class NightSim {
  private readonly watch?: HedgeWatch;
  get installedRig() { return this.watch?.installed ?? null; }
  readonly night: number;
  time = 0;
  energy: number = COMBAT.nightEnergy;
  houseHp: number;
  outcome: Outcome = 'ongoing';
  waveIndex = 0;
  readonly waveCount: number;
  readonly devices: DeviceRuntime[];
  private readonly logs: readonly DeviceRuntime[];
  readonly enemies: Enemy[] = [];
  readonly barricades: Record<SectorId, { hp: number; level: 0 | 1 }>;
  readonly decals: Decal[];

  private readonly rng: Rng;
  private readonly pending: PendingSpawn[] = [];
  /** Disabled for a projection of only the people already on camera. */
  private readonly arrivalsEnabled = true;
  private moonStart: number | null = null;
  private cubRun: ((age:number)=>CubPose) | null = null;
  private cubTime = -1;
  private cubPose: CubPose | null = null;
  private moonField: Field | null = null;
  private moonCell = -1;
  readonly packRushes: {x:number; y:number; at:number; side:number}[] = [];
  private packChoice: PackChoice | null = null;

  get moonAge(): number | null { return this.moonStart === null || this.packChoice ? null : this.time - this.moonStart; }
  sampleMoonCub(age:number): CubPose|null { return this.cubRun?.(age)??null; }
  get moonCub(): CubPose | null {
    const age=this.moonAge;
    if(age===null || !this.cubRun) return null;
    if(age!==this.cubTime) {this.cubTime=age; this.cubPose=this.sampleMoonCub(age);}
    return this.cubPose;
  }

  settlePack(choice: PackChoice): void {
    if (this.moonStart === null || this.packChoice) return;
    this.packChoice = choice;
    if (choice === 'allied') {
      for (const enemy of this.enemies) if (enemy.alive) this.packKill(enemy);
    }
  }
  private packKill(enemy: Enemy) {
    // Two parents range along the woodland edge. Keep their latest physical contacts.
    if (this.packRushes.length === 2) this.packRushes.shift();
    this.packRushes.push({x:enemy.x,y:enemy.y,at:this.time,side:enemy.id % 2 ? 1 : -1});
    this.damage(enemy, 10000, 'pack');
  }

  private events: SimEvent[] = [];
  private nextEnemyId = 1;
  private clearFor = 0;
  private closingOutcome: 'survived' | 'overrun' | null = null;
  /** Simulation time at which dawn breaks: known once the last wave is all on the lot, never before. */
  dawnAt = Infinity;
  private readonly plan: NightPlan;
  /** Waves launched so far; the next one to come is `launched + 1`. */
  private launched = 0;
  /** The last planned arrival of the running wave: the hold before the next one counts from it. */
  private lastSpawnAt = 0;
  /** The last arrival of any kind, la Maire's reinforcements included: the ebb waits for it. */
  private lastArrivalAt = 0;
  /** The yard has settled between two assaults: a neighbour on the lot draws back and waits. */
  private lull = false;
  /** The running wave is spent (its last few ebbing, or none left): its assault is over, the breath is coming. */
  private waveSpent = false;
  /** Something of the running wave has met a trap or a door: its neighbour may come in. */
  private engaged = false;
  /** When the neighbour's time came, while he waits at the edge for his moment. */
  private neighbourDueAt: number | null = null;
  private lastBreachAt = -Infinity;
  /** Seconds the yard has stayed settled since the breath began; null while it is not settled. */
  private settledFor: number | null = null;
  /** 0 at dusk, 1 at dawn: the desk clock, which only ever moves forward. */
  private clock = 0;
  private fences = new Set<number>();
  private raised = new Set<number>();
  private walkFields!: Record<SectorId, Field>;
  private breachFields!: Record<SectorId, Field>;
  private hornPaths!: HornPaths;
  /** Routes to the cells of the moped's line, built as the infected it draws need them. */
  private readonly engineFields = new Map<number, Field>();
  /** Routes back to the hedge for a spent wave's stragglers, by door and by walker. */
  private readonly exitFields = new Map<string, Field>();
  private lightDetours: LightDetours | null = null;
  private fieldsDirty = true;

  private readonly kills: Partial<Record<EnemyTypeId, number>> = {};
  private killCount = 0;
  private indoorKills = 0;
  private defense: HouseDefense | null = null;
  private readonly corridor: CorridorEntry[] = [];
  private nextDefenseAt = 0;
  /** Got in and not met yet: each has cost the house, and each is owed a shell at the next sortie. */
  private readonly inside: Intruder[] = [];
  private operatorOutside = false;
  /** The doorstep he stands on while he is out with the stove's lance, the door shut behind him: nobody walks in by it. */
  private doorstepHeld: SectorId | null = null;
  lastHouseShot: { at: number; sector: SectorId } | null = null;

  get awayFromDesk(): boolean { return this.defense !== null; }
  /** Those in the house nobody has gone down for yet. */
  get intrudersInside(): number { return this.inside.length; }
  /** Those in the corridor with him, not shot yet. */
  get intrudersFaced(): number { return this.defense?.intruders.length ?? 0; }
  /** Seconds before he has his breath back and goes down for them; 0 when nothing but an outing keeps him, three waiting included. */
  get sortieIn(): number {
    if (this.defense || this.inside.length === 0 || this.inside.length >= HOUSE_FACED) return 0;
    return Math.max(0, this.nextDefenseAt - this.time);
  }
  /** Seconds since he got up, while he is down there. */
  get sortieAge(): number { return this.defense ? this.time - this.defense.started : 0; }
  /** The corridor is empty and he stays in it: someone is on the doorstep of a door that no longer holds. */
  get holdingCorridor(): boolean {
    return this.defense !== null && this.defense.intruders.length === 0 && this.defense.backAt === null;
  }
  /**
   * Seconds before he is back at the desk, as things stand: a blast for each of those in the corridor, then the stairs.
   * No finite return while he is watching the door or short of shells. The window shadow
   * must not start up the stairs while the desk still says he is holding the corridor.
   */
  get deskReturnIn(): number {
    const defense = this.defense;
    if (!defense) return 0;
    if (defense.backAt !== null) return Math.max(0, defense.backAt - this.time);
    const waiting = defense.intruders.length;
    if (!waiting || waiting > this.shells) return Infinity;
    const lastBlast = Math.max(defense.nextShotAt, this.time) + (waiting - 1) * HOUSE_PUMP_SECONDS;
    return Math.max(defense.started + HOUSE_RETURN_SECONDS, lastBlast + HOUSE_CLIMB_SECONDS) - this.time;
  }
  /** A time to return only makes sense if he can clear the queue and nobody is keeping him downstairs. */
  get corridorStatus() {
    const d = this.defense;
    if (!d || this.houseHp <= 0) return null;
    const spent = this.shellsFired - d.shotsBefore;
    const waiting = d.intruders.length;
    const short = Math.max(0, waiting - this.shells);
    const returnIn = this.deskReturnIn;
    const phase = waiting ? (spent ? 'pump' : 'down') : this.holdingCorridor ? 'watch' : 'back';
    // Across the lot, excluding the door where the carrier is waiting for a signature.
    const held = this.signatureSector();
    const ready = this.devices.filter(d => d.state === 'armed' && isAuto(d.type) && sectorOf(d.x, d.y) !== held).length;
    return {
      phase, spent, waiting, short, ready,
      sector: d.intruders[0]?.sector ?? this.lastHouseShot!.sector,
      returnIn: Number.isFinite(returnIn) ? returnIn : null,
      shotIn: waiting && this.shells > 0 ? Math.max(0, d.nextShotAt - this.time) : null,
    } as const;
  }
  /** Shells left in the house. Unlimited unless the night is given a count (the game always gives one). */
  shells: number;
  private shellsFired = 0;
  /** The shotgun was empty when someone got in. */
  private dry = false;
  private porchLost = false;
  firstHouseDefense: DefenseTake | undefined;
  private highlight: NightHighlight | undefined;
  private readonly tracks = new NightTracks();
  private breaches = 0;
  private houseDamage = 0;
  private readonly deviceLosses: DeviceLoss[] = [];
  private triggers = 0;
  private autoTriggers = 0;
  /** What each trap of the yard did tonight, by device id. Every trap has an entry, fired or not. */
  private readonly tallies = new Map<number, { fired: number; hits: number; contacts?: number; kills: number; sighting?: TrapSighting }>();
  private letterDelivered = false;
  private letterRefused = false;
  private mechanicStoppedAt?: SectorId;
  private chiefFellAt?: GroundContact;
  private readonly chiefTracks: Cell[] = [];
  private bossDefeated: NeighborId | null = null;
  private bossArrived: NeighborId | null = null;
  /** A camera that stopped sending. The lot goes on without it: only the desk is blind. */
  cameraLost: SectorId | null = null;
  private outageAt: number | null = null;
  private cameraLostAt: number | null = null;
  /** Someone is holding this door from inside: until they turn, if they do. */
  heldDoor: SectorId | null;
  /** The door a lamp across the street stays on, once the relay of the last night is connected. */
  lampDoor: SectorId | null = null;
  /** People passing on the road by that gate: until then, the lot stands turned after them. */
  private passage: { until: number; gate: Cell } | null = null;
  /** When the whistle was blown from the house; it is blown once. */
  whistledAt: number | null = null;
  private readonly barricadeStart: Record<SectorId, number>;
  private readonly houseStart: number;

  /** The camera on the desk's main screen. Only what is watched changes: the lot goes on regardless. */
  camera: SectorId = 'portail';
  /** The hedge the tins are strung across tonight, if any, and how high. */
  readonly rattleSector: SectorId | null;
  readonly rattleHeight: RattleWire['height'];
  /** When the tins last moved; how often they rang; how many of those rings that hedge's camera showed; how the wire stands. */
  rattleAt: number | null = null;
  rattleRings = 0;
  rattleSeen = 0;
  rattleFate: WireFate = 'held';
  /** Strung too low at the failing camera's hedge: when it rings for nobody and falls. */
  private duskRingAt: number | null;
  /** The one hand, when there is only one: the row it last pressed on, when, and what waits for it. */
  private hand: { row: HandRow | null; at: number; queue: DeskPress[] } | null;
  /** The wave the siren's call opens, when it is set for tonight. */
  private readonly sirenWave: number | null;
  /** Whether the Mayor lets the siren pass (BOSS.mayor.yieldsToSiren). Open so the balance tool can weigh the night both ways. */
  mayorYields: boolean = BOSS.mayor.yieldsToSiren;

  constructor(
    scenario: number | NightPlan,
    yard: YardState,
    seed: number,
    private readonly outage: CameraOutage | null = null,
    private readonly oneHand: OneHand | null = null,
    /** Someone holding a door, from the radio (core/radio.ts). Null is nobody. */
    private readonly ally: Ally | null = null,
    siren: SirenSector | null = null,
    /** The tins on a wire across one hedge (core/rattle.ts). It tells, and changes nothing of the fight. */
    rattle: RattleWire | null = null,
    shells = Infinity,
    campaign?: Pick<import('./types').GameState,'flags'>,
  ) {
    // A standalone practice wave uses the first night's rules without the campaign schedule.
    const night = typeof scenario === 'number' ? scenario : 1;
    const plan = typeof scenario === 'number' ? tonightPlan(night, campaign, siren) : { ...scenario, siren: null };
    this.shells = shells;
    this.rattleSector = rattle?.sector ?? null;
    this.rattleHeight = rattle?.height ?? 'knee';
    this.duskRingAt = fallsAtDusk(rattle, outage) ? RATTLE.duskRing : null;
    this.hand = oneHand ? { row: null, at: -Infinity, queue: [] } : null;
    this.heldDoor = ally?.sector ?? null;
    this.night = night;
    this.rng = createRng(seed ^ (night * 0x9e3779b1));
    this.houseHp = yard.houseHp;
    this.houseStart = yard.houseHp;
    this.decals = [...yard.decals];
    this.devices = yard.devices.map((d) => ({
      id: d.id,
      type: d.type,
      x: d.x,
      y: d.y,
      facing: d.facing,
      hp: d.hp,
      state: d.broken ? 'broken' : isTrap(d.type) ? 'armed' : 'passive',
      timer: 0,
    }));
    this.logs = this.devices.filter((d) => d.type === 'log');
    for (const d of this.devices) if (isTrap(d.type)) this.tallies.set(d.id, { fired: 0, hits: 0, kills: 0 });
    this.barricades = {
      portail: { ...yard.barricades.portail },
      grange: { ...yard.barricades.grange },
      arriere: { ...yard.barricades.arriere },
      verger: { ...yard.barricades.verger },
    };
    this.barricadeStart = {
      portail: yard.barricades.portail.hp,
      grange: yard.barricades.grange.hp,
      arriere: yard.barricades.arriere.hp,
      verger: yard.barricades.verger.hp,
    };

    if (campaign && watchEnabled(night, campaign)) this.watch = new HedgeWatch(watchFor(campaign, night));
    this.plan = plan;
    this.sirenWave = plan.siren ? sirenPackFor(night)?.wave ?? null : null;
    this.waveCount = this.plan.waves.length;
    this.rebuildFields();
  }

  // ───────────────────────────── Queries ─────────────────────────────

  drainEvents(): SimEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  device(id: number): DeviceRuntime | undefined {
    return this.devices.find((d) => d.id === id);
  }

  /**
   * Devices the desk fires on a camera, in a stable order (drives the hotkey bar): the manual ones,
   * then any automatic trap held back for an order, so that the keys of the manual ones never move.
   */
  manualDevicesIn(sector: SectorId): DeviceRuntime[] {
    const held = this.signatureSector() === sector;
    const mine = (d: DeviceRuntime): boolean => sectorOf(d.x, d.y) === sector;
    const manual = this.devices.filter((d) => isManual(d.type) && mine(d)).sort((a, b) => a.id - b.id);
    if (!held) return manual;
    return [...manual, ...this.devices.filter((d) => isAuto(d.type) && mine(d)).sort((a, b) => a.id - b.id)];
  }

  /** The door where the mail carrier holds out her pen, for as long as she waits there. */
  private signatureSector(): SectorId | null {
    for (const e of this.enemies) if (e.alive && e.type === 'mail' && e.boss?.phase === 'signature') return e.boss.sector;
    return null;
  }

  /** Whether the desk can fire this one: a manual trap, or an automatic one waiting for an order at her door. */
  takesOrder(deviceId: number): boolean {
    const device = this.device(deviceId);
    if (!device) return false;
    return isManual(device.type) || (isAuto(device.type) && this.signatureSector() === sectorOf(device.x, device.y));
  }

  /**
   * While she waits for a signature: whether this trap's blow would land on her where she stands, by the test
   * its trigger uses (`applyTrigger`). The desk writes it on the trap's key instead of a cue to fire: it says
   * what the trap would do, and denies nothing. A net, a barrier, a horn or a floodlight hurts nobody.
   */
  reachesCarrier(deviceId: number): boolean {
    const device = this.device(deviceId);
    if (!device) return false;
    const def = DEVICES[device.type];
    if (def.damage <= 0) return false;
    return this.enemies.some((e) =>
      e.type === 'mail' && e.boss?.phase === 'signature' && catchesEnemy(device, e));
  }

  /** Her call asks for the signature: once the letter is under the door, only her two knocks are left. */
  bossCalls(boss: NeighborId): boolean {
    return !(boss === 'mail' && this.letterDelivered);
  }

  threat(sector: SectorId): SectorThreat {
    let count = 0;
    let atDoor = 0;
    let boss: NeighborId | null = null;
    let bossAtDoor = false;
    const entry = ENTRIES[sector];
    for (const e of this.enemies) {
      if (!e.alive || sectorOf(Math.floor(e.x), Math.floor(e.y)) !== sector) continue;
      count++;
      if (e.def.boss) boss = e.def.boss;
      if (Math.hypot(e.x - (entry.x + 0.5), e.y - (entry.y + 0.5)) < DOOR_REACH + 0.4) {
        atDoor++;
        if (e.def.boss) bossAtDoor = true;
      }
    }
    return { count, atDoor, boss, bossAtDoor, breached: this.barricades[sector].hp <= 0 };
  }

  /** 0 at dusk, 1 at dawn. Drives the night clock on the camera desk: it never stands still and never goes back. */
  progress(): number {
    return this.clock;
  }

  /** Arrivals still to come tonight, in the running wave and in those not yet started. */
  remainingSpawns(): number {
    let count = this.pending.length;
    for (const wave of this.plan.waves.slice(this.launched)) for (const group of wave.groups) count += group.count;
    return count;
  }

  /** Seconds to the next arrival when it is known: in a wave, or once a breath has begun. */
  secondsToNextSpawn(): number | null {
    const next = this.pending[0];
    if (next) return Math.max(0, next.time - this.time);
    const calm = this.calm();
    return calm ? calm.left + this.firstDelay(this.launched) : null;
  }

  /**
   * The quiet before wave `next`: at dusk, or between two waves once the yard has settled. `left` is the
   * longest it can still last; someone back at a door ends it early. Null while an assault is on.
   */
  calm(): { readonly next: number; readonly left: number } | null {
    if (this.launched >= this.waveCount || this.pending.length > 0) return null;
    if (this.launched === 0) return { next: 1, left: Math.max(0, NIGHT_LEAD_IN - this.time) };
    if (this.settledFor === null) return null;
    return { next: this.launched + 1, left: Math.max(0, this.plan.breath - this.settledFor) };
  }

  private firstDelay(wave: number): number {
    const groups = this.plan.waves[wave]?.groups ?? [];
    return groups.length ? Math.min(...groups.map((group) => group.delay)) : 0;
  }

  /** The lane a revving mower is about to charge down, for the camera overlay. */
  telegraphedLanes(): { sector: SectorId; cells: readonly Cell[]; seconds: number }[] {
    return this.enemies
      .filter((e) => e.alive && e.boss && e.type === 'mower' && (e.boss.phase === 'rev' || e.boss.phase === 'charge'))
      .map((e) => ({ sector: (e.boss as BossRuntime).sector, cells: LANES[(e.boss as BossRuntime).sector], seconds: e.boss?.phase === 'rev' ? (e.boss?.timer ?? 0) : 0 }));
  }

  isRaised(x: number, y: number): boolean {
    return this.raised.has(idx(x, y));
  }

  // ───────────────────────────── Player input ─────────────────────────────

  /**
   * Everything the desk does goes through here. With two hands it is done at once. With one, a press
   * on the other row than the last one waits until the hand gets there — it is never dropped — and
   * presses are carried out in the order they were made.
   */
  act(press: DeskPress): DeskOutcome {
    if (this.outcome !== 'ongoing' || this.closingOutcome || this.awayFromDesk || this.operatorOutside) return 'refused';
    const hand = this.hand;
    if (!hand || !this.oneHand) {
      this.carryOut(press);
      return 'done';
    }
    if (hand.queue.length === 0 && this.canReach(rowOf(press))) {
      this.carryOut(press);
      return 'done';
    }
    const tail = hand.queue.at(-1);
    // Changing one's mind about a camera while the hand is on its way: only the last one counts.
    if (press.kind === 'look' && tail?.kind === 'look') {
      hand.queue[hand.queue.length - 1] = press;
      return 'waiting';
    }
    // A click and a key for the same waiting trap are a single order.
    if (press.kind === 'look') {
      if (cameraAwaitingHand(hand) === press.sector) return 'waiting';
    } else {
      const id = press.kind === 'fire' ? press.deviceId : this.manualDevicesIn(this.trapCamera)[press.slot]?.id;
      if (id !== undefined && this.queuedTraps().has(id)) return 'waiting';
    }
    if (hand.queue.length >= this.oneHand.queueLimit) {
      this.events.push({ type: 'hand_full' });
      return 'refused';
    }
    const first = hand.queue.length === 0;
    hand.queue.push(press);
    if (first) this.events.push({ type: 'hand_wait', row: rowOf(press), seconds: Math.max(0, hand.at + this.oneHand.crossSeconds - this.time) });
    return 'waiting';
  }

  /** Keys, pages and trap buttons follow the last requested camera, even
   * while the main picture still shows the previous one. */
  get trapCamera(): SectorId {
    return cameraAwaitingHand(this.hand) ?? this.camera;
  }

  /** Resolve each slot against the camera at that point in the queue.
   * A mouse click can also name a device directly on the old picture. */
  queuedTraps(): Set<number> {
    const ids = new Set<number>();
    let camera = this.camera;
    if (!this.hand) return ids;
    for (const press of this.hand.queue) {
      if (press.kind === 'look') camera = press.sector;
      else if (press.kind === 'fire') ids.add(press.deviceId);
      else {
        const device = this.manualDevicesIn(camera)[press.slot];
        if (device) ids.add(device.id);
      }
    }
    return ids;
  }

  get hasPendingOrders(): boolean {
    return !!this.hand?.queue.length;
  }

  /** Only the last pending press can be taken back. Removing an earlier
   * camera change would silently retarget all the keys behind it. */
  cancelLastPress(): boolean {
    if (this.awayFromDesk || this.operatorOutside || this.outcome !== 'ongoing' || this.closingOutcome) return false;
    return this.hand?.queue.pop() !== undefined;
  }

  /** The one hand, for the desk to show; null with two. */
  handView(): HandView | null {
    if (!this.hand || !this.oneHand) return null;
    const since = this.time - this.hand.at;
    return { row: this.hand.row, ready: Math.min(1, Math.max(0, since / this.oneHand.crossSeconds)), queue: [...this.hand.queue] };
  }

  /** Whether the one hand can press on `row` right now. */
  private canReach(row: HandRow): boolean {
    if (!this.hand || !this.oneHand) return true;
    return this.hand.row === null || this.hand.row === row || this.time - this.hand.at >= this.oneHand.crossSeconds;
  }

  /** Carries out whatever waits for the hand and can now be reached, in order. */
  private serveHand(): void {
    const hand = this.hand;
    if (!hand || !this.oneHand) return;
    while (hand.queue.length > 0 && this.canReach(rowOf(hand.queue[0] as DeskPress))) {
      this.carryOut(hand.queue.shift() as DeskPress);
      const next = hand.queue[0];
      if (next && !this.canReach(rowOf(next))) this.events.push({ type: 'hand_wait', row: rowOf(next), seconds: this.oneHand.crossSeconds });
    }
  }

  private carryOut(press: DeskPress): void {
    if (this.hand) {
      this.hand.row = rowOf(press);
      this.hand.at = this.time;
    }
    switch (press.kind) {
      case 'look':
        if (press.sector === this.camera) return;
        this.camera = press.sector;
        this.events.push({ type: 'look', sector: press.sector });
        return;
      case 'key': {
        const device = this.manualDevicesIn(this.camera)[press.slot];
        if (device) this.trigger(device.id);
        return;
      }
      case 'fire':
        this.trigger(press.deviceId);
        return;
    }
  }

  /**
   * The one way a trap fires. A device only leaves `armed` here, so hammering the key during the
   * effect or the re-arm can never apply the effect twice or spend energy twice.
   */
  trigger(deviceId: number): Result<DeviceRuntime, TriggerError> {
    const device = this.device(deviceId);
    const deny = (reason: TriggerError): Result<DeviceRuntime, TriggerError> => {
      this.events.push({ type: 'trigger_denied', deviceId, reason });
      return err(reason);
    };
    if (this.outcome !== 'ongoing' || this.closingOutcome) return deny('over');
    if (!device) return deny('unknown');
    const def = DEVICES[device.type];
    if (def.mode === 'passive') return deny('passive');
    if (def.mode === 'auto' && !this.takesOrder(deviceId)) return deny('automatic');
    if (this.awayFromDesk || this.operatorOutside) return deny('away');
    if (device.state === 'broken') return deny('broken');
    if (device.state === 'active') return deny('busy');
    if (device.state === 'rearming') return deny('rearming');
    if (this.energy < def.energy) return deny('no_energy');

    this.triggers++;
    this.fire(device, false);
    return ok(device);
  }

  /** An armed trap goes off: by hand from the desk, or by itself for an automatic one. */
  private fire(device: DeviceRuntime, auto: boolean): void {
    const def = DEVICES[device.type];
    this.engaged = true;
    this.energy -= def.energy;
    device.state = 'active';
    device.timer = def.activeSeconds;
    const before = this.killCount;
    const letterKept = !this.letterRefused;
    const hits = this.applyTrigger(device);
    const kills = this.killCount - before;
    const refused = letterKept && this.letterRefused;
    const sustained = device.type === 'barrier' || device.type === 'horn' || device.type === 'floodlight';
    device.activation = {
      auto, refused, hits, kills, updatedAt: this.time + (device.type === 'log' ? LOG_CONTACT_SECONDS : 0),
      ...(sustained && { contacts: new Set<number>() }),
    };
    if (kills > 0 && (!this.highlight || (this.highlight.kind === 'catch' && kills > this.highlight.kills))) {
      this.highlight = { kind: 'catch', deviceId: device.id, kills };
    }
    const tally = this.tallies.get(device.id);
    if (tally) {
      delete tally.sighting;
      tally.fired++;
      tally.hits += hits;
      if (sustained) tally.contacts ??= 0;
      tally.kills += kills;
    }
    this.events.push({ type: 'trigger', deviceId: device.id, device: device.type, x: device.x, y: device.y, hits, kills, auto, ...(refused && { refused: true as const }) });
  }

  /** Charge the effect to the trap that acted on the enemy, once per use.
   * Standing near a rail or within earshot of a horn is not enough. */
  private trapContact(device: DeviceRuntime, enemy: Enemy): void {
    const activation = device.activation;
    if (!activation?.contacts) return;
    const first = !activation.contacts.has(enemy.id);
    if (!first && enemy.alive) return;
    activation.updatedAt = this.time;
    const tally = this.tallies.get(device.id)!;
    if (first) {
      activation.contacts.add(enemy.id);
      tally.contacts = (tally.contacts ?? 0) + 1;
    }
    if (!enemy.alive) {
      // The mower can die on a raised barrier that it just destroyed.
      activation.kills++;
      tally.kills++;
    }
  }

  private canFollowHorn(horn: DeviceRuntime, e: Enemy): boolean {
    const x = Math.floor(e.x), y = Math.floor(e.y);
    const field = this.hornPaths.to(horn);
    // A leaper on a palisade can still step off it toward the horn.
    return Number.isFinite(field[idx(x, y)]) || (this.fences.has(idx(x, y)) && !!nextStep(field, x, y, this.fences));
  }

  /** The desk promises only the inner part of the horn's audible range. */
  canDistract(horn: DeviceRuntime, e: Enemy): boolean {
    return e.alive && !e.def.boss && !e.shielded && e.lureDevice === null &&
      Math.hypot(e.x - horn.x - .5, e.y - horn.y - .5) <= DEVICES.horn.reach && this.canFollowHorn(horn, e);
  }

  /**
   * Infected standing within a trap's reach. `pressing` when one of them is worth the trap alone:
   * a heavy one, or — for a trap that hurts — anything already at work on a door or a palisade.
   */
  private underTrap(device: DeviceRuntime) {
    const def = DEVICES[device.type];
    const cx = device.x + 0.5;
    const cy = device.y + 0.5;
    let count = 0;
    let pressing = false;
    let hoistSet = false;
    let witness = -1;
    for (const e of this.enemies) {
      // The raised engine can be caught at the outer edge of the timber's actual sweep.
      const hoist = device.type === 'log' && e.type === 'mechanic';
      const pull = hoist ? hoistAge(e) : null;
      const reach = pull !== null ? def.radius + e.def.size * 0.15 : def.reach;
      const inReach = device.type === 'spikes' ? catchesEnemy(device, e) : e.alive && Math.hypot(e.x - cx, e.y - cy) <= reach;
      if (!inReach) continue;
      if (device.type === 'log' && clearsLog(e, device)) continue;
      // The horn means nothing to a boss or to the chief's file; the floodlight adds nothing to the already dazzled.
      if (device.type === 'horn' && !this.canDistract(device, e)) continue;
      if (device.type === 'floodlight' && e.lit) continue;
      if (count === 0) witness = e.id;
      count++;
      if (device.type === 'barrier') continue;
      // A lone mechanic walking through still takes damage. The desk calls the counter
      // after the last link seats; a crowd beneath the timber counts throughout the pull.
      if (hoist) {
        if (pull === null || pull < BOSS.mechanic.chainSeconds) continue;
        hoistSet = true;
      }
      if (e.def.boss || e.def.tramples) pressing = true;
      if (def.damage > 0 && (e.action === 'attack' || e.action === 'windup')) pressing = true;
    }
    return { count, pressing, hoistSet, witness };
  }

  /** The desk's cue for a manual trap: what is under it, and whether that is worth firing now. */
  opportunity(deviceId: number): Opportunity {
    const device = this.device(deviceId);
    if (!device || device.state !== 'armed' || !isManual(device.type) || this.outcome !== 'ongoing' || this.closingOutcome) return { targets: 0, now: false };
    const def = DEVICES[device.type];
    if (this.energy < def.energy) return { targets: 0, now: false };
    if (device.type === 'barrier' && this.enemies.some(e => blocksCharge(e, device, this.devices))) {
      return { targets: 1, now: true };
    }
    const { count, pressing, hoistSet } = this.underTrap(device);
    if (device.type === 'horn' && count && !pressing && count < def.targets) {
      // Even a single walker can be worth a blast. Its door may be on another feed.
      for (const enemy of this.enemies) {
        if (enemy.action !== 'attack' && enemy.action !== 'windup') continue;
        if (this.canDistract(device, enemy) && doorPressure(this, enemy.target)?.attackers.includes(enemy))
          return { targets: count, now: true };
      }
    }
    if (device.type === 'log' && count >= def.targets && !hoistSet && this.night === BOSS_NIGHT.mechanic &&
      this.threat(sectorOf(device.x, device.y)).boss === 'mechanic') return { targets: count, now: true, group: true };
    return { targets: count, now: count >= def.targets || pressing };
  }

  private applyTrigger(device: DeviceRuntime): number {
    const def = DEVICES[device.type];
    const cx = device.x + 0.5;
    const cy = device.y + 0.5;
    const inRange = this.enemies.filter(e => catchesEnemy(device, e));

    switch (device.type) {
      case 'spikes':
        for (const e of inRange) {
          this.interrupt(e);
          this.damage(e, def.damage, 'spikes');
        }
        return inRange.length;
      case 'log': {
        const sweeps: LogSweep[] = [];
        delete device.logTarget;
        let nearest = Infinity;
        const contactAt = this.time + LOG_CONTACT_SECONDS;
        const feedbackStart = this.events.length;
        for (const e of inRange) {
          const before = { ...e, boss: e.boss && { ...e.boss } };
          const distance = Math.hypot(e.x - cx, e.y - cy);
          if (distance < nearest) {
            nearest = distance;
            device.logTarget = { id: before.id, ...impactPose(before) };
          }
          this.interrupt(e);
          const control = e.def.boss ? COMBAT.bossControlFactor : 1;
          e.stunnedFor = Math.max(e.stunnedFor, COMBAT.logStunSeconds * control);
          this.knockback(e, cx, cy, COMBAT.logKnockbackCells * control);
          sweeps.push({ before, landingX: e.x, landingY: e.y });
          this.damage(e, def.damage, 'log', before);
        }
        const feedback = this.events.splice(feedbackStart);
        this.events.push({ type: 'log_release', contactAt, sweeps },
          { type: 'log_contact', deviceId: device.id, x: cx, y: cy, showAt: contactAt, ...(device.logTarget && { target: device.logTarget }) });
        for (const event of feedback) this.events.push({ ...event, showAt: contactAt });
        return inRange.length;
      }
      case 'net':
        for (const e of inRange) {
          this.interrupt(e);
          if (e.nettedFor <= 0) e.netCatch = { x: cx, y: cy, at: this.time };
          e.nettedFor = Math.max(e.nettedFor, def.activeSeconds * (e.def.boss ? COMBAT.bossControlFactor : 1));
        }
        return inRange.length;
      case 'barrier':
        this.raised.add(idx(device.x, device.y));
        return this.underTrap(device).count;
      case 'horn':
        return inRange.filter((e) => !e.def.boss && !e.shielded).length;
      case 'floodlight':
        return inRange.length;
      case 'fence':
        return 0;
    }
  }

  // ───────────────────────────── Simulation step ─────────────────────────────

  step(dt: number, operatorOutside = false): void {
    this.operatorOutside = operatorOutside;
    if (this.outcome !== 'ongoing') return;
    this.time += dt;
    if (this.closingOutcome) {
      // Finish the accepted ride without giving the horde extra time after first light.
      this.sweepMoped(dt);
      this.resolveOutcome(dt);
      return;
    }
    if ((this.moonAge ?? 0) >= CUB_REACHES_WOOD + 1) this.settlePack('neutral');
    if (this.arrivalsEnabled) {
      this.advanceWaves(dt);
      this.tickClock(dt);
    }
    if (this.outage && this.outageAt !== null && this.time >= this.outageAt) {
      this.outageAt = null;
      this.cameraLost = this.outage.sector;
      this.cameraLostAt = this.time;
      this.events.push({ type: 'camera_lost', sector: this.outage.sector });
    }
    if (this.duskRingAt !== null && this.time >= this.duskRingAt && this.rattleSector) {
      // Something small went under the hedge: one ring, the camera shows the wire in the grass and nobody.
      this.duskRingAt = null;
      this.rattleAt = this.time;
      this.rattleRings = 1;
      this.rattleSeen = 1;
      this.rattleFate = 'low';
      this.events.push({ type: 'rattle', sector: this.rattleSector, kind: 'nobody', count: 1 });
    }
    // As with a scramble downstairs, leaving the desk abandons commands
    // still waiting for the hand. The empty chair cannot switch cameras.
    if (operatorOutside && this.hand) this.hand.queue.length = 0;
    else this.serveHand();
    if (this.fieldsDirty) this.rebuildFields();
    this.updateDevices(dt);
    this.updateAuras();
    this.sweepMoped(dt);
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      const previous = enemy.action;
      const restrained = enemy.nettedFor > 0 || enemy.stunnedFor > 0;
      this.updateEnemy(enemy, dt);
      enemy.actionSeconds = previous === enemy.action ? enemy.actionSeconds + dt : 0;
      if (enemy.action === 'crawl') {
        enemy.crawlDepth = Math.min(1, enemy.crawlDepth + dt / COMBAT.logCrawlLowerSeconds);
      } else if (enemy.crawlDepth > 0 && !restrained) {
        enemy.crawlDepth = Math.max(0, enemy.crawlDepth - dt / COMBAT.logCrawlLowerSeconds);
        enemy.crawlLog = null;
      }
    }
    this.settleBolts();
    this.separate();
    if (this.houseHp > 0) this.advanceHouseDefense();
    this.resolveOutcome(dt);
  }

  /** Brings in what is due: the running wave's arrivals; between waves, the ebb, the breath and the next wave. */
  private advanceWaves(dt: number): void {
    if (this.launched === 0) {
      if (this.time >= NIGHT_LEAD_IN) this.launchWave();
    } else if (this.pending.length === 0 && this.launched < this.waveCount) {
      this.betweenWaves(dt);
    }
    this.releaseDue(dt);
  }

  private launchWave(): void {
    const wave = this.plan.waves[this.launched];
    if (!wave) return;
    this.launched++;
    this.waveIndex = this.launched;
    this.engaged = false;
    this.lull = false;
    this.waveSpent = false;
    this.settledFor = null;
    this.neighbourDueAt = null;
    for (const group of wave.groups) {
      const escort = group.approach === 'file' && !ENEMIES[group.type].boss &&
        wave.groups.some(other => other.type === 'chief' && other.sector === group.sector);
      for (let n = 0; n < group.count; n++) {
        this.pending.push({ time: this.time + group.delay + n * group.every, wave: this.launched, delay: group.delay, sector: group.sector,
          type: group.type, approach: group.approach, ...(escort && { fileRank: n + 1 }) });
      }
    }
    this.pending.sort((a, b) => a.time - b.time);
    if (this.night === MOON_NIGHT && this.launched === MOON_WAVE) {
      this.moonStart = this.time;
      this.cubRun = planCubRun(this.devices.filter(d=>d.state!=='broken'));
    }
    this.events.push({ type: 'wave', index: this.launched, total: this.waveCount });
    if (this.launched === this.sirenWave) this.hushMayor();
    if (this.outage && this.launched === this.outage.wave && this.cameraLost === null) this.outageAt = this.time + this.outage.delay;
    if (this.ally && this.heldDoor !== null && this.launched === this.ally.turnsAtWave) this.allyTurns(this.ally);
  }

  private releaseDue(dt: number): void {
    const neighbour = this.pending.find((spawn) => ENEMIES[spawn.type].boss);
    if (neighbour && neighbour.time <= this.time && !this.neighbourMayEnter()) {
      // The packs due after his own come in after him: they wait with him. Those already coming keep coming.
      for (const spawn of this.pending) if (spawn.delay >= neighbour.delay) spawn.time += dt;
      this.pending.sort((a, b) => a.time - b.time);
    }
    while (this.pending.length > 0 && (this.pending[0] as PendingSpawn).time <= this.time) {
      const spawn = this.pending.shift() as PendingSpawn;
      const enemy = this.spawn(spawn.type, spawn.sector, true, spawn);
      this.lastSpawnAt = this.time;
      if (this.pending.length === 0 && this.launched === this.waveCount) this.dawnAt = this.time + this.plan.dawn;
      // The wolves drive off the pursuit. The Chief and his column arrive afterwards.
      if (this.packChoice === 'allied' && spawn.wave <= MOON_WAVE) this.packKill(enemy);
    }
  }

  /**
   * A neighbour comes in once his wave's first pack is at work on the yard, not on its first frame; never while
   * Hugo is in the house, and not on the heels of a door giving way. He waits at the edge, but not for long.
   */
  private neighbourMayEnter(): boolean {
    if (this.defense) return false;
    const waited = this.time - (this.neighbourDueAt ??= this.time);
    const patience = PACING.engageWait + PACING.edgeWait;
    if (!this.engaged && waited < PACING.engageWait) return false;
    if (this.operatorOutside && waited < patience) return false;
    return this.time - this.lastBreachAt >= PACING.breachQuiet || waited >= patience;
  }

  /**
   * Once a wave is all on the lot: when only a few of it are left, they give up and go back to the hedge; once
   * nobody is at a door the breath runs, and the next wave comes when it is over, or, while the yard has not
   * settled, when the hold runs out.
   * A neighbour never counts among the few: he draws back off the doorstep as the yard settles, and the breath
   * waits for him to be off it. The hold keeps a door he will not leave from stopping the night.
   */
  private betweenWaves(dt: number): void {
    // The pursuit is its own wave: nothing follows it before it is settled.
    if (this.moonAge !== null) return;
    let left = 0;
    let atDoor = false;
    let neighbourAtDoor = false;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const door = this.standsAtDoor(e);
      if (e.def.boss) neighbourAtDoor ||= door;
      else {
        left++;
        atDoor ||= door;
      }
    }
    const spent = left === 0 || (this.time - this.lastArrivalAt >= PACING.ebbAfter && left <= PACING.stragglers);
    if (spent) for (const e of this.enemies) if (e.alive && !e.def.boss) e.ebb = true;
    if (spent && !this.waveSpent && left > 0) this.events.push({ type: 'ebb', count: left });
    this.waveSpent ||= spent;
    this.lull = spent && !atDoor;
    const sinceLast = this.time - this.lastSpawnAt;
    if (this.lull && !neighbourAtDoor) {
      if (this.settledFor === null) {
        this.settledFor = 0;
        this.events.push({ type: 'breath', next: this.launched + 1, seconds: this.plan.breath });
      } else {
        this.settledFor += dt;
      }
    } else if (this.settledFor !== null) {
      this.settledFor = null;
      this.events.push({ type: 'stir', next: this.launched + 1 });
    }
    // The hold is for a yard that never settles: a breath that has begun is had whole.
    if (this.settledFor !== null ? this.settledFor >= this.plan.breath : sinceLast >= this.plan.hold) this.launchWave();
  }

  /** Within reach of the door of the side he stands on, as the desk counts it. */
  private standsAtDoor(e: Enemy): boolean {
    const entry = ENTRIES[sectorOf(Math.floor(e.x), Math.floor(e.y))];
    return Math.hypot(e.x - (entry.x + 0.5), e.y - (entry.y + 0.5)) < DOOR_REACH + 0.4;
  }

  /** The desk clock gains on dawn at the rate of what is left of the night, so a late wave slows it, never stops it. */
  private tickClock(dt: number): void {
    const left = this.timeToDawn();
    this.clock = left <= dt ? 1 : Math.min(1, this.clock + (dt * (1 - this.clock)) / left);
  }

  /** Seconds to first light: exact once the last wave is all on the lot, before that reckoned from the plan. */
  private timeToDawn(): number {
    if (Number.isFinite(this.dawnAt)) return this.dawnAt - this.time;
    const last = this.pending.at(-1);
    let left = this.plan.dawn + (last ? Math.max(0, last.time - this.time) : 0);
    for (let wave = this.launched; wave < this.waveCount; wave++) {
      const gap = wave === 0 ? NIGHT_LEAD_IN : this.plan.breath + PACING.gapGuess;
      const gone = wave > this.launched || last ? 0 : wave === 0 ? this.time : this.time - this.lastSpawnAt;
      left += Math.max(1, gap - gone) + this.waveSpan(wave);
    }
    return left;
  }

  private waveSpan(wave: number): number {
    return Math.max(0, ...(this.plan.waves[wave]?.groups ?? []).map((group) => group.delay + (group.count - 1) * group.every));
  }

  private spawn(type: EnemyTypeId, sector: SectorId, announce = true, group?: PendingSpawn): Enemy {
    const def = ENEMIES[type];
    const lane = LANES[sector][0]!;
    const edges = SPAWN_CELLS[sector];
    const cell = type === 'mower' || group?.approach === 'file' ? lane
      : this.rng.pick(group?.approach === 'verge' ? edges.filter(c => Math.hypot(c.x - lane.x, c.y - lane.y) >= 5) : edges);
    const enemy: Enemy = {
      id: this.nextEnemyId++,
      type,
      def,
      x: cell.x + 0.5,
      y: cell.y + 0.5,
      fx: 0,
      fy: 0,
      hp: def.hp,
      target: sector,
      action: 'walk',
      crawlLog: null,
      crawlDepth: 0,
      travel: 0,
      moveSpeed: def.speed,
      actionSeconds: 0,
      blowRecovery: 0,
      gripTarget: null,
      nettedFor: 0,
      stunnedFor: 0,
      hasteFor: 0,
      lureFor: 0,
      lureDevice: null,
      lit: false,
      shielded: false,
      ...(group?.fileRank && { fileRank: group.fileRank }),
      windup: 0,
      cooldown: 0,
      hitFlash: 0,
      offsetX: (this.rng.next() - 0.5) * 0.5,
      offsetY: (this.rng.next() - 0.5) * 0.5,
      trampled: new Set(),
      boss: null,
      alive: true,
    };
    if (def.boss) {
      const grace = PACING.arrivalGrace;
      enemy.boss = {
        // The mower idles at the end of his lane before he first revs: he is seen before he charges.
        phase: type === 'mower' ? 'arrive' : 'advance',
        timer: type === 'mower' ? grace : 0,
        sector,
        laneIndex: 0,
        waypoints: [],
        knocks: 0,
        ability: type === 'mayor' ? grace
          : type === 'chief' ? Math.max(grace + BOSS.chief.watchLead, BOSS.chief.whistleEvery * 0.5) : 0,
        speechTarget: null,
      };
      // No knock and no blow in his first seconds either.
      enemy.cooldown = grace;
      this.bossArrived = def.boss;
      this.events.push({ type: 'boss_spawn', boss: def.boss, sector });
    } else {
      enemy.target = this.chooseTarget(enemy, sector);
    }
    this.tracks.arrive(enemy, sector, Math.max(1, this.waveIndex));
    this.enemies.push(enemy);
    if (!enemy.fileRank) this.watch?.enter(enemy, sector, this.time, this.events);
    this.lastArrivalAt = this.time;
    // The wire spans the entry hedge. Use the edge the creature crossed, even when it flanks a different door.
    if (sector === this.rattleSector && this.rattleFate === 'held') this.crossWire(type, sector);
    if (announce) this.events.push({ type: 'spawn', enemy: type, sector });
    return enemy;
  }

  /** One crossing of the wired hedge: a walker rings the tins and is counted; anything else takes the wire with it. */
  private crossWire(type: EnemyTypeId, sector: SectorId): void {
    this.rattleAt = this.time;
    if (wireCrossing(type) === 'tear') {
      this.rattleFate = 'torn';
      this.events.push({ type: 'rattle', sector, kind: 'torn', count: this.rattleRings });
      return;
    }
    this.rattleRings++;
    if (this.cameraLost !== sector) this.rattleSeen++;
    this.events.push({ type: 'rattle', sector, kind: 'ring', count: this.rattleRings });
  }

  /** Seconds until the camera that is about to fail stops sending, once its wave has set out. Null before that, and after. */
  get cameraLossIn(): number | null {
    return this.outageAt === null ? null : Math.max(0, this.outageAt - this.time);
  }

  /** Seconds since that camera stopped sending; null while all four have their picture. */
  get cameraLostFor(): number | null {
    return this.cameraLostAt === null ? null : this.time - this.cameraLostAt;
  }

  private chooseTarget(enemy: Enemy, home: SectorId): SectorId {
    if (enemy.def.flanks) {
      // Prowlers go for the least defended door of the whole lot.
      const scored = SECTOR_IDS.map((sector) => {
        const barricade = this.barricades[sector];
        const traps = this.devices.filter((d) => d.state !== 'broken' && isTrap(d.type) && sectorOf(d.x, d.y) === sector).length;
        return { sector, score: flankScore(barricade.hp, traps, sector === home) + this.rng.next() * FLANK_VARIATION };
      });
      scored.sort((a, b) => a.score - b.score);
      return (scored[0] as { sector: SectorId }).sector;
    }
    const fields = enemy.def.breaksFences || enemy.def.jumps ? this.breachFields : this.walkFields;
    const cell = idx(Math.floor(enemy.x), Math.floor(enemy.y));
    return walkingDoor(fields, home, cell);
  }

  private rebuildFields(): void {
    this.fences = new Set(this.devices.filter((d) => DEVICES[d.type].blocks && d.state !== 'broken').map((d) => idx(d.x, d.y)));
    this.walkFields = doorFields(this.fences, false);
    this.breachFields = doorFields(this.fences, true);
    this.hornPaths = new HornPaths(this.fences);
    this.engineFields.clear();
    this.exitFields.clear();
    this.moonField = null;
    this.fieldsDirty = false;
  }

  private updateDevices(dt: number): void {
    const held = this.signatureSector();
    for (const device of this.devices) {
      if (device.state === 'armed') {
        const def = DEVICES[device.type];
        const auto = def.mode === 'auto';
        const tally = this.tallies.get(device.id);
        // Automatic traps wait for a manual order while the carrier holds out her pen.
        const waiting = auto && held !== null && sectorOf(device.x, device.y) === held;
        const { count, pressing, witness } = this.underTrap(device);
        if (auto && !waiting && (count >= def.targets || pressing)) {
          this.autoTriggers++;
          this.fire(device, true);
        } else if (count && tally) {
          const reason = waiting ? 'signature' : auto ? 'threshold' : this.awayFromDesk || this.operatorOutside
            ? 'away' : this.energy < def.energy ? 'power' : 'manual';
          // fire() clears the previous witness. Only record a later group the desk could act on.
          if (tally.fired && (reason !== 'manual' || this.cameraLost === sectorOf(device.x, device.y) ||
            (held && this.reachesCarrier(device.id)))) continue;
          const last = tally.sighting;
          // Prefer the largest usable group over a crowd seen with an empty battery.
          const samePriority = (reason === 'manual') === (last?.reason === 'manual');
          if (!last || (samePriority ? count > last.targets : reason === 'manual')) {
            const trace = this.tracks.mark(witness);
            tally.sighting = { reason, targets: count, ...(trace && { trace }) };
          }
        }
        continue;
      }
      if (device.state !== 'active' && device.state !== 'rearming') continue;
      device.timer -= dt;
      if (device.timer > 0) continue;
      if (device.state === 'active') {
        device.state = 'rearming';
        device.timer = DEVICES[device.type].rearmSeconds;
        if (device.type === 'barrier') this.raised.delete(idx(device.x, device.y));
      } else {
        device.state = 'armed';
        device.timer = 0;
        this.events.push({ type: 'device_ready', deviceId: device.id, device: device.type, x: device.x, y: device.y });
      }
    }
  }

  /** Recomputes per-tick statuses that depend on position: floodlights, the chief's order, horns. */
  private updateAuras(): void {
    const lights = this.devices.filter((d) => d.type === 'floodlight' && d.state === 'active');
    this.updateLightDetours(lights);
    const horns = this.devices.filter((d) => d.type === 'horn' && d.state === 'active');
    const chiefs = this.enemies.filter((e) => e.alive && e.type === 'chief');
    const lamp = this.lampDoor ? ENTRIES[this.lampDoor] : null;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const porch = lamp !== null && Math.hypot(e.x - (lamp.x + 0.5), e.y - (lamp.y + 0.5)) <= LAST_WATCH.lamp.radius;
      const beam = !porch && lights.find(l => Math.hypot(e.x - (l.x + 0.5), e.y - (l.y + 0.5)) <= DEVICES.floodlight.radius);
      const lit = porch || !!beam;
      if (beam && !e.lit) this.trapContact(beam, e);
      if (lit && !e.lit && this.time - (e.glareAt ?? -Infinity) >= GLARE_SETTLE_SECONDS) e.glareAt = this.time;
      e.lit = lit;
      e.shielded = !e.def.boss && chiefs.some((c) => Math.hypot(e.x - c.x, e.y - c.y) <= BOSS.chief.auraRadius);
      if (e.shielded && e.lureDevice !== null) {
        e.lureDevice = null;
        e.lureFor = 0;
      }
      if (e.def.boss || e.shielded) continue;
      for (const horn of horns) {
        if (Math.hypot(e.x - (horn.x + 0.5), e.y - (horn.y + 0.5)) <= DEVICES.horn.radius && this.canFollowHorn(horn, e)) {
          e.lureDevice = horn.id;
          e.lureFor = horn.timer;
        }
      }
    }
  }

  private updateLightDetours(lights: readonly DeviceRuntime[]): void {
    if (lights.length === 0) {
      this.lightDetours = null;
      return;
    }
    const current = this.lightDetours;
    if (current?.fences === this.fences && current.lights.length === lights.length &&
        lights.every((light, i) => current.lights[i] === light)) return;
    const blocked = new Set(this.fences);
    const radius = DEVICES.floodlight.radius;
    const span = Math.floor(radius + 0.5);
    for (const light of lights) {
      for (let dy = -span; dy <= span; dy++) {
        for (let dx = -span; dx <= span; dx++) {
          // Keep whole tiles clear so following the rim doesn't graze the light when a walker is off centre.
          if (inGrid(light.x + dx, light.y + dy) &&
              Math.hypot(Math.max(0, Math.abs(dx) - 0.5), Math.max(0, Math.abs(dy) - 0.5)) <= radius) {
            blocked.add(idx(light.x + dx, light.y + dy));
          }
        }
      }
    }
    this.lightDetours = { lights, fences: this.fences, blocked, fields: new Map() };
  }

  private updateEnemy(e: Enemy, dt: number): void {
    if (e.burst) this.watch?.tick(e, dt);
    e.hitFlash = Math.max(0, e.hitFlash - dt);
    if (e.hitCrawlDepth && e.hitFlash === 0 && e.nettedFor <= 0 && e.stunnedFor <= 0) e.hitCrawlDepth = 0;
    e.blowRecovery = Math.max(0, e.blowRecovery - dt);
    if (e.blowRecovery === 0) e.gripTarget = null;
    e.hasteFor = Math.max(0, e.hasteFor - dt);
    if (e.dazzledFor) e.dazzledFor = Math.max(0, e.dazzledFor - dt);
    if (e.waitFor) e.waitFor = Math.max(0, e.waitFor - dt);
    e.lureFor = Math.max(0, e.lureFor - dt);
    e.cooldown = Math.max(0, e.cooldown - dt);
    if (e.lureFor <= 0) e.lureDevice = null;

    if (e.nettedFor > 0 || e.stunnedFor > 0) {
      delete e.vault;
      e.nettedFor = Math.max(0, e.nettedFor - dt);
      if (e.nettedFor === 0) delete e.netCatch;
      e.stunnedFor = Math.max(0, e.stunnedFor - dt);
      if (e.hedgeCatch && (!e.stunnedFor || this.time - e.hedgeCatch.at >= holdSeconds)) delete e.hedgeCatch;
      if (e.boss && e.type === 'mower' && e.boss.phase === 'charge') this.jamMower(e);
      if (!(e.boss && e.type === 'mower')) e.action = 'idle';
      if (!e.boss || e.type !== 'mower') return;
    }

    if (e.waitFor) {
      // In line where the first blast found them. The second never comes.
      e.windup = 0;
      e.gripTarget = null;
      e.action = 'idle';
      return;
    }

    this.trample(e);
    const cub = this.moonCub;
    if (cub) {
      const goal = { x: Math.floor(cub.x), y: Math.floor(cub.y) };
      const cell = idx(goal.x, goal.y);
      if (!this.moonField || cell !== this.moonCell) {
        this.moonField = computeField(goal, { costly: this.fences, costlyPenalty: 6 });
        this.moonCell = cell;
      }
      e.windup = 0; e.gripTarget = null;
      const step = nextStep(this.moonField, Math.floor(e.x), Math.floor(e.y));
      if (step) this.followStep(e, step, dt);
      else e.action = 'idle';
      return;
    }

    if (e.ebb) {
      this.walkOut(e, dt);
      return;
    }

    if (e.boss && this.holdBack(e, e.boss, dt)) return;
    if (e.boss) {
      switch (e.type) {
        case 'mower':
          this.updateMower(e, e.boss, dt);
          return;
        case 'mail':
          this.updateMail(e, e.boss, dt);
          return;
        case 'mayor':
          if (this.updateMayorSpeech(e, e.boss, dt)) return;
          break;
        case 'chief':
          this.updateChiefWhistle(e, e.boss, dt);
          break;
        default:
          break;
      }
    }

    if (this.followPassage(e)) return;
    if (e.lureDevice !== null && this.followLure(e, dt)) return;
    if (this.followEngine(e, dt)) return;
    if (e.fileRank && e.shielded && this.followChief(e, e.fileRank, dt)) return;
    if (e.burst && this.watch?.holdForSignal(e, this.enemies, this.events)) return;
    this.advance(e, dt);
  }

  /** A straggler of a spent wave goes back down the lane of his door to the hedge, and off the lot. */
  private walkOut(e: Enemy, dt: number): void {
    const cx = Math.floor(e.x);
    const cy = Math.floor(e.y);
    let breaker = Boolean(e.def.breaksFences || e.def.jumps);
    let field = this.exitField(e.target, breaker);
    // Fenced in on this side: out through the palisade, as a breaker would.
    if (!breaker && !Number.isFinite(field[idx(cx, cy)] as number)) {
      breaker = true;
      field = this.exitField(e.target, true);
    }
    if (field[idx(cx, cy)] === 0) {
      this.tracks.finish(e, 'left');
      this.events.push({ type: 'left', enemy: { ...e } });
      e.alive = false;
      return;
    }
    const step = nextStep(field, cx, cy, breaker ? undefined : this.fences);
    if (step) this.followStep(e, step, dt);
    else e.action = 'idle';
  }

  private exitField(sector: SectorId, breaker: boolean): Field {
    const key = `${sector}:${breaker ? 'b' : 'w'}`;
    let field = this.exitFields.get(key);
    if (!field) {
      const exit = LANES[sector][0] as Cell;
      field = breaker ? computeField(exit, { costly: this.fences, costlyPenalty: 3 }) : computeField(exit, { blocked: this.fences });
      this.exitFields.set(key, field);
    }
    return field;
  }

  /**
   * Between two assaults a neighbour draws back off the doorstep and waits, his own business on hold, unless he is
   * in the middle of it: a signature, a speech, a charge, a blow already raised.
   */
  private holdBack(e: Enemy, boss: BossRuntime, dt: number): boolean {
    if (!this.lull || this.midGesture(e, boss)) return false;
    const here = sectorOf(Math.floor(e.x), Math.floor(e.y));
    const entry = ENTRIES[here];
    e.gripTarget = null;
    if (Math.hypot(e.x - (entry.x + 0.5), e.y - (entry.y + 0.5)) < DOOR_REACH + 1) {
      const lane = LANES[here];
      const back = lane[Math.max(0, lane.length - 4)] as Cell;
      e.action = 'walk';
      this.moveToward(e, back.x + 0.5, back.y + 0.5, e.def.speed, dt);
      return true;
    }
    e.action = 'idle';
    this.face(e, entry.x + 0.5, entry.y + 0.5);
    return true;
  }

  private midGesture(e: Enemy, boss: BossRuntime): boolean {
    if (e.windup > 0) return true;
    if (e.type === 'mail') return boss.phase === 'signature';
    if (e.type === 'mayor') return boss.phase === 'speech';
    if (e.type === 'mower') return boss.phase !== 'relocate';
    return false;
  }

  /** Walk in the Chief's own footprints. Yield to ordinary pathfinding around obstructions
   * and once the Chief reaches the barricade so the people at the back can attack. */
  private followChief(e: Enemy, rank: number, dt: number): boolean {
    const chief = this.enemies.find(other => other.alive && other.type === 'chief');
    if (!chief || chief.action !== 'walk' || chief.target !== e.target || this.chiefTracks.length === 0) return false;
    const first = this.chiefTracks[0]!;
    const stride = e.hasteFor > 0 ? 1.48 : 2;
    const between = Math.min(1, Math.hypot(chief.x - first.x, chief.y - first.y) / CHIEF_FOOTSTEP);
    const along = Math.min(this.chiefTracks.length - 1, rank * stride - between);
    const lead = this.chiefTracks[Math.floor(along)]!;
    const back = this.chiefTracks[Math.ceil(along)]!;
    const blend = along % 1;
    const mark = { x: lead.x + (back.x - lead.x) * blend, y: lead.y + (back.y - lead.y) * blend };
    const cx = Math.floor(e.x), cy = Math.floor(e.y), tx = Math.floor(mark.x), ty = Math.floor(mark.y);
    if (Math.abs(cx - tx) > 1 || Math.abs(cy - ty) > 1) return false;
    const blocked = (x: number, y: number) => isStaticBlocked(x, y) || this.fences.has(idx(x, y)) || this.raised.has(idx(x, y));
    if (blocked(tx, ty) || (cx !== tx && cy !== ty && (blocked(cx, ty) || blocked(tx, cy)))) return false;
    if ((mark.x - e.x) * chief.fx + (mark.y - e.y) * chief.fy < 0 || Math.hypot(mark.x - e.x, mark.y - e.y) < 0.025) {
      e.action = 'idle';
      e.fx = chief.fx;
      e.fy = chief.fy;
    } else {
      e.action = 'walk';
      this.moveToward(e, mark.x, mark.y, this.speedOf(e), dt);
    }
    return true;
  }

  /** Walk toward the target door, dealing with whatever stands in the way. */
  private advance(e: Enemy, dt: number): void {
    const entry = ENTRIES[e.target];
    const doorDistance = Math.hypot(e.x - (entry.x + 0.5), e.y - (entry.y + 0.5));
    if (doorDistance <= DOOR_REACH) {
      this.assaultDoor(e, dt);
      return;
    }

    const breaker = e.def.breaksFences || e.def.jumps;
    const field = (breaker ? this.breachFields : this.walkFields)[e.target];
    const blocked = breaker ? undefined : this.fences;
    const cx = Math.floor(e.x);
    const cy = Math.floor(e.y);
    const step = this.lightDetourStep(e, cx, cy) ?? nextStep(field, cx, cy, blocked);
    if (!step) {
      e.action = 'idle';
      return;
    }

    this.followStep(e, step, dt);
  }

  private lightDetourStep(e: Enemy, x: number, y: number): Cell | null {
    const detours = this.lightDetours;
    if (!detours || e.lit || e.def.boss) return null;
    let field = detours.fields.get(e.target);
    if (field === undefined) {
      const entry = ENTRIES[e.target];
      field = detours.blocked.has(idx(entry.x, entry.y)) ? null : computeField(entry, { blocked: detours.blocked });
      detours.fields.set(e.target, field);
    }
    // A door inside the pool or a yard with no clear bypass keeps its usual route.
    return field ? nextStep(field, x, y, detours.blocked) : null;
  }

  /** A standing palisade or a raised barrier on that cell, if any. */
  private obstacleAt(cellIndex: number): DeviceRuntime | undefined {
    if (!this.fences.has(cellIndex) && !this.raised.has(cellIndex)) return undefined;
    return this.devices.find((d) => idx(d.x, d.y) === cellIndex && d.state !== 'broken' && (DEVICES[d.type].blocks || d.state === 'active'));
  }

  private speedOf(e: Enemy): number {
    let speed = e.def.speed;
    if (e.burst?.stage === 'running') speed *= e.type === 'dog' ? 1.28 : 1.55;
    if (e.lit || e.dazzledFor) speed *= COMBAT.litSpeedMultiplier;
    if (e.hasteFor > 0) speed *= BOSS.chief.whistleSpeed;
    return speed;
  }

  private followStep(e: Enemy, step: Cell, dt: number): void {
    // Doors and horns both lead through the same yard. A raised barrier intercepts either route.
    const obstacle = this.obstacleAt(idx(step.x, step.y));
    if (obstacle) {
      if (!e.def.jumps) {
        if (obstacle.type === 'barrier') this.trapContact(obstacle, e);
        this.attackDevice(e, obstacle, dt);
        return;
      }
      if (!e.trampled.has(-obstacle.id)) {
        e.trampled.add(-obstacle.id);
        const approach = Math.hypot(step.x + 0.5 - e.x, step.y + 0.5 - e.y);
        e.vault = { start: e.travel, length: approach + 0.52 };
        this.events.push({ type: 'jump', x: step.x + 0.5, y: step.y + 0.5 });
      }
    }
    e.windup = 0;
    const cx = Math.floor(e.x);
    const cy = Math.floor(e.y);
    // Duck through intact rigs even while the winch hoists the load. A rig in
    // the next lane can swing across the route, but it has no overhead cover here.
    const log = e.def.crawlsUnderLogs && this.logs.find((d) =>
      d.state !== 'broken' &&
      (d === e.crawlLog || (d.x === cx && d.y === cy) || (d.x === step.x && d.y === step.y)) &&
      Math.hypot(e.x - d.x - 0.5, e.y - d.y - 0.5) <= COMBAT.logCrawlReach);
    e.crawlLog = log || null;
    e.action = log ? 'crawl' : 'walk';
    const speed = this.speedOf(e) * (log ? COMBAT.logCrawlSpeedMultiplier : 1);
    this.moveToward(e, step.x + 0.5 + e.offsetX * 0.6, step.y + 0.5 + e.offsetY * 0.6, speed, dt);
  }

  private moveToward(e: Enemy, tx: number, ty: number, speed: number, dt: number): boolean {
    const dx = tx - e.x;
    const dy = ty - e.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 1e-4) return true;
    const travel = Math.min(distance, speed * dt);
    e.travel += travel;
    e.moveSpeed = speed;
    e.x += (dx / distance) * travel;
    e.y += (dy / distance) * travel;
    e.fx = dx / distance;
    e.fy = dy / distance;
    return travel >= distance - 1e-6;
  }

  /** Blow-by-blow attackers telegraph; the rest gnaw continuously. Returns true when a blow lands. */
  private strike(e: Enemy, dt: number, sector: SectorId, kind: TelegraphKind, interval: number): boolean {
    if (e.def.windupSeconds <= 0) {
      e.action = 'attack';
      return true;
    }
    if (e.cooldown > 0) {
      e.action = 'idle';
      return false;
    }
    if (e.windup <= 0) {
      e.windup = e.def.windupSeconds;
      e.action = 'windup';
      if (kind === 'hoist' && e.boss) e.boss.sector = sector;
      this.telegraph(kind, e, sector, e.def.windupSeconds);
      return false;
    }
    e.windup -= dt;
    e.action = 'windup';
    if (e.windup > 0) return false;
    e.windup = 0;
    e.cooldown = interval;
    e.blowRecovery = BLOW_RECOVERY_SECONDS;
    e.action = 'attack';
    return true;
  }

  private telegraphKind(e: Enemy): TelegraphKind {
    if (e.type === 'mechanic') return 'hoist';
    return e.type === 'boar' ? 'boar' : 'ram';
  }

  private enterHouse(e: Enemy, sector: SectorId): void {
    const { id, type, def: { houseDamage: damage } } = e;
    const index = this.tracks.mark(id)?.index;
    const entry: CorridorEntry | undefined = index === undefined ? undefined : { index, damage: 0, result: 'inside' };
    if (entry) this.corridor.push(entry);
    const intruder = { id, type, sector, entry };
    this.events.push({ type: 'crossed', sector, enemy: { ...e } });
    // Nothing left in the shotgun: whoever gets in takes the house.
    if (this.shells <= 0) {
      this.takeHouse(intruder);
      return;
    }
    const defense = this.defense;
    // He is down there: whoever walks in finds him in the corridor and costs a shell, not the house, as long as he does
    // not face more than three at once.
    const met = defense !== null && defense.intruders.length < HOUSE_FACED;
    if (!met) {
      // Met by nobody: the house pays first.
      if (entry) entry.damage = Math.min(this.houseHp, damage);
      this.loseHouse(damage);
      this.events.push({ type: 'entered', sector, enemy: type, damage });
      if (this.houseHp <= 0) return;
    }
    if (defense) {
      // The pump was ready and the corridor empty: the blast is for the moment he comes through the door.
      if (defense.intruders.length === 0) defense.nextShotAt = Math.max(defense.nextShotAt, this.time);
      defense.intruders.push(intruder);
      defense.clearSince = defense.backAt = null;
      return;
    }
    // Nobody is in the corridor: he waits inside for the next sortie, and its shell.
    this.inside.push(intruder);
    this.answerIntruders();
  }

  /**
   * He goes down for everyone in the house, as soon as he is not out with the crossbow and has his breath: all of it
   * while fewer than three wait in there, none of it once they are three.
   */
  private answerIntruders(): void {
    if (this.defense || this.inside.length === 0 || this.houseHp <= 0 || this.closingOutcome) return;
    // The gun went empty with someone still in there.
    if (this.shells <= 0) {
      this.takeHouse(this.inside[0]!);
      return;
    }
    if (this.operatorOutside || (this.time < this.nextDefenseAt && this.inside.length < HOUSE_FACED)) return;

    const intruders = this.inside.splice(0);
    const { sector } = intruders[0]!;
    this.lastHouseShot = null;
    this.defense = { shotsBefore: this.shellsFired, started: this.time, nextShotAt: this.time + HOUSE_FIRST_BLAST, intruders, clearSince: null, backAt: null };
    if (this.hand) this.hand.queue.length = 0;
    // Leave a live picture of the breach on the monitor as the operator gets up.
    let feed = sector;
    if (feed === this.cameraLost) feed = this.camera === this.cameraLost
      ? SECTOR_IDS.find(other => other !== this.cameraLost)! : this.camera;
    this.firstHouseDefense ??= { kind: 'defense', sector, feed, started: this.time };
    this.carryOut({ kind: 'look', sector: feed });
    this.events.push({ type: 'house_defense', sector });
  }

  private advanceHouseDefense(): void {
    const defense = this.defense;
    if (!defense) {
      this.answerIntruders();
      return;
    }
    // One blast a body, as fast as the pump is worked, for as long as someone is in the corridor.
    while (defense.intruders.length > 0 && this.time >= defense.nextShotAt) {
      const target = defense.intruders.shift()!;
      defense.nextShotAt += HOUSE_PUMP_SECONDS;
      // The trigger on an empty chamber: the one still standing in the corridor takes the house.
      if (this.shells <= 0) {
        this.takeHouse(target);
        return;
      }
      this.shells--;
      this.shellsFired++;
      if (target.entry) target.entry.result = 'shot';
      this.kills[target.type] = (this.kills[target.type] ?? 0) + 1;
      this.killCount++;
      this.indoorKills++;
      this.lastHouseShot = { at: this.time, sector: target.sector };
      this.events.push({ type: 'house_shot', sector: target.sector, showAt: this.time, shells: this.shells, enemyId: target.id });
    }
    if (defense.intruders.length > 0) return;
    // The corridor is empty. He does not climb the stairs for the second it takes the next one to walk in: he holds it
    // while someone is on the doorstep of a door that no longer holds, for a few seconds at most, and not past dawn.
    defense.clearSince ??= this.time;
    const watching = this.time < this.dawnAt && this.time - defense.clearSince < HOUSE_WATCH_SECONDS && this.someoneComingIn();
    if (watching) defense.backAt = null;
    else defense.backAt ??= Math.max(defense.started + HOUSE_RETURN_SECONDS, this.time + HOUSE_CLIMB_SECONDS);
    if (defense.backAt !== null && this.time >= defense.backAt) {
      this.defense = null;
      this.nextDefenseAt = this.time + DESK_RECOVERY_SECONDS;
      this.events.push({ type: 'desk_return', spent: this.shellsFired - defense.shotsBefore });
    }
  }

  /** One of them is walking up to a door that no longer holds, close enough to be in the corridor in a moment. */
  private someoneComingIn(): boolean {
    return this.enemies.some((e) => {
      if (!e.alive || e.def.boss || e.ebb || e.lureDevice !== null || this.barricades[e.target].hp > 0) return false;
      const entry = ENTRIES[e.target];
      return Math.hypot(e.x - (entry.x + 0.5), e.y - (entry.y + 0.5)) <= HOUSE_WATCH_CELLS;
    });
  }

  private assaultDoor(e: Enemy, dt: number): void {
    const sector = e.target;
    this.tracks.doorstep(e, sector);
    const barricade = this.barricades[sector];
    const entry = ENTRIES[sector];
    this.face(e, entry.x + 0.5, entry.y + 0.5);

    if (barricade.hp > 0) {
      const continuous = e.def.windupSeconds <= 0;
      if (!this.strike(e, dt, sector, this.telegraphKind(e), e.type === 'mechanic' ? BOSS.mechanic.blowInterval : 1.2)) return;
      e.gripTarget = sector;
      this.hitBarricade(sector, continuous ? e.def.barricadeDamage * dt : e.def.barricadeDamage, !continuous);
      return;
    }

    // He is standing on this doorstep, the door shut behind him: nobody gets past. They are on him, and the
    // scene that put him there says what that costs (scenes/epic-night.ts).
    if (this.doorstepHeld === sector) {
      e.action = 'attack';
      return;
    }
    // The door is open: nobody waits on the doorstep, each of them walks in.
    if (!e.def.boss) {
      e.alive = false;
      this.tracks.finish(e, 'inside');
      this.enterHouse(e, sector);
      return;
    }
    // Bosses stay on the doorstep and keep hammering the house itself.
    if (e.def.windupSeconds <= 0) {
      if (e.cooldown > 0) return;
      e.cooldown = 2.5;
      e.action = 'attack';
      e.blowRecovery = BLOW_RECOVERY_SECONDS;
    } else if (!this.strike(e, dt, sector, this.telegraphKind(e), 3)) {
      return;
    }
    this.loseHouse(e.def.houseDamage);
    this.events.push({ type: 'entered', sector, enemy: e.type, damage: e.def.houseDamage });
  }

  /** What was bitten turns, from inside: the planks he was holding are pulled half off. */
  private allyTurns(ally: Ally): void {
    this.heldDoor = null;
    const barricade = this.barricades[ally.sector];
    this.events.push({ type: 'ally_turned', sector: ally.sector });
    // The last splinter can give way from the hall. Count that breach exactly as a blow from outside.
    this.hitBarricade(ally.sector, barricade.hp - Math.round(barricade.hp * (1 - ally.loss)), false);
  }

  /** The ally bracing the planks and the lamp across the street soften outside blows. */
  doorDamage(sector: SectorId, amount: number): number {
    if (this.ally && this.heldDoor === sector) amount *= this.ally.factor;
    if (this.lampDoor === sector) amount *= LAST_WATCH.lamp.blows;
    return amount;
  }

  private hitBarricade(sector: SectorId, amount: number, announce: boolean, fromInside = false): void {
    const barricade = this.barricades[sector];
    if (barricade.hp <= 0) return;
    if (!fromInside) amount = this.doorDamage(sector, amount);
    barricade.hp = Math.max(0, barricade.hp - amount);
    this.engaged = true;
    if (announce) this.events.push({ type: 'barricade_hit', sector, damage: amount });
    if (barricade.hp <= 0) {
      this.breaches++;
      this.lastBreachAt = this.time;
      if (this.highlight?.kind !== 'breach') this.highlight = { kind: 'breach', sector };
      this.events.push({ type: 'breach', sector });
      this.addDecal('debris', ENTRIES[sector].x, ENTRIES[sector].y);
    }
  }

  /** Someone got in and there was nothing left to stop him: the night is lost at once, by the usual way out. */
  private takeHouse({ sector, entry }: Intruder): void {
    if (this.houseHp <= 0) return;
    if (entry) {
      entry.result = 'dry';
      entry.damage += this.houseHp;
    }
    this.dry = true;
    this.events.push({ type: 'house_dry', sector });
    this.loseHouse(this.houseHp);
  }

  private loseHouse(amount: number): void {
    this.houseHp = Math.max(0, this.houseHp - amount);
    this.houseDamage += amount;
  }

  private attackDevice(e: Enemy, device: DeviceRuntime, dt: number): void {
    this.face(e, device.x + 0.5, device.y + 0.5);
    const continuous = e.def.windupSeconds <= 0;
    if (!this.strike(e, dt, sectorOf(device.x, device.y), this.telegraphKind(e), 0.7)) return;
    e.gripTarget = device.id;
    const amount = continuous ? Math.max(6, e.def.barricadeDamage * 1.5) * dt : e.def.barricadeDamage * FENCE_BLOW_FACTOR;
    this.damageDevice(device, amount, e, 'attack');
  }

  private damageDevice(device: DeviceRuntime, amount: number, enemy: Enemy, cause: DeviceLoss['cause']): void {
    if (device.state === 'broken') return;
    device.hp -= amount;
    if (device.hp > 0) return;
    device.hp = 0;
    const wasBlocking = DEVICES[device.type].blocks;
    device.state = 'broken';
    device.timer = 0;
    this.raised.delete(idx(device.x, device.y));
    // A charge can cross into this tile before the end-of-tick sample.
    this.tracks.step(enemy);
    const trace = this.tracks.mark(enemy.id);
    this.deviceLosses.push({ deviceId: device.id, enemy: enemy.type, cause, ...(trace && { trace }) });
    if (!this.highlight || this.highlight.kind === 'catch') this.highlight = { kind: 'broken', deviceId: device.id };
    this.events.push({ type: 'device_broken', deviceId: device.id, device: device.type, x: device.x, y: device.y });
    this.addDecal('debris', device.x, device.y);
    if (wasBlocking) this.fieldsDirty = true;
  }

  private trample(e: Enemy): void {
    if (!e.def.tramples || (e.type === 'mower' && e.boss?.phase === 'charge')) return;
    const cx = Math.floor(e.x);
    const cy = Math.floor(e.y);
    for (const device of this.devices) {
      if (device.x !== cx || device.y !== cy || device.state === 'broken') continue;
      if (DEVICES[device.type].blocks || e.trampled.has(device.id)) continue;
      if (device.type === 'barrier' && device.state === 'active') continue;
      e.trampled.add(device.id);
      this.damageDevice(device, TRAMPLE_DAMAGE * e.def.size, e, 'trample');
    }
  }

  private followLure(e: Enemy, dt: number): boolean {
    const horn = e.lureDevice === null ? undefined : this.device(e.lureDevice);
    if (!horn || horn.state !== 'active') {
      e.lureDevice = null;
      e.lureFor = 0;
      return false;
    }
    const distance = Math.hypot(e.x - (horn.x + 0.5), e.y - (horn.y + 0.5));
    if (distance < 0.95) {
      this.trapContact(horn, e);
      e.action = 'attack';
      this.face(e, horn.x + 0.5, horn.y + 0.5);
      this.damageDevice(horn, LURE_GNAW_DPS * dt, e, 'gnaw');
      return true;
    }
    const step = nextStep(this.hornPaths.to(horn), Math.floor(e.x), Math.floor(e.y), this.fences);
    if (!step) {
      e.lureDevice = null;
      e.lureFor = 0;
      return false;
    }
    this.trapContact(horn, e);
    this.followStep(e, step, dt);
    return true;
  }

  /**
   * The infected go to noise. From its release to its blast, the moped's engine draws its sector
   * onto its line the way a horn draws its radius: same routes, same deaf ears.
   */
  private followEngine(e: Enemy, dt: number): boolean {
    const ride = this.mopedRide;
    if (!ride || ride.blastAt !== null || e.def.boss || e.shielded) return false;
    const cx = Math.floor(e.x);
    const cy = Math.floor(e.y);
    if (sectorOf(cx, cy) !== ride.sector) return false;
    const [from, to] = ride.path;
    const dx = to.x - from.x, dy = to.y - from.y;
    const along = Math.max(0, Math.min(1, ((e.x - from.x) * dx + (e.y - from.y) * dy) / (dx * dx + dy * dy)));
    const goal = { x: Math.floor(from.x + along * dx), y: Math.floor(from.y + along * dy) };
    let field = this.engineFields.get(idx(goal.x, goal.y));
    if (!field) {
      field = computeField(goal, { blocked: this.fences });
      this.engineFields.set(idx(goal.x, goal.y), field);
    }
    // Already on the line: carry on toward the door the engine is coming from.
    const step = nextStep(field, cx, cy, this.fences);
    if (!step) return false;
    this.followStep(e, step, dt);
    return true;
  }

  // ───────────────────────────── Bosses ─────────────────────────────

  private updateMower(e: Enemy, boss: BossRuntime, dt: number): void {
    const lane = LANES[boss.sector];
    if ((e.nettedFor > 0 || e.stunnedFor > 0) && (boss.phase === 'relocate' || boss.phase === 'reverse')) {
      e.action = 'idle';
      return;
    }
    switch (boss.phase) {
      case 'arrive': {
        e.action = 'idle';
        const entry = ENTRIES[boss.sector];
        this.face(e, entry.x + 0.5, entry.y + 0.5);
        boss.timer -= dt;
        if (boss.timer > 0) return;
        boss.phase = 'rev';
        boss.timer = e.def.windupSeconds;
        this.telegraph('mower', e, boss.sector, e.def.windupSeconds);
        return;
      }
      case 'relocate': {
        e.action = 'walk';
        const waypoint = boss.waypoints[0];
        if (!waypoint) {
          boss.phase = 'rev';
          boss.timer = e.def.windupSeconds;
          this.telegraph('mower', e, boss.sector, e.def.windupSeconds);
          return;
        }
        if (this.moveToward(e, waypoint.x + 0.5, waypoint.y + 0.5, BOSS.mower.relocateSpeed, dt)) boss.waypoints.shift();
        return;
      }
      case 'rev': {
        e.action = 'rev';
        const entry = ENTRIES[boss.sector];
        e.fx = Math.sign(entry.x + 0.5 - e.x);
        e.fy = Math.sign(entry.y + 0.5 - e.y);
        if (e.nettedFor > 0 || e.stunnedFor > 0) return;
        boss.timer -= dt;
        if (boss.timer <= 0) {
          boss.phase = 'charge';
          boss.laneIndex = 0;
        }
        return;
      }
      case 'charge': {
        e.action = 'charge';
        const cell = lane[Math.min(boss.laneIndex + 1, lane.length - 1)] as Cell;
        const wasInCell = Math.floor(e.x) === cell.x && Math.floor(e.y) === cell.y;
        const reached = this.moveToward(e, cell.x + 0.5, cell.y + 0.5, mowerSpeed(e), dt);
        const enteredCell = !wasInCell && Math.floor(e.x) === cell.x && Math.floor(e.y) === cell.y;
        if (!enteredCell && !reached) return;
        this.addDecal('mown', cell.x, cell.y);
        const device = this.devices.find((d) => d.x === cell.x && d.y === cell.y && d.state !== 'broken');
        if (device) {
          const raisedBarrier = device.type === 'barrier' && device.state === 'active';
          this.damageDevice(device, Infinity, e, 'charge');
          if (raisedBarrier) {
            // Blades meet a striped wall: the wall loses, but so does the momentum.
            this.damage(e, 80, 'barrier');
            this.trapContact(device, e);
            this.jamMower(e);
            return;
          }
        }
        if (!reached) return;
        boss.laneIndex = Math.min(boss.laneIndex + 1, lane.length - 1);
        if (boss.laneIndex >= lane.length - 1) {
          this.tracks.doorstep(e, boss.sector);
          const barricade = this.barricades[boss.sector];
          if (barricade.hp > 0) {
            e.gripTarget = boss.sector;
            e.blowRecovery = BLOW_RECOVERY_SECONDS;
            this.hitBarricade(boss.sector, e.def.barricadeDamage, true);
          } else {
            this.loseHouse(e.def.houseDamage);
            this.events.push({ type: 'entered', sector: boss.sector, enemy: e.type, damage: e.def.houseDamage });
          }
          this.jamMower(e);
          // One strip mown to the door.
          boss.gesture = true;
        }
        return;
      }
      case 'jam': {
        e.action = 'jam';
        boss.timer -= dt;
        if (boss.timer <= 0 && e.nettedFor <= 0 && e.stunnedFor <= 0) boss.phase = 'reverse';
        return;
      }
      case 'reverse': {
        e.action = 'walk';
        const start = lane[0] as Cell;
        if (this.moveToward(e, start.x + 0.5, start.y + 0.5, e.def.speed, dt)) {
          const from = boss.sector;
          boss.sector = nextSector(from);
          boss.waypoints = [CORNER_AFTER[from], LANES[boss.sector][0] as Cell];
          boss.phase = 'relocate';
        }
        return;
      }
      default:
        boss.phase = 'reverse';
    }
  }

  private jamMower(e: Enemy): void {
    if (!e.boss) return;
    e.boss.phase = 'jam';
    e.boss.timer = BOSS.mower.jamSeconds;
    e.action = 'jam';
    this.events.push({ type: 'interrupt', x: e.x, y: e.y, pose: impactPose(e) });
  }

  private updateMail(e: Enemy, boss: BossRuntime, dt: number): void {
    if (e.target !== boss.sector) {
      const foot = doorStance(e);
      if (foot.threshold) e.mailExit = { sector: foot.threshold, dx: foot.x - e.x, dy: foot.y - e.y, atTravel: e.travel };
    }
    e.target = boss.sector;
    const entry = ENTRIES[boss.sector];
    const distance = Math.hypot(e.x - (entry.x + 0.5), e.y - (entry.y + 0.5));
    if (distance > DOOR_REACH) {
      this.advance(e, dt);
      return;
    }
    this.tracks.doorstep(e, boss.sector);
    if (boss.phase === 'signature') {
      e.action = 'idle';
      boss.timer -= dt;
      if (boss.timer <= 0) {
        this.letterDelivered = true;
        this.events.push({ type: 'registered_letter', stage: 'delivered', at: this.time, from: letterCarrier(e, 1) });
        boss.gesture = true;
        boss.phase = 'round';
        boss.sector = nextSector(boss.sector);
      }
      return;
    }
    // On the doorstep: two brisk knocks, then on with the round.
    e.action = 'attack';
    this.face(e, entry.x + 0.5, entry.y + 0.5);
    if (e.cooldown > 0) return;
    e.cooldown = BOSS.mail.knockInterval;
    e.blowRecovery = BLOW_RECOVERY_SECONDS;
    const barricade = this.barricades[boss.sector];
    const registered = this.night === BOSS.mail.deliveryNight && boss.sector === 'portail' && boss.phase === 'advance';
    if (registered) {
      e.gripTarget = boss.sector;
      this.events.push({ type: 'registered_letter', stage: 'knock' });
    } else if (barricade.hp > 0) {
      e.gripTarget = boss.sector;
      this.hitBarricade(boss.sector, e.def.barricadeDamage, true);
    } else {
      this.loseHouse(e.def.houseDamage);
      this.events.push({ type: 'entered', sector: boss.sector, enemy: e.type, damage: e.def.houseDamage });
    }
    boss.knocks++;
    if (boss.knocks >= BOSS.mail.knocksPerDoor) {
      boss.knocks = 0;
      if (registered) {
        boss.phase = 'signature';
        boss.timer = BOSS.mail.signatureSeconds;
        this.events.push({ type: 'registered_letter', stage: 'waiting' });
      } else {
        // Off her delivery night, two knocks at a door are her whole errand.
        if (this.night !== BOSS.mail.deliveryNight) boss.gesture = true;
        boss.sector = nextSector(boss.sector);
      }
    }
  }

  /**
   * The siren's call sounds with the Mayor in the yard: she lowers her megaphone for it, as she always did, and her
   * countdown to the next speech starts again from the top. Nobody orders it and she changes nothing else: a speech
   * already begun is finished (it has reset the countdown itself), and she walks on as she was. At most one speech lost.
   */
  private hushMayor(): void {
    if (!this.mayorYields) return;
    for (const e of this.enemies) {
      if (e.alive && e.type === 'mayor' && e.boss && e.boss.phase !== 'speech') e.boss.ability = BOSS.mayor.speechEvery;
    }
  }

  /** Returns true while the mayor is busy speaking (she does not advance). */
  private updateMayorSpeech(e: Enemy, boss: BossRuntime, dt: number): boolean {
    if (boss.phase === 'speech') {
      e.action = 'speech';
      boss.timer -= dt;
      if (boss.timer > 0) return true;
      boss.phase = 'advance';
      boss.gesture = true;
      if (!this.arrivalsEnabled) return false;
      const sector = boss.speechTarget ?? nextSector(e.target);
      for (const [type, count] of Object.entries(BOSS.mayor.reinforcements) as [EnemyTypeId, number][]) {
        for (let n = 0; n < count; n++) this.spawn(type, sector, false);
      }
      this.events.push({ type: 'reinforcements', sector });
      return false;
    }
    // She campaigns for as long as an assault is on, from a wave's start to its ebb; in a breath she waits (holdBack).
    if (!this.waveSpent) boss.ability -= dt;
    if (boss.ability > 0) return false;
    boss.ability = BOSS.mayor.speechEvery;
    boss.phase = 'speech';
    boss.timer = e.def.windupSeconds;
    const others = SECTOR_IDS.filter((s) => s !== sectorOf(Math.floor(e.x), Math.floor(e.y)));
    boss.speechTarget = this.rng.pick(others);
    this.telegraph('speech', e, boss.speechTarget, e.def.windupSeconds);
    return true;
  }

  /** Whoever answered the relay on the last night takes a door: a lamp on the back one until dawn, a passage at the gate, once. */
  keepWatch(watch: RelayWatch): void {
    if (this.outcome !== 'ongoing') return;
    if (watch.back) this.lampDoor = LAST_WATCH.lamp.door;
    if (watch.gate && !this.passage) this.passage = { until: this.time + LAST_WATCH.passage.seconds, gate: LANES[LAST_WATCH.passage.door][0]! };
  }

  /** Anything alive draws them, as the cub did: while the people on the road are in sight, the whole lot stands turned towards the gate. La Maire does not turn. */
  private followPassage(e: Enemy): boolean {
    const passage = this.passage;
    if (!passage || this.time >= passage.until || e.def.boss) return false;
    // They only look: sending them to the gate would walk them back through the yard's own palisades.
    e.windup = 0;
    e.gripTarget = null;
    e.action = 'idle';
    this.face(e, passage.gate.x + 0.5, passage.gate.y + 0.5);
    return true;
  }

  /** One blast from the house, once a night: the villagers on the lot stand and wait for the second. Returns how many stopped. */
  blowWhistle(): number {
    if (this.outcome !== 'ongoing' || this.closingOutcome || this.whistledAt !== null) return 0;
    this.whistledAt = this.time;
    let stopped = 0;
    for (const e of this.enemies) {
      if (!e.alive || !obeysWhistle(e.type)) continue;
      e.waitFor = LAST_WATCH.whistle.seconds;
      stopped++;
    }
    return stopped;
  }

  private updateChiefWhistle(e: Enemy, boss: BossRuntime, dt: number): void {
    const last = this.chiefTracks[0];
    if (!last || Math.hypot(e.x - last.x, e.y - last.y) >= CHIEF_FOOTSTEP) {
      this.chiefTracks.unshift({ x: e.x, y: e.y });
      this.chiefTracks.length = Math.min(7, this.chiefTracks.length);
    }
    const before = boss.ability;
    boss.ability -= dt;
    if (before > BOSS.chief.watchLead && boss.ability <= BOSS.chief.watchLead)
      this.telegraph('watch', e, sectorOf(Math.floor(e.x), Math.floor(e.y)), BOSS.chief.watchLead);
    if (boss.ability > 0) return;
    boss.ability = BOSS.chief.whistleEvery;
    for (const other of this.enemies) {
      if (other.alive && !other.def.boss && Math.hypot(other.x - e.x, other.y - e.y) <= BOSS.chief.auraRadius) other.hasteFor = BOSS.chief.whistleSeconds;
    }
    this.telegraph('whistle', e, sectorOf(Math.floor(e.x), Math.floor(e.y)), BOSS.chief.whistleSeconds);
    boss.gesture = true;
  }

  // ───────────────────────────── Combat helpers ─────────────────────────────

  private face(e: Enemy, x: number, y: number): void {
    const dx = x - e.x;
    const dy = y - e.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 0.001) return;
    e.fx = dx / distance;
    e.fy = dy / distance;
  }

  private telegraph(kind: TelegraphKind, e: Enemy, sector: SectorId, seconds: number): void {
    this.events.push({ type: 'telegraph', kind, enemyId: e.id, x: e.x, y: e.y, sector, seconds });
  }

  /** Cancels a wind-up or a speech in progress. */
  private interrupt(e: Enemy): void {
    const wasWinding = e.windup > 0 || (e.boss?.phase === 'speech' && e.type === 'mayor');
    // Whichever trap stops the armed hoist, the slip stays on the door it was raised against.
    if (this.night === BOSS_NIGHT.mechanic && e.boss && hoistAge(e) !== null) {
      this.mechanicStoppedAt ??= e.boss.sector;
      e.boss.gesture = true;
    }
    e.windup = 0;
    if (e.boss && e.type === 'mayor' && e.boss.phase === 'speech') {
      e.boss.phase = 'advance';
      e.boss.ability = BOSS.mayor.speechEvery * 0.7;
    }
    if (wasWinding) {
      e.cooldown = Math.max(e.cooldown, 1.2);
      this.events.push({ type: 'interrupt', x: e.x, y: e.y, pose: impactPose(e) });
    }
  }

  mopedRide: {
    sector: SectorId;
    start: number;
    path: readonly [Cell, Cell];
    impact: Cell;
    hit: Set<number>;
    impacts: MopedHit[];
    refused: boolean;
    contact?: { readonly at: number; readonly id: number; readonly pushX: number; readonly pushY: number; readonly fatal: boolean };
    departed: boolean;
    blastAt: number | null;
    bladeKills: number;
    blastKills: number;
  } | null = null;

  get mopedPass(): MopedPass | undefined {
    const ride = this.mopedRide;
    return ride?.blastAt != null ? { sector: ride.sector, hits: [...ride.impacts] } : undefined;
  }

  /** Try the release against the people visible now. The motor can draw them
   * onto a trap, a net can hold them short of the blast, and an order already
   * in the hand queue still fires. Never bring in the rest of the wave. */
  *previewMoped(sector: SectorId): Generator<void, MopedForecast> {
    const empty = { targets: [], traps: [], risksLetter: false };
    if (this.cameraLost === sector || this.mopedRide || this.operatorOutside || this.awayFromDesk || this.outcome !== 'ongoing') return empty;
    const visible = this.enemies.filter(e => e.alive && sectorOf(Math.floor(e.x), Math.floor(e.y)) !== this.cameraLost);
    if (!visible.length) return empty;
    const trial = this.releasePreview(visible);
    // Keep references even after the simulation sweeps the dead off the lot.
    const actors = [...trial.enemies];
    for (const e of actors) trial.tracks.arrive(e, e.target, this.waveIndex || 1);
    if (!trial.launchMoped(sector)) return empty;
    const ride = trial.mopedRide!;
    // Keep the real 60 Hz collision order. A busy desk can spread these
    // batches across frames without changing the predicted contacts.
    while (ride.blastAt === null) {
      for (let i = 0; i < 6 && ride.blastAt === null; i++) trial.step(NIGHT_STEP);
      if (ride.blastAt === null) yield;
    }

    const lane = mopedLane(sector);
    const targets = new Set(ride.impacts.map(hit => actors[hit.index]!.id));
    const traps: MopedForecast['traps'][number][] = [];
    for (const [i, track] of trial.tracks.snapshot().entries()) {
      if (track.finish !== 'spikes' && track.finish !== 'log' && track.finish !== 'barrier') continue;
      const e = actors[i]!;
      if (targets.has(e.id)) continue;
      if (bladeContact(lane, e.x, e.y, 0, lane.length) !== null
        || Math.hypot(e.x - lane.end.x, e.y - lane.end.y) <= MOPED_BLAST_RADIUS) traps.push(track.finish);
    }
    return { targets: [...targets], traps, risksLetter: ride.refused };
  }

  /** Clone the live combat graph in one pass so e.g. a crawling runner keeps
   * its reference to the correct log. Discard history and future arrivals.
   * Rebuild the stateful helpers and share only the pure cub trajectory. */
  private releasePreview(enemies: Enemy[]): NightSim {
    const state = structuredClone({
      ...this, enemies, rng: null, cubRun: null, watch: null, tracks: null, hornPaths: null, corridor: [],
      events: [], decals: [], pending: [], arrivalsEnabled: false,
    });
    return Object.assign(Object.create(NightSim.prototype), state, {
      rng: createRng(this.rng.state()), tracks: new NightTracks(), cubRun: this.cubRun,
      watch: this.watch && new HedgeWatch(null), hornPaths: new HornPaths(this.fences),
    });
  }

  /** Synchronous count for offline simulations and balance checks. */
  mopedTargets(sector: SectorId): number {
    const preview = this.previewMoped(sector);
    let slice = preview.next();
    while (!slice.done) slice = preview.next();
    return slice.value.targets.length;
  }

  launchMoped(sector: SectorId): boolean {
    if (this.awayFromDesk || this.operatorOutside || this.mopedRide || this.outcome !== 'ongoing') return false;
    const [origin, impact] = mopedPath(sector);
    this.mopedRide = { sector, start: this.time, path: [origin, impact], impact, hit: new Set(), impacts: [], refused: false, departed: false, blastAt: null, bladeKills: 0, blastKills: 0 };
    return true;
  }

  private mopedStrike(e: Enemy, by: MopedHit['by']): void {
    const ride = this.mopedRide!;
    const before = this.letterRefused;
    this.damage(e, by === 'blades' ? 95 : 190, 'moped');
    if (!before && this.letterRefused) ride.refused = true;
    // A survivor can still move or reach a door before the next recorded step.
    this.tracks.step(e);
    const mark = this.tracks.mark(e.id);
    if (mark) ride.impacts.push({ ...mark, by, fatal: !e.alive });
  }

  private sweepMoped(dt: number): void {
    const ride = this.mopedRide;
    if (!ride || ride.blastAt !== null) return;
    const driveAt = ride.start + MOPED_EXIT_SECONDS;
    const age = this.time - driveAt;
    if (age < 0) return;
    if (!ride.departed) {
      ride.departed = true;
      this.events.push({ type: 'moped_departure' });
    }
    const lane = mopedLane(ride.sector);
    const { end, ux, uy, length } = lane;
    const from = Math.max(0, (age - dt) / MOPED_RUN_SECONDS) * length;
    const to = Math.min(1, age / MOPED_RUN_SECONDS) * length;
    for (const e of this.enemies) {
      if (!e.alive || ride.hit.has(e.id)) continue;
      const side = bladeContact(lane, e.x, e.y, from, to);
      if (side === null) continue;
      ride.hit.add(e.id);
      this.mopedStrike(e, 'blades');
      if (!ride.contact) {
        ride.contact = { at: this.time, id: e.id, pushX: -uy * side, pushY: ux * side, fatal: !e.alive };
        this.events.push({ type: 'moped_blade_contact' });
      }
      if (!e.alive) ride.bladeKills++;
    }
    if (age < MOPED_RUN_SECONDS) return;
    ride.blastAt = driveAt + MOPED_RUN_SECONDS;
    for (const e of this.enemies) {
      if (!e.alive || Math.hypot(e.x - end.x, e.y - end.y) > MOPED_BLAST_RADIUS) continue;
      this.mopedStrike(e, 'blast');
      if (!e.alive) ride.blastKills++;
    }
    this.events.push({ type: 'moped_blast', sector: ride.sector, kills: ride.blastKills });
  }

  /** The epic actions use the same damage, kills and impact feedback as the desk traps. */
  epicStrike(sector: SectorId, kind: 'flame' | 'pack', targets?: ReadonlySet<number>): number {
    let hits = 0;
    for (const e of this.enemies) {
      if (!e.alive || (targets && !targets.has(e.id)) || sectorOf(Math.floor(e.x), Math.floor(e.y)) !== sector) continue;
      this.damage(e, kind === 'flame' ? FLAME_BURST_DAMAGE : 95, kind);
      if (kind === 'flame') e.dazzledFor = FLAME_DAZZLE_SECONDS;
      hits++;
    }
    return hits;
  }

  /**
   * The stove spits by itself as its gas is opened in the doorway. Whoever is pressing at that door burns where he
   * stands, and a neighbour is thrown back off the steps; those further up the path give ground, dazzled. Nobody is
   * left within reach of the doorstep. Returns who fell and who gave ground.
   */
  clearDoorstep(sector: SectorId): { readonly fell: number; readonly recoiled: number } {
    const entry = ENTRIES[sector];
    const from = { x: entry.x + 0.5, y: entry.y + 0.5 };
    let fell = 0, recoiled = 0;
    for (const e of this.enemies) {
      if (!e.alive || sectorOf(Math.floor(e.x), Math.floor(e.y)) !== sector) continue;
      const away = Math.hypot(e.x - from.x, e.y - from.y);
      if (away >= DOORSTEP_GLARE_CELLS) continue;
      if (away < DOORSTEP_SPIT_CELLS && !e.def.boss) {
        this.damage(e, e.hp / this.damageTaken(e, 1) + 1, 'flame');
        fell++;
        continue;
      }
      this.knockback(e, from.x, from.y, away < DOORSTEP_SPIT_CELLS ? DOORSTEP_SPIT_CELLS : DOORSTEP_RECOIL_CELLS);
      e.dazzledFor = FLAME_DAZZLE_SECONDS;
      e.stunnedFor = Math.max(e.stunnedFor, HIT_REACTION_SECONDS);
      recoiled++;
    }
    return { fell, recoiled };
  }

  /** He steps out on this doorstep and the door shuts behind him (null: he is back in). Until then nobody enters by it, open or not. */
  standOnDoorstep(sector: SectorId | null): void {
    this.doorstepHeld = sector;
  }

  /** He was locked out on his own porch and they closed on him before the key turned: the night is lost at once, by the usual way out. */
  catchOnPorch(): void {
    if (this.houseHp <= 0 || this.outcome !== 'ongoing') return;
    this.porchLost = true;
    this.loseHouse(this.houseHp);
  }

  /** The night is lost on the porch: nobody is left at the desk. */
  get caughtOnPorch(): boolean {
    return this.porchLost;
  }

  /**
   * A crossbow bolt into one entry of the lot, chosen by id: nothing that is not one can be hit.
   * An infected drops. A neighbour stops under his first and walks on with it in him; at his second he finishes once
   * what he came to do, then falls, at once if that is done already.
   */
  boltKill(id: number): BoltHit {
    const e = this.enemies.find((enemy) => enemy.id === id);
    if (!e || !takesBolt(e) || this.outcome !== 'ongoing' || this.closingOutcome) return 'none';
    if (!e.def.boss) {
      this.pierce(e);
      return 'killed';
    }
    const hits = (e.bolt?.hits ?? 0) + 1;
    if (hits < NEIGHBOUR_BOLTS) {
      e.bolt = { hits, fallAt: null };
      this.plantBolt(e);
      return 'planted';
    }
    e.bolt = { hits, fallAt: e.boss?.gesture ? this.time : null };
    this.settleBolt(e);
    return e.alive ? 'marked' : 'felled';
  }

  /** The first bolt in a neighbour: what a log's swing does to his wind-up, a longer stop, and no harm he would not walk off. */
  private plantBolt(e: Enemy): void {
    this.interrupt(e);
    e.stunnedFor = Math.max(e.stunnedFor, BOLT_STOP_SECONDS);
    e.boltStoppedAt = this.time;
    e.hitFlash = HIT_REACTION_SECONDS;
    e.hitCrawlDepth = e.crawlDepth;
    const pose = impactPose(e);
    // Not `damage`: a blow at la Factrice's door while she waits would count as refusing the letter.
    this.events.push({ type: 'enemy_hit', x: pose.x, y: pose.y, amount: 0, pose, bolt: true });
  }

  /** Hugo pushed back in from a doorway: the bar goes back crooked and that door loses `amount`. */
  crookedBar(sector: SectorId, amount: number): void {
    this.hitBarricade(sector, amount, true, true);
  }

  private settleBolts(): void {
    for (const e of this.enemies) if (e.alive && e.bolt) this.settleBolt(e);
  }

  /** Lets a marked neighbour finish his gesture, then drops him where it ends. */
  private settleBolt(e: Enemy): void {
    const bolt = e.bolt;
    if (!bolt || bolt.hits < NEIGHBOUR_BOLTS || !e.boss) return;
    // Gérard falls as the chain goes taut: an armed hoist stopped, so his slip stays on the door.
    const pull = hoistAge(e);
    if (e.type === 'mechanic' && pull !== null && pull >= BOSS.mechanic.chainSeconds) {
      this.interrupt(e);
      e.boss.gesture = true;
    }
    if (bolt.fallAt === null && e.boss.gesture) bolt.fallAt = this.time + (e.type === 'mail' ? MAIL_LANE_SECONDS : 0);
    if (bolt.fallAt === null || this.time < bolt.fallAt) return;
    const { x, y } = e;
    this.pierce(e);
    if (e.def.boss) this.events.push({ type: 'bolt_fell', id: e.id, boss: e.def.boss, x, y });
  }

  /** Exactly what is left of him, whatever he is standing in. */
  private pierce(e: Enemy): void {
    this.damage(e, e.hp / this.damageTaken(e, 1) + 1, 'bolt');
  }

  /** How much of a blow of `amount` this enemy takes, as he stands now. */
  private damageTaken(e: Enemy, amount: number): number {
    let dealt = amount;
    if (e.nettedFor > 0) dealt *= COMBAT.nettedDamageMultiplier;
    if (e.lit) dealt *= COMBAT.litDamageMultiplier;
    if (e.shielded) dealt *= BOSS.chief.auraDamageTaken;
    if (e.type === 'chief' && e.nettedFor <= 0 && !e.lit) dealt *= BOSS.chief.selfDamageTaken;
    if (e.type === 'mower' && e.boss?.phase === 'jam') dealt *= 1.5;
    return dealt;
  }

  private damage(e: Enemy, amount: number, cause: YardKill, contact?: EnemyImpact): void {
    if (!e.alive) return;
    const dealt = this.damageTaken(e, amount);
    if (e.type === 'mail' && e.boss?.phase === 'signature') {
      const offer = 1 - e.boss.timer / BOSS.mail.signatureSeconds;
      const from = letterCarrier(e, offer, contact);
      e.boss.phase = 'round';
      e.boss.sector = nextSector(e.boss.sector);
      // Her errand at the door is over, letter or not.
      e.boss.gesture = true;
      this.letterRefused = true;
      this.events.push({ type: 'registered_letter', stage: 'missed', at: this.time, from });
    }
    e.hp -= dealt;
    e.hitFlash = HIT_REACTION_SECONDS;
    e.hitCrawlDepth = e.crawlDepth;
    const pose = impactPose(e);
    const { x, y, fx, fy, type } = pose;
    this.events.push({ type: 'enemy_hit', x: contact?.x ?? x, y: contact?.y ?? y, amount: Math.round(dealt), pose: contact ?? pose, ...(cause === 'bolt' && { bolt: true as const }) });
    if (e.hp > 0) return;
    e.hp = 0;
    e.alive = false;
    this.tracks.finish(e, cause);
    this.kills[e.type] = (this.kills[e.type] ?? 0) + 1;
    this.killCount++;
    const foot = doorStance(pose);
    const ground = { x: foot.x, y: foot.y, ...(foot.threshold && { threshold: foot.threshold }) };
    const stain = this.addDecal('splat', Math.floor(e.x), Math.floor(e.y), ground);
    this.events.push({ type: 'enemy_dead', id: e.id, enemy: type, x, y, fx, fy, pose, ...(stain && { stain }) });
    if (e.def.boss) {
      this.bossDefeated = e.def.boss;
      if (e.type === 'chief' && this.night === BOSS_NIGHT.chief) this.chiefFellAt = ground;
      this.events.push({ type: 'boss_dead', boss: e.def.boss, x: e.x, y: e.y });
    }
  }

  private knockback(e: Enemy, fromX: number, fromY: number, cells: number): void {
    let dx = e.x - fromX;
    let dy = e.y - fromY;
    const length = Math.hypot(dx, dy);
    if (length < 1e-3) {
      dx = 0;
      dy = 1;
    } else {
      dx /= length;
      dy /= length;
    }
    // Slide back in small steps and stop at the first wall, palisade or prop.
    for (let moved = 0; moved < cells; moved += 0.2) {
      const nx = e.x + dx * 0.2;
      const ny = e.y + dy * 0.2;
      const cx = Math.floor(nx);
      const cy = Math.floor(ny);
      if (!inGrid(cx, cy) || isStaticBlocked(cx, cy) || this.fences.has(idx(cx, cy))) break;
      e.x = nx;
      e.y = ny;
    }
  }

  /** Nobody stands in anybody else. Also for the pictures that follow the outcome (core/last-steps.ts). */
  separate(): void {
    const list = this.enemies;
    for (let i = 0; i < list.length; i++) {
      const a = list[i] as Enemy;
      if (!a.alive) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j] as Enemy;
        if (!b.alive) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const min = 0.3 * (a.def.size + b.def.size);
        const d2 = dx * dx + dy * dy;
        // Two caught arrivals can be motionless at the exact same spawn.
        // Shift them along the hedge, never through it or outside the lot.
        if (d2 < .82 ** 2 && a.hedgeCatch && a.hedgeCatch.sector === b.hedgeCatch?.sector) {
          const alongX = a.hedgeCatch.sector === 'portail' || a.hedgeCatch.sector === 'arriere';
          const along = alongX ? dx : dy;
          const push = (.82 - Math.abs(along)) * .25 * (along < 0 ? -1 : 1);
          this.nudge(a, alongX ? -push : 0, alongX ? 0 : -push);
          this.nudge(b, alongX ? push : 0, alongX ? 0 : push);
          continue;
        }
        if (d2 >= min * min || d2 < 1e-6) continue;
        const d = Math.sqrt(d2);
        const push = ((min - d) / d) * 0.25;
        // Bosses shove; they are not shoved.
        if (!a.def.boss) this.nudge(a, -dx * push, -dy * push);
        if (!b.def.boss) this.nudge(b, dx * push, dy * push);
      }
    }
  }

  private nudge(e: Enemy, dx: number, dy: number): void {
    const nx = e.x + dx;
    const ny = e.y + dy;
    const cx = Math.floor(nx);
    const cy = Math.floor(ny);
    if (!inGrid(cx, cy) || isStaticBlocked(cx, cy) || this.fences.has(idx(cx, cy)) || this.raised.has(idx(cx, cy))) return;
    e.x = nx;
    e.y = ny;
  }

  private addDecal(kind: Decal['kind'], x: number, y: number, at?: Decal['at']): Decal | undefined {
    if (this.decals.some((d) => d.kind === kind && d.x === x && d.y === y)) return;
    const decal = { kind, x, y, ...(at && { at }) };
    this.decals.push(decal);
    // Mown strips are the joke: they outlive the stains.
    while (this.decals.length > MAX_DECALS) {
      const drop = this.decals.findIndex((d) => d.kind !== 'mown');
      this.decals.splice(drop >= 0 ? drop : 0, 1);
    }
    return decal;
  }

  private resolveOutcome(dt: number): void {
    // Sweep the dead out so long nights do not accumulate them.
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i]!;
      if (enemy.alive) this.tracks.step(enemy);
      else this.enemies.splice(i, 1);
    }

    if (this.launched >= this.waveCount && this.pending.length === 0 && this.enemies.length === 0) this.clearFor += dt;
    else this.clearFor = 0;
    const over = this.clearFor >= GRACE_AFTER_CLEAR || this.time >= this.dawnAt;
    if (this.houseHp <= 0) this.closingOutcome = 'overrun';
    // Nothing is left to watch from the desk: he goes down at once for whoever is still in the house, breath or not.
    else if (over && !this.defense && this.inside.length > 0) this.nextDefenseAt = Math.min(this.nextDefenseAt, this.time);
    else if (!this.defense && over) this.closingOutcome = 'survived';
    if (this.closingOutcome) {
      this.defense = null;
      if (this.hand) this.hand.queue.length = 0;
    }
    if (!this.closingOutcome || this.mopedRide?.blastAt === null) return;
    this.outcome = this.closingOutcome;
    this.events.push({ type: 'outcome', survived: this.outcome === 'survived' });
  }

  // ───────────────────────────── Results ─────────────────────────────

  get currentHighlight(): NightHighlight | undefined {
    return this.highlight;
  }

  report(): NightReport {
    const tracks = this.tracks.snapshot();
    const moped = this.mopedPass;
    const barricadeDamage = {} as Record<SectorId, number>;
    for (const sector of SECTOR_IDS) barricadeDamage[sector] = Math.round(this.barricadeStart[sector] - this.barricades[sector].hp);
    return {
      night: this.night,
      ...(tracks.length && { tracks }),
      ...(this.corridor.length && { corridor: this.corridor.map(entry => ({ ...entry })) }),
      ...(moped && { moped }),
      ...(this.watch && { watch: this.watch.snapshot() }),
      ...(this.highlight && { highlight: this.highlight }),
      survived: this.outcome === 'survived',
      kills: { ...this.kills },
      breaches: this.breaches,
      houseDamage: Math.round(this.houseStart - this.houseHp),
      devicesBroken: this.deviceLosses.length,
      ...(this.deviceLosses.length && { deviceLosses: [...this.deviceLosses] }),
      barricadeDamage,
      triggers: this.triggers,
      autoTriggers: this.autoTriggers,
      ...(this.indoorKills > 0 && { indoorKills: this.indoorKills }),
      ...(this.shellsFired > 0 && { shellsFired: this.shellsFired }),
      ...(this.dry && { dry: true as const }),
      ...(this.porchLost && { caughtOnPorch: true as const }),
      ...(this.ally && this.heldDoor === null && { allyTurned: true as const }),
      bossDefeated: this.bossDefeated,
      ...(this.bossArrived && { bossArrived: this.bossArrived }),
      ...(this.letterDelivered && { letterDelivered: true as const }),
      ...(this.letterRefused && { letterRefused: true as const }),
      ...(this.mechanicStoppedAt && { mechanicStoppedAt: this.mechanicStoppedAt }),
      ...(this.chiefFellAt && { chiefFellAt: this.chiefFellAt }),
      durationSeconds: Math.round(this.time),
      cameraLost: this.cameraLost,
      ...(this.rattleSector && { rattle: { sector: this.rattleSector, height: this.rattleHeight, rings: this.rattleRings, seen: this.rattleSeen, fate: this.rattleFate } }),
      traps: Object.fromEntries([...this.tallies].map(([id, tally]) => [id, { ...tally }])),
    };
  }

  /** What the lot looks like the morning after: this is exactly what the day phase inherits. */
  toYard(previous: YardState): YardState {
    return {
      ...previous,
      houseHp: Math.max(0, Math.round(this.houseHp)),
      devices: this.devices.map((d) => ({ id: d.id, type: d.type, x: d.x, y: d.y, facing: d.facing, hp: d.hp, broken: d.state === 'broken' })),
      barricades: {
        portail: { level: this.barricades.portail.level, hp: Math.round(this.barricades.portail.hp) },
        grange: { level: this.barricades.grange.level, hp: Math.round(this.barricades.grange.hp) },
        arriere: { level: this.barricades.arriere.level, hp: Math.round(this.barricades.arriere.hp) },
        verger: { level: this.barricades.verger.level, hp: Math.round(this.barricades.verger.hp) },
      },
      decals: [...this.decals],
    };
  }
}
