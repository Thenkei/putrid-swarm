import { describe, expect, it } from 'vitest';
import manifest from '../public/assets/manifest.json';
import { BOSS_NIGHT, LOCATIONS } from '../src/core/data/locations';
import { LAST_NIGHT } from '../src/core/data/waves';
import { concludeNight, neighborsStopped, newGame } from '../src/core/game';
import type { NightSim } from '../src/core/night';
import { creditsMayShow, fallenDeskArm, fallenDeskPicture, fallenGardenPicture, kitchenPicture, locationPlate, nightKitchenPicture, morningPicture, shedPlate, spotAt } from '../src/core/pictures';
import { deserialize, serialize } from '../src/core/save';
import type { GameState, NightReport, YardState } from '../src/core/types';

const nights = Array.from({ length: LAST_NIGHT }, (_, i) => i + 1);

describe('the Mower’s shed', () => {
  it('has his mower on its rectangle while he is alive, days 1 and 2', () => {
    expect([1, 2].map(shedPlate)).toEqual(['plate_loc_shed_mower', 'plate_loc_shed_mower']);
  });

  it('shows the empty rectangle from day 3, when the room says the mower is gone', () => {
    expect([3, 4, 5, 6, 7].map(shedPlate)).toEqual(Array(5).fill('plate_loc_shed'));
    expect(shedPlate(BOSS_NIGHT.mower + 1)).toBe('plate_loc_shed');
  });

  it('leaves every search spot clear of the parked mower', () => {
    // The mower as painted: its deck, bag and handle, in fractions of the plate.
    const mower = { x0: 0.35, x1: 0.62, y0: 0.56, y1: 0.87 };
    const onMower = (at: { x: number; y: number }) => at.x > mower.x0 && at.x < mower.x1 && at.y > mower.y0 && at.y < mower.y1;
    for (const day of [1, 2]) for (const spot of LOCATIONS.shed.spots) expect(onMower(spotAt('shed', spot, day)), spot.key).toBe(false);
  });

  it('puts the parcel cache back on the rectangle once the mower has gone, and moves nothing else', () => {
    const cache = LOCATIONS.shed.spots.find((spot) => spot.key === 'parcel-cache')!;
    expect(spotAt('shed', cache, 2)).not.toEqual({ x: cache.x, y: cache.y });
    expect(spotAt('shed', cache, 3)).toEqual({ x: cache.x, y: cache.y });
    for (const spot of LOCATIONS.shed.spots.filter((other) => other !== cache)) expect(spotAt('shed', spot, 1)).toEqual({ x: spot.x, y: spot.y });
    for (const spot of LOCATIONS.garage.spots) expect(spotAt('garage', spot, 1)).toEqual({ x: spot.x, y: spot.y });
  });

  it('is the only place whose backdrop depends on the day', () => {
    expect(locationPlate('shed', 2)).toBe('plate_loc_shed_mower');
    expect(locationPlate('shed', 3)).toBe('plate_loc_shed');
    for (const day of [1, 4, 7]) expect(locationPlate('garage', day)).toBe(LOCATIONS.garage.plate);
  });
});

/** A night that ended, as the simulation would report it. */
const reportOf = (night: number, extra: Partial<NightReport> = {}): NightReport => ({
  night,
  survived: true,
  kills: {},
  breaches: 0,
  houseDamage: 0,
  devicesBroken: 0,
  barricadeDamage: { portail: 0, grange: 0, arriere: 0, verger: 0 },
  triggers: 0,
  autoTriggers: 0,
  bossDefeated: null,
  durationSeconds: 90,
  cameraLost: null,
  traps: {},
  ...extra,
});

/** Plays night `night` of `state` to the end with `extra` in its report. */
const conclude = (state: GameState, night: number, extra: Partial<NightReport> = {}): GameState => {
  const report = reportOf(night, extra);
  return concludeNight({ ...state, day: night, phase: 'night' }, { report: () => report, toYard: (yard: YardState) => yard } as unknown as NightSim);
};

describe('what the campaign remembers of a neighbour', () => {
  it('keeps a neighbour stopped in the yard for the rest of the week', () => {
    let state = conclude(newGame(1), 2, { bossArrived: 'mower', bossDefeated: 'mower' });
    expect(neighborsStopped(state)).toEqual(['mower']);
    state = conclude({ ...state, phase: 'day' }, 3);
    state = conclude({ ...state, phase: 'day' }, 4, { bossArrived: 'mechanic', bossDefeated: 'mechanic' });
    expect(neighborsStopped(state)).toEqual(['mower', 'mechanic']);
    expect(neighborsStopped(deserialize(serialize(state))!)).toEqual(['mower', 'mechanic']);
  });

  it('does not count a neighbour who went home at dawn, nor one who never came', () => {
    expect(neighborsStopped(conclude(newGame(1), 2, { bossArrived: 'mower' }))).toEqual([]);
    expect(neighborsStopped(conclude(newGame(1), 2, { survived: false }))).toEqual([]);
  });

  it('lets a night played again decide again', () => {
    const lost = conclude(newGame(1), 2, { survived: false, bossArrived: 'mower', bossDefeated: 'mower' });
    expect(neighborsStopped(lost)).toEqual(['mower']);
    expect(neighborsStopped(conclude(lost, 2, { bossArrived: 'mower' }))).toEqual([]);
  });

  it('only knows of last night in a campaign saved before this was kept', () => {
    const old: GameState = { ...newGame(1), day: 4, phase: 'morning', lastNight: reportOf(4, { bossDefeated: 'mechanic' }) };
    expect(neighborsStopped(old)).toEqual(['mechanic']);
  });
});

describe('the morning painting', () => {
  it('has nothing of the week in it after night 1', () => {
    expect(morningPicture(1)).toEqual({ plate: 'plate_morning_base', over: [] });
    expect(morningPicture(1, { stopped: ['mower', 'mayor'] }).over).toEqual([]);
  });

  it('has the Mower’s strip from the morning after his night, stopped or gone home', () => {
    expect(morningPicture(BOSS_NIGHT.mower - 1).over).not.toContain('morning_strip');
    for (const night of nights.slice(1)) for (const stopped of [[], ['mower'] as const]) expect(morningPicture(night, { stopped }).over).toContain('morning_strip');
  });

  it('leaves his mower at the steps only if he was stopped: he takes it with him otherwise', () => {
    for (const night of nights.slice(1)) {
      expect(morningPicture(night, { stopped: ['mower'] }).over).toEqual(['morning_strip', 'morning_machine']);
      expect(morningPicture(night).over).toEqual(['morning_strip']);
    }
  });

  it('gains nothing from Gérard, la Factrice or le Chef: what they leave is not in this painting', () => {
    const every = ['mower', 'mechanic', 'mail', 'chief'] as const;
    for (const night of [3, 4, 5, 6]) expect(morningPicture(night, { stopped: every }).over).toEqual(morningPicture(2, { stopped: every }).over);
  });

  it('shows the prints on the side path only the morning the pack’s tracks are fresh', () => {
    expect(morningPicture(6, { pack: true }).over).toEqual(['morning_strip', 'morning_paws']);
    for (const night of nights) expect(morningPicture(night, { pack: false }).over).not.toContain('morning_paws');
  });

  it('keeps la Maire’s lectern out of every morning there is, and out of a seventh she adjourned herself', () => {
    for (const night of nights.slice(0, -1)) expect(morningPicture(night, { stopped: ['mayor'] }).over).not.toContain('morning_lectern');
    expect(morningPicture(BOSS_NIGHT.mayor).over).not.toContain('morning_lectern');
    expect(morningPicture(BOSS_NIGHT.mayor, { stopped: ['mower', 'mayor'] }).over).toEqual(['morning_strip', 'morning_machine', 'morning_lectern']);
  });

  it('never loses a lasting trace from one morning to the next', () => {
    const stopped = ['mower', 'mayor'] as const;
    for (const night of nights.slice(1)) for (const layer of morningPicture(night - 1, { stopped }).over) expect(morningPicture(night, { stopped }).over).toContain(layer);
  });

  it('lays the knotted sleeve over the same garden, last, once the arm is gone', () => {
    for (const night of nights) {
      const seen = { stopped: ['mower'] as const, pack: night === 6 };
      expect(morningPicture(night, { ...seen, armless: true })).toEqual({ plate: 'plate_morning_base', over: [...morningPicture(night, seen).over, 'morning_one_arm'] });
    }
  });
});

describe('a house that fell', () => {
  it('has each neighbour in the doorway from his own night on, and somebody nobody knows in his place before', () => {
    expect([0, 1].map((night) => fallenDeskPicture(night).over)).toEqual([[], []]);
    expect([2, 3].map((night) => fallenDeskPicture(night).over)).toEqual(Array(2).fill(['finale_desk_mower']));
    expect(fallenDeskPicture(4).over).toEqual(['finale_desk_mower', 'finale_desk_mechanic']);
    expect([5, 6, 7].map((night) => fallenDeskPicture(night).over)).toEqual(Array(3).fill(['finale_desk_mower', 'finale_desk_mechanic', 'finale_desk_mail']));
    for (const id of ['mower', 'mechanic', 'mail'] as const) {
      expect(fallenDeskPicture(BOSS_NIGHT[id] - 1).over).not.toContain(`finale_desk_${id}`);
      expect(fallenDeskPicture(BOSS_NIGHT[id]).over).toContain(`finale_desk_${id}`);
    }
  });

  it('is the same doorway on every night', () => {
    for (const night of [0, ...nights]) expect(fallenDeskPicture(night).plate).toBe('plate_finale_desk_base');
  });

  it('keeps la Factrice’s sleeve off the arm that reaches in until her night', () => {
    expect([0, 1, 2, 3, 4].map((night) => fallenDeskArm('finale_hands_c', night))).toEqual(Array(5).fill('finale_hands_early_c'));
    expect([5, 6, 7].map((night) => fallenDeskArm('finale_hands_c', night))).toEqual(Array(3).fill('finale_hands_c'));
    expect(fallenDeskArm('finale_hands_c', BOSS_NIGHT.mail - 1)).toBe('finale_hands_early_c');
    expect(fallenDeskArm('finale_hands_c', BOSS_NIGHT.mail)).toBe('finale_hands_c');
  });

  it('leaves the arms nobody is known by as they are on every night', () => {
    for (const night of [0, ...nights]) for (const arm of ['finale_hands_a', 'finale_hands_b']) expect(fallenDeskArm(arm, night)).toBe(arm);
  });

  it('changes the arm on the same night she comes through the door, so the two pictures never disagree', () => {
    for (const night of [0, ...nights]) expect(fallenDeskArm('finale_hands_c', night) === 'finale_hands_c').toBe(fallenDeskPicture(night).over.includes('finale_desk_mail'));
  });

  it('ships every arm it names, the early one cut exactly like the one it stands in for', () => {
    const shipped = manifest as Record<string, { file: string; w: number; h: number } | undefined>;
    for (const night of [0, ...nights]) for (const arm of ['finale_hands_a', 'finale_hands_b', 'finale_hands_c']) expect(shipped[fallenDeskArm(arm, night)]).toBeDefined();
    expect(manifest.finale_hands_early_c).toMatchObject({ w: manifest.finale_hands_c.w, h: manifest.finale_hands_c.h });
  });

  it('has nobody’s mower and nobody’s lectern in the garden unless they were left there', () => {
    for (const night of nights) expect(fallenGardenPicture(night)).toEqual({ plate: 'plate_gameover_base', over: [] });
  });

  it('has the Mower’s machine in the garden only if he was stopped, that night or before', () => {
    expect(fallenGardenPicture(1, { stopped: ['mower'] }).over).toEqual([]);
    for (const night of nights.slice(1)) expect(fallenGardenPicture(night, { stopped: ['mower'] }).over).toEqual(['gameover_machine']);
    expect(fallenGardenPicture(2, { arrived: 'mower' }).over).toEqual([]);
  });

  it('has la Maire’s lectern in the garden only on her night, once she has come into the yard', () => {
    for (const night of nights.slice(0, -1)) expect(fallenGardenPicture(night, { arrived: 'mayor' }).over).toEqual([]);
    expect(fallenGardenPicture(BOSS_NIGHT.mayor, { arrived: null }).over).toEqual([]);
    expect(fallenGardenPicture(BOSS_NIGHT.mayor, { arrived: 'mayor' }).over).toEqual(['gameover_lectern']);
    expect(fallenGardenPicture(BOSS_NIGHT.mayor, { arrived: 'mayor', stopped: ['mower', 'mayor'] }).over).toEqual(['gameover_machine', 'gameover_lectern']);
  });
});

describe('a painting and its layers', () => {
  const shipped = manifest as Record<string, { file: string; w: number; h: number; x?: number; y?: number } | undefined>;
  const everything = { stopped: ['mower', 'mechanic', 'mail', 'chief', 'mayor'] as const, pack: true, armless: true, arrived: 'mayor' as const };
  const pictures = [morningPicture(LAST_NIGHT, everything), fallenDeskPicture(LAST_NIGHT), fallenGardenPicture(LAST_NIGHT, everything)];

  it('ships every painting and every layer the rules can name', () => {
    for (const { plate, over } of pictures) for (const key of [plate, ...over]) expect(shipped[key], key).toBeDefined();
  });

  it('places every layer inside its painting', () => {
    for (const { plate, over } of pictures) {
      const painting = shipped[plate]!;
      for (const key of over) {
        const layer = shipped[key]!;
        expect(layer.x, key).toBeGreaterThanOrEqual(0);
        expect(layer.y, key).toBeGreaterThanOrEqual(0);
        expect(layer.x! + layer.w, key).toBeLessThanOrEqual(painting.w);
        expect(layer.y! + layer.h, key).toBeLessThanOrEqual(painting.h);
      }
    }
  });

  it('no longer ships a painting with the whole week in it', () => {
    for (const key of ['plate_morning', 'plate_morning_one_arm', 'plate_finale_desk', 'plate_gameover']) expect(shipped[key], key).toBeUndefined();
  });
});

describe('the kitchen by day', () => {
  it('is the room at midday until the stove is reserved', () => {
    expect(kitchenPicture('usual')).toBe('day');
  });

  it('has the stove at the front door once reserved, and still on day 3 when it never went out', () => {
    expect(kitchenPicture('reserved')).toBe('stoveAtDoor');
    expect(kitchenPicture('waiting')).toBe('stoveAtDoor');
  });

  it('leaves the cold kitchen to its own picture', () => {
    expect(kitchenPicture('cold')).toBeNull();
  });
});

describe('the kitchen on night 2', () => {
  it('shows the stove where the day left it: at its wall, or under the pane of the door', () => {
    expect(nightKitchenPicture(false)).toBe('night');
    expect(nightKitchenPicture(true)).toBe('nightStoveAtDoor');
  });
});

describe('the credits', () => {
  it('hold the rider on the mower back until the seventh dawn has been seen', () => {
    expect(creditsMayShow('finale_mower_rider', [])).toBe(false);
    expect(creditsMayShow('finale_mower_rider', ['finale.desk'])).toBe(false);
    expect(creditsMayShow('finale_mower_rider', ['finale.desk', 'orchard.spared', 'finale.rampage'])).toBe(false);
    expect(creditsMayShow('finale_mower_rider', ['finale.desk', 'finale.dawn'])).toBe(true);
  });

  it('hold nothing else back', () => {
    expect(creditsMayShow('orchard_rabbit_back', [])).toBe(true);
  });
});
