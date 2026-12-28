import { departureMinute } from './escape';
import { SECTOR_IDS, type GameState, type SectorId } from './types';
import { tonightPlan } from './week';

// An observation points back to an already announced approach, never to the
// number of enemies or to a solution. It stays there until night if ignored.
const signs = [
  { id: 'shutters', hour: 17, sector: 'portail' },
  { id: 'mower', hour: 15, sector: 'verger' },
  { id: 'birds', hour: 14, sector: 'arriere' },
  { id: 'tyres', hour: 14, sector: 'grange' },
  { id: 'crowd', hour: 16, sector: 'portail' },
  { id: 'moon', hour: 17, sector: 'grange' },
  { id: 'bridge', hour: 11, sector: 'portail' },
] as const;

export type DaySign = typeof signs[number];
export type YardSign = { sign: DaySign; sector: SectorId; away: boolean; read: boolean };

export function signToday(state: GameState) {
  const sign = signs[state.day - 1];
  if (!sign || state.phase !== 'day' || departureMinute(state.hoursLeft) < sign.hour * 60) return;
  return sign;
}

export function signInYard(state: GameState): YardSign | undefined {
  const sign = signToday(state);
  if (!sign || state.where !== 'home') return;
  const seen = seenSector(state, sign);
  const groups = tonightPlan(state.day, state).waves.flatMap(wave => wave.groups);
  const sector = groups.some(group => group.sector === sign.sector) ? sign.sector : groups[0]?.sector;
  if (!sector) return;
  const away = state.flags['yard.signAway'] === state.day;
  return { sign, sector, away, read: !!seen };
}

export function inspectSign(state: GameState) {
  const found = signInYard(state);
  if (!found || found.read) return state;
  return { ...state, flags: { ...state.flags, ['yard.sign.' + found.sign.id]: SECTOR_IDS.indexOf(found.sector) + 1 } };
}

function seenSector(state: GameState, sign: DaySign) {
  return SECTOR_IDS[(state.flags['yard.sign.' + sign.id] ?? 0) - 1];
}

export function signNotes(state: GameState) {
  return signs.flatMap(sign => {
    const sector = seenSector(state, sign);
    return sector ? [{ sign, sector }] : [];
  });
}
