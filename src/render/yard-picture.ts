import { wagonCondition } from '../core/wagon-condition';
import type { DepartureRoute } from '../core/car-path';
import { whistleInGrass } from '../core/chief-whistle';
import { HOUSE_MAX_HP } from '../core/data/devices';
import { DAY_HOURS } from '../core/data/locations';
import { callerAtGate, pendingIncident } from '../core/day-rhythm';
import { signInYard } from '../core/day-signs';
import { epicFlag, MOON_NIGHT, packTrail, wreckSector } from '../core/epics';
import type { Approach } from '../core/journey';
import { mailboxPapers } from '../core/mailbox';
import { pinnedInvoice } from '../core/mechanic-invoice';
import { wireForNight } from '../core/rattle';
import { refugeWear } from '../core/refuge';
import { shedVisit } from '../core/shed';
import { stoveOnPorch } from '../core/stove';
import { SECTOR_IDS, type GameState, type SectorId } from '../core/types';
import { charges, watchFor } from '../core/watch';
import { AT_GATE, clearOfWagon, waitingAt } from './gate-visitor';
import { applyDaylight, dayDeviceVisual, drawWorld, houseLights, type View, type WorldFrame } from './world';
import { signSeen } from './yard-visits';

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

/** Strung across the hedge where they are to ring tonight, or on their stake by the wagon. */
function tins(state: GameState): Pick<WorldFrame, 'rattle' | 'tinStake'> {
  const wire = wireForNight(state);
  return wire ? { rattle: { sector: wire.sector, struckAt: null, height: wire.height } } : { tinStake: { struckAt: null } };
}

/**
 * The yard as Hugo drives out of it or back into it: all that stands there and whoever waits there, as on the yard's
 * own screen. `met` is who he comes upon along the road, and nobody is in two places on one morning.
 */
export function yardAround(state: GameState, met?: Approach, route?: DepartureRoute) {
  const incident = pendingIncident(state), caller = callerAtGate(state), sign = signSeen(null, signInYard(state), Infinity);
  const { tinStake, ...strung } = tins(state);
  return {
    ...yardStill(state), ...strung,
    // Pulling out nose first, the wagon goes over the place of the stake.
    ...(tinStake && route !== 'forward' && { tinStake }),
    homesteadLife: { day: state.day, hornAge: -1 },
    mailboxPapers: mailboxPapers(state),
    parcel: incident === 'parcel',
    ...(caller && caller !== met && { gateVisitor: waitingAt(caller, AT_GATE) }),
    ...(incident === 'tow' && { mechanic: waitingAt('mechanic', clearOfWagon(state.yard.devices)) }),
    ...(sign && { daySign: sign }),
  } satisfies Partial<WorldFrame>;
}

/** A save has no live clock, construction ghost or repair in progress. */
export function drawYardPicture(ctx: CanvasRenderingContext2D, view: View, state: GameState,
  scene: Omit<WorldFrame, 'devices' | 'particles'> = yardStill(state),
  action?: Pick<WorldFrame, 'devices' | 'particles'>) {
  const frame: WorldFrame = {
    ...scene, houseGlow: 0, thingGlow: {}, ...tins(state),
    devices: action?.devices ?? state.yard.devices.map(d => dayDeviceVisual(d)),
    particles: action?.particles ?? [],
  };
  drawWorld(ctx, view, frame);
  applyDaylight(ctx, view, frame.daylightProgress ?? 0, houseLights(view.rot, frame.barricades, frame.houseHpRatio), frame.time);
}
