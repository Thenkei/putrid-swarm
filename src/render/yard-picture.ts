import { wagonCondition } from '../core/wagon-condition';
import { whistleInGrass } from '../core/chief-whistle';
import { HOUSE_MAX_HP } from '../core/data/devices';
import { DAY_HOURS } from '../core/data/locations';
import { epicFlag, MOON_NIGHT, packTrail, wreckSector } from '../core/epics';
import { pinnedInvoice } from '../core/mechanic-invoice';
import { wireForNight } from '../core/rattle';
import { refugeWear } from '../core/refuge';
import { shedVisit } from '../core/shed';
import { stoveOnPorch } from '../core/stove';
import { SECTOR_IDS, type GameState, type SectorId } from '../core/types';
import { charges, watchFor } from '../core/watch';
import { applyDaylight, dayDeviceVisual, drawWorld, houseLights, type View, type WorldFrame } from './world';

/** What is standing in the yard, shared by live play, the desk monitor and earlier saves. */
export function yardSetting(state: GameState, previous?: SectorId, aimAge = Infinity) {
  const rig = watchFor(state, state.day);
  return {
    night: false,
    rig: rig && { ...rig, left: charges },
    laundrySheet: state.day === MOON_NIGHT,
    mopedWreck: wreckSector(state),
    porchStove: stoveOnPorch(state),
    fallenWhistle: whistleInGrass(state),
    packTrail: packTrail(state),
    carPresent: true,
    wagon: wagonCondition(state),
    ...(epicFlag(state, 'moped') && !epicFlag(state, 'spent') && { parkedMoped: {
      sector: SECTOR_IDS[epicFlag(state, 'lane') % SECTOR_IDS.length]!, previous, aimAge,
    } }),
    barricades: state.yard.barricades,
    wear: refugeWear(state),
    decals: state.yard.decals,
    enemies: [],
  } satisfies Partial<WorldFrame>;
}

export function yardStill(state: GameState) {
  return {
    ...yardSetting(state), time: 0, daylightProgress: 1 - state.hoursLeft / DAY_HOURS,
    houseHpRatio: state.yard.houseHp / HOUSE_MAX_HP,
    bakerKindling: shedVisit(state) === 'bundle', pinnedInvoice: pinnedInvoice(state)?.sector,
  };
}

/** A save has no live clock, construction ghost or repair in progress. */
export function drawYardPicture(ctx: CanvasRenderingContext2D, view: View, state: GameState,
  scene: Omit<WorldFrame, 'devices' | 'particles'> = yardStill(state),
  action?: Pick<WorldFrame, 'devices' | 'particles'>) {
  const wire = wireForNight(state);
  const frame: WorldFrame = {
    ...scene, houseGlow: 0, thingGlow: {},
    ...(wire ? { rattle: { sector: wire.sector, struckAt: null, height: wire.height } } : { tinStake: { struckAt: null } }),
    devices: action?.devices ?? state.yard.devices.map(d => dayDeviceVisual(d)),
    particles: action?.particles ?? [],
  };
  drawWorld(ctx, view, frame);
  applyDaylight(ctx, view, frame.daylightProgress ?? 0, houseLights(view.rot, frame.barricades, frame.houseHpRatio), frame.time);
}
