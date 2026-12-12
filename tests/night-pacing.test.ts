import { describe, expect, it } from 'vitest';
import { NightSim } from '../src/core/night';
import { newGame } from '../src/core/game';
import { MOON_NIGHT } from '../src/core/epics';
import { BANNER, BannerQueue, BreathLines, DOOR_REARM_SECONDS, DoorAlerts, voiceOrder, WarningGate } from '../src/scenes/night-pacing';
import { layout, operateDesk } from './operator';

describe('wind-up warnings', () => {
  it('hears a warning once per wind-up, and the next blow’s warning again', () => {
    const gate = new WarningGate();
    expect(gate.admit(7, 'ram', 10, 0.9)).toBe(true);
    expect(gate.admit(7, 'ram', 10.5, 0.9)).toBe(false);
    // The blow lands at 10.9, the cooldown runs, the next wind-up is announced.
    expect(gate.admit(7, 'ram', 11.6, 0.9)).toBe(true);
    expect(gate.admit(8, 'ram', 11.6, 0.9)).toBe(true);
  });

  it('keeps a warning re-sent on every tick to one sound until it stops', () => {
    const gate = new WarningGate();
    let heard = 0;
    for (let t = 0; t < 7; t += 1 / 60) if (gate.admit(3, 'boar', t, 0.9)) heard++;
    expect(heard).toBe(1);
    expect(gate.admit(3, 'boar', 9, 0.9)).toBe(true);
    gate.forget(3);
    expect(gate.admit(3, 'boar', 9.1, 0.9)).toBe(true);
  });

  it('turns the full-moon boar flood of the real night 6 into a few warnings (rules untouched)', () => {
    // The seeds where the moon's boar stands at a raised barrier through the pursuit, re-announcing his blow.
    let worst = { sent: 0, heard: 0 };
    for (const seed of [11, 22, 33, 44, 55, 66]) {
      const sim = new NightSim(MOON_NIGHT, layout(newGame(seed), 3).yard, seed);
      const gate = new WarningGate();
      let sent = 0;
      let heard = 0;
      for (let i = 0; i < 60 * 300 && sim.outcome === 'ongoing'; i++) {
        operateDesk(sim);
        sim.step(1 / 60);
        for (const e of sim.drainEvents()) {
          if (e.type === 'enemy_dead') gate.forget(e.id);
          if (e.type !== 'telegraph' || (e.kind !== 'boar' && e.kind !== 'ram')) continue;
          sent++;
          if (gate.admit(e.enemyId, e.kind, sim.time, e.seconds)) heard++;
        }
      }
      expect(heard).toBeLessThanOrEqual(Math.max(5, sent / 5));
      if (sent > worst.sent) worst = { sent, heard };
    }
    expect(worst.sent).toBeGreaterThan(300);
    expect(worst.heard).toBeLessThan(worst.sent / 5);
  });
});

describe('door alerts', () => {
  it('sounds on a new contact at an unwatched door, not every few seconds after', () => {
    const doors = new DoorAlerts();
    expect(doors.contact('grange', 0, 0, false, false)).toBe(false);
    expect(doors.contact('grange', 1, 1, false, false)).toBe(true);
    let again = 0;
    for (let t = 1.1; t < 40; t += 0.1) if (doors.contact('grange', t, 1, false, false)) again++;
    expect(again).toBe(0);
  });

  it('sounds again when the neighbour himself reaches a door already taken', () => {
    const doors = new DoorAlerts();
    expect(doors.contact('portail', 0, 2, false, false)).toBe(true);
    expect(doors.contact('portail', 5, 3, true, false)).toBe(true);
    expect(doors.contact('portail', 6, 3, true, false)).toBe(false);
  });

  it('re-arms once a door has stood empty, not on a gap between two blows', () => {
    const doors = new DoorAlerts();
    doors.contact('verger', 0, 1, false, false);
    doors.contact('verger', 1, 0, false, false);
    expect(doors.contact('verger', 1 + DOOR_REARM_SECONDS / 2, 1, false, false)).toBe(false);
    doors.contact('verger', 3, 0, false, false);
    doors.contact('verger', 3 + DOOR_REARM_SECONDS, 0, false, false);
    expect(doors.contact('verger', 3.1 + DOOR_REARM_SECONDS, 1, false, false)).toBe(true);
  });

  it('uses up a contact the monitor shows: switching away from it is not news', () => {
    const doors = new DoorAlerts();
    expect(doors.contact('arriere', 0, 1, false, true)).toBe(false);
    expect(doors.contact('arriere', 0.5, 1, false, false)).toBe(false);
  });
});

describe('banners', () => {
  const ban = (text: string, urgent = false) => ({ text, kind: '' as const, urgent });

  it('puts up one at a time, what can be acted on first', () => {
    const queue = new BannerQueue();
    queue.push(ban('Le Tondeur'), 0);
    expect(queue.next(0)?.text).toBe('Le Tondeur');
    queue.push(ban('De retour au poste.'), 0.2);
    queue.push(ban('Couloir de tonte', true), 0.3);
    expect(queue.next(0.5)).toBeNull();
    expect(queue.next(BANNER.minShow)?.text).toBe('Couloir de tonte');
    expect(queue.next(BANNER.minShow * 2)?.text).toBe('De retour au poste.');
    expect(queue.next(BANNER.minShow * 3)).toBeNull();
  });

  it('drops old news and repeats', () => {
    const queue = new BannerQueue();
    queue.push(ban('Ils sont entrés'), 0);
    queue.next(0);
    queue.push(ban('Ils sont entrés'), 0.5);
    expect(queue.queued).toBe(0);
    queue.push(ban('Renforts'), 0.6);
    queue.push(ban('Renforts'), 0.7);
    expect(queue.queued).toBe(1);
    expect(queue.next(0.6 + BANNER.maxWait + 0.1)).toBeNull();
  });

  it('frees the monitor when the banner ends on its own', () => {
    const queue = new BannerQueue();
    queue.push(ban('Aube'), 0);
    queue.next(0);
    expect(queue.next(BANNER.life)).toBeNull();
    expect(queue.current).toBeNull();
  });
});

describe('voice lines in one batch of events', () => {
  it('never starts a line a later one of the same batch would cut', () => {
    // vo_breach (interrupting), then the shotgun line (interrupting): the shotgun line is tried first.
    expect(voiceOrder([{ interrupt: true }, { interrupt: true }])[0]).toBe(1);
    // A polite line before an interrupting one waits behind it.
    expect(voiceOrder([{ interrupt: false }, { interrupt: true }, { interrupt: false }])).toEqual([1, 0, 2]);
    expect(voiceOrder([])).toEqual([]);
  });
});

describe('asides kept for a breath', () => {
  it('holds them through an assault and says them one at a time once the yard breathes, never over another line', () => {
    const lines = new BreathLines();
    lines.hold('praise', 10, 25);
    lines.hold('vo_trap_broken', 12, Infinity);
    lines.hold('praise', 13, 25);
    expect(lines.waiting).toBe(2);
    expect(lines.next(20, false, false)).toBeNull();
    expect(lines.next(30, true, true)).toBeNull();
    expect(lines.next(30, true, false)?.id).toBe('praise');
    expect(lines.next(30.1, true, false)?.id).toBe('vo_trap_broken');
    expect(lines.next(31, true, false)).toBeNull();
  });

  it('drops a stale aside unsaid, but keeps one that still says something true', () => {
    const lines = new BreathLines();
    lines.hold('praise', 0, 25);
    lines.hold('vo_trap_broken', 0, Infinity);
    expect(lines.next(40, false, false)).toBeNull();
    expect(lines.waiting).toBe(1);
    expect(lines.next(90, true, false)?.id).toBe('vo_trap_broken');
  });

  it('says a line of the story ahead of the asides already waiting for the breath', () => {
    const lines = new BreathLines();
    lines.hold('praise', 10, 25);
    lines.hold('vo_herd_yard', 12, Infinity, true);
    lines.hold('vo_ebb_1', 12, 11);
    expect(lines.next(13, true, false)?.id).toBe('vo_herd_yard');
    expect(lines.next(18, true, false)?.id).toBe('praise');
    expect(lines.next(21, true, false)?.id).toBe('vo_ebb_1');
  });
});
