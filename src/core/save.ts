// Save-game (de)serialisation. Parsing is defensive: a corrupt or foreign blob yields null,
// never a half-valid GameState.

import type { Acquaintance, Ambush, Cost, DeviceInstance, DeviceLoss, Dispute, EnemyTypeId, Encounter, ChapterFate, Fate, Fight, GameState, Intel, Inventory, LocationId, LocationProgress, NightHighlight, OrchardChapter, Outing, Phase, RivalId, SectorId, ShedChapter, Stance, Standing, TrapTally } from './types';
import { validCorridor, validPass, validTracks, type NightTrack } from './night-tracks';
import { validWatchReport } from './watch';
import { isMorningTape } from './cassette';
import { restoreJournal } from './journal';
import { readParkedView } from './journey';
import { restoreSearch } from './search-progress';
import { restoreOutbound } from './outbound';
import { chiefFall } from './chief-whistle';
import { chapterOfFate, chapterWaiting } from './chapters';
import { CALLERS, ENDINGS as RADIO_ENDINGS, QUIET_RADIO, optionOf, rollCall, type AnswerId, type Call, type CallerId, type Ending as RadioEnding, type RadioStage } from './radio';
import { createRng } from './rng';
import { facingsOf } from './data/devices';
import { ENCOUNTER } from './data/rivals';
import { FORMER_MOON_NIGHT, GARDEN_NIGHT, MOON_NIGHT } from './epics';
import { BOSS_NIGHT, DAY_HOURS, HARDWARE_SPRING_BIN, LOCATIONS } from './data/locations';
import { DEVICE_TYPE_IDS, ENEMY_TYPE_IDS, GROUP_IDS, INTEL_IDS, LOCATION_IDS, RESOURCE_IDS, RIVAL_IDS, SECTOR_IDS } from './types';
import { LAST_NIGHT } from './data/waves';
import { GRID_H, GRID_W } from './map';
import { canLeave, escapeGear, route } from './escape';

export const SAVE_VERSION = 1;
const PHASES: readonly Phase[] = ['day', 'night', 'morning', 'lost', 'held', 'escape'];
/** Saved when holding the seventh night still counted as winning: the same run, under its new name. */
const LEGACY_PHASES: Readonly<Record<string, Phase>> = { won: 'held' };
/** Awarded during that night's playable scene, settled with the rest of its report at dawn. */
const NIGHT_OUTCOMES: Readonly<Partial<Record<number, readonly string[]>>> = {
  // The dawn recording survives a restart. The callback exists only if the Cook gets home again.
  [GARDEN_NIGHT]: ['epic.garagePrint', 'epic.garagePrintHeld', 'epic.neighbor', 'epic.gardenWalk', 'epic.gardenNight', 'epic.gardenShut', 'epic.band.thanks', 'epic.band.flour'],
  [FORMER_MOON_NIGHT]: ['epic.cub', 'epic.packExit', 'epic.moonPact'],
};

export const serialize = (state: GameState): string => JSON.stringify(state);

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Devices saved before they could be turned have no facing. Palisades then followed their
 * neighbours (a run along y was drawn turned); everything else faced the default way.
 */
function withFacing(devices: readonly DeviceInstance[]): DeviceInstance[] {
  const fenceAt = (x: number, y: number): boolean => devices.some((d) => d.type === 'fence' && d.x === x && d.y === y);
  return devices.map((d) => {
    if (Number.isInteger(d.facing) && d.facing >= 0 && d.facing < facingsOf(d.type)) return d;
    const alongY = d.type === 'fence' && (fenceAt(d.x, d.y - 1) || fenceAt(d.x, d.y + 1)) && !(fenceAt(d.x - 1, d.y) || fenceAt(d.x + 1, d.y));
    return { ...d, facing: alongY ? 1 : 0 };
  });
}

function restoreDevices(devices: readonly DeviceInstance[]): DeviceInstance[] {
  return withFacing(devices).map((d) => {
    const { builtDay, ...rest } = d;
    const saved = isNumber(builtDay) && Number.isInteger(builtDay) && builtDay >= 1 ? d : rest;
    // Older dawns rounded a survivor's last fraction of HP to zero. Its working state survived the save.
    return saved.hp === 0 && saved.broken === false ? { ...saved, hp: 1 } : saved;
  });
}

const isCount = (v: unknown): v is number => isNumber(v) && Number.isInteger(v) && v >= 0;

function parseTrace(mark: unknown, tracks: readonly NightTrack[] | undefined, enemy?: EnemyTypeId) {
  if (!isRecord(mark) || !isCount(mark['index']) || !isCount(mark['step'])) return;
  const track = tracks?.[mark['index']];
  if (!track || (enemy && track.type !== enemy) || mark['step'] >= track.cells.length) return;
  return { index: mark['index'], step: mark['step'] };
}

/** Discard an ambiguous list as a whole. A missing track only costs the footprints. */
function parseLosses(value: unknown, count: number, tracks: readonly NightTrack[] | undefined) {
  if (!Array.isArray(value) || !count || value.length !== count) return;
  const losses: DeviceLoss[] = [];
  const ids = new Set<number>();
  for (const raw of value) {
    if (!isRecord(raw)) return;
    const id = raw['deviceId'], cause = raw['cause'], enemy = raw['enemy'] as EnemyTypeId;
    if (!isCount(id) || id === 0 || ids.has(id) || !ENEMY_TYPE_IDS.includes(enemy)) return;
    if (cause !== 'attack' && cause !== 'trample' && cause !== 'gnaw' && cause !== 'charge') return;
    ids.add(id);
    const trace = parseTrace(raw['trace'], tracks, enemy);
    losses.push({ deviceId: id, cause, enemy, ...(trace && { trace }) });
  }
  return losses;
}

/** Reports saved before traps were tallied have nothing per trap; a malformed entry is dropped. */
function parseTallies(v: unknown, tracks: readonly NightTrack[] | undefined): Record<number, TrapTally> {
  if (!isRecord(v)) return {};
  const tallies: Record<number, TrapTally> = {};
  for (const [id, raw] of Object.entries(v)) {
    if (Number.isInteger(Number(id)) && isRecord(raw) && isCount(raw['fired']) && isCount(raw['hits']) && isCount(raw['kills'])) {
      const base = { fired: raw['fired'], hits: raw['hits'], kills: raw['kills'],
        ...(raw['fired'] > 0 && isCount(raw['contacts']) && { contacts: raw['contacts'] }) };
      tallies[Number(id)] = base;
      const seen = raw['sighting'];
      if (!isRecord(seen) || !isCount(seen['targets']) || seen['targets'] < 1 || seen['targets'] > 512) continue;
      const reason = seen['reason'];
      if (base.fired && reason !== 'manual') continue;
      if (reason !== 'manual' && reason !== 'power' && reason !== 'away' && reason !== 'threshold' && reason !== 'signature') continue;
      const trace = parseTrace(seen['trace'], tracks);
      tallies[Number(id)] = { ...base, sighting: { targets: seen['targets'], reason, ...(trace && { trace }) } };
    }
  }
  return tallies;
}

// ───────────────────────────── Outings and encounters ─────────────────────────────
// Saved before encounters existed, a game has none of this: it is at the refuge or at a location
// with an empty boot. Anything present but malformed is dropped rather than half-trusted.

const STANDINGS: readonly Standing[] = ['grudge', 'stranger', 'owes'];
const STANCES: readonly Stance[] = ['guard', 'rush', 'falter'];

/** The night's account of the tins on their wire (core/rattle.ts), as a report keeps it. */
const isRattleNight = (v: unknown): boolean => isRecord(v) && SECTOR_IDS.includes(v['sector'] as SectorId) && (v['height'] === 'low' || v['height'] === 'knee')
  && isCount(v['rings']) && isCount(v['seen']) && (v['fate'] === 'held' || v['fate'] === 'torn' || v['fate'] === 'low');
const isLocation = (v: unknown): v is (typeof LOCATION_IDS)[number] => LOCATION_IDS.includes(v as (typeof LOCATION_IDS)[number]);
const isRival = (v: unknown): v is RivalId => RIVAL_IDS.includes(v as RivalId);
const isStock = (v: unknown): v is Inventory => isRecord(v) && RESOURCE_IDS.every((id) => isCount(v[id]));
const isCost = (v: unknown): v is Cost => isRecord(v) && Object.entries(v).every(([id, n]) => RESOURCE_IDS.includes(id as (typeof RESOURCE_IDS)[number]) && isCount(n));
const isFraction = (v: unknown): v is number => isNumber(v) && v >= 0 && v <= 1;

function parseLocations(v: unknown, day: number): GameState['locations'] | null {
  if (!isRecord(v)) return null;
  const locations = {} as Record<LocationId, LocationProgress>;
  for (const id of LOCATION_IDS) {
    const progress = v[id];
    if (!isRecord(progress) || !Array.isArray(progress['searched'])) return null;
    const searched = [...new Set(progress['searched'].filter((index) => isCount(index) && index < LOCATIONS[id].spots.length))];
    const rawLooted = progress['looted'];
    const looted = Array.isArray(rawLooted) ? searched.filter((index) => rawLooted.includes(index)) : [];
    const rawCovered = progress['covered'];
    const covers = Array.isArray(rawCovered)
      ? [...new Set(rawCovered.filter((index) => isCount(index) && index < LOCATIONS[id].spots.length))]
      : [];
    const unopenedCover = covers.find((index) => !searched.includes(index));
    const covered = covers.filter((index) => index === unopenedCover || looted.includes(index));
    const checked = progress['lootCheckedDay'];
    // Older saves know what was emptied, but not when. Start counting from the saved day.
    const lootCheckedDay = checked === undefined && searched.length > 0 ? day : isCount(checked) && checked >= 1 && checked <= day ? checked : null;
    locations[id] = { searched, looted, covered, lootCheckedDay, visits: isCount(progress['visits']) ? progress['visits'] : 0 };
  }
  return locations;
}

const isFight = (v: unknown): v is Fight =>
  isRecord(v) &&
  Array.isArray(v['stances']) &&
  v['stances'].length === ENCOUNTER.exchanges &&
  v['stances'].every((s) => STANCES.includes(s as Stance)) &&
  isCount(v['exchange']) &&
  v['exchange'] < ENCOUNTER.exchanges &&
  isCount(v['blows']) &&
  typeof v['staggered'] === 'boolean';

function parseDispute(v: Record<string, unknown>): Dispute | null {
  const game = v['game'];
  const valid =
    isRival(v['rival']) &&
    isLocation(v['location']) &&
    isCount(v['spot']) &&
    v['spot'] < LOCATIONS[v['location']].spots.length &&
    isCost(v['lot']) &&
    isCost(v['price']) &&
    typeof v['yields'] === 'boolean' &&
    typeof v['plays'] === 'boolean' &&
    (v['receiptAnswered'] === undefined || (v['receiptAnswered'] === true && v['rival'] === 'dealer')) &&
    ['open', 'refused', 'game', 'price', 'fight'].includes(v['stage'] as string) &&
    (v['stage'] !== 'price' || v['rival'] === 'dealer') &&
    isRecord(game) &&
    Array.isArray(game['theirs']) &&
    game['theirs'].length === ENCOUNTER.throws &&
    game['theirs'].every(isFraction) &&
    Array.isArray(game['yours']) &&
    game['yours'].length < ENCOUNTER.throws &&
    game['yours'].every(isFraction) &&
    isFight(v['fight']);
  return valid ? (v as unknown as Dispute) : null;
}

function parseAmbush(v: Record<string, unknown>): Ambush | null {
  const valid =
    GROUP_IDS.includes(v['group'] as (typeof GROUP_IDS)[number]) &&
    isCount(v['toll']) &&
    Array.isArray(v['accepts']) &&
    v['accepts'].every((id) => RESOURCE_IDS.includes(id as (typeof RESOURCE_IDS)[number])) &&
    isCost(v['need']) &&
    isNumber(v['detourHours']) &&
    v['detourHours'] >= 0 &&
    (v['member'] === null || isRival(v['member'])) &&
    STANDINGS.includes(v['memberStanding'] as Standing) &&
    (v['stage'] === 'open' || v['stage'] === 'fight') &&
    isFight(v['fight']);
  return valid ? (v as unknown as Ambush) : null;
}

function parseOuting(v: unknown, onRoad: boolean): Outing | null {
  if (!isRecord(v) || !isLocation(v['to']) || !isStock(v['trunk']) || !isStock(v['parted'])) return null;
  const marks = Array.isArray(v['marks']) ? v['marks'].filter((m) => isRecord(m) && typeof m['who'] === 'string' && typeof m['outcome'] === 'string') : [];
  const lootNotice = v['lootNotice'];
  const yardMinutes = v['yardMinutes'];
  const pending = v['shutter'];
  const shutter: Outing['shutter'] = !onRoad && v['to'] === 'garage' && isRecord(pending)
    && isCount(pending['visit']) && isCost(pending['gift']) ? {
      visit: pending['visit'], gift: pending['gift'],
      ...(pending['missesMoped'] === true && { missesMoped: true }),
      ...(pending['askedRound'] === true && { askedRound: true }),
    } : undefined;
  return {
    to: v['to'], trunk: v['trunk'], parted: v['parted'], major: v['major'] === true, marks: marks as Outing['marks'],
    ...(isCount(yardMinutes) && yardMinutes <= DAY_HOURS * 60 ? { yardMinutes } : {}),
    ...(shutter && { shutter }),
    ...(typeof v['quiet'] === 'boolean' ? { quiet: v['quiet'] } : {}),
    ...(!onRoad && isCount(lootNotice) && lootNotice > 0 ? { lootNotice } : {}),
    ...(isCount(v['shells']) && v['shells'] > 0 ? { shells: v['shells'] } : {}),
  };
}

function parsePeople(v: unknown): GameState['people'] {
  if (!isRecord(v)) return {};
  const people: Partial<Record<RivalId, Acquaintance>> = {};
  for (const id of RIVAL_IDS) {
    const who = v[id];
    if (isRecord(who) && STANDINGS.includes(who['standing'] as Standing) && isCount(who['met'])) {
      people[id] = { standing: who['standing'] as Standing, met: who['met'], fought: who['fought'] === true };
    }
  }
  return people;
}

/** The part of a save that describes the trip in progress, made consistent with where the player is. */
function parseTrip(data: Record<string, unknown>, where: GameState['where']): Pick<GameState, 'where' | 'outing' | 'encounter' | 'people'> {
  const people = parsePeople(data['people']);
  if (where === 'home') return { where, outing: null, encounter: null, people };

  const outing = parseOuting(data['outing'], where === 'road');
  // On the road with nothing to say what was loaded: the drive is over, nothing was lost.
  if (where === 'road' && !outing) return { where: 'home', outing: null, encounter: null, people };
  const trip: Outing = outing ?? { to: where as Outing['to'], trunk: { wood: 0, scrap: 0, springs: 0, wire: 0, battery: 0 }, parted: { wood: 0, scrap: 0, springs: 0, wire: 0, battery: 0 }, major: false, marks: [] };

  const raw = data['encounter'];
  let encounter: Encounter | null = null;
  if (isRecord(raw)) {
    // A dispute belongs to the place the player is at; a roadblock to the road.
    if (raw['kind'] === 'dispute' && where !== 'road') {
      const dispute = parseDispute(raw);
      encounter = dispute && dispute.location === where ? dispute : null;
    } else if (raw['kind'] === 'ambush' && where === 'road') {
      encounter = parseAmbush(raw);
    }
  }
  if (where !== 'road' || encounter || !isRecord(data['outing'])) return { where, outing: trip, encounter, people };
  const returnStop = readParkedView(data['outing']['returnStop']);
  const favor = data['outing']['returnFavor'];
  let returnFavor: Outing['returnFavor'];
  if (isRecord(favor)) {
    const { rival, before, after } = favor;
    if (isRival(rival) && people[rival]?.standing === after &&
      trip.marks.some(mark => mark.who === rival && mark.outcome === 'conceded') &&
      ((before === 'grudge' && after === 'stranger') || (before === 'stranger' && after === 'owes'))) {
      returnFavor = { rival, before, after };
    }
  }
  return { where, outing: { ...trip, ...(returnStop && { returnStop }), ...(returnFavor && { returnFavor }) }, encounter, people };
}

// ───────────────────────────── The orchard ─────────────────────────────
// Saved before the orchard existed, a game has no chapter and no fate: the orchard is quiet and the
// run, if it is over, was lost to the house.

const CHAPTERS: readonly OrchardChapter[] = ['quiet', 'cut', 'spared', 'maimed'];
const FATES: readonly ChapterFate[] = ['throat', 'turned', 'bled', 'bitten'];

function parseOrchard(data: Record<string, unknown>): Pick<GameState, 'orchard'> {
  return { orchard: CHAPTERS.includes(data['orchard'] as OrchardChapter) ? (data['orchard'] as OrchardChapter) : 'quiet' };
}

// ───────────────────────────── The shed ─────────────────────────────
// Saved before the shed existed, a game has nobody in it and nothing told.

const SHEDS: readonly ShedChapter[] = ['quiet', 'waiting', 'freed', 'finished', 'chained', 'emptied'];

function parseShed(data: Record<string, unknown>): Pick<GameState, 'shed' | 'intel'> {
  const shed = SHEDS.includes(data['shed'] as ShedChapter) ? (data['shed'] as ShedChapter) : 'quiet';
  const raw = Array.isArray(data['intel']) ? data['intel'] : [];
  // Nothing can have been told before the shed was played; what is unknown or repeated is dropped.
  const intel = shed === 'quiet' || shed === 'waiting' ? [] : INTEL_IDS.filter((id: Intel) => raw.includes(id));
  return { shed, intel };
}

// ───────────────────────────── The radio ─────────────────────────────
// Saved before the radio existed, a game has heard nothing on it. A call that is malformed while one is
// waiting is rolled again from the run's seed rather than lost; anything else malformed is dropped.

const RADIO_STAGES: readonly RadioStage[] = ['quiet', 'waiting', 'done'];
const isUnit = (v: unknown): v is number => isNumber(v) && v >= 0 && v <= 1;

function parseCall(v: unknown): Call | null {
  if (!isRecord(v)) return null;
  const valid =
    CALLERS.includes(v['caller'] as CallerId) &&
    typeof v['secret'] === 'boolean' &&
    isUnit(v['at']) &&
    isNumber(v['phase']) &&
    isUnit(v['news']) &&
    (v['baker'] === null || isUnit(v['baker']));
  return valid ? { caller: v['caller'] as CallerId, secret: v['secret'] as boolean, at: v['at'] as number, phase: v['phase'] as number, news: v['news'] as number, baker: v['baker'] as number | null } : null;
}

function parseRadio(data: Record<string, unknown>, people: GameState['people'], shed: ShedChapter, seed: number): Pick<GameState, 'radio'> {
  const raw = data['radio'];
  if (!isRecord(raw) || !RADIO_STAGES.includes(raw['stage'] as RadioStage) || raw['stage'] === 'quiet') return { radio: QUIET_RADIO };
  const call = parseCall(raw['call']);
  if (raw['stage'] === 'waiting') return { radio: { ...QUIET_RADIO, stage: 'waiting', call: call ?? rollCall({ people, shed }, createRng(seed ^ 0x5ad10)) } };
  const ending = RADIO_ENDINGS.includes(raw['ending'] as RadioEnding) ? (raw['ending'] as RadioEnding) : null;
  if (!call || !ending) return { radio: QUIET_RADIO };
  // Only an answer that call offers, and only for an ending that is an answer.
  const answer = ending !== 'silence' && ending !== 'off' && optionOf(call.caller, raw['answer'] as AnswerId) ? (raw['answer'] as AnswerId) : null;
  const sighted = Array.isArray(raw['sighted']) && answer ? SECTOR_IDS.filter((id) => (raw['sighted'] as unknown[]).includes(id)) : [];
  return { radio: { stage: 'done', call, ending, answer, sighted, paid: isCost(raw['paid']) ? raw['paid'] : {}, took: isCost(raw['took']) ? raw['took'] : {} } };
}

/** A fate only means something on a run a chapter ended, on the morning that chapter was waiting. */
function parseFate(data: Record<string, unknown>, state: GameState): Fate | null {
  if (data['fate'] === 'werewolves' || data['fate'] === 'outside') {
    return state.phase === 'lost' && (state.day === MOON_NIGHT || state.day === FORMER_MOON_NIGHT) ? data['fate'] : null;
  }
  if (data['fate'] === 'charred') return state.phase === 'lost' && state.day >= 2 && state.day <= 7 && state.where === 'home' ? 'charred' : null;
  if (data['fate'] === 'horn') return state.phase === 'lost' && state.day === 4 && state.where === 'garage' ? 'horn' : null;
  if (data['fate'] === 'lift') return state.phase === 'lost' && state.where === 'garage' ? 'lift' : null;
  const fate = FATES.includes(data['fate'] as ChapterFate) ? (data['fate'] as ChapterFate) : null;
  if (fate === null || state.phase !== 'lost') return null;
  return chapterWaiting({ ...state, phase: 'morning' }) === chapterOfFate(fate) ? fate : null;
}

function isNightHighlight(value: unknown): value is NightHighlight {
  if (!isRecord(value)) return false;
  if (value.kind === 'breach') return SECTOR_IDS.includes(value.sector as SectorId);
  return isCount(value.deviceId) && (value.kind === 'broken' || (value.kind === 'catch' && isCount(value.kills) && value.kills > 0));
}

/** A saved night always rolls back to dusk. The title and rewind menu can offer the desk directly. */
export function deserialize(raw: string, night: 'yard' | 'nightfall' = 'yard'): GameState | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(data) || data['version'] !== SAVE_VERSION) return null;
  if (!isNumber(data['seed']) || !isNumber(data['rng']) || !isNumber(data['day']) || !isNumber(data['hoursLeft'])) return null;
  if (!Number.isInteger(data.day) || data.day < 1 || data.day > LAST_NIGHT) return null;
  const phase = LEGACY_PHASES[data['phase'] as string] ?? data['phase'];
  if (!PHASES.includes(phase as Phase)) return null;
  if (data['where'] !== 'home' && data['where'] !== 'road' && !isLocation(data['where'])) return null;

  const inventory = data['inventory'];
  if (!isRecord(inventory) || !RESOURCE_IDS.every((id) => isNumber(inventory[id]) && (inventory[id] as number) >= 0)) return null;

  const yard = data['yard'];
  if (!isRecord(yard) || !Array.isArray(yard['devices']) || !Array.isArray(yard['decals'])) return null;
  // Validate before migrating old devices. A broken snapshot must not prevent loading its parent save.
  if (!yard.devices.every(d => isRecord(d) && DEVICE_TYPE_IDS.includes(d.type as DeviceInstance['type'])
    && isCount(d.id) && isCount(d.x) && d.x < GRID_W && isCount(d.y) && d.y < GRID_H
    && isNumber(d.hp) && typeof d.broken === 'boolean')) return null;
  if (!yard.decals.every(d => isRecord(d) && isNumber(d.x) && isNumber(d.y)
    && (d.kind === 'mown' || d.kind === 'splat' || d.kind === 'debris'))) return null;
  if (!isNumber(yard['houseHp']) || !isNumber(yard['nextDeviceId'])) return null;
  const barricades = yard['barricades'];
  if (!isRecord(barricades) || !SECTOR_IDS.every((s) => isRecord(barricades[s]) && isNumber((barricades[s] as Record<string, unknown>)['hp']))) return null;

  const locations = parseLocations(data['locations'], data['day']);
  if (!locations) return null;
  if (!isRecord(data['flags']) || !isRecord(data['totals'])) return null;

  const receipt = data['springReceipt'];
  const springReceipt = locations.hardware.looted.includes(HARDWARE_SPRING_BIN) && (receipt === 'left' || receipt === 'held' || receipt === 'answered') ? receipt : 'none';
  const { checkpoints: _history, morningTape, moonPrints, chapterPrints, journal: savedJournal, escape, escapeGear: controls, outbound, paidSearch, ...campaign } = data;
  const journal = restoreJournal(savedJournal);
  const webp = (v: unknown, limit: number) => typeof v === 'string' && v.length < limit && /^data:image\/webp;base64,[A-Za-z0-9+/]+=*$/.test(v);
  const crops = isRecord(chapterPrints) ? Object.fromEntries(Object.entries(chapterPrints).filter(
    ([id, value]) => /^(orchard|shed|radio|finale)[01]$/.test(id) && webp(value, 95000))) : {};
  const prints = Array.isArray(moonPrints) && moonPrints.length <= 3 && moonPrints.every(print =>
    isRecord(print) && [0, 1, 2].includes(print.camera as number) && webp(print.image, 240000))
    ? moonPrints : [];

  // A count that is not one is dropped: the run then has what a new one starts with (core/shells.ts).
  if (!isCount(campaign['shells'])) delete campaign['shells'];
  // Only permanent wear is saved. The boot and the ford follow the current trip.
  const wagon = campaign['wagon'];
  if (isRecord(wagon) && isFraction(wagon.mud) && isFraction(wagon.scratches)) {
    campaign['wagon'] = { mud: wagon.mud, scratches: wagon.scratches };
  } else delete campaign['wagon'];
  const parsed = { ...campaign, ...(journal && { journal }), ...(Object.keys(crops).length && { chapterPrints: crops }), ...(prints.length && { moonPrints: prints }), phase, locations, springReceipt, ...(phase === 'morning' && isMorningTape(morningTape) && { morningTape }) } as unknown as GameState;
  // Reports saved before automatic traps existed have no count for them.
  const tracks = validTracks(parsed.lastNight?.tracks) ? parsed.lastNight.tracks : undefined;
  const lastNight = parsed.lastNight && {
    ...parsed.lastNight,
    autoTriggers: isNumber(parsed.lastNight.autoTriggers) ? parsed.lastNight.autoTriggers : 0,
    // Reports saved before a camera could go dark have none.
    cameraLost: SECTOR_IDS.includes(parsed.lastNight.cameraLost as SectorId) ? parsed.lastNight.cameraLost : null,
    traps: parseTallies(parsed.lastNight.traps, tracks),
  };
  if (lastNight && !tracks) delete lastNight.tracks;
  if (lastNight?.deviceLosses !== undefined) {
    const losses = parseLosses(lastNight.deviceLosses, lastNight.devicesBroken, tracks);
    if (losses) lastNight.deviceLosses = losses;
    else delete lastNight.deviceLosses;
  }
  if (lastNight && !validCorridor(lastNight)) delete lastNight.corridor;
  if (lastNight && !validPass(lastNight.moped, tracks)) delete lastNight.moped;
  if (lastNight && !validWatchReport(lastNight.watch)) delete lastNight.watch;
  if (lastNight && !isNightHighlight(lastNight.highlight)) delete lastNight.highlight;
  if (lastNight && !chiefFall(lastNight)) delete lastNight.chiefFellAt;
  if (lastNight && !isRattleNight(lastNight.rattle)) delete lastNight.rattle;
  if (lastNight && (lastNight.night !== BOSS_NIGHT.mechanic || !SECTOR_IDS.includes(lastNight.mechanicStoppedAt as SectorId))) delete lastNight.mechanicStoppedAt;
  const shed = parseShed(data);
  const radio = parseRadio(data, parsePeople(data['people']), shed.shed, data['seed'] as number);
  const chaptered: GameState = { ...parsed, lastNight, ...parseOrchard(data), ...shed, ...radio, fate: null };
  const reported: GameState = { ...chaptered, fate: parseFate(data, chaptered) };
  // Outside the day nobody is out: the trip, if a save still carries one, is over.
  const trip = reported.fate === 'lift' || reported.fate === 'horn' ? { where: 'garage' as const, outing: null, encounter: null, people: parsePeople(data['people']) } : parseTrip(data, parsed.phase === 'day' ? parsed.where : 'home');
  const state: GameState = { ...reported, ...trip, yard: { ...reported.yard, devices: restoreDevices(reported.yard.devices) } };
  const search = restoreSearch(state, paidSearch);
  if (search) return { ...state, paidSearch: search };
  if (parsed.where === 'home') {
    const stop = restoreOutbound(state, outbound);
    if (stop) return { ...state, outbound: stop };
  }
  if (state.phase === 'escape') {
    const home = { ...state, phase: 'day' as const };
    if (!canLeave(home) || !Array.isArray(escape)) return home;
    const r = route(state.hoursLeft, escape, state);
    if (!r) return home;
    const gear = escapeGear(r, escape, controls);
    return { ...state, escape, ...(gear && { escapeGear: gear }) };
  }
  if (state.phase !== 'night') return state;
  // The desk saves immediately when the single-use moped leaves. Rewind the night's
  // unfinished encounter alongside its simulation, preserving the spent moped and earlier nights.
  const flags = { ...state.flags };
  // Restart only this night's outing. A bottle spent on a previous night stays spent.
  if (flags['epic.burnNight'] === state.day || (!flags['epic.burnNight'] && state.day === 2)) {
    delete flags['epic.burnNight'];
    delete flags['epic.stoveFired'];
    delete flags['epic.sootyLock'];
  }
  if (flags['epic.stoveCarried'] === state.day || state.day === 2) delete flags['epic.stoveCarried'];
  if (flags['epic.bolts'] === state.day) delete flags['epic.bolts'];
  if (flags['epic.spareSpent'] === state.day) delete flags['epic.spareSpent'];
  for (const outcome of NIGHT_OUTCOMES[state.day] ?? []) delete flags[outcome];
  if (state.day === MOON_NIGHT && flags['epic.gardenNight'] !== GARDEN_NIGHT) {
    // An old night-six checkpoint may have saved a still-unsettled escort.
    delete flags['epic.neighbor'];
    delete flags['epic.gardenWalk'];
  }
  return { ...state, flags, phase: night === 'nightfall' ? 'night' : 'day', where: 'home', hoursLeft: 0 };
}
