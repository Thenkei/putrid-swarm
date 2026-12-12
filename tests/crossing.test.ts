import { describe, expect, it } from 'vitest';
import {
  chooseCrossing,
  crossingSearches,
  farmTrackFindsWorkshopOpen,
  HERD_DAWN_HOURS,
  HERD_DUSK_HOURS,
  HERD_FIRST_DAY,
  HERD_FIRST_NIGHT,
  HERD_WAIT_HOURS,
  herdHour,
  herdWatched,
  hoofSheets,
  hoovesTonight,
  keepHerdLines,
  recognisesHerd,
  roadLineDue,
  shouldPlayCrossing,
  withHerdRecognised,
  withRoadLineSaid,
} from '../src/core/crossing';
import { DAY_HOURS, LOCATIONS } from '../src/core/data/locations';
import { NIGHTS } from '../src/core/data/waves';
import { markEpic } from '../src/core/epics';
import { arriveHome, leaveLocation, newGame } from '../src/core/game';
import { deserialize, serialize } from '../src/core/save';
import { breadSheets } from '../src/core/shed';
import { LOCATION_IDS, type GameState, type Result } from '../src/core/types';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';
import { discoveredEvidence } from '../src/scenes/scene-evidence';

function unwrap<T>(result: Result<T, unknown>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}

it('only interrupts an eligible day-two or later outbound trip with daylight for either route', () => {
  const start = newGame(12);
  expect(shouldPlayCrossing(start, 'hardware')).toBe(false);
  const dayTwo = { ...start, day: 2 };
  expect(shouldPlayCrossing(dayTwo, 'police')).toBe(false);
  expect(shouldPlayCrossing(dayTwo, 'garage')).toBe(false);
  expect(shouldPlayCrossing({ ...dayTwo, hoursLeft: 1.75 }, 'grocery')).toBe(false);
  expect(shouldPlayCrossing({ ...dayTwo, hoursLeft: 2 }, 'grocery')).toBe(true);
  expect(crossingSearches({ ...dayTwo, hoursLeft: 1.75 }, 'grocery', 'wait')).toBeNull();
  const tight = { ...dayTwo, hoursLeft: 2 };
  expect(crossingSearches(tight, 'grocery', 'wait')).toBe(0);
  expect(crossingSearches(tight, 'grocery', 'garage')).toBe(2);
});

it('only crosses at the two ends of the day and waits for the next one otherwise', () => {
  const dayTwo = { ...newGame(12), day: 2 };
  expect(herdHour(DAY_HOURS)).toBe('dawn');
  expect(herdHour(DAY_HOURS - HERD_DAWN_HOURS)).toBe('dawn');
  expect(herdHour(DAY_HOURS - HERD_DAWN_HOURS - 0.25)).toBeNull();
  expect(herdHour(HERD_DUSK_HOURS + 0.25)).toBeNull();
  expect(herdHour(HERD_DUSK_HOURS)).toBe('dusk');
  expect(shouldPlayCrossing({ ...dayTwo, hoursLeft: DAY_HOURS - HERD_DAWN_HOURS }, 'grocery')).toBe(true);
  const midday = { ...dayTwo, hoursLeft: 8 };
  expect(shouldPlayCrossing(midday, 'grocery')).toBe(false);
  expect(chooseCrossing(midday, 'grocery', 'wait')).toBeNull();
  // A morning lost to something else leaves the herd for the evening, or for the next dawn.
  expect(shouldPlayCrossing({ ...midday, hoursLeft: HERD_DUSK_HOURS }, 'grocery')).toBe(true);
  expect(shouldPlayCrossing({ ...midday, day: 3, hoursLeft: DAY_HOURS }, 'grocery')).toBe(true);
});

it('commits the selected route once and keeps its result on reload', () => {
  const start = { ...newGame(12), day: 2 };
  const wait = chooseCrossing(start, 'grocery', 'wait')!;
  expect(wait.state.where).toBe('grocery');
  expect(wait.state.hoursLeft).toBe(start.hoursLeft - HERD_WAIT_HOURS - LOCATIONS.grocery.travelHours);
  expect(wait.state.outing?.quiet).toBe(false);
  const detour = chooseCrossing(start, 'grocery', 'garage')!;
  expect(detour.state.where).toBe('garage');
  expect(detour.state.hoursLeft).toBe(start.hoursLeft - LOCATIONS.garage.travelHours);
  expect(detour.state.locations.grocery.visits).toBe(0);
  const reloaded = deserialize(serialize(detour.state))!;
  expect(reloaded.outing?.quiet).toBe(false);
  const home = unwrap(arriveHome(unwrap(leaveLocation(reloaded)).state)).state;
  expect(shouldPlayCrossing(home, 'grocery')).toBe(false);
  expect(chooseCrossing(home, 'grocery', 'wait')).toBeNull();
});

describe('what the herd leaves: the half hour spent watching it', () => {
  const dawn = (day: number): GameState => ({ ...newGame(12), day });
  const watched = (day: number): GameState => ({ ...chooseCrossing(dawn(2), 'grocery', 'wait')!.state, day });
  const detoured = (day: number): GameState => ({ ...chooseCrossing(dawn(2), 'grocery', 'garage')!.state, day });

  it('teaches Hugo their tracks only when he waits: the farm track passes the herd without him, and turning back teaches nothing', () => {
    expect(herdWatched(dawn(2))).toBe(false);
    expect(herdWatched(watched(2))).toBe(true);
    expect(herdWatched(detoured(2))).toBe(false);
    expect(hoovesTonight(dawn(3))).toBeNull();
    expect(hoovesTonight(detoured(3))).toBeNull();
    // Kept across a save; a save from before the flag has passed the herd without watching it.
    expect(herdWatched(deserialize(serialize(watched(2)))!)).toBe(true);
    const older = { ...dawn(4), flags: { 'road:crossing': 1 } };
    expect(herdWatched(older)).toBe(false);
    expect(hoovesTonight(older)).toBeNull();
    // Waiting still costs what it cost, and the herd is still met once.
    expect(watched(2).hoursLeft).toBe(DAY_HOURS - HERD_WAIT_HOURS - LOCATIONS.grocery.travelHours);
    expect(watched(2).flags['road:crossing']).toBe(1);
  });

  it('reads no hoof among the tracks on day 2, then the doors the jumpers come to, night after night', () => {
    expect(hoovesTonight(watched(2))).toEqual([]);
    expect(hoovesTonight(watched(3))).toEqual(['verger', 'arriere']);
    for (let day = HERD_FIRST_NIGHT; day <= NIGHTS.length; day++) {
      const doors = hoovesTonight(watched(day))!;
      expect(doors.length, `night ${day}`).toBeGreaterThan(0);
      // Exactly the doors the night's plan sends deer to, and never the gate or the barn.
      const planned = new Set(NIGHTS[day - 1]!.waves.flatMap(wave => wave.groups.filter(group => group.type === 'deer').map(group => group.sector)));
      expect(new Set(doors)).toEqual(planned);
      for (const door of doors) expect(['verger', 'arriere']).toContain(door);
    }
  });

  it('finds the first night of the jumpers in the wave table, with a breath after the wave they first come in', () => {
    expect(HERD_FIRST_NIGHT).toBe(3);
    for (const [index, plan] of NIGHTS.entries()) {
      const deer = plan.waves.some(wave => wave.groups.some(group => group.type === 'deer'));
      expect(deer, `night ${index + 1}`).toBe(index + 1 >= HERD_FIRST_NIGHT);
    }
    const waves = NIGHTS[HERD_FIRST_NIGHT - 1]!.waves;
    const first = waves.findIndex(wave => wave.groups.some(group => group.type === 'deer')) + 1;
    expect(first).toBe(3);
    expect(first).toBeLessThan(waves.length);
  });

  it('leaves one sheet in the lane at the dawn of day 2, and one the dawn after the jumpers first come', () => {
    expect(hoofSheets(HERD_FIRST_DAY - 1)).toEqual(['tracks']);
    expect(hoofSheets(HERD_FIRST_NIGHT)).toEqual(['turned']);
    for (const night of [0, 2, 4, 5, 6, 7]) expect(hoofSheets(night), `night ${night}`).toEqual([]);
    // Day 2 is full: the bread bag and the hooves, nothing else.
    expect([...breadSheets(1), ...hoofSheets(1)]).toEqual(['bag', 'tracks']);
    // The second sheet answers the first: “not one turns towards the gate”, then “the hooves have left the lane”.
    expect(fr.herd.tracks).toContain('Pas un ne tourne vers le portail.');
    expect(fr.herd.turned).toMatch(/^Cette nuit, les sabots ont quitté le chemin\./);
    expect(fr.herd.turned).toContain('Sur le clou du piquet, une feuille de chêne.');
    // No sheet says they are infected, and neither names what to do.
    for (const text of [fr.herd.tracks, fr.herd.turned, en.herd.tracks, en.herd.turned]) expect(text).not.toMatch(/infect|zombie/i);
    expect(fr.herd.lane).toBe('Sur le chemin');
    expect(en.herd.lane).toBeTruthy();
  });

  it('writes one notebook line per sheet opened, on the page of the house', () => {
    const lines = (state: GameState) => discoveredEvidence(state).filter(f => f.id === 'hoofTracks' || f.id === 'hoofTurned');
    expect(lines(dawn(2))).toEqual([]);
    const both = lines(markEpic(markEpic(dawn(4), 'found.hoofTracks'), 'found.hoofTurned'));
    expect(both.map(f => f.id)).toEqual(['hoofTracks', 'hoofTurned']);
    for (const line of both) expect(line.page).toBe('home');
  });

  it('shows the map line exactly when the herd would cut that trip: the rule made visible, nothing more', () => {
    const early = dawn(2);
    const shown = (state: GameState) => LOCATION_IDS.filter(id => shouldPlayCrossing(state, id));
    expect(shown(dawn(1))).toEqual([]);
    expect(shown(early).length).toBeGreaterThan(0);
    expect(shown(early)).not.toContain('garage');
    expect(shown(early)).not.toContain('shed');
    // Gone a quarter past the second hour, back for the last three, gone for good once the herd is passed.
    expect(shown({ ...early, hoursLeft: DAY_HOURS - HERD_DAWN_HOURS - 0.25 })).toEqual([]);
    expect(shown({ ...early, hoursLeft: HERD_DUSK_HOURS })).toContain('grocery');
    expect(shown({ ...watched(2), where: 'home', hoursLeft: HERD_DUSK_HOURS })).toEqual([]);
    expect(fr.map.hooves).toBe('Traces fraîches sur la route : des sabots.');
    expect(fr.day.tonightFrom.startsWith('Traces fraîches')).toBe(true);
    expect(en.map.hooves).toBeTruthy();
  });

  it('says at the wheel which end of the day it is, and what waiting is for', () => {
    expect(fr.crossing.herdDawn).toBe('Le jour se lève et ils rentrent au bois. Un cerf a traversé, une feuille de chêne piquée sur un andouiller. Derrière la haie, les derniers attendent leur tour.');
    expect(fr.crossing.herdDusk).toBe('Le jour baisse et ils sortent du bois. Le premier cerf a traversé, une feuille de chêne piquée sur un andouiller. Derrière la haie, tous les autres.');
    expect(fr.crossing.waitNote).toBe('Les regarder passer, puis continuer vers {place} · +{duration}');
    expect(fr.day.tonightNoHooves).toBe('Parmi elles, pas un sabot.');
    expect(fr.day.tonightHooves).toBe('Parmi elles, des sabots : côté {sectors}.');
    for (const text of [en.crossing.herdDawn, en.crossing.herdDusk, en.day.tonightNoHooves]) expect(text).toBeTruthy();
    for (const text of [en.crossing.waitNote, en.day.tonightHooves]) expect(text).toMatch(/\{(place|sectors)\}/);
  });

  it('puts the map’s own note under the farm track when Gérard is out by the time the break pulls up', () => {
    expect(farmTrackFindsWorkshopOpen(dawn(2))).toBe(false);
    expect(farmTrackFindsWorkshopOpen({ ...dawn(2), hoursLeft: HERD_DUSK_HOURS })).toBe(true);
    // Gone for good after his night: the note of a man on the road would be false.
    expect(farmTrackFindsWorkshopOpen({ ...dawn(5), hoursLeft: HERD_DUSK_HOURS })).toBe(false);
  });
});

describe('what Hugo says of the herd, twice in a run', () => {
  const day = (n: number, flags: GameState['flags'] = {}): GameState => ({ ...newGame(12), day: n, flags });
  const met = { 'road:crossing': 1 };

  it('reassures himself on the road only while no jumper has come, and once', () => {
    expect(roadLineDue(day(2))).toBe(true);
    expect(roadLineDue(day(HERD_FIRST_NIGHT))).toBe(true);
    expect(roadLineDue(day(HERD_FIRST_NIGHT + 1))).toBe(false);
    expect(roadLineDue(withRoadLineSaid(day(2)))).toBe(false);
    expect(fr.voice.vo_herd_road).toBe('Des cerfs sur la route. Jusque-là, rien d’anormal.');
  });

  it('knows the oak leaf in the breath after the jumpers first come, if he passed the herd before that night', () => {
    const night = day(HERD_FIRST_NIGHT, met);
    expect(recognisesHerd(night, 3)).toBe(true);
    for (const wave of [1, 2, 4]) expect(recognisesHerd(night, wave), `wave ${wave}`).toBe(false);
    expect(recognisesHerd(day(HERD_FIRST_NIGHT), 3)).toBe(false);
    // Met on a later day, the herd is never recognised: the night that proved him wrong is past.
    for (let n = HERD_FIRST_NIGHT + 1; n <= NIGHTS.length; n++) for (let wave = 1; wave <= 5; wave++) expect(recognisesHerd(day(n, met), wave)).toBe(false);
    expect(recognisesHerd(withHerdRecognised(night), 3)).toBe(false);
    expect(fr.voice.vo_herd_yard).toBe('La feuille de chêne. Ceux de la route. Rien d’anormal, j’avais dit.');
    // The second line picks up the first one's words.
    expect(fr.voice.vo_herd_road).toContain('rien d’anormal');
    expect(fr.voice.vo_herd_yard).toContain('Rien d’anormal');
    expect(en.voice.vo_herd_road).toBeTruthy();
    expect(en.voice.vo_herd_yard).toBeTruthy();
  });

  it('does not say either line twice when the night is played again', () => {
    const evening = day(HERD_FIRST_NIGHT, met);
    const lost = withHerdRecognised(withRoadLineSaid(evening));
    const again = keepHerdLines(evening, lost);
    expect(recognisesHerd(again, 3)).toBe(false);
    expect(roadLineDue(again)).toBe(false);
    expect(again.flags['road:crossing']).toBe(1);
    // Nothing was said: the evening is handed back as it was.
    expect(keepHerdLines(evening, evening)).toBe(evening);
  });

  it('ships both lines as recordings', () => {
    const recorded: Record<string, unknown> = Object.values(import.meta.glob<Record<string, unknown>>('../public/assets/audio/manifest.json', { eager: true, import: 'default' }))[0] ?? {};
    expect(recorded.vo_herd_road).toMatchObject({ kind: 'voice', file: 'vo_herd_road.mp3' });
    expect(recorded.vo_herd_yard).toMatchObject({ kind: 'voice', file: 'vo_herd_yard.mp3' });
  });
});
