import { describe, expect, it } from 'vitest';
import { ONE_HAND } from '../src/core/data/desk';
import { newGame } from '../src/core/game';
import { ENTRIES } from '../src/core/map';
import { DESK_RECOVERY_SECONDS, HOUSE_RETURN_SECONDS, NightSim, type SimEvent } from '../src/core/night';

const tick = 1 / 60;
function advance(sim: NightSim, seconds: number, outside = false): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < Math.ceil(seconds / tick); i++) {
    sim.step(tick, outside);
    events.push(...sim.drainEvents());
  }
  return events;
}

function atOpenDoor(count: number, hp = 100, shells?: number) {
  const sim = new NightSim(1, { ...newGame(3).yard, houseHp: hp }, 3, null, ONE_HAND, null, null, null, shells);
  advance(sim, (sim.secondsToNextSpawn() ?? 0) + tick);
  const actor = sim.enemies[0]!;
  sim.enemies.length = 0;
  const sector = 'verger';
  sim.barricades[sector].hp = 0;
  const { x, y } = ENTRIES[sector];
  for (let id = 0; id < count; id++) {
    sim.enemies.push({ ...actor, id: 100 + id, target: sector, x: x + .5, y: y + .5 });
  }
  sim.drainEvents();
  return sim;
}

describe('inside the house', () => {
  it('records a working feed when the entry camera is dark and assigns sound only to a real shot', () => {
    const sim = atOpenDoor(1);
    sim.cameraLost = 'verger';
    sim.act({ kind: 'look', sector: 'grange' });
    advance(sim, tick);
    const take = sim.firstHouseDefense!;
    expect(take.sector).toBe('verger');
    expect(take.feed).toBe(sim.camera);
    expect(take.feed).not.toBe('verger');
    const shots = advance(sim, HOUSE_RETURN_SECONDS + tick).filter(event => event.type === 'house_shot');
    // One blast puts one down (core/shells.ts): 2.5 s after he got up.
    expect(shots).toHaveLength(1);
    expect(shots[0]!.showAt! - take.started).toBeCloseTo(2.5, 1);
  });

  it('stops three entrants with three timed shots, holds the manual controls and returns them', () => {
    const sim = atOpenDoor(3);
    const log = sim.devices.find(d => d.type === 'log')!;
    const damage = sim.enemies[0]!.def.houseDamage;
    sim.act({ kind: 'look', sector: 'grange' });
    expect(sim.act({ kind: 'key', slot: 0 })).toBe('waiting');
    const start = advance(sim, tick);
    expect(start.filter(e => e.type === 'house_defense')).toHaveLength(1);
    expect(sim.houseHp).toBe(100 - damage);
    expect(sim.camera).toBe('verger');
    expect(sim.firstHouseDefense).toEqual({ kind: 'defense', sector: 'verger', feed: 'verger', started: sim.time });
    expect(sim.handView()?.queue).toHaveLength(0);
    expect(sim.act({ kind: 'fire', deviceId: log.id })).toBe('refused');
    expect(sim.trigger(log.id)).toEqual({ ok: false, error: 'away' });
    expect(sim.launchMoped('portail')).toBe(false);
    expect(advance(sim, 2).filter(e => e.type === 'house_shot')).toHaveLength(0);
    expect(sim.deskReturnIn).toBeCloseTo(HOUSE_RETURN_SECONDS - 2 - tick, 1);
    const rest = advance(sim, HOUSE_RETURN_SECONDS - 2 + tick);
    expect(rest.filter(e => e.type === 'house_shot')).toHaveLength(3);
    expect(rest.filter(e => e.type === 'desk_return')).toHaveLength(1);
    expect(sim.awayFromDesk).toBe(false);
    expect(sim.trigger(log.id).ok).toBe(true);
    expect(sim.report().indoorKills).toBe(3);
    expect(sim.report().kills.shambler).toBe(3);
    expect(sim.report().traps[log.id]?.kills).toBe(0);
  });

  it('keeps damage for excess entrants and lets automatic traps run during the sortie', () => {
    const sim = atOpenDoor(4);
    const actor = sim.enemies[0]!;
    const spikes = sim.devices.find(d => d.type === 'spikes')!;
    advance(sim, tick);
    expect(sim.houseHp).toBe(100 - 2 * actor.def.houseDamage);
    for (let id = 0; id < 4; id++) {
      sim.enemies.push({ ...actor, alive: true, id: 200 + id, target: 'portail', x: spikes.x + .5, y: spikes.y + .5 });
    }
    expect(advance(sim, .15).some(e => e.type === 'trigger' && e.auto)).toBe(true);
    expect(sim.awayFromDesk).toBe(true);
  });

  it('gives the operator his breath at the desk, then sends him down for whoever got in meanwhile', () => {
    const sim = atOpenDoor(1);
    const entrant = { ...sim.enemies[0]! };
    const damage = entrant.def.houseDamage;
    advance(sim, HOUSE_RETURN_SECONDS + .1);
    expect(sim.report().indoorKills).toBe(1);
    expect(sim.intrudersInside).toBe(0);
    sim.enemies.push({ ...entrant, id: 300 });
    // He is getting his breath back: the one who gets in costs the house and waits in there.
    expect(advance(sim, tick).some(event => event.type === 'house_defense')).toBe(false);
    expect(sim.awayFromDesk).toBe(false);
    expect(sim.houseHp).toBe(100 - 2 * damage);
    expect(sim.intrudersInside).toBe(1);
    expect(sim.sortieIn).toBeCloseTo(DESK_RECOVERY_SECONDS - .1, 1);
    // Nobody else comes: he still goes down for that one when his breath is back, and it costs its shell.
    const wait = advance(sim, DESK_RECOVERY_SECONDS - .3);
    expect(wait.some(event => event.type === 'house_defense')).toBe(false);
    expect(advance(sim, .4).filter(event => event.type === 'house_defense')).toHaveLength(1);
    expect(sim.intrudersInside).toBe(0);
    expect(sim.sortieIn).toBe(0);
    expect(advance(sim, HOUSE_RETURN_SECONDS).filter(event => event.type === 'house_shot')).toHaveLength(1);
    expect(sim.report().indoorKills).toBe(2);
    expect(sim.houseHp).toBe(100 - 2 * damage);
  });

  it('lets three wait in the house and keeps the rest on the doorstep, then leaves nobody in there unshot', () => {
    const sim = atOpenDoor(8, 100, 20);
    const damage = sim.enemies[0]!.def.houseDamage;
    // The eight put at the door, not whoever the night brings meanwhile.
    const standing = () => sim.enemies.filter(e => e.alive && e.id >= 100 && e.id < 108).length;
    advance(sim, tick);
    // One paid to get in and two were met in the corridor; three more paid and wait; the last two jam the doorway.
    expect(sim.intrudersInside).toBe(3);
    expect(standing()).toBe(2);
    expect(sim.houseHp).toBe(100 - 4 * damage);
    const cycle = HOUSE_RETURN_SECONDS + DESK_RECOVERY_SECONDS;
    advance(sim, HOUSE_RETURN_SECONDS + .2);
    // Still his breath: the house is as full as it was, and the two outside are where a trap can reach them.
    expect(sim.intrudersInside).toBe(3);
    expect(standing()).toBe(2);
    expect(sim.shells).toBe(17);
    advance(sim, cycle);
    // He went down for the three; the doorway emptied behind them, into a corridor he had already left.
    expect(sim.shells).toBe(14);
    expect(standing()).toBe(0);
    expect(sim.intrudersInside).toBe(2);
    advance(sim, cycle);
    expect(sim.intrudersInside).toBe(0);
    expect(sim.shells).toBe(12);
    expect(sim.report()).toMatchObject({ shellsFired: 8, indoorKills: 8 });
  });

  it('loses the house when he comes back up empty and someone is still in there', () => {
    const sim = atOpenDoor(4, 100, 3);
    const events = advance(sim, HOUSE_RETURN_SECONDS + .2);
    expect(events.filter(event => event.type === 'house_shot')).toHaveLength(3);
    expect(events.some(event => event.type === 'house_dry')).toBe(true);
    advance(sim, 3);
    expect(sim.outcome).toBe('overrun');
    expect(sim.report()).toMatchObject({ dry: true, shellsFired: 3 });
  });

  it('does not call the night held while someone is in the house: he goes down at once when the yard is clear', () => {
    const sim = atOpenDoor(1);
    const entrant = { ...sim.enemies[0]! };
    advance(sim, HOUSE_RETURN_SECONDS + .1);
    sim.enemies.push({ ...entrant, id: 300 });
    advance(sim, tick);
    expect(sim.intrudersInside).toBe(1);
    // Nothing else is coming tonight.
    const internals = sim as unknown as { pending: unknown[]; launched: number; waveCount: number };
    internals.pending.length = 0;
    internals.launched = internals.waveCount;
    sim.enemies.length = 0;
    const events = advance(sim, 4);
    expect(sim.outcome).toBe('ongoing');
    // The breath is cut short: there is nothing left to watch from the desk.
    expect(events.some(event => event.type === 'house_defense')).toBe(true);
    advance(sim, HOUSE_RETURN_SECONDS + 3);
    expect(sim.outcome).toBe('survived');
    expect(sim.report().indoorKills).toBe(2);
  });

  it('keeps a fatal intrusion and a hero already outside on their own paths', () => {
    const fatal = atOpenDoor(1, 1);
    expect(advance(fatal, tick).some(e => e.type === 'house_defense')).toBe(false);
    expect(fatal.outcome).toBe('overrun');
    const outside = atOpenDoor(2);
    const damage = outside.enemies[0]!.def.houseDamage;
    expect(advance(outside, tick, true).some(e => e.type === 'house_defense')).toBe(false);
    expect(outside.houseHp).toBe(100 - 2 * damage);
    // Out with the crossbow, he heard nothing; back in, he goes down for both.
    expect(outside.intrudersInside).toBe(2);
    expect(advance(outside, tick).some(e => e.type === 'house_defense')).toBe(true);
    expect(advance(outside, HOUSE_RETURN_SECONDS).filter(e => e.type === 'house_shot')).toHaveLength(2);
  });
});
