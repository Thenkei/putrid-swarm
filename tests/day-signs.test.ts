import { describe, expect, it } from 'vitest';
import { callCamper, missesConvoy, yardMoment } from '../src/core/day-rhythm';
import { inspectSign, signInYard, signNotes, signToday } from '../src/core/day-signs';
import { expectedSectors } from '../src/core/dusk';
import { markEpic } from '../src/core/epics';
import { newGame } from '../src/core/game';
import { deserialize, serialize } from '../src/core/save';
import { YardHistory } from '../src/core/yard-history';

describe('changes in the yard', () => {
  it.each([17, 15, 14, 14, 16, 17, 11].map((hour, i) => [i+1, hour] as const))
    ('day %i keeps the trace from %i:00 until night and records only what was inspected', (day, hour) => {
      const now = { ...newGame(11), day, hoursLeft: 19 - hour };
      const before = { ...now, hoursLeft: now.hoursLeft + 1/60 };
      expect(signToday(before)).toBeUndefined();
      expect(inspectSign(before)).toBe(before);
      const sign = signInYard(now)!;
      expect(expectedSectors(now)).toContain(sign.sector);
      expect(signInYard({ ...now, hoursLeft:0 })).toEqual(sign);
      expect(signToday({ ...now, phase:'night' })).toBeUndefined();
      expect(signInYard({ ...now, where:'road' })).toBeUndefined();
      expect(signNotes(now)).toEqual([]);
      const read = inspectSign(now);
      expect(read).toEqual({ ...now, flags: read.flags });
      expect(inspectSign(read)).toBe(read);
      const resumed = deserialize(serialize(read))!;
      expect(signInYard(resumed)?.read).toBe(true);
      expect(signNotes({ ...resumed, day: day + 1 })).toEqual([{sign:sign.sign, sector:sign.sector}]);
    });

  it('lets the Camper wait at the gate after the first work, even after undo and reload', () => {
    const dawn = markEpic({ ...newGame(21), day: 3 }, 'burnNight', 2);
    expect(yardMoment(dawn)).not.toBe('camper');
    const history = new YardHistory();
    const worked = { ...dawn, yard:{...dawn.yard}, hoursLeft: dawn.hoursLeft - .5 };
    history.record(dawn, worked, {kind:'build', type:'fence'});
    const knock = callCamper(worked);
    expect(callCamper(knock)).toBe(knock);
    const undone = history.take(knock, 'undo')!.state;
    expect(undone.hoursLeft).toBe(dawn.hoursLeft);
    expect(yardMoment(deserialize(serialize(undone))!)).toBe('camper');
    expect(yardMoment(markEpic(undone, 'grillTalk', 3))).not.toBe('camper');
    expect(yardMoment(markEpic(dawn, 'burnNight', 0))).not.toBe('camper');
    expect(yardMoment({ ...dawn, flags:{ ...dawn.flags, 'yard.lastReturn': 3 } })).toBe('camper');
  });

  it('warns only when this action loses the last possible departure, including the drive back', () => {
    const yard = { ...newGame(21), day: 7, hoursLeft: 9.5 };
    expect(missesConvoy(yard,9)).toBe(false);
    expect(missesConvoy(yard,9-1/60)).toBe(true);
    expect(missesConvoy({ ...yard, where:'garage' },8.5)).toBe(true);
    expect(missesConvoy({ ...yard, where:'garage', hoursLeft:9.25 },8.5)).toBe(false);
    expect(missesConvoy({ ...yard, hoursLeft:8 },7)).toBe(false);
    expect(missesConvoy({ ...yard, day:6 },7)).toBe(false);
  });
});
