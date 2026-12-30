import type { WagonCondition } from '../core/wagon-condition';
import { parkedWear } from './wagon-wear';
import { drawFootsteps } from './footsteps';
import type { TraceMark } from '../core/night-tracks';
import { porchStoveDrawable } from './porch-stove';
import { wolf, wolfStride } from './moon-pack';
import { lotDetails, moonScenery, type MoonAction, type MoonLot } from './moon-yard';
// Isometric renderer for the homestead. It draws whatever state it is handed; it owns no game logic.
// One renderer serves the daytime yard and all four night cameras, so the views cannot disagree.

import { BARRICADE, DEVICES, HOUSE_MAX_HP } from '../core/data/devices';
import { departureTiming, PARKED } from '../core/car-path';
import type { RepairKey } from '../core/repairs';
import { ENTRIES, GRID_W, HOUSE_CENTER, PROPS, inGrid, propAt, sectorOf, type Prop, type PropKind } from '../core/map';
import type { DeviceRuntimeState, Enemy, LogTarget, NightSim } from '../core/night';
import type { Cell, Decal, DeviceInstance, DeviceTypeId, Facing, GroundContact, SectorId } from '../core/types';
import { SECTOR_IDS } from '../core/types';
import { wreckDrawable } from './moped-wreck';
import { kindlingDrawable } from './baker-kindling';
import { foliageAt, paintedPixel } from './painted-pixel';
import { drawPinnedInvoice } from './pinned-invoice';
import { drawMailboxPaper, drawParcel } from './mailbox-paper';
import type { MailboxPaper } from '../core/mailbox';
import { whistleDrawable } from './fallen-whistle';
import sillCamperUrl from '../assets/camper-sill-figure.webp';
import { sprite, type Sprite } from '../engine/assets';
import { finish, type Steps } from '../engine/staged';
import { defensePaintMatrix, deviceArt, deviceLean, timberLean, devicePose, doorPose, drawDefense, drawDeviceCast, floodlightEmitter, logAim, logLayerDepth, stillLogLayer, type DefenseArt, type DefenseMotion, type LogLayer } from './defenses';
import { drawFacadeWear, drawTracks } from './refuge';
import type { RefugeWear } from '../core/refuge';
import { drawDecals, drawDoorstepDecals, type DoorstepDecals } from './aftermath';
import { drawYardRouteChange, type YardRouteChange } from './yard-route-change';
import type { EntrancePerformance } from './neighbor-entrance';
import { drawHornWaves, drawNetFlight, drawTrapGrit, netFlightAt } from './trap-fx';
import { prepareEnemy, drawFallen, FALL_SECONDS, letterOrigin, type Fallen } from './infected';
import type { Seen } from './treeline';
import { drawLetterTransfer, LETTER_DELIVERY_SECONDS, type LetterTransfer } from './registered-paper';
import { drawGround, drawWoodlandShade, groundSteps, setGroundDresser } from './ground';
import { BARN_GLASS, barnLamp, curtainShadow, type BarnLanternPose, type BarnMoth, type IndoorPassage } from './house-reactions';
import type { GateHedge } from './gate-hedge';
import { foxHedge } from './fox-passage';
import { doorFacing, type CrossingPose } from './door-crossing';
import { standing } from './footing';
import { DOOR_OPENINGS, THRESHOLDS, VISIBLE_DOORS, clipAtSill, damagedFacade, facadeForStage, hingedLeaves, houseDamageStage, outsideSillDepth, paintHouse, type HouseDoor } from './house';
import { drawMopedScorch, mopedBlastDrawable, mopedRideDrawable, mopedStruckPose, mopedTyreDust } from './moped';
import { drawMowerClippings, drawMowerTrails, drawMowerWarning } from './mower-trail';
import { drawMopedTracks, mopedParkingSpot, parkedMopedDrawable, trackOpacity, type ParkedMoped } from './parked-moped';
import { mopedPath, type PackTrail } from '../core/epics';
import { yardPackTrail } from './pack-tracks';
import { drawHouseDebris, drawHouseRepair, type HouseBreak } from './house-debris';
import { BUILD_BOUNCE, BUILD_CONTACT, BUILD_SEAT, DISMANTLE_SECONDS, drawWorkChips, showRepairGain, workDone, WORK_CONTACT, type DeviceWork, type DoorWork, type RepairWork } from './yard-work';
import { deviceJoint, drawHeroWork } from './hero-work';
import { pressedGrass } from './yard-floor';
import { doorstepLight, facadeLight, looseShutter } from './facade-light';
import { drawRoofShadow, yardSun } from './sky';
import { deviceSunCast, wagonContact, yardCast, yardContacts } from './yard-contacts';
import { actorLight, calmMotion, drawCloudShadows, drawLampHalo, drawMist, floodlightOutput, litMist, moonPatches, moonRay, type Light } from './lighting';
import { smoothstep } from './noise';
import { TH, TW, depthOf, groundMatrix, inView, project, unproject, viewX, viewY, type Rot, type View } from './projection';
import { BOTTOM_CENTRE, HOUSE_PAINT_SCALE, WAGON, houseOffset, propMount, propRoot, spriteRect, type Foot } from './registration';
import { DEPTH_SORTED_TREES } from './scenery';
import { drawStand, forestSteps, projectStand, standAt } from './forest';
import { crownWind, windAt } from './wind';
import type { BrushPassage } from './brush';
import { fallingLeaves, paintLeaf, type YardLeaf } from './yard-leaves';
import { contactShadow, groundPatch, shadowOutline } from './shadows';
import type { DepartureRoute } from '../core/car-path';
import { drawDepartingCar, drawHeadlightPools, tyreTracks, wagonLeaves, type DepartingCar } from './car-departure';
import { drawApproachWindow, drawApproachingHero, type ApproachingHero } from './hero-approach';
import { castHeroStep } from './hero-pose';
import { castClimb, climbDrawing, queueClimb } from './hero-climb';
import { railSink } from './rail-load';
import { lightDust } from './light-dust';
import type { NightOwl } from '../scenes/night-wildlife';
import { owlDrawable } from './night-owl';
import { drawYardCat, type YardCatPose } from './yard-cat';
import { drawGlowworms, drawPropLife, drawSquirrelCache, groundLifeDrawable, squirrelRun, MAILBOX_PERCH, type HomesteadLife } from './homestead-life';
import { drawWellWasher, drawWellWater } from './well-water';
import { dawnCel, firstSwallows, FLOWER_STAGGER, flowerPose, gateHare, projectSwallow, sunlight } from './sunrise';
import type { SetRig } from '../core/watch';
import { drawWatch, watchPoint } from './watch';
import { visitorDrawable, type OnFoot } from './gate-visitor';
import { groundSign, liftingFlock, type GroundSign } from './yard-visits';
import { drawRattle, drawTinStake, rattlePoint, tinStakeDepth, type RattleVisual, type TinStakeVisual } from './rattle';
import { HUD_FACE } from './hud-face';

export { TH, TW, cameraView, inView, project, unproject, type Rot, type View } from './projection';
export { applyCctv, applyDaylight, applyNight, type Light } from './lighting';

export interface DeviceVisual {
  readonly id: number;
  readonly type: DeviceTypeId;
  readonly x: number;
  readonly y: number;
  /** How the piece is turned on its cell (see Facing). */
  readonly facing?: Facing;
  readonly state: DeviceRuntimeState | 'idle';
  readonly hpRatio: number;
  readonly activeAge?: number;
  /** Visual height during placement. The tile, shadow and picking stay at ground level. */
  readonly placementLift?: number;
  readonly assemblyAge?: number;
  readonly logTarget?: LogTarget;
  /** 0..1 progress of the re-arm, when rearming. */
  readonly rearm?: number;
  readonly label?: string;
  readonly highlight?: boolean;
  /** Interactive inspection still. Draw and pick these pieces above scenery. */
  readonly cutaway?: boolean;
  /** Daytime repair forecast. Restored art without committing the repair. */
  readonly repairPreview?: boolean;
  readonly repair?: DeviceWork;
  /** Manual trap with enough under it to be worth firing now: drawn so it cannot be missed. */
  readonly cue?: boolean;
  /** By day: a working trap that never went off last night. Marked, so the yard says which ones to move. */
  readonly silent?: boolean;
}

export function dayDeviceVisual(d: DeviceInstance, highlight = false, silent = false): DeviceVisual {
  return {
    id: d.id, type: d.type, x: d.x, y: d.y, facing: d.facing,
    state: d.broken ? 'broken' : 'idle', hpRatio: d.hp / DEVICES[d.type].maxHp, highlight, silent,
  };
}

export interface Particle {
  kind: 'burst' | 'dust' | 'text';
  x: number;
  y: number;
  threshold?: SectorId;
  age: number;
  life: number;
  radius?: number;
  text?: string;
  color?: string;
  facing?: Facing;
  rig?: 'spikes' | 'barrier';
}

export { FALL_SECONDS, type Fallen } from './infected';

export interface Ghost {
  readonly type: DeviceTypeId;
  readonly x: number;
  readonly y: number;
  readonly facing?: Facing;
  readonly ok: boolean;
  /** Allowed, but nobody is predicted to walk within reach of it. */
  readonly idle?: boolean;
}

export interface SceneryAction {
  readonly kind: 'car' | 'well';
  readonly startedAt: number;
}

/** A screen position plus the painter's depth of the work it represents. */
export interface WorkTarget {
  readonly x: number;
  readonly y: number;
  readonly depth: number;
}

export interface WorldFrame {
  /** 0..1: the house stands out from the yard, a warm edge around it: the pointer is on it and it can be stepped into. */
  readonly houseGlow?: number;
  /**
   * The painted things of the yard that answer the pointer, by what they are (`mailbox`, `whistle`, `kindling`,
   * `rattle`, `tinStake`, `invoice`, `sign`, `visitor`, `mechanic`), from 0 to 1: each is drawn with a light about its own shape.
   */
  readonly thingGlow?: Readonly<Record<string, number>>;
  readonly laundrySheet?: boolean;
  readonly moonAge?: number | null;
  readonly moonCub?: import('../core/moon-pack').CubPose | null;
  readonly packRushes?: readonly {x:number; y:number; at:number; side:number}[];
  readonly moonAction?: MoonAction;
  readonly moonLot?: MoonLot;
  /** The yard as it is watched, not worked in: the wagon leaving it, coming home. No gauge is laid over that picture. */
  readonly film?: boolean;
  /** What sticks out of the mailbox, oldest first (core/mailbox.ts). */
  readonly mailboxPapers?: readonly MailboxPaper[];
  readonly parcel?: boolean;
  /** Whoever has come to the gate on foot, by day. */
  readonly gateVisitor?: OnFoot;
  /** Gérard beside the wagon, his own truck broken down on the bend. */
  readonly mechanic?: OnFoot;
  /** What the day has left on the grass, before the night it tells of. */
  readonly daySign?: GroundSign;
  readonly registeredLetter?: LetterTransfer;
  /** Only a build site or damaged target can ask the covering foliage to part. */
  readonly workTarget?: WorkTarget | null;
  readonly indoorPassage?: IndoorPassage;
  readonly barnMoth?: BarnMoth;
  readonly foxAge?: number | null;
  readonly gateHedge?: GateHedge;
  readonly time: number;
  readonly night: boolean;
  readonly nightProgress?: number;
  readonly daylightProgress?: number;
  readonly wear?: RefugeWear;
  readonly houseHpRatio: number;
  readonly indoorShot?: { sector: SectorId; age: number };
  /** A fold of his orange sleeve is pinched at the rear jamb while he holds it from the hall. */
  readonly camperAtRearDoor?: boolean;
  readonly houseDoor?: HouseDoor;
  readonly mopedRide?: NonNullable<NightSim['mopedRide']>;
  readonly mopedWreck?: SectorId | undefined;
  readonly bakerKindling?: boolean;
  /** The stove stands on the front porch since Hugo pushed it out. */
  readonly porchStove?: boolean;
  readonly pinnedInvoice?: SectorId | undefined;
  readonly fallenWhistle?: GroundContact | null | undefined;
  readonly packTrail?: PackTrail | undefined;
  readonly parkedMoped?: ParkedMoped;
  readonly houseBreaks?: readonly HouseBreak[];
  readonly carPresent: boolean;
  readonly wagon?: WagonCondition;
  readonly approachingHero?: ApproachingHero;
  readonly yardCat?: YardCatPose;
  readonly nightOwl?: NightOwl;
  readonly homesteadLife?: HomesteadLife;
  readonly sunriseAge?: number;
  readonly entrance?: EntrancePerformance;
  readonly departingCar?: DepartingCar;
  readonly secondsSinceCarRoll?: number;
  readonly departureRoute?: DepartureRoute;
  readonly drivewayPreview?: DepartureRoute;
  /** In clearance and practice views, reveal only the route or pieces actually under the wagon. */
  readonly drivewayTargets?: readonly Cell[];
  /** Seconds since the car shut off after returning from an outing. */
  readonly exhaustAge?: number;
  readonly sceneryAction?: SceneryAction | null;
  readonly devices: readonly DeviceVisual[];
  /** A removed piece is briefly drawn over its old tile without casting a shadow or occupying the lot. */
  readonly dismantling?: readonly { readonly device: DeviceVisual; readonly progress: number }[];
  readonly doorWork?: ReadonlyMap<SectorId, DoorWork>;
  readonly houseWork?: RepairWork;
  readonly worker?: { readonly key: RepairKey; readonly oneArm: boolean };
  readonly defenseMotion?: DefenseMotion;
  readonly barricades: Readonly<Record<SectorId, { hp: number; level: 0 | 1 }>>;
  readonly decals: readonly Decal[];
  readonly enemies: readonly Seen[];
  readonly brushPassage?: BrushPassage;
  readonly disturbedLeaves?: Iterable<YardLeaf>;
  readonly rattle?: RattleVisual;
  readonly rig?: SetRig | null;
  /** The tins on their stake by the wagon, whenever they are not on a hedge. The full-moon scene draws its own (`moonLot`). */
  readonly tinStake?: TinStakeVisual;
  /** Infected that have just been put down, kept a moment so they are seen to fall. */
  readonly fallen?: readonly Fallen[];
  /** Those on their way in through a door that no longer holds (render/door-crossing.ts). */
  readonly crossings?: readonly CrossingPose[];
  readonly particles: readonly Particle[];
  readonly ghost?: Ghost | null;
  readonly fencePlan?: readonly DeviceInstance[];
  readonly fenceGaps?: readonly Cell[];
  readonly routes?: readonly (readonly Cell[])[];
  readonly markedTrail?: boolean;
  readonly footprints?: TraceMark;
  readonly routeChange?: YardRouteChange;
  /** Predicted footfall per cell (grid index → number of routes), painted as worn ground under the routes. */
  readonly traffic?: ReadonlyMap<number, number>;
  readonly lanes?: Readonly<ReturnType<NightSim['telegraphedLanes']>>;
  readonly hoverCell?: Cell | null;
  readonly hoverRadius?: number;
  /** Exact ground point marked by the morning report, including a sill between cell centres. */
  readonly inspectionSpot?: Cell;
  /** In a close-up the lens sits behind intervening branches. */
  readonly inspectionForeground?: ReadonlySet<Prop>;
  /** A raised barrier blocks its own square. The stripes mark that square. */
  readonly hoverBarrier?: Facing;
  /** Dim everything outside this camera's sector. */
  readonly focusSector?: SectorId;
  readonly showBuildable?: boolean;
  readonly placementGrid?: boolean;
  readonly doorHighlight?: SectorId | null;
  /** HP after one affordable repair on the highlighted door. */
  readonly doorRepairHp?: number | null;
  /** Which intact barricade is previewing its reinforced artwork during upkeep. */
  readonly doorReinforcement?: SectorId | null;
  readonly dismantleTarget?: number | null;
}

// ───────────────────────────── Sprite tables ─────────────────────────────

const PROP_ART: Readonly<Record<PropKind, { key: string; h: number }>> = {
  car: { key: WAGON.front, h: WAGON.yardHeight },
  well: { key: 'obj_props_well', h: 86 },
  woodpile: { key: 'obj_props_woodpile', h: 74 },
  veg: { key: 'obj_props_veg', h: 84 },
  apple: { key: 'obj_trees_apple', h: 150 },
  oak: { key: 'obj_trees_oak', h: 176 },
  rock: { key: 'obj_props2_rock', h: 46 },
  barrel: { key: 'obj_props2_barrel', h: 48 },
  mailbox: { key: 'obj_props2_mailbox', h: 52 },
  bush: { key: 'obj_props2_bush', h: 54 },
};

/** The barn and gate share a side of the lot, as do the orchard and rear cameras. */
export function propSpriteKey(kind: PropKind, rot: Rot): string {
  if (rot === 0) return PROP_ART[kind].key;
  return kind === 'car' ? WAGON.back : `yard_rear_${kind}`;
}


interface HouseLamp {
  /** Where it is on the painting. */
  readonly x: number;
  readonly y: number;
  /** How far its light reaches, in cells. */
  readonly radius: number;
  readonly strength: number;
  readonly glow: number;
  readonly flicker: number;
  readonly twilight: NonNullable<Light['twilight']>;
  readonly glazedDoor?: SectorId;
  readonly atticWindow?: boolean;
  readonly barnLantern?: true;
}

/** What is painted on each side of the house that gives light or smoke. */
const HOUSE_ART: Readonly<Record<Rot, { readonly key: string; readonly chimney: { readonly x: number; readonly y: number }; readonly lamps: readonly HouseLamp[] }>> = {
  0: {
    key: 'obj_house_front',
    chimney: { x: 567, y: 18 },
    lamps: [
      { x: 242, y: 321, radius: 1.5, strength: 0.5, glow: 0.45, flicker: 0.25, twilight: [0.64, 0.82], atticWindow: true },
      { x: 533, y: 364, radius: 1.5, strength: 0.5, glow: 0.45, flicker: 0.25, twilight: [0.51, 0.69] },
      // The lantern by the barn door.
      { ...BARN_GLASS, radius: 2.3, strength: 0.85, glow: 0.9, flicker: 0.55, twilight: [0.79, 0.97], barnLantern: true },
    ],
  },
  1: {
    key: 'obj_house_back',
    chimney: { x: 302, y: 20 },
    lamps: [
      { x: 224, y: 330, radius: 1.3, strength: 0.4, glow: 0.3, flicker: 0.25, twilight: [0.64, 0.82], atticWindow: true },
      // The glazed doors of the kitchen.
      { x: 563, y: 550, radius: 2.2, strength: 0.6, glow: 0.6, flicker: 0.2, twilight: [0.51, 0.69], glazedDoor: 'verger' },
    ],
  },
};

/** The lit windows and the lantern of the house, for the side a view looks from. */
export function houseLights(rot: Rot, barricades: WorldFrame['barricades'], houseHpRatio = 1, lantern?: BarnLanternPose): readonly Light[] {
  const stage = houseDamageStage(houseHpRatio);
  const lights: Light[] = [];
  for (const lamp of HOUSE_ART[rot].lamps) {
    if ((lamp.glazedDoor && barricades[lamp.glazedDoor].hp <= 0) || (lamp.atticWindow && stage === 5)) continue;
    const halfPane = lamp.atticWindow && stage === 4;
    const source = lamp.barnLantern && lantern ? lantern : lamp;
    lights.push({
      gx: HOUSE_CENTER.x,
      gy: HOUSE_CENTER.y,
      ...houseOffset(rot, source.x, source.y + (halfPane ? 16 : 0)),
      radius: lamp.radius * (halfPane ? 0.8 : 1),
      color: `rgba(255, 198, 118, ${lamp.strength * (halfPane ? 0.6 : 1)})`,
      glow: lamp.glow * (halfPane ? 0.55 : 1),
      flicker: lamp.flicker,
      twilight: lamp.twilight,
      ...(lamp.barnLantern && { intensity: lantern?.intensity ?? 1 }),
      round: true,
    });
  }
  return lights;
}

function shotEnvelope(age: number, reduced: boolean): number {
  const duration = reduced ? .68 : .38;
  if (age < 0 || age >= duration) return 0;
  return reduced ? .29 * Math.sin(Math.PI * age / duration) : (1 - age / duration) ** 2;
}

/** Light the recess behind the broken door, following the painted jambs on either facade. */
function drawLitDoorway(ctx: CanvasRenderingContext2D, sector: SectorId, age: number, left: number, top: number, scale: number) {
  const pulse = shotEnvelope(age, calmMotion());
  if (pulse <= 0) return;
  const door = DOOR_OPENINGS[sector];
  ctx.save();
  ctx.transform(scale, scale * door.rise / door.w, 0, scale, left + door.x * scale, top + door.y * scale);
  // Keep the threshold and loose planks in the foreground. The hot core is deeper in the room.
  const glow = ctx.createRadialGradient(door.w * .55, door.h * .49, 0, door.w * .55, door.h * .49, door.h * .56);
  glow.addColorStop(0, '#fff3c1');
  glow.addColorStop(.32, '#ffb35d');
  glow.addColorStop(1, 'rgba(233,92,24,0)');
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = .95 * pulse;
  ctx.fillStyle = glow;
  ctx.fillRect(door.w * .08, door.h * .08, door.w * .84, door.h * .73);
  ctx.restore();
}

/** Light leaks through the painted panes and falls on the yard below the firing room. */
export function indoorShotLights(rot: Rot, sector: SectorId, age: number, reducedMotion: boolean): Light[] {
  const pulse = shotEnvelope(age, reducedMotion);
  if (!pulse || !VISIBLE_DOORS[rot].includes(sector)) return [];
  const lamps = HOUSE_ART[rot].lamps;
  const window = sector === 'portail' || sector === 'arriere' ? lamps[0]! : lamps[1]!;
  const sill = THRESHOLDS[sector];
  const door = DOOR_OPENINGS[sector];
  return [
    { gx: HOUSE_CENTER.x, gy: HOUSE_CENTER.y, ...houseOffset(rot, window.x, window.y),
      radius: 3.4, glow: 1, round: true, color: 'rgba(255,217,139,.95)', intensity: pulse },
    { gx: HOUSE_CENTER.x, gy: HOUSE_CENTER.y, ...houseOffset(rot, door.x + door.w / 2, door.y + (door.h + door.rise) / 2),
      radius: 2.7, glow: .9, round: true, color: 'rgba(255,177,82,.85)', intensity: pulse },
    { gx: sill.gx, gy: sill.gy, radius: 3.2, color: 'rgba(255,163,76,.8)', intensity: pulse * .8 },
  ];
}

/** Devices tall enough to throw a shadow of their own. */
const NIGHT_DEVICE_CAST: Readonly<Record<DeviceTypeId, number>> = {
  fence: 0.11, spikes: 0, barrier: 0.14, log: 0.20, net: 0.18, floodlight: 0.24, horn: 0.16,
};

/** Things with leaves, which the wind moves. */
const SWAYS: ReadonlySet<PropKind> = new Set<PropKind>(['apple', 'oak', 'bush']);
const TRUNKS: ReadonlySet<PropKind> = new Set<PropKind>(['apple', 'oak']);
const leafyProps = new Set(PROPS.filter(prop => SWAYS.has(prop.kind)));
const propLean = (prop: Prop, time: number, rot: Rot): number => SWAYS.has(prop.kind)
  ? crownWind(time, prop.x, prop.y, rot) * (prop.kind === 'bush' ? .092 : .035) : 0;

/** Cells short of the sill at which no part of a body has reached the door. */
const CLEAR_OF_THE_DOOR = 0.45;
const houseDepth = (rot: Rot): number => depthOf(rot, HOUSE_CENTER.x, HOUSE_CENTER.y) + 1.2;
export const barricadeDepth = (rot: Rot): number => houseDepth(rot) + .1;
const propDepth = (rot: Rot, gx: number, gy: number): number => depthOf(rot, gx, gy) + 0.4;

// ───────────────────────────── Drawing helpers ─────────────────────────────

export interface Drawable {
  readonly depth: number;
  draw(): void;
}

const deviceDepth = (view: View, cell: Cell) => depthOf(view.rot, cell.x + .5, cell.y + .5) + .3;

/** The planted legs of an intact log straddle the crossing during placement, use and removal. */
function queueDeviceLayers(drawables: Drawable[], view: View, device: DeviceVisual, draw: (layer?: LogLayer) => void, inFront = false): void {
  const centre = depthOf(view.rot, device.x + .5, device.y + .5);
  if (device.type === 'log' && device.state !== 'broken') {
    const art = deviceArt(device.type, device.facing, devicePose(device), view.rot);
    for (const layer of ['far', 'near'] as const) {
      drawables.push({ depth: inFront ? Infinity : logLayerDepth(centre, art, layer), draw: () => draw(layer) });
    }
  } else drawables.push({ depth: inFront ? Infinity : deviceDepth(view,device), draw });
}

/** Anything `drawImage` takes, with the size it is meant to be read at. */
interface Picture {
  readonly img: CanvasImageSource;
  readonly w: number;
  readonly h: number;
}

/** `lean` shears the picture about its foot (the wind in a tree): its top moves by `lean` times its height. */
function drawPicture(ctx: CanvasRenderingContext2D, art: Picture, x: number, y: number, height: number, flip: boolean, alpha: number, lean: number, foot: Foot, image = art.img) {
  const h = height;
  const w = (art.w / art.h) * h;
  ctx.save();
  ctx.globalAlpha *= alpha;
  if (lean !== 0) ctx.transform(1, 0, -lean, 1, x, y);
  else ctx.translate(x, y);
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(image, -w * foot[0], -h * foot[1], w, h);
  ctx.restore();
  return spriteRect({ x, y }, w, h, foot, flip);
}

/** As much of him as the trees let through. */
function veiled(ctx: CanvasRenderingContext2D, presence: number, draw: () => void): void {
  ctx.save();
  ctx.globalAlpha *= presence;
  draw();
  ctx.restore();
}

function drawSprite(ctx: CanvasRenderingContext2D, key: string, x: number, y: number, height: number, flip = false, alpha = 1, lean = 0, foot: Foot = BOTTOM_CENTRE) {
  const art = sprite(key);
  return art ? drawPicture(ctx, art, x, y, height, flip, alpha, lean, foot) : null;
}

/** A tree that thins before a figure does it in its leaves. Its trunk stays, down to the shadow at its foot. */
const TRUNK = { from: .5, to: .8, opacity: .72, bands: 7 } as const;
function drawThinned(ctx: CanvasRenderingContext2D, key: string, x: number, y: number, height: number, alpha: number, lean: number, foot: Foot) {
  const drawn = drawSprite(ctx, key, x, y, height, false, alpha, lean, foot);
  if (!drawn || alpha >= TRUNK.opacity) return drawn;
  // Each band is laid over what is there already, from its own top down to the foot: together they make one slope.
  let seen = alpha;
  for (let i = 1; i <= TRUNK.bands; i++) {
    const next = alpha + (TRUNK.opacity - alpha) * i / TRUNK.bands;
    const top = drawn.y + drawn.h * (TRUNK.from + (TRUNK.to - TRUNK.from) * (i - 1) / (TRUNK.bands - 1));
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - height * 2, top, height * 4, drawn.y + drawn.h + height * .2 - top);
    ctx.clip();
    drawSprite(ctx, key, x, y, height, false, 1 - (1 - next) / (1 - seen), lean, foot);
    ctx.restore();
    seen = next;
  }
  return drawn;
}

/** Coordinates are relative to the top left of the painted car, before camera zoom. */
function drawHornPulse(ctx: CanvasRenderingContext2D, w: number, h: number, age: number, rot: Rot): void {
  if (age >= .75) return;
  const still = calmMotion();
  ctx.lineCap = 'round';
  // The bonnet faces the opposite corner in the reverse painting.
  ctx.translate(w * (rot === 0 ? .17 : .83), h * (rot === 0 ? .74 : .32));
  ctx.rotate(rot === 0 ? 2.85 : -0.38);
  for (let i = 0; i < 2; i++) {
    const t = (age - i * 0.13) / 0.62;
    if (t < 0 || t >= 1) continue;
    const radius = 7 + (still ? 7 + 6 * i : 23 * t);
    ctx.globalAlpha = (1 - t) * 0.9;
    ctx.beginPath();
    ctx.arc(0, 0, radius, -0.56, 0.56);
    ctx.lineWidth = 3.8;
    ctx.strokeStyle = '#392d23';
    ctx.stroke();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = '#f3d898';
    ctx.stroke();
  }
}

function placeholder(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, label: string): void {
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(x, y - h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = '9px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(label, x, y - h / 2 + 3);
}

/** A status bar over something in the world: dark seat, rounded ends, a thin highlight so it reads on any ground. */
function meter(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, ratio: number, color: string): void {
  const r = h / 2;
  ctx.fillStyle = 'rgba(12, 9, 6, 0.86)';
  ctx.beginPath();
  ctx.roundRect(x - 1.5, y - 1.5, w + 3, h + 3, r + 1.5);
  ctx.fill();
  const filled = w * Math.max(0, Math.min(1, ratio));
  if (filled > 0.5) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.clip();
    ctx.fillStyle = color;
    ctx.fillRect(x, y, filled, h);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(x, y, filled, h * 0.38);
    ctx.restore();
  }
}

function diamond(ctx: CanvasRenderingContext2D, view: View, gx: number, gy: number, inset = 0): void {
  const a = project(view, gx + inset, gy + inset);
  const b = project(view, gx + 1 - inset, gy + inset);
  const c = project(view, gx + 1 - inset, gy + 1 - inset);
  const d = project(view, gx + inset, gy + 1 - inset);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(c.x, c.y);
  ctx.lineTo(d.x, d.y);
  ctx.closePath();
}

/** A circle on the ground plane (an ellipse on screen). */
function groundRing(ctx: CanvasRenderingContext2D, view: View, gx: number, gy: number, radiusCells: number): void {
  const p = project(view, gx, gy);
  ctx.beginPath();
  // A ground circle of r cells is r·√2·(TW/2) wide and half as tall on screen.
  ctx.ellipse(p.x, p.y, radiusCells * Math.SQRT2 * (TW / 2) * view.zoom, radiusCells * Math.SQRT2 * (TH / 2) * view.zoom, 0, 0, Math.PI * 2);
}

// ───────────────────────────── Fixed scenery ─────────────────────────────

setGroundDresser(yardContacts);

// ───────────────────────────── Main entry ─────────────────────────────

/** Paints whatever is painted once (the ground of both sides of the house), ahead of the first frame. */
export const prepareWorld = (...views: View[]): void => finish(worldSteps(...views));

/** The same, a few strokes at a time (engine/staged.ts). */
export function* worldSteps(...views: View[]): Steps {
  yield* groundSteps();
  for (const view of views) yield* forestSteps(view);
}

/** Return the positioned actors so the porch view can target the frame it just painted. */
export function drawWorld(ctx: CanvasRenderingContext2D, view: View, frame: WorldFrame, revealedProps?: Set<Prop>): readonly Enemy[] {
  revealedProps?.clear();
  const z = view.zoom;
  ctx.save();
  ctx.beginPath();
  ctx.rect(view.x, view.y, view.w, view.h);
  ctx.clip();
  ctx.fillStyle = '#0c0906';
  ctx.fillRect(view.x, view.y, view.w, view.h);
  // Preserve ink lines at camera scale without doing the terrain bake's expensive filtering every frame.
  ctx.imageSmoothingQuality = 'medium';

  const passage = calmMotion() ? undefined : frame.brushPassage;
  const drawables: Drawable[] = moonScenery(ctx, view, frame.laundrySheet ?? false, frame.moonAge ?? null, frame.moonCub ?? null, frame.time, frame.enemies, frame.moonAction);
  if(frame.moonLot) drawables.push(...lotDetails(ctx,view,frame.moonLot));
  for (const p of frame.packRushes ?? []) {
    const age = frame.time - p.at;
    if (age < 0 || age >= 1.1) continue;
    const foot = project(view,p.x,p.y);
    drawables.push({depth:depthOf(view.rot,p.x,p.y)+.02, draw() {
      ctx.save(); ctx.globalAlpha = Math.min(1,(1.1-age)*4);
      const stride = calmMotion() ? 0 : (age-.35)*65;
      // Its painted cels follow the 65 units a second it covers, at its own size, so its paws hold the lawn.
      wolf(ctx,foot.x+p.side*stride*view.zoom,foot.y,.46*view.zoom,p.side,calmMotion()?0:age,2,wolfStride(s=>s*65/.46,age));
      ctx.restore();
    }});
  }
  // A stroke is still a preview until release. Keep its earlier posts visible
  // as the pointer moves on, using the current camera and each post's own depth.
  const work: WorkTarget[] = frame.workTarget ? [frame.workTarget] : [];
  if (frame.showBuildable && frame.fencePlan) for (const post of frame.fencePlan) {
    const x = post.x + .5, y = post.y + .5;
    work.push({ ...project(view, x, y), depth: depthOf(view.rot, x, y) + .31 });
  }
  if (typeof frame.worker?.key === 'number' && !calmMotion()) {
    const { key, oneArm } = frame.worker;
    const device = frame.devices.find(d => d.id === key);
    const age = device?.assemblyAge ?? device?.repair?.age;
    if (device && age !== undefined) {
      const task = device.assemblyAge === undefined ? 'repair' : 'build';
      const p = project(view, device.x + .5, device.y + .5);
      const joint = deviceJoint(device.type, device.facing, view.rot);
      const at = { x: p.x + joint.x * z, y: p.y + joint.y * z };
      const depth = depthOf(view.rot, device.x + .5, device.y + .5);
      // Keep the joint and his shoulders clear of foreground foliage until he
      // is done. Sort him in front of the near A-frame, even in the back view.
      work.push({ ...at, depth: depth + .31 }, { x: at.x - 26 * z, y: p.y - 30 * z, depth: depth + .87 });
      drawables.push({ depth: depth + .87, draw: () => drawHeroWork(ctx, at, z, oneArm, task, age, 9 - joint.y) });
    }
  }
  drawGround(ctx, view, frame.time, passage, drawables, work);
  const darkness = frame.night ? 1 - sunlight(frame.sunriseAge) : 0;
  const moon = darkness ? moonRay(view, frame.wear?.day ?? 1, frame.nightProgress ?? 0, darkness) : undefined;
  if (moon) moonPatches(ctx, view, moon, frame.time);
  const sun = frame.daylightProgress === undefined ? null : yardSun(view.rot, frame.daylightProgress);
  if (frame.daylightProgress !== undefined) drawRoofShadow(ctx, view, frame.daylightProgress);
  doorstepLight(ctx, view, frame.night ? darkness : frame.daylightProgress ?? 0, frame.barricades.verger.hp > 0);
  drawMowerTrails(ctx, view, frame.decals);
  if (frame.daySign) {
    const sign = frame.daySign;
    glowing(ctx, frame.thingGlow?.['sign'], z, () => groundSign(ctx, view, sign));
    groundSign(ctx, view, sign);
  }
  if (frame.drivewayPreview) {
    tyreTracks(ctx, view, frame.drivewayPreview, departureTiming(frame.drivewayPreview).duration, true);
  } else if (frame.departureRoute && frame.secondsSinceCarRoll !== undefined) {
    tyreTracks(ctx, view, frame.departureRoute, frame.secondsSinceCarRoll);
  }
  /** Shadows go down before anything stands on them; they are collected as the scene is. */
  const contacts: { gx: number; gy: number; rx: number; ry: number; alpha: number }[] = [];
  const casts: (() => void)[] = [];
  const shade = frame.night ? 0.6 : 1;
  // Thin foreground foliage where it would conceal a fighting figure or one of this side's
  // doorways. The overlap is measured in the current projection, including painter's depth.
  const sightlines: { x: number; y: number; depth: number; presence: number }[] = [];
  const doorsteps: DoorstepDecals = {};
  const hit = frame.mopedRide?.contact;
  const contact = hit && frame.time - hit.at < FALL_SECONDS ? hit : undefined;
  const actors: (Seen & {threshold?:SectorId})[] = frame.enemies.filter(e => e.alive)
    .map(e => mopedStruckPose(frame.moonLot ? e : standing(e), contact, frame.time));
  const bodies = contact ? frame.fallen?.map(body => mopedStruckPose(body, contact, frame.time)) : frame.fallen;
  if (frame.night) {
    for (const sector of VISIBLE_DOORS[view.rot]) {
      const sill = doorSill(view, sector);
      sightlines.push({ x: sill.x, y: sill.y - 25 * z, depth: depthOf(view.rot, HOUSE_CENTER.x, HOUSE_CENTER.y) + 1.3, presence: 1 });
    }
    for (const enemy of actors) {
      const p = project(view, enemy.x, enemy.y);
      const presence = (frame.brushPassage?.presence(enemy, frame.time) ?? 1) * (enemy.presence ?? 1);
      sightlines.push({ x: p.x, y: p.y - 27 * z * enemy.def.size, depth: depthOf(view.rot, enemy.x, enemy.y), presence });
    }
    for (const body of bodies ?? []) {
      const p = project(view, body.x, body.y);
      const height = 27 - 19 * smoothstep(0, 0.43, body.age);
      const presence = 1 - smoothstep(FALL_SECONDS - 0.62, FALL_SECONDS, body.age);
      sightlines.push({ x: p.x, y: p.y - height * z, depth: depthOf(view.rot, body.x, body.y), presence });
    }
  }
  const onScreen = (p: { x: number; y: number }, reach: number): boolean => p.x > view.x - reach * z && p.x < view.x + view.w + reach * z && p.y > view.y - 40 * z && p.y < view.y + view.h + reach * 1.9 * z;
  if (frame.parkedMoped && VISIBLE_DOORS[view.rot].includes(frame.parkedMoped.sector)) {
    const spot = mopedParkingSpot(frame.parkedMoped.sector);
    const p = project(view, spot.x, spot.y);
    const depth = depthOf(view.rot, spot.x, spot.y);
    for (const wheel of [-20, 20]) sightlines.push({ x: p.x + wheel * z, y: p.y - 9 * z, depth, presence: 1 });
    const presence = trackOpacity(frame.parkedMoped.aimAge);
    if (presence > 0) {
      const [start, end] = mopedPath(frame.parkedMoped.sector);
      for (const t of [.2, .5, .8]) {
        const gx = start.x + t * (end.x - start.x), gy = start.y + t * (end.y - start.y);
        sightlines.push({ ...project(view, gx, gy), depth: depthOf(view.rot, gx, gy), presence });
      }
    }
  }
  const canopyOpacity = (x: number, y: number, rx: number, ry: number, depth: number): number => {
    let reveal = 0;
    for (const target of sightlines) {
      const behind = depth - target.depth;
      if (behind <= 0) continue;
      const dx = (target.x - x) / rx, dy = (target.y - y) / ry;
      const coverage = 1 - smoothstep(0.20, 1.23, dx * dx + dy * dy);
      reveal = Math.max(reveal, coverage * smoothstep(0, 0.62, behind) * target.presence);
    }
    return 1 - 0.75 * reveal;
  };

  // Sort the fringe and the stands along the road with the actors passing between them.
  for (const tree of DEPTH_SORTED_TREES) {
    const stand = projectStand(view, tree);
    if (!stand || !onScreen(stand, Math.max(100, stand.h / z))) continue;
    const depth = depthOf(view.rot, tree.gx, tree.gy);
    const wind = windAt(frame.time, tree.gx, tree.gy, tree.trait, view.rot);
    const lean = wind * (stand.key.includes('fir') ? 0.024 : 0.034);
    const part = (passage?.bend(tree.gx, tree.gy, view.rot, frame.time) ?? 0) * 0.24;
    let opacity = canopyOpacity(stand.x, stand.y - stand.h * 0.54, stand.w * 0.57, stand.h * 0.56, depth);
    if (work.length && work.some(target => depth > target.depth && standAt(stand, target, lean))) opacity = Math.min(.5, opacity);
    drawables.push({ depth, draw: () => drawStand(ctx, stand, lean, opacity, part) });
  }

  drawables.push(...foxHedge(ctx, view, frame.foxAge ?? null, calmMotion(), frame.gateHedge));

  // House.
  {
    const side = HOUSE_ART[view.rot];
    const root = project(view, HOUSE_CENTER.x, HOUSE_CENTER.y);
    const art = sprite(side.key);
    const depth = houseDepth(view.rot);
    const reduced = calmMotion();
    const houseWork = frame.houseWork;
    const houseHp = frame.houseHpRatio;
    let visibleBarricades = frame.barricades;
    if (frame.doorWork) {
      for (const sector of VISIBLE_DOORS[view.rot]) {
        const work = frame.doorWork.get(sector);
        if (work && !reduced) {
          const next = frame.barricades[sector];
          const before = !workDone(work.age, false);
          const hp = work.from + (next.hp - work.from) * smoothstep(WORK_CONTACT, .59, work.age);
          visibleBarricades = { ...visibleBarricades, [sector]: { hp, level: before ? work.fromLevel : next.level } };
        }
      }
    }
    drawables.push({
      depth,
      draw: () => {
        if (art) {
          const w = art.w * HOUSE_PAINT_SCALE * z;
          const origin = houseOffset(view.rot, 0, 0);
          const left = root.x + origin.dx * z;
          const top = root.y - origin.lift * z;
          if (frame.houseGlow) {
            // Its own outline, lit: a tight edge and a soft one, under the painting itself.
            const h = w * art.h / art.w;
            ctx.save();
            ctx.globalAlpha = Math.min(1, frame.houseGlow);
            for (const [blur, color] of [[3 * z, 'rgba(255,244,208,1)'], [7 * z, 'rgba(255,232,170,.95)'], [22 * z, 'rgba(255,196,96,.85)']] as const) {
              ctx.shadowColor = color;
              ctx.shadowBlur = blur;
              ctx.drawImage(art.img, left, top, w, h);
            }
            ctx.restore();
          }
          paintHouse(ctx, view.rot, side.key, art, left, top, w, houseHp, visibleBarricades, frame.houseDoor,
            sun && frame.houseDoor && !reduced ? { ...sun, time: frame.time } : undefined);
          if (frame.wear) drawFacadeWear(ctx, frame.wear, view.rot, visibleBarricades, houseDamageStage(houseHp), left, top, w / art.w);
          if (frame.daylightProgress !== undefined) {
            ctx.save();
            ctx.translate(left, top);
            ctx.scale(w / art.w, w / art.w);
            facadeLight(ctx, view.rot, frame.daylightProgress, reduced ? 0 : frame.time, houseDamageStage(houseHp));
            ctx.restore();
          }
          drawDoorstepDecals(ctx, view, doorsteps);
          if (frame.indoorShot && VISIBLE_DOORS[view.rot].includes(frame.indoorShot.sector)) {
            drawLitDoorway(ctx, frame.indoorShot.sector, frame.indoorShot.age, left, top, w / art.w);
          }
          if (frame.indoorPassage || view.rot === 0) {
            ctx.save();
            ctx.translate(left, top);
            ctx.scale(w / art.w, w / art.w);
            if (view.rot === 0 && !frame.approachingHero && houseDamageStage(houseHp) < 3)
              looseShutter(ctx, art.img, frame.time);
            if (frame.indoorPassage) {
              const flash = frame.indoorShot ? shotEnvelope(frame.indoorShot.age, calmMotion()) : 0;
              curtainShadow(ctx, view.rot, frame.indoorPassage,
                houseDamageStage(frame.houseHpRatio) < 5, flash, calmMotion());
            }
            if (view.rot === 0 && houseDamageStage(houseHp) < 4) barnLamp(ctx, art.img, frame.time, frame.barnMoth, calmMotion());
            ctx.restore();
          }
          if (frame.approachingHero && view.rot === 0) drawApproachWindow(ctx, frame.approachingHero, root, z);
          if (frame.houseBreaks?.length) drawHouseDebris(ctx, frame.houseBreaks, view.rot, side.key, art, left, top, w);
          if (houseWork) {
            const from = houseWork.from / HOUSE_MAX_HP;
            if (!reduced) drawHouseRepair(ctx, houseWork, houseDamageStage(from), view.rot, art, left, top, w, z);
            const barW = 74 * z;
            const barX = left + (w - barW) * .5;
            const barY = top + 8 * z;
            meter(ctx, barX, barY, barW, 5 * z, houseHp, '#9fcf5a');
            showRepairGain(ctx, barX, barY, barW, 5 * z, from, houseHp, houseWork.age, reduced);
          }
          const chimney = houseOffset(view.rot, side.chimney.x, side.chimney.y);
          drawChimneySmoke(ctx, root.x + chimney.dx * z, root.y - chimney.lift * z, view, frame.time);
          if (frame.night && !calmMotion()) {
            for (const lamp of side.lamps) {
              if (!lamp.barnLantern) continue;
              const source = frame.barnMoth?.lantern(frame.time, false) ?? lamp;
              const point = houseOffset(view.rot, source.x, source.y);
              drawLanternMoths(ctx, root.x + point.dx * z, root.y - point.lift * z, z, frame.time, frame.barnMoth);
            }
          }
        } else {
          placeholder(ctx, root.x, root.y, 240 * z, 200 * z, '#8a6a47', 'house');
          drawDoorstepDecals(ctx, view, doorsteps);
        }
      },
    });
    for (const sector of VISIBLE_DOORS[view.rot]) {
      drawables.push(...barricadeDrawables(ctx, view, frame, sector, visibleBarricades[sector], barricadeDepth(view.rot)));
    }
    if (houseWork && frame.worker?.key === 'house' && !reduced) {
      // Repoint the lower masonry course, on the ground even for roof repairs.
      const joint = view.rot ? houseOffset(1, 352, 650) : houseOffset(0, 448, 675);
      const at = { x: root.x + joint.dx * z, y: root.y - joint.lift * z };
      const { oneArm } = frame.worker;
      drawables.push({ depth: barricadeDepth(view.rot) + .1, draw: () => {
        drawHeroWork(ctx, at, z, oneArm, 'repair', houseWork.age, 29);
        drawWorkChips(ctx, at.x, at.y, z, houseWork.age, 'stone', 57);
      } });
    }
  }

  // Scenery.
  for (const prop of PROPS) {
    if (frame.inspectionForeground?.has(prop)) continue;
    if (prop.kind === 'car' && !frame.carPresent) continue;
    const departure = prop.kind === 'car' ? frame.departingCar : undefined;
    const art = propMount(prop.kind, view.rot, PROP_ART[prop.kind].h);
    const gx = departure?.position.x ?? prop.x + prop.w / 2;
    const gy = departure?.position.y ?? prop.y + prop.h / 2;
    const p = project(view, gx, gy);
    const { foot, fit } = art;
    const key = propSpriteKey(prop.kind, view.rot);
    const disturbance = prop.kind === 'bush' ? (passage?.bend(gx, gy, view.rot, frame.time) ?? 0) * .19 : 0;
    const lean = propLean(prop, frame.time, view.rot) + disturbance;
    if (sun) yardCast(ctx, prop.kind, key, p.x, p.y, art.h * z, foot,
      lean ? { ...sun, x: sun.x + lean } : sun);
    const centreDepth = propDepth(view.rot, gx, gy);
    if (frame.homesteadLife) {
      const still = calmMotion();
      const run = prop.kind === 'woodpile' ? squirrelRun(prop, frame.homesteadLife, frame.time, still, frame.devices) : undefined;
      if (run) drawSquirrelCache(ctx, prop, view, frame.homesteadLife, frame.time, still, run);
      const visitor = groundLifeDrawable(ctx, prop, view, frame.homesteadLife, frame.time, still, run);
      if (visitor) {
        visitor.drawShadow?.();
        drawables.push(visitor);
      }
    }
    if (prop.kind === 'mailbox' && frame.nightOwl) {
      const mailbox = sprite(key);
      if (mailbox) {
        const rect = spriteRect(p, art.h * z * mailbox.w / mailbox.h, art.h * z, foot, false);
        drawables.push(owlDrawable(ctx, view, frame.nightOwl, gx, gy,
          rect.x + rect.w * MAILBOX_PERCH[view.rot][0], rect.y + art.h * z * MAILBOX_PERCH[view.rot][1], calmMotion()));
      }
    }
    let opacity = 1;
    if (prop.kind === 'car' && frame.drivewayTargets?.some(cell => {
      const x = cell.x + .5, y = cell.y + .5;
      if (depthOf(view.rot, x, y) + .3 >= centreDepth) return false;
      const point = project(view, x, y);
      return propPaintedAt(view, prop, point.x, point.y);
    })) {
      opacity = .32;
      revealedProps?.add(prop);
    }
    if (SWAYS.has(prop.kind) && sightlines.length) {
      const height = art.h * z;
      const canopyY = p.y + height * (0.38 - foot[1]);
      opacity = canopyOpacity(p.x, canopyY, height * 0.53, height * 0.45, centreDepth);
      // A fighting figure can reveal a device through this canopy on the live camera.
      if (opacity < .75) revealedProps?.add(prop);
    }
    if (work.length && SWAYS.has(prop.kind)) {
      const image = sprite(key);
      if (image) {
        const height = art.h * z, aspect = image.w / image.h;
        const coversWork = work.some(target => {
          if (centreDepth <= target.depth) return false;
          const dy = target.y - p.y;
          const u = foot[0] + (target.x - p.x + lean * dy) / (height * aspect);
          return foliageAt(image.img, u, foot[1] + dy / height, aspect);
        });
        if (coversWork) opacity = Math.min(.5, opacity);
      }
    }
    drawables.push({
      depth: centreDepth,
      draw: () => {
        if (departure) {
          if (frame.exhaustAge !== undefined) {
            // Exhaust stays at the ignition point as the car backs through it.
            const parked = project(view, PARKED.x, PARKED.y);
            drawExhaust(ctx, spriteRect(parked, art.h * z * WAGON.w / WAGON.h, art.h * z, foot), view.rot, z, frame.exhaustAge);
          }
          drawDepartingCar(ctx, departure, p, art.h * z, frame.wagon);
          return;
        }
        if (fit) {
          ctx.save();
          // Apply the same registration to the prop and its attached effects about the foot.
          ctx.transform(1, fit.shearY, 0, fit.scaleY, 0, p.y * (1 - fit.scaleY) - fit.shearY * p.x);
        }
        const post = prop.kind === 'mailbox' ? frame.mailboxPapers ?? [] : [];
        if (prop.kind === 'mailbox') glowing(ctx, frame.thingGlow?.['mailbox'], z, () => {
          for (const paper of post) drawMailboxPaper(ctx, view, paper);
          drawSprite(ctx, key, p.x, p.y, art.h * z, false, opacity, lean, foot);
        });
        if (view.rot === 1) for (const paper of post) drawMailboxPaper(ctx, view, paper);
        if (prop.kind === 'car') {
          const k = art.h * z / WAGON.h;
          for (const [x,y] of view.rot ? WAGON.rearContacts : WAGON.frontContacts) {
            contactShadow(ctx,p.x+(x-WAGON.w*foot[0])*k,p.y+(y-WAGON.h*foot[1]-1)*k,21*k,6*k,.78*opacity);
          }
        }
        const drawn = (TRUNKS.has(prop.kind) ? drawThinned(ctx, key, p.x, p.y, art.h * z, opacity, lean, foot)
          : drawSprite(ctx, key, p.x, p.y, art.h * z, false, opacity, lean, foot));
        if (drawn && prop.kind === 'car' && frame.wagon) {
          ctx.save();
          ctx.globalAlpha *= opacity;
          ctx.transform(drawn.w/WAGON.w,0,0,drawn.h/WAGON.h,drawn.x,drawn.y);
          parkedWear(ctx,frame.wagon,view.rot===1);
          ctx.restore();
        }
        if (!drawn) placeholder(ctx, p.x, p.y, 40 * z, 40 * z, '#5a6a4a', prop.kind);
        if (view.rot === 0) for (const paper of post) drawMailboxPaper(ctx, view, paper);
        if (prop.kind === 'mailbox' && frame.parcel) {
          glowing(ctx, frame.thingGlow?.['parcel'], z, () => drawParcel(ctx, view));
          drawParcel(ctx, view);
        }
        const action = frame.sceneryAction;
        if (drawn && prop.kind === 'well') {
          const age = action?.kind === 'well' ? frame.time - action.startedAt : -1;
          const w = drawn.w / z;
          const still = calmMotion();
          ctx.save();
          ctx.translate(drawn.x, drawn.y); ctx.scale(z, z);
          drawWellWater(ctx, w, art.h, view.rot, frame.time, age, frame.homesteadLife?.wellAge ?? -1, still);
          drawWellWasher(ctx, w, art.h, view.rot, age, still);
          ctx.restore();
        }
        if (drawn && frame.homesteadLife) drawPropLife(ctx, prop, drawn, art.h, view, frame.homesteadLife, frame.time, calmMotion());
        if (drawn && prop.kind === 'car' && frame.exhaustAge !== undefined) {
          drawExhaust(ctx, drawn, view.rot, z, frame.exhaustAge);
        }
        if (drawn && prop.kind === 'car' && action?.kind === 'car') {
          ctx.save();
          ctx.translate(drawn.x, drawn.y);
          ctx.scale(z, z);
          drawHornPulse(ctx, drawn.w / z, art.h, frame.time - action.startedAt, view.rot);
          ctx.restore();
        }
        if (fit) ctx.restore();
      },
    });
    // The car can leave its parking space while the camera follows it.
    if (prop.kind === 'car') {
      casts.push(() => {
        ctx.save();
        ctx.transform(...groundMatrix(view));
        wagonContact(ctx, gx, gy, departure?.kind === 'driving' ? departure.yaw : 0, frame.daylightProgress);
        ctx.restore();
      });
    }
  }

  if (frame.yardCat) {
    const cat = frame.yardCat;
    const depth = depthOf(view.rot, cat.x, cat.y);
    const surfaceDepth = cat.shadow.lift > 0 ? Math.max(depth, depthOf(view.rot, PARKED.x, PARKED.y)) : depth;
    drawables.push({ depth: surfaceDepth + .42, draw: () => drawYardCat(ctx, view, cat) });
  }
  // The same daisies stand at the mailbox through the night, the inspection and the playable day.
  for (const [i, [gx, gy, width]] of ([[12.85, 19.78, 27], [12.62, 19.94, 20]] as const).entries()) {
    const p = project(view, gx, gy);
    if (!onScreen(p, width)) continue;
    const pose = !frame.night ? 3 : frame.sunriseAge === undefined ? 0 : flowerPose(frame.sunriseAge - i * FLOWER_STAGGER, calmMotion());
    drawables.push({ depth: depthOf(view.rot, gx, gy) + .54, draw: () => dawnCel(ctx, 'daisies', pose, p.x, p.y, width * z, view.rot === 1) });
  }
  if (frame.sunriseAge !== undefined) {
    const hare = gateHare(frame.sunriseAge, calmMotion());
    if (hare && hare.cover > 0) {
      const gx = 7.6 + (hare.x - 124) * .031, gy = 18.1 + (hare.y - 332) * .021;
      const clear = !frame.enemies.some(e => e.alive && Math.hypot(e.x - gx, e.y - gy) < 3.2);
      const p = project(view, gx, gy);
      if (clear && onScreen(p, 50)) {
        contacts.push({ gx, gy, rx: .23, ry: .105, alpha: .3 * hare.cover });
        drawables.push({ depth: depthOf(view.rot, gx, gy), draw: () => {
          ctx.save(); ctx.globalAlpha *= hare.cover;
          dawnCel(ctx, 'hare', hare.pose, p.x, p.y - hare.lift * .6 * z, 48 * z, view.rot === 1); ctx.restore();
        } });
      }
    }
    for (const bird of firstSwallows(frame.sunriseAge, calmMotion())) {
      const { breast, shadow } = projectSwallow(view, bird);
      if (onScreen(shadow, 12)) {
        casts.push(() => contactShadow(ctx, shadow.x, shadow.y, 9 * z, 3.5 * z, .20 * bird.alpha * shade));
      }
      if (!onScreen(breast, 32)) continue;
      drawables.push({ depth: depthOf(view.rot, bird.x, bird.y), draw: () => {
        ctx.save(); ctx.globalAlpha *= bird.alpha;
        dawnCel(ctx, 'swallow', bird.pose, breast.x, breast.y, 42 * z, view.rot === 1);
        ctx.restore();
      } });
    }
  }
  if (frame.approachingHero) {
    const sample = frame.approachingHero;
    const hero = {
      ...sample, clock: sample.clock ?? frame.time,
      alert: sample.alert ?? (frame.night ? 1 : 0),
      fatigue: sample.fatigue ?? (frame.night ? 0 : frame.daylightProgress ?? 0),
    };
    const { x, y } = hero.position;
    const foot = project(view, x, y);
    const climbing = climbDrawing(hero);
    if (climbing && hero.climb) {
      queueClimb(drawables,ctx,climbing,hero,foot,view,deviceDepth(view,hero.climb.fence));
    } else drawables.push({
      depth: outsideSillDepth(view.rot, depthOf(view.rot, x, y)),
      draw: () => drawApproachingHero(ctx, hero, foot, view),
    });
    const outside = hero.emergence === undefined ? 1 : smoothstep(.52, 1, hero.emergence);
    if (sun && outside>0) casts.push(() => climbing ? castClimb(ctx,climbing,foot,z,sun) : castHeroStep(ctx,hero,foot,z,sun));
    if (outside > 0) contacts.push({ gx: x, gy: y, rx: 0.39, ry: 0.36, alpha: .34 * outside * (1 - smoothstep(0, 22, hero.lift)) });
  }

  // Devices.
  for (const placed of frame.devices) {
    const device = deviceDuringRepair(placed);
    const p = project(view, device.x + 0.5, device.y + 0.5);
    if (!onScreen(p, 125)) continue;
    const broken = device.state === 'broken';
    // A gap at ground level can expose the tile centre while hiding the entire mechanism.
    // Keep the inspection layer in front without fading trees in the yard.
    const inspecting = !!device.cutaway || (!!frame.inspectionSpot && !!device.highlight);
    queueDeviceLayers(drawables, view, device, layer => {
      drawDevice(ctx, view, frame, device, p, layer);
    }, inspecting);
    const clearance = smoothstep(0, 12, device.placementLift ?? 0);
    contacts.push({ gx: device.x + 0.5, gy: device.y + 0.5, rx: 0.56, ry: 0.56, alpha: (device.type === 'fence' || broken ? .3 : .42) * (1 - .5 * clearance) });
    if (sun) {
      const climb = frame.approachingHero?.climb;
      const sink = climb?.fence.id === device.id && !calmMotion() ? railSink(climb.progress) : 0;
      if (!broken) casts.push(() => deviceSunCast(ctx, view, device, p, sun, sink));
      continue;
    }
    const wear = broken ? frame.defenseMotion?.at(device.id) : undefined;
    const remaining = wear && !calmMotion() ? Math.max(0, 1 - (frame.time - wear.brokeAt) / 0.52) : 0;
    const cast = NIGHT_DEVICE_CAST[device.type] * (broken ? remaining : 1);
    if (cast > 0) {
      const art = deviceArt(device.type, device.facing, wear?.beforeBreak ?? devicePose(device), view.rot);
      const def = DEVICES[device.type];
      const state = wear?.beforeState ?? device.state;
      const activeAge = wear && state === 'active' ? def.activeSeconds - wear.beforeTimer : device.activeAge ?? 0;
      const rearm = wear && state === 'rearming' ? 1 - wear.beforeTimer / def.rearmSeconds : device.rearm ?? 0;
      const aim = device.logTarget && state === 'active' ? logAim(view, p, art, device.logTarget, true) : undefined;
      casts.push(() => drawDeviceCast(ctx, p.x, p.y, z, device.type, art, state, activeAge, rearm, cast * shade, aim));
    }
  }

  for (const { device, progress } of frame.dismantling ?? []) {
    const foot = project(view, device.x + 0.5, device.y + 0.5);
    if (!onScreen(foot, 125)) continue;
    const reduced = calmMotion();
    const lift = 22 * smoothstep(.1, .95, progress) * z;
    const raised = { x: foot.x + (view.rot === 0 ? 1 : -1) * .35 * lift, y: foot.y - lift };
    queueDeviceLayers(drawables, view, device, layer => {
      ctx.save();
      if (reduced) {
        if (layer !== 'near') {
          diamond(ctx, view, device.x, device.y, .07);
          ctx.setLineDash([4 * z, 3 * z]);
          ctx.strokeStyle = '#ffaf8a';
          ctx.lineWidth = 2 * z;
          ctx.stroke();
        }
      } else {
        ctx.globalAlpha *= 1 - smoothstep(.2, 1, progress);
        drawDevice(ctx, view, frame, device, raised, layer);
        if (layer !== 'far' && progress > 0) {
          drawWorkChips(ctx, foot.x, foot.y - 5 * z, z, WORK_CONTACT + progress * DISMANTLE_SECONDS, workMaterial(device.type), device.id);
        }
      }
      ctx.restore();
    });
  }

  // Placement ghost.
  let coveredPlacement = false;
  const groundPosts: Ghost[] = [];
  const previewPlacement = (ghost: Ghost, lead: boolean) => {
    const p = project(view, ghost.x + 0.5, ghost.y + 0.5);
    const depth = depthOf(view.rot, ghost.x + 0.5, ghost.y + 0.5) + 0.31;
    // A row passing behind the house needs the same dashed projection as its tip.
    const covered = !!frame.showBuildable && (lead
      ? !yardItemVisible(view, p.x, p.y, depth, frame.houseHpRatio, frame.time, frame.devices)
      : behindScenery(view, p.x, p.y, depth, frame.houseHpRatio, frame.time));
    if (lead) coveredPlacement = covered;
    else if (!covered) groundPosts.push(ghost);
    const device: DeviceVisual = { ...ghost, id: -1, state: 'idle', hpRatio: 1 };
    queueDeviceLayers(drawables, view, device, layer => {
      ctx.save();
      if (covered && layer !== 'near') {
        ctx.save();
        ctx.setLineDash([4 * z, 3 * z]);
        if (!lead) ctx.globalAlpha *= .52;
        drawBuildTile(ctx, view, ghost, ghost);
        ctx.restore();
      }
      ctx.globalAlpha *= (ghost.ok ? 0.75 : 0.4) * (covered ? 0.7 : 1);
      drawDevice(ctx, view, frame, device, p, layer);
      ctx.restore();
    }, covered);
  };
  if (frame.fencePlan) for (const post of frame.fencePlan) {
    if (post.x === frame.ghost?.x && post.y === frame.ghost.y) continue;
    previewPlacement({ ...post, ok: true }, false);
  }
  if (frame.ghost) previewPlacement(frame.ghost, true);

  /** A thing lying in the yard, drawn with a light about its own shape while the pointer is near or on it. */
  const lit = (thing: string, draw: () => void) => (): void => {
    glowing(ctx, frame.thingGlow?.[thing], view.zoom, draw);
    draw();
  };
  const rig = frame.rig;
  if (rig) {
    const point = watchPoint(rig.sector);
    drawables.push({ depth: depthOf(view.rot, point.x, point.y), draw: () => drawWatch(ctx, view, rig, frame.time, still) });
  }
  const rattle = frame.rattle;
  if (rattle) {
    const point = rattlePoint(rattle.sector);
    drawables.push({ depth: depthOf(view.rot, point.x, point.y), draw: lit('rattle', () => drawRattle(ctx, view, rattle, frame.time)) });
  }
  const tinStake = frame.tinStake;
  if (tinStake && !frame.moonLot) {
    drawables.push({ depth: tinStakeDepth(view), draw: lit('tinStake', () => drawTinStake(ctx, view, tinStake.struckAt === null ? 2 : frame.time - tinStake.struckAt, tinStake.calling)) });
  }
  for (const [thing, caller] of [['visitor', frame.gateVisitor], ['mechanic', frame.mechanic]] as const) {
    if (!caller) continue;
    const visitor = visitorDrawable(ctx, view, caller, frame.time);
    drawables.push({ ...visitor, draw: lit(thing, visitor.draw) });
  }

  // Infected.
  const lamps = moon ? frame.devices.flatMap(d => d.type === 'floodlight' && d.state === 'active'
    ? [{ x: d.x + .5, y: d.y + .5, radius: DEVICES.floodlight.radius, intensity: darkness * floodlightOutput(d.activeAge ?? 0).intensity }]
    : []) : [];
  const outsideWall = depthOf(view.rot, HOUSE_CENTER.x, HOUSE_CENTER.y) + 1.32;
  const chief = actors.find(e => e.type === 'chief');
  const still = calmMotion();
  for (const enemy of actors) {
    let depth = depthOf(view.rot, enemy.x, enemy.y);
    if (enemy.threshold && VISIBLE_DOORS[view.rot].includes(enemy.threshold)) depth = Math.max(depth, outsideWall);
    if (enemy.type === 'mower' && enemy.action === 'charge' && !still) {
      drawables.push({ depth, draw: () => drawMowerClippings(ctx, view, enemy) });
    }
    const light = moon && actorLight(view.rot, moon, lamps, enemy);
    const { presence = 1 } = enemy;
    const pose = presence > 0 ? prepareEnemy(ctx, view, frame, enemy, chief, light) : undefined;
    const { cast, draw } = pose ?? {};
    if (cast) casts.push(presence < 1 ? () => veiled(ctx, presence, cast) : cast);
    if (draw) drawables.push({ depth, draw: presence < 1 ? () => veiled(ctx, presence, draw) : draw });
    const net = !still && netFlightAt(enemy, frame.time);
    if (net && onScreen(project(view, net.x, net.y), 95)) {
      const airborne = depthOf(view.rot, net.x, net.y) + .11;
      drawables.push({ depth: net.spread > .8 && enemy.threshold ? Math.max(depth, airborne) : airborne,
        draw: () => drawNetFlight(ctx, view, net) });
    }
  }
  const letter = frame.registeredLetter;
  if (letter && VISIBLE_DOORS[view.rot].includes('portail')) {
    const age = frame.time - letter.at;
    if (letter.stage === 'missed' || age < LETTER_DELIVERY_SECONDS) {
      const depth = depthOf(view.rot, letter.from.x, letter.from.y);
      drawables.push({ depth: Math.max(depth, outsideWall) + .008,
        draw: () => drawLetterTransfer(ctx, view, letterOrigin(view, letter.from), letter, age, still) });
    }
  }

  for (const crossing of frame.crossings ?? []) {
    const { enemy, sector, inside, along, presence } = crossing;
    const pose = presence > 0 ? prepareEnemy(ctx, view, frame, { ...enemy, x: crossing.x, y: crossing.y, threshold: sector }) : undefined;
    if (!pose) continue;
    // By a door this camera does not see he is behind the house already.
    const faced = VISIBLE_DOORS[view.rot].includes(sector);
    const ground = depthOf(view.rot, crossing.x, crossing.y);
    // On the steps he is in front of the broken boards; past the sill they lie between him and the camera.
    const depth = !faced ? ground : inside > 0 ? houseDepth(view.rot) + .05 : Math.max(ground, outsideWall);
    drawables.push({ depth, draw: () => {
      ctx.save();
      // The jamb and the lintel hide what is in the house already. Further out all of him is in the yard.
      if (faced && inside > -CLEAR_OF_THE_DOOR) clipAtSill(ctx, view, sector, doorFacing(sector), along);
      ctx.globalAlpha *= presence;
      pose.draw();
      ctx.restore();
    } });
  }

  for (const fallen of bodies ?? []) {
    let depth = depthOf(view.rot, fallen.x, fallen.y) - 0.05;
    if (fallen.threshold && VISIBLE_DOORS[view.rot].includes(fallen.threshold)) depth = Math.max(depth, outsideWall);
    drawables.push({ depth, draw: () => drawFallen(ctx, view, frame, fallen) });
  }

  // Particles that stand up from the ground.
  const particles: readonly Particle[] = frame.mopedRide
    ? [...frame.particles, ...mopedTyreDust(frame.mopedRide, frame.time)] : frame.particles;
  for (const particle of particles) {
    if (!onScreen(project(view, particle.x, particle.y), 95)) continue;
    let depth = depthOf(view.rot, particle.x, particle.y) + 0.6;
    if (particle.threshold && VISIBLE_DOORS[view.rot].includes(particle.threshold)) depth = Math.max(depth, outsideWall);
    const light = particle.kind === 'dust' && !still ? lamps.reduce((peak, lamp) =>
      Math.max(peak, lamp.intensity * (1 - smoothstep(.5, lamp.radius, Math.hypot(particle.x - lamp.x, particle.y - lamp.y)))), 0) : 0;
    drawables.push({ depth, draw: () => drawParticle(ctx, view, particle, light) });
  }
  const groundLeaves: Array<() => void> = [];
  const addLeaves = (leaves: Iterable<YardLeaf>) => {
    for (const leaf of leaves) {
      const p = project(view, leaf.x, leaf.y);
      const y = p.y - leaf.height * z;
      if (leaf.alpha <= 0 || !onScreen({ x: p.x, y }, 10)) continue;
      const contactAlpha = .24 * leaf.alpha * (1 - smoothstep(0, 40, leaf.height));
      if (contactAlpha > 0) {
        contacts.push({ gx: leaf.x, gy: leaf.y, rx: .095, ry: .055, alpha: contactAlpha });
      }
      const draw = () => paintLeaf(ctx, p.x, y, leaf, z, view.rot);
      if (leaf.height === 0) groundLeaves.push(draw);
      else drawables.push({ depth: depthOf(view.rot, leaf.x, leaf.y), draw });
    }
  };
  if (frame.secondsSinceCarRoll !== undefined) addLeaves(wagonLeaves(frame.secondsSinceCarRoll, frame.departureRoute));
  else if (passage) addLeaves(passage.leaves(frame.time));
  if (frame.disturbedLeaves) addLeaves(frame.disturbedLeaves);
  if (!frame.night && !calmMotion()) addLeaves(fallingLeaves(frame.time));

  // Shadows first, on the bare ground: what is painted over it afterwards (routes, rings) stays legible.
  ctx.save();
  ctx.transform(...groundMatrix(view));
  for (const d of frame.devices) {
    if (d.state !== 'broken') pressedGrass(ctx, d.x + .5, d.y + .5, d.type === 'fence', d.facing);
  }
  for (const patch of contacts) contactShadow(ctx, patch.gx, patch.gy, patch.rx, patch.ry, patch.alpha * shade);
  ctx.restore();
  for (const cast of casts) cast();

  if (frame.wear) drawTracks(ctx, view, frame.wear);
  drawDecals(ctx, view, frame.decals, doorsteps);
  for (const draw of groundLeaves) draw();
  if (frame.mopedWreck) drawMopedScorch(ctx, view, frame.mopedWreck);
  const blast = frame.mopedRide && mopedBlastDrawable(ctx, view, frame.mopedRide, frame.time);
  if (blast) {
    blast.drawGround();
    drawables.push(blast);
  }
  if (frame.packTrail) yardPackTrail(ctx, view, frame.packTrail);
  if (frame.departingCar) drawHeadlightPools(ctx, view, frame.departingCar, frame.time);
  const bike = frame.mopedRide && mopedRideDrawable(ctx, view, frame.mopedRide, frame.time);
  if (bike) {
    bike.drawGround();
    drawables.push(bike);
  }
  if (frame.parkedMoped) {
    const parked = parkedMopedDrawable(ctx, view, frame.parkedMoped);
    parked.drawGround();
    drawMopedTracks(ctx, view, frame.parkedMoped);
    drawables.push(parked);
  }
  drawGroundOverlays(ctx, view, frame, coveredPlacement, groundPosts);
  if (frame.night) drawGlowworms(ctx, view, frame.enemies, frame.time, calmMotion(), 1 - sunlight(frame.sunriseAge));

  if (frame.mopedWreck) {
    const blastAt = frame.mopedRide?.blastAt;
    drawables.push(wreckDrawable(ctx, view, frame.mopedWreck, blastAt == null ? Infinity : frame.time - blastAt));
  }
  if (frame.bakerKindling) { const kindling = kindlingDrawable(ctx, view); drawables.push({ ...kindling, draw: lit('kindling', () => kindling.draw()) }); }
  const porchStove = frame.porchStove ? porchStoveDrawable(ctx, view) : null;
  if (porchStove) drawables.push(porchStove);
  if (frame.fallenWhistle) { const whistle = whistleDrawable(ctx, view, frame.fallenWhistle, frame.time); drawables.push({ ...whistle, draw: lit('whistle', () => whistle.draw()) }); }
  drawables.sort((a, b) => a.depth - b.depth);
  for (const drawable of drawables) drawable.draw();
  drawWoodlandShade(ctx, view);

  // What is in the air over all of it.
  if (frame.night) {
    ctx.save(); ctx.globalAlpha *= 1 - .74 * sunlight(frame.sunriseAge);
    drawMist(ctx, view, frame.time); ctx.restore();
  }
  else drawCloudShadows(ctx, view, frame.time);
  if (frame.daySign) liftingFlock(ctx, view, frame.daySign, frame.time);
  drawTopOverlays(ctx, view, frame);
  ctx.restore();
  return actors;
}

let puff: HTMLCanvasElement | null = null;

function softPuff(): HTMLCanvasElement {
  if (puff) return puff;
  puff = document.createElement('canvas');
  puff.width = 64;
  puff.height = 64;
  const pctx = puff.getContext('2d');
  if (pctx) {
    const gradient = pctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(232, 226, 214, 1)');
    gradient.addColorStop(0.5, 'rgba(226, 220, 208, 0.5)');
    gradient.addColorStop(1, 'rgba(220, 214, 204, 0)');
    pctx.fillStyle = gradient;
    pctx.fillRect(0, 0, 64, 64);
  }
  return puff;
}

function drawExhaust(ctx: CanvasRenderingContext2D, car: { x: number; y: number; w: number; h: number }, rot: Rot, zoom: number, age: number): void {
  if (age < 0 || age >= 1.55 || calmMotion()) return;
  const direction = rot === 0 ? 1 : -1;
  const x = car.x + car.w * (rot === 0 ? .93 : .07);
  const y = car.y + car.h * (rot === 0 ? .51 : .83);
  const blob = softPuff();
  ctx.save();
  const opacity = ctx.globalAlpha;
  for (let i = 0; i < 3; i++) {
    const t = (age + 0.12 - i * 0.14) / 1.25;
    if (t <= 0 || t >= 1) continue;
    const size = (4 + 13 * t) * zoom;
    const px = x + direction * (6 + 25 * t) * zoom;
    const py = y - (4 * t + 17 * t * t) * zoom;
    ctx.globalAlpha = opacity * smoothstep(0, 0.16, t) * (1 - t) ** 1.45 * 0.74;
    ctx.drawImage(blob, px - size, py - size * 0.8, size * 2, size * 1.6);
  }
  ctx.restore();
}

const SMOKE_PUFFS = 7;

/**
 * Someone lives here: a thin smoke from the chimney, leaning with the wind. Each puff is a
 * function of the time alone, so every camera sees the same smoke and a paused night holds it still.
 */
function drawChimneySmoke(ctx: CanvasRenderingContext2D, x: number, y: number, view: View, time: number): void {
  const blob = softPuff();
  const z = view.zoom;
  const side = view.rot === 0 ? 1 : -1;
  const t = calmMotion() ? 0 : time;
  // Older puffs remember the wind as they left the stack.
  for (let i = 0; i < SMOKE_PUFFS; i++) {
    const age = (t * 0.075 + i / SMOKE_PUFFS) % 1;
    const size = (9 + age * 34) * z;
    const gust = windAt(t - age * 4, HOUSE_CENTER.x, HOUSE_CENTER.y, .33, view.rot);
    const px = x + (side * (age * age * 31 + Math.sin(age * 5.2 + i * 1.9) * 4) + age * 68 * gust) * z;
    const py = y - (4 + age * 92) * z;
    ctx.globalAlpha = Math.min(1, age / 0.1) * Math.pow(1 - age, 1.4) * 0.5;
    ctx.drawImage(blob, px - size, py - size, size * 2, size * 2);
  }
  ctx.globalAlpha = 1;
}

/** Three moths circle the painted lantern, sampled at the same instant on every live feed. */
function drawLanternMoths(ctx: CanvasRenderingContext2D, x: number, y: number, zoom: number, time: number, visitor?: BarnMoth, intensity = 1): void {
  const flight = visitor?.flight != null ? time - visitor.flight : 0;
  if (flight >= 1.1) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(zoom, zoom);
  ctx.fillStyle = '#fff0ca';
  for (let i = visitor ? 1 : 0; i < 3; i++) {
    const orbit = (time - flight) * (1.18 + i * 0.16) + i * 2.15;
    const radius = 16 + i * 7;
    const dx = (i === 1 ? -39 : 54) * flight + Math.cos(orbit) * radius + Math.sin(orbit * 2.1) * 5;
    const dy = -41 * flight + Math.sin(orbit) * radius * 0.68 - 4 + Math.cos(orbit * 1.7) * 4;
    const wing = 1.18 + 0.54 * Math.sin(time * (24 + i * 5) + i);
    ctx.globalAlpha = intensity * (0.76 + 0.16 * Math.cos(orbit)) * (1 - smoothstep(.65,1.1,flight));
    ctx.beginPath();
    ctx.ellipse(dx - 0.5, dy, wing, 0.88, -0.55, 0, Math.PI * 2);
    ctx.ellipse(dx + 0.5, dy, wing, 0.88, 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** The full moon's story takes the yard as its set; the two shots of the drive film it. */
const watched = ({ film, moonLot }: WorldFrame): boolean => !!(film || moonLot);

function drawBuildTile(ctx: CanvasRenderingContext2D, view: View, cell: Cell, ghost: WorldFrame['ghost']): void {
  diamond(ctx, view, cell.x, cell.y, 0.03);
  const tone = !ghost ? 'none' : !ghost.ok ? 'bad' : ghost.idle ? 'idle' : 'good';
  ctx.fillStyle = { none: 'rgba(255,240,200,0.22)', bad: 'rgba(220,70,50,0.45)', idle: 'rgba(240,180,60,0.4)', good: 'rgba(160,220,110,0.4)' }[tone];
  ctx.fill();
  ctx.strokeStyle = { none: 'rgba(255,240,200,0.6)', bad: '#ff6a50', idle: '#ffc24a', good: '#c8f08a' }[tone];
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawGroundOverlays(ctx: CanvasRenderingContext2D, view: View, frame: WorldFrame, coveredPlacement: boolean, groundPosts: readonly Ghost[]): void {
  const z = view.zoom;
  // A cue identifies the trigger's footprint. The hovered trap still shows its full area of effect.
  for (const d of frame.devices) {
    if (!d.cue) continue;
    diamond(ctx, view, d.x, d.y, 0.035);
    ctx.fillStyle = 'rgba(247, 179, 75, 0.10)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 201, 116, 0.74)';
    ctx.lineWidth = 1.4 * z;
    ctx.stroke();
  }

  if (groundPosts.length) {
    ctx.save();
    ctx.globalAlpha *= .52;
    for (const post of groundPosts) drawBuildTile(ctx, view, post, post);
    ctx.restore();
  }
  if (frame.showBuildable && frame.hoverCell && !coveredPlacement) {
    // A small reference grid stays under the cursor. Only the center tile indicates validity.
    if (frame.placementGrid && !frame.fencePlan) {
      const { x, y } = frame.hoverCell;
      ctx.lineWidth = 1;
      for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
        const distance = Math.abs(dx) + Math.abs(dy);
        if (!distance || distance > 2 || !inGrid(x + dx, y + dy)) continue;
        ctx.strokeStyle = distance === 1 ? '#ffe4ad66' : '#ffe4ad36';
        diamond(ctx, view, x + dx, y + dy);
        ctx.stroke();
      }
    }
    drawBuildTile(ctx, view, frame.hoverCell, frame.ghost);
  }

  const { hoverCell, hoverRadius, inspectionSpot } = frame;
  const centre = inspectionSpot ?? (hoverRadius && hoverCell ? { x: hoverCell.x + .5, y: hoverCell.y + .5 } : null);
  if (centre && hoverRadius && hoverRadius > 0) {
    groundRing(ctx, view, centre.x, centre.y, hoverRadius);
    ctx.fillStyle = 'rgba(242,165,49,0.13)';
    ctx.fill();
    ctx.setLineDash([6 * z, 5 * z]);
    ctx.strokeStyle = 'rgba(242,165,49,0.85)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Where they are predicted to walk: every cell some route steps on, darker where more of them do.
  if (frame.traffic) {
    // Laid as soft patches that run into each other: trodden ground, not a grid of red tiles.
    ctx.save();
    ctx.transform(...groundMatrix(view));
    for (const [cellIndex, count] of frame.traffic) {
      groundPatch(ctx, '255, 86, 56', (cellIndex % GRID_W) + 0.5, Math.floor(cellIndex / GRID_W) + 0.5, 0.86, 0.86, Math.min(0.5, 0.12 + count * 0.034));
    }
    ctx.restore();
  }

  // Predicted walking routes: the visible half of the placement rule.
  if (frame.routes) {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.setLineDash([8 * z, 7 * z]);
    ctx.lineDashOffset = calmMotion() ? 0 : -frame.time * 22 * z;
    for (const route of frame.routes) {
      ctx.beginPath();
      route.forEach((cell, i) => {
        const p = project(view, cell.x + 0.5, cell.y + 0.5);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      // A dark seat under the dashes keeps them legible on pale gravel as on dark earth.
      ctx.lineWidth = (frame.markedTrail ? 8 : 5.5) * z;
      ctx.strokeStyle = frame.markedTrail ? '#291703ee' : 'rgba(46, 12, 6, 0.42)';
      ctx.stroke();
      ctx.lineWidth = (frame.markedTrail ? 4 : 2.8) * z;
      ctx.strokeStyle = frame.markedTrail ? '#ffdb72' : 'rgba(255, 108, 72, 0.95)';
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  if (frame.footprints) drawFootsteps(ctx, view, frame.footprints);
  if (frame.routeChange) drawYardRouteChange(ctx, view, frame.routeChange);

  for (const lane of frame.lanes ?? []) {
    const mower = frame.enemies.find(enemy => enemy.alive && enemy.type === 'mower' && enemy.boss?.sector === lane.sector);
    drawMowerWarning(ctx, view, lane, frame.time, calmMotion(), mower);
  }

  if (frame.night) for (const device of frame.devices) {
    if (device.type === 'horn' && device.state === 'active') {
      const age = device.activeAge ?? 0;
      drawHornWaves(ctx, view, device.x + .5, device.y + .5, DEVICES.horn.radius, age, DEVICES.horn.activeSeconds, calmMotion());
    }
  }
  if (frame.hoverCell && frame.hoverBarrier !== undefined) drawBarrierFootprint(ctx, view, frame.hoverCell, frame.hoverBarrier);
}

/** A room of the house as the yard shows it: the pane its lamp is behind, on whichever side is looked at. */
/**
 * Draw a thing once with a warm light about whatever it paints, before it is drawn for good on top: the light
 * follows the thing's own shape, and nothing is laid on the picture to mark it. `heat` is 0 to 1.
 */
function glowing(ctx: CanvasRenderingContext2D, heat: number | undefined, zoom: number, draw: () => void): void {
  if (!heat || heat <= 0) return;
  ctx.save();
  // A thin bright rim, then a wider and softer one: a few passes, since a shadow alone is faint on a lit yard.
  for (const [blur, alpha] of [[3 * zoom, 1], [3 * zoom, 1], [9 * zoom, 1], [18 * zoom, .8]] as const) {
    ctx.shadowColor = `rgba(255,240,190,${Math.min(1, heat) * alpha})`;
    ctx.shadowBlur = blur;
    draw();
  }
  ctx.restore();
}

export type HouseOpening = 'kitchen' | 'attic';

/** The middle of the roof on each painting: no door is under it. */
const HOUSE_ROOF: Readonly<Record<Rot, { readonly x: number; readonly y: number }>> = { 0: { x: 470, y: 190 }, 1: { x: 400, y: 190 } };

/** Where a room's pane is on the screen for this view, and the middle of the roof over it. */
export function houseOpening(view: View, opening: HouseOpening): { x: number; y: number; roof: { x: number; y: number } } {
  const p = project(view, HOUSE_CENTER.x, HOUSE_CENTER.y);
  const lamps = HOUSE_ART[view.rot].lamps;
  const pane = opening === 'attic' ? lamps[0]! : lamps[1]!;
  const at = houseOffset(view.rot, pane.x, pane.y), roof = houseOffset(view.rot, HOUSE_ROOF[view.rot].x, HOUSE_ROOF[view.rot].y);
  return {
    x: p.x + at.dx * view.zoom,
    y: p.y - at.lift * view.zoom,
    roof: { x: p.x + roof.dx * view.zoom, y: p.y - roof.lift * view.zoom },
  };
}

let sillCamper: HTMLImageElement | undefined;
export function doorSill(view: View, sector: SectorId): { x: number; y: number } {
  const p = project(view, HOUSE_CENTER.x, HOUSE_CENTER.y);
  const door = DOOR_OPENINGS[sector];
  const offset = houseOffset(view.rot, door.x + door.w / 2, door.y + door.h + door.rise / 2);
  return { x: p.x + offset.dx * view.zoom, y: p.y - offset.lift * view.zoom };
}

function barricadeDrawables(ctx: CanvasRenderingContext2D, view: View, frame: WorldFrame,
  sector: SectorId, barricade: WorldFrame['barricades'][SectorId], depth: number): Drawable[] {
  const max = BARRICADE.maxHp[barricade.level];
  const ratio = barricade.hp / max;
  const reinforcing = frame.doorReinforcement === sector;
  const work = frame.doorWork?.get(sector);
  const upgraded = work?.fromLevel === 0 && frame.barricades[sector].level === 1;
  const state = doorPose(ratio, reinforcing ? 1 : barricade.level);
  const door = DOOR_OPENINGS[sector];
  const onLeftFace = door.rise > 0;
  const p = doorSill(view, sector);
  // The attached board occupies 121 × 162 px around its centre in the 200px-high painting.
  // Fit those actual corners to the same jamb that exposes the interior on a breach.
  const k = HOUSE_PAINT_SCALE;
  const h = (door.h + 5) * k * 200 / 162;
  const boardWidth = h * 121 / 200;
  const width = (door.w + 10) * k;
  const scaleX = width / boardWidth;
  const slope = door.rise * k / boardWidth - (onLeftFace ? 0.34 : -0.34);
  const z = view.zoom;
  return [
    {
      depth,
      draw: () => {
        const previous = (pose: ReturnType<typeof doorPose>) => ({ key: `dev_barricade_${pose}`, h, lift: h * 0.095, foot: [0.5, 0.905] as const, flip: onLeftFace });
        ctx.save();
        ctx.translate(p.x, p.y);
        const open = frame.houseDoor?.sector === sector && !frame.houseDoor.overBarn && barricade.hp > 0 ? frame.houseDoor.open : 0;
        const jambWidth = door.w * k * z;
        hingedLeaves(ctx, sector, open, -jambWidth / 2, jambWidth, door.rise / door.w, () => {
          ctx.save();
          ctx.transform(scaleX, slope, 0, 1, 0, 0);
          const art = previous(state);
          // Planks fixed to masonry cast a close shadow against the jamb. Its angle follows the wall.
          const shade = shadowOutline(art.key);
          if (shade) {
            const sh = h * z, sw = sh * shade.width / shade.height;
            ctx.save(); ctx.translate(2 * z, z); ctx.scale(art.flip ? -1 : 1, 1); ctx.globalAlpha *= 0.43;
            ctx.drawImage(shade, -sw / 2, art.lift * z - sh, sw, sh); ctx.restore();
          }
          if (reinforcing && !work) ctx.globalAlpha *= 0.78;
          const drawn = drawDefense(ctx, 0, 0, z, { kind: 'barricade', art, rot: view.rot, previous, hpRatio: ratio, maxHp: max, id: sector, time: frame.time, motion: frame.defenseMotion });
          ctx.restore();
          if (!drawn) placeholder(ctx, 0, 0, 30 * z, 50 * z, '#7a5a35', 'door');
        });
        if (work && !calmMotion()) {
          // On the receding wall the ground under the leading boot is lower.
          // Use the bottom crosspiece rather than leaving him on the shutter.
          const reach = jambWidth * (onLeftFace ? -.32 : .17);
          const height = onLeftFace ? door.h * k * .29 : sector === 'verger' ? 10 : 15;
          const joint = -height * z + reach * door.rise / door.w;
          const seed = SECTOR_IDS.indexOf(sector) + 71;
          if (frame.worker?.key === sector) {
            drawHeroWork(ctx, { x: reach, y: joint }, z, frame.worker.oneArm, 'repair', work.age, onLeftFace ? height + 9 : 34);
          }
          drawWorkChips(ctx, reach, joint, z, work.age, upgraded ? 'metal' : 'wood', seed);
          if (upgraded) drawWorkChips(ctx, -reach, joint - 2 * reach * door.rise / door.w, z, work.age - .1, 'metal', seed + 9);
        }
        ctx.restore();
        if (frame.pinnedInvoice === sector) {
          glowing(ctx, frame.thingGlow?.['invoice'], z, () => drawPinnedInvoice(ctx, view, sector, barricade.hp <= 0, frame.time));
          drawPinnedInvoice(ctx, view, sector, barricade.hp <= 0, frame.time);
        }
        if (sector === 'arriere' && frame.camperAtRearDoor && barricade.hp <= 0) {
          if (!sillCamper) { sillCamper = new Image(); sillCamper.src = sillCamperUrl; }
          if (sillCamper.naturalWidth) {
            const height = door.h * k * z * .79, width = height * sillCamper.naturalWidth / sillCamper.naturalHeight;
            ctx.save();
            // His shoulder is behind the left jamb; the broken leaf and the boots remain on opposite sides of the sill.
            ctx.beginPath(); ctx.rect(p.x - jambWidth * .43, p.y - height - 6 * z, jambWidth * .85, height + 5 * z); ctx.clip();
            ctx.drawImage(sillCamper, p.x - jambWidth * .46, p.y - height - 3 * z, width, height);
            ctx.restore();
          }
        } else if (sector === 'arriere' && frame.camperAtRearDoor) {
          const hitAge = frame.time - (frame.defenseMotion?.at(sector)?.hitAt ?? -Infinity);
          const brace = hitAge < .54 ? 1 : 0;
          ctx.save();
          ctx.translate(p.x + jambWidth * .43, p.y - door.h * k * z * .50);
          ctx.scale(z, z);
          ctx.fillStyle = '#713b22'; ctx.strokeStyle = '#392a20'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(-3, -7); ctx.quadraticCurveTo(2 + brace * 2, -5, 3 + brace, -1);
          ctx.lineTo(2, 6); ctx.quadraticCurveTo(-1, 6, -2, 3); ctx.lineTo(-3, -7); ctx.fill(); ctx.stroke();
          ctx.strokeStyle = '#d39050'; ctx.beginPath(); ctx.moveTo(-2, -5); ctx.quadraticCurveTo(1 + brace, -3, 1, 2); ctx.stroke();
          ctx.restore();
        }
        if (frame.doorHighlight === sector) {
          ctx.strokeStyle = '#f2a531';
          ctx.lineWidth = 2;
          ctx.save();
          if (reinforcing) ctx.setLineDash([5 * z, 4 * z]);
          ctx.translate(p.x, p.y); ctx.transform(1, door.rise * k / width, 0, 1, 0, 0);
          ctx.strokeRect(-width * z / 2, -(door.h + 6) * k * z, width * z, (door.h + 8) * k * z); ctx.restore();
        }
        // Door health: always in sight by night, it is the thing being defended. By day a sound
        // door needs no bar; the panel has the figures. A yard that is only watched is a picture: no gauge on it.
        if (!watched(frame) && (frame.night || ratio < 0.999 || frame.doorHighlight === sector || work)) {
          const barW = 46 * z;
          const barY = p.y - (h + 3) * z;
          meter(ctx, p.x - barW / 2, barY, barW, 4 * z, ratio, ratio > 0.5 ? '#9fcf5a' : ratio > 0.2 ? '#f2a531' : '#e0432e');
          if (work) showRepairGain(ctx, p.x - barW / 2, barY, barW, 4 * z, work.from / max, ratio, work.age, calmMotion(), upgraded);
          if (!work && frame.doorHighlight === sector && frame.doorRepairHp != null) {
            ctx.save();
            ctx.setLineDash([2, 2]);
            ctx.strokeStyle = '#e4f5ac';
            ctx.lineWidth = 3 * z;
            ctx.beginPath();
            ctx.moveTo(p.x + (ratio - 0.5) * barW, barY + 2 * z);
            ctx.lineTo(p.x + (frame.doorRepairHp / max - 0.5) * barW, barY + 2 * z);
            ctx.stroke();
            ctx.restore();
          }
        }
      },
    },
  ];
}

const PIP_LIFT = 9;
const PIP_CORE_RADIUS = 3;
const TRAP_KEY = { x: 12, lift: 9, size: 16, cueScale: 1.10 };

/** Vertical bounds of the fitted painting, relative to its cell centre at zoom 1. */
function deviceBounds(art: DefenseArt) {
  const image = sprite(art.key);
  const aspect = image ? image.w / image.h : 0.95;
  const [, b, , d, , f] = defensePaintMatrix(art, aspect);
  return { top: f + Math.min(0, 200 * b), bottom: f + Math.max(0, 200 * b) + 200 * d };
}

type DeviceFrame = Pick<WorldFrame, 'time' | 'defenseMotion' | 'approachingHero'> & { readonly revealedProps?: ReadonlySet<Prop>; readonly repairs?: boolean };

function drawDevicePose(ctx: CanvasRenderingContext2D, x: number, y: number, view: View, p: { x: number; y: number },
  frame: DeviceFrame, device: DeviceVisual, art: DefenseArt, logLayer?: LogLayer): boolean {
  const climb = frame.approachingHero?.climb;
  return drawDefense(ctx, x, y, view.zoom, {
    kind: device.type, art, rot: view.rot, previous: pose => deviceArt(device.type, device.facing, pose, view.rot), id: device.id,
    hpRatio: device.hpRatio, state: device.state, activeAge: device.activeAge ?? 0, rearm: device.rearm ?? 0,
    time: frame.time, motion: frame.defenseMotion, ...(logLayer && { logLayer }),
    ...(climb?.fence.id === device.id && { railSink: railSink(climb.progress) }),
    ...(device.assemblyAge !== undefined && { assemblyAge: device.assemblyAge }),
    ...(device.logTarget && { aim: logAim(view, p, art, device.logTarget, false, device.hpRatio) }),
  });
}

function workMaterial(type: DeviceTypeId): 'wood' | 'metal' {
  return type === 'log' || type === 'fence' || type === 'spikes' ? 'wood' : 'metal';
}

function deviceDuringRepair(device: DeviceVisual): DeviceVisual {
  const work = device.repair;
  if (!work || device.repairPreview || calmMotion()) return device;
  if (workDone(work.age, false)) {
    const t = smoothstep(WORK_CONTACT, .59, work.age);
    const from = work.from / DEVICES[device.type].maxHp;
    return { ...device, hpRatio: from + (device.hpRatio - from) * t };
  }
  return { ...device, hpRatio: work.from / DEVICES[device.type].maxHp, state: work.wasBroken ? 'broken' : device.state };
}

function drawDevice(ctx: CanvasRenderingContext2D, view: View, frame: WorldFrame, device: DeviceVisual, p: { x: number; y: number }, logLayer?: LogLayer): void {
  const z = view.zoom;
  const work = device.repair;
  const previous = work ? work.from / DEVICES[device.type].maxHp : device.hpRatio;
  const state = devicePose(device);
  const art = deviceArt(device.type, device.facing, state, view.rot);
  const removing = frame.dismantleTarget === device.id;

  if ((device.highlight || device.repairPreview) && logLayer !== 'near') {
    diamond(ctx, view, device.x, device.y, 0.02);
    ctx.save();
    ctx.fillStyle = device.repairPreview ? 'rgba(164, 198, 177, 0.24)' : removing ? 'rgba(226,80,59,0.45)' : 'rgba(242,165,49,0.3)';
    ctx.fill();
    ctx.strokeStyle = device.repairPreview ? '#c8dfca' : removing ? '#ff937d' : '#f2a531';
    ctx.lineWidth = 2;
    if (device.repairPreview) ctx.setLineDash([5 * z, 4 * z]);
    ctx.stroke();
    ctx.restore();
  }

  const baseY = p.y - (device.placementLift ?? 0) * z;
  if (device.repairPreview) {
    ctx.save();
    ctx.globalAlpha *= 0.78;
  }
  const drawn = drawDevicePose(ctx, p.x, baseY, view, p, frame, device, art, logLayer);
  if (device.repairPreview) ctx.restore();
  if (logLayer === 'far') return;
  if (!drawn) placeholder(ctx, p.x, baseY, 34 * z, 34 * z, state === 'broken' ? '#4a3a2a' : '#b98a3a', device.type);
  if (drawn && frame.night && device.type === 'floodlight' && device.state === 'active') {
    // The fixture's own glow disappears behind foreground scenery with its painted bulb.
    const wear = frame.defenseMotion?.at(device.id);
    const bulb = floodlightEmitter(device.facing, view.rot, device.hpRatio, frame.time - (wear?.hitAt ?? -Infinity), wear?.strikes);
    const power = floodlightOutput(device.activeAge ?? 0).intensity * (1 - .92 * sunlight(frame.sunriseAge));
    const x = p.x + bulb.dx * z, y = baseY - bulb.lift * z;
    litMist(ctx, p.x, baseY, z, power, frame.time);
    if (!calmMotion() && z > .8) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(view.rot ? -z : z, z);
      lightDust(ctx, frame.time, power, 0, view.rot ? bulb.dx : -bulb.dx, 49, bulb.lift, device.id, 'lamp');
      ctx.restore();
    }
    drawLampHalo(ctx, x, y, 35 * z, .65 * power);
    drawLanternMoths(ctx, x, y, .83 * z, calmMotion() ? 0 : frame.time + device.id, undefined,
      power * smoothstep(.18, 1.2, device.activeAge ?? 0));
  }

  const bounds = deviceBounds(art);
  if (device.assemblyAge !== undefined && !calmMotion()) {
    const age = device.assemblyAge;
    const joint = deviceJoint(device.type, device.facing, view.rot);
    drawWorkChips(ctx, p.x + joint.x * z, p.y + joint.y * z, z, age - BUILD_SEAT + WORK_CONTACT, workMaterial(device.type), device.id);
    const dust = sprite('fx_dust');
    const t = (age - BUILD_CONTACT) / .45;
    if (dust && t > 0 && t < 1) {
      ctx.save();
      ctx.globalAlpha *= .52 * Math.sin(Math.PI * Math.sqrt(t));
      const w = z * (26 + 56 * t);
      ctx.drawImage(dust.img, p.x - .5 * w, p.y - .43 * w, w, .46 * w);
      ctx.restore();
    }
  }
  if (work && !calmMotion()) {
    const joint = deviceJoint(device.type, device.facing, view.rot);
    drawWorkChips(ctx, p.x + joint.x * z, p.y + joint.y * z, z, work.age, workMaterial(device.type), device.id + 19);
  }
  // Nothing is fired or mended from a yard that is only watched: neither wear bars nor readiness pips on its picture.
  if (watched(frame)) return;
  if (work || (device.type !== 'fence' && device.hpRatio < 0.999 && state !== 'broken')) {
    const barW = 28 * z;
    const barX = p.x - barW / 2;
    const barY = p.y + (bounds.bottom + 3) * z;
    meter(ctx, barX, barY, barW, 3 * z, device.hpRatio, work ? '#9fcf5a' : '#d98f3a');
    if (work) showRepairGain(ctx, barX, barY, barW, 3 * z, previous, device.hpRatio, work.age, calmMotion());
  }

  if (!frame.night) {
    if (removing) {
      const y = p.y + (bounds.top + bounds.bottom) * z / 2;
      ctx.fillStyle = '#221611';
      ctx.beginPath();
      ctx.arc(p.x, y, 9, 0, Math.PI * 2);
      ctx.fill();
      cross(ctx, p.x, y, 4.5);
      return;
    }
    // Never smaller than it reads at: the tag keeps its size when the view is pulled back.
    if (device.silent && state !== 'broken') asleep(ctx, p.x, p.y + (bounds.top - 8) * z, Math.max(1, z), frame.time + device.id);
    return;
  }
  const mode = DEVICES[device.type].mode;
  if (mode === 'passive') return;
  const top = p.y + bounds.top * z;
  const pipY = top - PIP_LIFT * z;

  if (device.state === 'active') {
    // The solid centre covers the instant of release; the outer arc runs down while deployed.
    const left = Math.max(0, 1 - (device.activeAge ?? 0) / DEVICES[device.type].activeSeconds);
    ctx.beginPath(); ctx.arc(p.x, pipY, PIP_CORE_RADIUS * z, 0, Math.PI * 2);
    ctx.fillStyle = '#e5f5cd'; ctx.fill();
    ctx.beginPath(); ctx.arc(p.x, pipY, 5.5 * z, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left);
    ctx.strokeStyle = '#cde8b8'; ctx.lineWidth = 1.4 * z; ctx.stroke();
  }
  if (mode === 'auto') {
    // Automatic traps look after themselves: a small cool-coloured dot, never a key.
    if (device.state === 'broken') cross(ctx, p.x, pipY, 4 * z);
    else if (device.state !== 'active') {
      ctx.fillStyle = device.state === 'armed' ? 'rgba(150,220,235,0.9)' : 'rgba(90,100,104,0.9)';
      ctx.beginPath();
      ctx.arc(p.x, pipY, PIP_CORE_RADIUS * z, 0, Math.PI * 2);
      ctx.fill();
      if (device.state === 'rearming') {
        ctx.strokeStyle = '#cfd6d0';
        ctx.lineWidth = 1.6 * z;
        ctx.beginPath();
        ctx.arc(p.x, pipY, 5 * z, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (device.rearm ?? 0));
        ctx.stroke();
      }
    }
    return;
  }

  // Readiness: a pip above every manual trap — amber ready, grey ring filling while re-arming, red cross broken.
  if (device.state === 'armed') {
    const pulse = calmMotion() ? 1 : 0.75 + 0.25 * Math.sin(frame.time * 6 + device.id);
    ctx.fillStyle = `rgba(255,190,60,${pulse})`;
    ctx.beginPath();
    ctx.arc(p.x, pipY, 5 * z, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,20,0,0.9)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  } else if (device.state === 'rearming') {
    ctx.strokeStyle = 'rgba(15,15,15,0.8)';
    ctx.lineWidth = 4 * z;
    ctx.beginPath();
    ctx.arc(p.x, pipY, 5.5 * z, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#cfd6d0';
    ctx.lineWidth = 2.5 * z;
    ctx.beginPath();
    ctx.arc(p.x, pipY, 5.5 * z, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (device.rearm ?? 0));
    ctx.stroke();
  } else if (device.state === 'broken') {
    cross(ctx, p.x, pipY, 5 * z);
  }

  if (device.label && device.state !== 'broken') {
    const grow = device.cue ? TRAP_KEY.cueScale : 1;
    const w = TRAP_KEY.size * z * grow;
    const lx = p.x + TRAP_KEY.x * z;
    const ly = pipY - TRAP_KEY.lift * z * grow;
    ctx.fillStyle = device.cue ? '#ffd23c' : device.state === 'armed' ? '#f2a531' : '#3a3a3a';
    ctx.strokeStyle = '#0c0a08';
    ctx.lineWidth = (device.cue ? 1.8 : 1.2) * z;
    ctx.beginPath();
    ctx.roundRect(lx - w / 2, ly - w / 2, w, w, 3 * z);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = device.state === 'armed' ? '#1a1206' : '#b9b9b9';
    ctx.font = `700 ${13 * z * grow}px ${HUD_FACE}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(device.label, lx, ly + 1);
    ctx.textBaseline = 'alphabetic';
  }
}

/** "Slept through the night": a small dark tag with two z's drifting up, over a trap nobody walked into. */
function asleep(ctx: CanvasRenderingContext2D, x: number, y: number, z: number, time: number): void {
  const w = 22 * z;
  const h = 13 * z;
  ctx.fillStyle = 'rgba(12, 9, 6, 0.82)';
  ctx.strokeStyle = 'rgba(255, 194, 74, 0.75)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffc24a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const bob = Math.sin(time * 1.6) * 0.8 * z;
  ctx.font = `italic 700 ${9 * z}px ${HUD_FACE}`;
  ctx.fillText('z', x - 4 * z, y + 1.5 * z + bob);
  ctx.font = `italic 700 ${11 * z}px ${HUD_FACE}`;
  ctx.fillText('z', x + 3.5 * z, y - 0.5 * z - bob);
  ctx.textBaseline = 'alphabetic';
}

function cross(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.strokeStyle = '#e0432e';
  ctx.lineWidth = r * 0.5;
  ctx.beginPath();
  ctx.moveTo(x - r, y - r);
  ctx.lineTo(x + r, y + r);
  ctx.moveTo(x + r, y - r);
  ctx.lineTo(x - r, y + r);
  ctx.stroke();
}

export function drawParticle(ctx: CanvasRenderingContext2D, view: View, particle: Particle, light = 0): void {
  if (particle.kind === 'burst') {
    drawTrapGrit(ctx, view, particle, calmMotion());
    return;
  }
  const z = view.zoom;
  const t = particle.age / particle.life;
  const p = project(view, particle.x, particle.y);
  if (particle.kind === 'text') {
    ctx.globalAlpha = 1 - t * t;
    ctx.font = `700 ${15 * z}px ${HUD_FACE}`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(12,8,4,0.9)';
    ctx.fillStyle = particle.color ?? '#ffe9b0';
    const y = p.y - (34 + t * 26) * z;
    ctx.strokeText(particle.text ?? '', p.x, y);
    ctx.fillText(particle.text ?? '', p.x, y);
    ctx.globalAlpha = 1;
    return;
  }
  // Dust leaves the point of contact and hugs the ground.
  const force = particle.radius ?? 1;
  const rotation = view.rot === 0 ? 1 : -1;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(rotation * z, z);
  const dust = sprite('fx_dust');
  if (dust) {
    if (light > .05) ctx.globalCompositeOperation = 'screen';
    for (const side of [-1, 1]) {
      const width = force * (10 + t * 21);
      const height = width * (side < 0 ? 0.33 : 0.44);
      const spread = side * force * (3 + 13 * Math.sin(t * Math.PI / 2));
      ctx.globalAlpha = Math.min(1, t * 14) * (1 - t) ** 1.6 * (.62 + .32 * light);
      ctx.drawImage(dust.img, spread - width / 2, -height - 3 * t, width, height);
    }
  }
  ctx.restore();
}

export function drawBarrierFootprint(ctx: CanvasRenderingContext2D, view: View, { x, y }: Cell, facing: Facing): void {
  const z = view.zoom;
  ctx.save();
  diamond(ctx, view, x, y, 0.05);
  ctx.fillStyle = 'rgba(25, 20, 12, 0.42)';
  ctx.fill();
  ctx.strokeStyle = '#ffcf75';
  ctx.lineWidth = 1.8 * z;
  ctx.stroke();
  ctx.clip();
  ctx.strokeStyle = 'rgba(255, 194, 89, 0.75)';
  ctx.lineWidth = 3 * z;
  for (const stripe of [0.15, 0.39, 0.63, 0.87]) {
    const from = facing === 1 ? project(view, x, y + stripe - 0.22) : project(view, x + stripe - 0.22, y);
    const to = facing === 1 ? project(view, x + 1, y + stripe + 0.22) : project(view, x + stripe + 0.22, y + 1);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawTopOverlays(ctx: CanvasRenderingContext2D, view: View, frame: WorldFrame): void {
  // Keep the gaps legible over a roof or a tree without fading that scenery.
  if (frame.fenceGaps?.length) {
    ctx.save();
    const r = Math.max(4, view.zoom * 5);
    for (const cell of frame.fenceGaps) {
      const p = project(view, cell.x + .5, cell.y + .5);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 1.85, 0, 2 * Math.PI);
      ctx.fillStyle = '#221611';
      ctx.fill();
      cross(ctx, p.x, p.y, r);
    }
    ctx.restore();
  }
  if (!frame.focusSector) return;
  // The lot is split along the grid diagonals, which are the screen's horizontal and vertical
  // through the house: each camera owns one screen quadrant. Shade the rest, softly.
  const pc = project(view, HOUSE_CENTER.x, HOUSE_CENTER.y);
  const axis: Record<SectorId, Cell> = { portail: { x: 0, y: 1 }, grange: { x: 1, y: 0 }, arriere: { x: 0, y: -1 }, verger: { x: -1, y: 0 } };
  const toward = project(view, HOUSE_CENTER.x + axis[frame.focusSector].x, HOUSE_CENTER.y + axis[frame.focusSector].y);
  const sx = Math.sign(toward.x - pc.x) || 1;
  const sy = Math.sign(toward.y - pc.y) || 1;
  const feather = 110 * view.zoom;
  const shadeAlpha = 0.22;

  const horizontal = ctx.createLinearGradient(pc.x, 0, pc.x - sx * feather, 0);
  horizontal.addColorStop(0, 'rgba(4,8,12,0)');
  horizontal.addColorStop(1, `rgba(4,8,12,${shadeAlpha})`);
  ctx.fillStyle = horizontal;
  if (sx > 0) ctx.fillRect(view.x, view.y, Math.max(0, pc.x - view.x), view.h);
  else ctx.fillRect(pc.x, view.y, Math.max(0, view.x + view.w - pc.x), view.h);

  const vertical = ctx.createLinearGradient(0, pc.y, 0, pc.y - sy * feather);
  vertical.addColorStop(0, 'rgba(4,8,12,0)');
  vertical.addColorStop(1, `rgba(4,8,12,${shadeAlpha})`);
  ctx.fillStyle = vertical;
  if (sy > 0) ctx.fillRect(view.x, view.y, view.w, Math.max(0, pc.y - view.y));
  else ctx.fillRect(view.x, pc.y, view.w, Math.max(0, view.y + view.h - pc.y));
}

// ───────────────────────────── Picking ─────────────────────────────

let poseSample: CanvasRenderingContext2D | null | undefined;

/** An operating mechanism can move outside its source painting. Sample only the pointer pixel. */
function movingPixel(device: DeviceVisual, view: View, p: { x: number; y: number }, art: DefenseArt, dx: number, dy: number, frame: DeviceFrame, logLayer?: LogLayer): boolean {
  if (poseSample === undefined) {
    const surface = document.createElement('canvas');
    surface.width = surface.height = 1;
    poseSample = surface.getContext('2d', { willReadFrequently: true });
  }
  if (!poseSample) return false;
  poseSample.clearRect(0, 0, 1, 1);
  drawDevicePose(poseSample, .5 - dx * view.zoom, .5 - dy * view.zoom, view, p, frame, device, art, logLayer);
  return poseSample.getImageData(0, 0, 1, 1).data[3]! > 64;
}

/** Whether a trap has just been laid and is still coming down onto its tile. */
const beingLaid = (device: DeviceVisual): boolean =>
  device.assemblyAge !== undefined && device.assemblyAge < BUILD_SEAT + BUILD_BOUNCE && !calmMotion();

/** Where a point beside a trap at rest falls on its painting, 0 to 1 across and down, leaning as its wear makes it lean. */
function onDeviceArt(device: DeviceVisual, art: DefenseArt, image: Sprite, dx: number, dy: number): { u: number; v: number } {
  let localX = art.flip ? -dx : dx, localY = dy;
  if (device.hpRatio > 0 && device.hpRatio < .76) {
    const side = art.rear ? -1 : 1;
    const lean = device.type === 'fence' ? timberLean(device.hpRatio, side) : deviceLean(device.hpRatio, side, Infinity, 0);
    localY /= lean.scale;
    localX -= lean.shear * localY;
  }
  const [a, b, , d, e, f] = defensePaintMatrix(art, image.w / image.h);
  const x = (localX - e) / a;
  return { u: x / 200, v: (localY - f - b * x) / (200 * d) };
}

function devicePixel(device: DeviceVisual, view: View, p: { x: number; y: number }, art: DefenseArt, dx: number, dy: number, frame: DeviceFrame, logLayer?: LogLayer): boolean {
  const image = sprite(art.key);
  if (!image) return logLayer !== 'far' && dx * dx + (dy + 17) ** 2 <= 17 ** 2;
  const wear = frame.defenseMotion?.at(device.id);
  const reacting = wear && !calmMotion() && (frame.time - wear.hitAt < .36 || frame.time - wear.brokeAt < .7
    || (device.type === 'fence' && Math.abs(wear.pullX) + Math.abs(wear.pullY) > .001));
  if (device.state === 'active' || device.state === 'rearming' || reacting || beingLaid(device)) {
    // Allow one painting around the rig and the path to an aimed log's victim.
    const reach = art.h * Math.max(1, image.w / image.h) + 8;
    const target = device.logTarget ? project(view, device.logTarget.x, device.logTarget.y) : p;
    const tx = (target.x - p.x) / view.zoom, ty = (target.y - p.y) / view.zoom;
    if (dx < Math.min(0, tx) - reach || dx > Math.max(0, tx) + reach ||
        dy < Math.min(0, ty) - reach || dy > Math.max(0, ty) + reach) return false;
    return movingPixel(device, view, p, art, dx, dy, frame, logLayer);
  }
  const { u, v } = onDeviceArt(device, art, image, dx, dy);
  if (!logLayer) return paintedPixel(image, u, v);
  if (u < 0 || v < 0 || u >= 1 || v >= 1) return false;
  const source = stillLogLayer(art, image, image.img, logLayer);
  // Keep single-pixel ropes on the correct side of the crossing.
  return !!source && paintedPixel(image, u, v, source, image.w);
}

function frontDevicePaint(view: View, devices: readonly DeviceVisual[], sx: number, sy: number, nightControls: boolean, frame: DeviceFrame = { time: 0 }) {
  let best: DeviceVisual | null = null;
  let bestDepth = -Infinity;
  for (const placed of devices) {
    const device = deviceDuringRepair(placed);
    const art = deviceArt(device.type, device.facing, devicePose(device), view.rot);
    const centre = depthOf(view.rot, device.x + 0.5, device.y + 0.5);
    const splitLog = device.type === 'log' && device.state !== 'broken';
    let depth = device.cutaway ? Infinity : splitLog ? logLayerDepth(centre, art, 'near') : centre + 0.3;
    if (depth < bestDepth) continue;
    const p = project(view, device.x + 0.5, device.y + 0.5);
    const dx = (sx - p.x) / view.zoom, dy = (sy - p.y) / view.zoom;
    let control = false;
    const mode = DEVICES[device.type].mode;
    if (nightControls && mode !== 'passive') {
      const pipY = deviceBounds(art).top - PIP_LIFT;
      const grow = device.cue ? TRAP_KEY.cueScale : 1;
      const half = TRAP_KEY.size * grow / 2;
      const pipRadius = mode === 'manual' ? 7 : device.state === 'armed' || device.state === 'idle' ? PIP_CORE_RADIUS : 6;
      control = Math.hypot(dx, dy - pipY) <= pipRadius || (!!device.label && device.state !== 'broken'
        && Math.abs(dx - TRAP_KEY.x) <= half && Math.abs(dy - (pipY - TRAP_KEY.lift * grow)) <= half);
    }
    const paintY = dy + (device.placementLift ?? 0);
    if (!control && !devicePixel(device, view, p, art, dx, paintY, frame, splitLog ? 'near' : undefined)) {
      if (!splitLog) continue;
      depth = device.cutaway ? Infinity : logLayerDepth(centre, art, 'far');
      if (depth < bestDepth || !devicePixel(device, view, p, art, dx, paintY, frame, 'far')) continue;
    }
    bestDepth = depth;
    best = device;
  }
  return best && { device: best, depth: bestDepth };
}

/**
 * The nearest trap with this point in a gap of its frame, between its posts. Where its paint should be and is not, it has
 * just moved away; and one still coming down is not there yet.
 */
function deviceAround(view: View, devices: readonly DeviceVisual[], sx: number, sy: number) {
  let best: DeviceVisual | null = null;
  let bestDepth = -Infinity;
  for (const placed of devices) {
    const device = deviceDuringRepair(placed);
    const depth = device.cutaway ? Infinity : depthOf(view.rot, device.x + 0.5, device.y + 0.5) + 0.3;
    if (depth < bestDepth || beingLaid(device)) continue;
    const art = deviceArt(device.type, device.facing, devicePose(device), view.rot), image = sprite(art.key);
    if (!image) continue;
    const p = project(view, device.x + 0.5, device.y + 0.5);
    const { u, v } = onDeviceArt(device, art, image, (sx - p.x) / view.zoom, (sy - p.y) / view.zoom + (device.placementLift ?? 0));
    if (!foliageAt(image.img, u, v, image.w / image.h) || paintedPixel(image, u, v)) continue;
    bestDepth = depth;
    best = device;
  }
  return best && { device: best, depth: bestDepth };
}

/**
 * Visible paint and controls receive the pointer in painter's order, then the occupied ground tile, then the gaps in a
 * trap's frame. There, whatever else answers a click and is seen through it goes first: `seenThrough` tells the yard's.
 */
export function pickDevice(view: View, devices: readonly DeviceVisual[], sx: number, sy: number, nightControls = false, houseHpRatio = 1, frame?: DeviceFrame, seenThrough?: () => boolean): DeviceVisual | null {
  if (!inView(view, sx, sy)) return null;
  const front = frontDevicePaint(view, devices, sx, sy, nightControls, frame);
  const time = frame?.time ?? 0;
  const revealed = (d: DeviceVisual) => {
    if (!frame?.repairs || (d.hpRatio >= 1 && d.state !== 'broken')) return frame?.revealedProps;
    return frame.revealedProps?.size ? new Set([...leafyProps, ...frame.revealedProps]) : leafyProps;
  };
  if (front && !behindScenery(view, sx, sy, front.depth, houseHpRatio, time, revealed(front.device))) return front.device;
  const g = unproject(view, sx, sy);
  const tile = devices.find(d => d.x === Math.floor(g.gx) && d.y === Math.floor(g.gy));
  if (tile && (tile.cutaway || !behindScenery(view, sx, sy, depthOf(view.rot, g.gx, g.gy), houseHpRatio, time, revealed(tile)))) return tile;
  const around = deviceAround(view, devices, sx, sy);
  return around && !behindScenery(view, sx, sy, around.depth, houseHpRatio, time, revealed(around.device)) && !seenThrough?.() ? around.device : null;
}

function propPaintedAt(view: View, prop: Prop, sx: number, sy: number, lean = 0): boolean {
  const art = sprite(propSpriteKey(prop.kind, view.rot));
  if (!art) return false;
  const mount = propMount(prop.kind, view.rot, PROP_ART[prop.kind].h);
  const root = propRoot(view, prop);
  const h = mount.h * view.zoom, w = h * art.w / art.h;
  const dx = sx - root.x, dy = sy - root.y;
  const u = mount.foot[0] + (dx + lean * dy) / w;
  const v = mount.foot[1] + (dy - dx * (mount.fit?.shearY ?? 0)) / ((mount.fit?.scaleY ?? 1) * h);
  // Preserve narrow branches and the wagon roofline where a single click can spend repair stock.
  return paintedPixel(art, u, v, art.img, art.w);
}

/** Whether the painting of the house, as its health shows it, has paint at this point of the screen. */
function housePaintedAt(view: View, sx: number, sy: number, houseHpRatio: number): boolean {
  const key = HOUSE_ART[view.rot].key;
  const art = sprite(key);
  if (!art) return false;
  const root = project(view, HOUSE_CENTER.x, HOUSE_CENTER.y);
  const origin = houseOffset(view.rot, 0, 0);
  const u = ((sx - root.x) / view.zoom - origin.dx) / (art.w * HOUSE_PAINT_SCALE);
  const v = ((sy - root.y) / view.zoom + origin.lift) / (art.h * HOUSE_PAINT_SCALE);
  if (u < 0 || u >= 1 || v < 0 || v >= 1) return false;
  const stage = houseDamageStage(houseHpRatio);
  const image = facadeForStage(view.rot, key, art, stage);
  return paintedPixel(art, u, v, image);
}

/**
 * Whether the pointer is on the house itself: on its painting, with no tree or device standing in front of it.
 * `visible` is the yard's own test for what a depth lets through (`yardItemVisible`).
 */
export function hitsHouse(view: View, sx: number, sy: number, houseHpRatio: number, visible: (depth: number) => boolean): boolean {
  return inView(view, sx, sy) && housePaintedAt(view, sx, sy, houseHpRatio) && visible(houseDepth(view.rot));
}

/** Solid scenery covers devices behind it. Swaying canopies fade to reveal yard targets. */
function behindScenery(view: View, sx: number, sy: number, depth: number, houseHpRatio: number, daylightTime?: number, revealedProps?: ReadonlySet<Prop>): boolean {
  if (depth < houseDepth(view.rot) && housePaintedAt(view, sx, sy, houseHpRatio)) return true;
  return PROPS.some(prop => (daylightTime !== undefined || !SWAYS.has(prop.kind))
    && !revealedProps?.has(prop)
    && depth < propDepth(view.rot, prop.x + prop.w / 2, prop.y + prop.h / 2)
    && propPaintedAt(view, prop, sx, sy, daylightTime === undefined ? 0 : propLean(prop, daylightTime, view.rot)));
}

/** Fighting figures reveal thinning foliage, but a solid house or prop still hides a figure on the feed. */
export function cameraFigureVisible(view: View, enemy: Pick<Enemy, 'x' | 'y'> & { threshold?: SectorId },
  x: number, y: number, houseHealth: number): boolean {
  const ground = depthOf(view.rot, enemy.x, enemy.y);
  const depth = enemy.threshold && VISIBLE_DOORS[view.rot].includes(enemy.threshold) ? outsideSillDepth(view.rot, ground) : ground;
  return !behindScenery(view, x, y, depth, houseHealth);
}

/** The fixed close-up can be inside an orchard tree. Test the selected
 * mechanism above its foot too, as the centre may be in a gap between leaves. */
export function inspectionForeground(view: View, focus: Cell): ReadonlySet<Prop> {
  const p = project(view, focus.x, focus.y);
  const depth = depthOf(view.rot, focus.x, focus.y) + .3;
  const foreground = new Set<Prop>();
  for (const prop of leafyProps) {
    if (propDepth(view.rot, prop.x + prop.w / 2, prop.y + prop.h / 2) <= depth) continue;
    if ([0, 14, 28].some(h => propPaintedAt(view, prop, p.x, p.y - h * view.zoom, propLean(prop, 0, view.rot)))) foreground.add(prop);
  }
  return foreground;
}

/** A keepsake can be seen through a gap in a raised trap or tree, or from its other side. */
export function yardItemVisible(view: View, sx: number, sy: number, depth: number, houseHpRatio: number, time: number, devices: readonly DeviceVisual[]): boolean {
  if (behindScenery(view, sx, sy, depth, houseHpRatio, time)) return false;
  const front = frontDevicePaint(view, devices, sx, sy, false);
  return !front || front.depth <= depth;
}

/** The painted silhouettes receive clicks as well as their original ground footprints, left out when only the `painted` counts. */
export function pickProp(view: View, kinds: readonly PropKind[], sx: number, sy: number, houseHpRatio = 1, painted = false): PropKind | null {
  if (!inView(view, sx, sy)) return null;
  let picked: PropKind | null = null, front = -Infinity;
  for (const prop of PROPS) {
    if (!kinds.includes(prop.kind)) continue;
    const depth = propDepth(view.rot, prop.x + prop.w / 2, prop.y + prop.h / 2);
    if (depth > front && propPaintedAt(view, prop, sx, sy)) { picked = prop.kind; front = depth; }
  }
  if (picked && !behindScenery(view, sx, sy, front, houseHpRatio)) return picked;
  if (painted) return null;
  const g = unproject(view, sx, sy);
  const tile = propAt(g.gx, g.gy, kinds);
  return tile && !behindScenery(view, sx, sy, depthOf(view.rot, g.gx, g.gy), houseHpRatio) ? tile : null;
}

/** Which door, if any, is under the pointer (for daytime repairs): its boards, or the ground before it unless only the `painted` counts. */
export function pickDoor(view: View, sx: number, sy: number, houseHpRatio = 1, time = 0, repair?: (sector: SectorId) => boolean, painted = false): SectorId | null {
  if (!inView(view, sx, sy)) return null;
  const g = unproject(view, sx, sy);
  for (const sector of VISIBLE_DOORS[view.rot]) {
    const p = doorSill(view, sector);
    const door = DOOR_OPENINGS[sector], scale = HOUSE_PAINT_SCALE * view.zoom;
    const dx = sx - p.x, localY = sy - p.y - dx * door.rise / door.w;
    const jamb = Math.abs(dx) < (door.w / 2 + 6) * scale && localY > -(door.h + 5) * scale && localY < 10 * scale;
    const entry = ENTRIES[sector];
    if (!jamb && (painted || Math.hypot(g.gx - (entry.x + 0.5), g.gy - (entry.y + 0.5)) >= 1.1)) continue;
    // The boards stand on the facade. The alternative repair target lies flat at the approach.
    const depth = jamb ? barricadeDepth(view.rot) : depthOf(view.rot, g.gx, g.gy);
    if (!behindScenery(view, sx, sy, depth, houseHpRatio, time, repair?.(sector) ? leafyProps : undefined)) return sector;
  }
  return null;
}

export { sectorOf };
