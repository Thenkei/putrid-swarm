import { describe, expect, it } from 'vitest';
import { ONE_HAND } from '../src/core/data/desk';
import { newGame } from '../src/core/game';
import { ENTRIES, LANES } from '../src/core/map';
import { DESK_RECOVERY_SECONDS, HOUSE_FACED, HOUSE_RETURN_SECONDS, HOUSE_WATCH_SECONDS, NightSim, type SimEvent } from '../src/core/night';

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
    expect(sim.corridorStatus?.ready).toBe(2);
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

  it('lets nobody stand in an open doorway: all eight walk in, and he holds the corridor until the last one is down', () => {
    const sim = atOpenDoor(8, 100, 20);
    const damage = sim.enemies[0]!.def.houseDamage;
    // The eight put at the door, not whoever the night brings meanwhile.
    const standing = () => sim.enemies.filter(e => e.alive && e.id >= 100 && e.id < 108).length;
    advance(sim, tick);
    // One paid to get in and brought him down; two more found him in the corridor. He cannot face more than three at
    // once, so the other five paid the house too. Nobody waits outside, and nobody waits for a later sortie.
    expect(standing()).toBe(0);
    expect(sim.intrudersInside).toBe(0);
    expect(sim.intrudersFaced).toBe(8);
    expect(sim.houseHp).toBe(100 - 6 * damage);
    // A blast each at the pump's pace, then the stairs: the desk knows how long that is.
    const whole = 2.5 + 7 * .85 + .75;
    expect(sim.deskReturnIn).toBeCloseTo(whole, 1);
    const started = sim.firstHouseDefense!.started;
    const events = advance(sim, whole - .2);
    expect(sim.awayFromDesk).toBe(true);
    expect(events.filter(e => e.type === 'house_shot').map(e => e.showAt! - started))
      .toEqual(Array.from({ length: 8 }, (_, i) => expect.closeTo(2.5 + i * .85, 1)));
    expect(events.filter(e => e.type === 'house_defense')).toHaveLength(0);
    expect(advance(sim, .4).filter(e => e.type === 'desk_return')).toHaveLength(1);
    expect(sim.shells).toBe(12);
    expect(sim.houseHp).toBe(100 - 6 * damage);
    expect(sim.report()).toMatchObject({ shellsFired: 8, indoorKills: 8 });
  });

  it('meets in the corridor whoever walks in while he is down there: a shell, not the house', () => {
    const sim = atOpenDoor(1, 100, 20);
    const entrant = { ...sim.enemies[0]! };
    const damage = entrant.def.houseDamage;
    advance(sim, 3);
    expect(sim.shells).toBe(19);
    // The pump is being worked as the second comes through the door: his blast waits for it, 0.85 s after the first.
    sim.enemies.push({ ...entrant, id: 300 });
    const second = advance(sim, .5);
    expect(second.some(e => e.type === 'entered')).toBe(false);
    expect(second.filter(e => e.type === 'house_shot')).toHaveLength(1);
    expect(sim.intrudersFaced).toBe(0);
    // He has turned for the stairs. The third brings him back: shot as he comes through the door, and the desk waits.
    advance(sim, 1.2);
    expect(sim.awayFromDesk).toBe(true);
    sim.enemies.push({ ...entrant, id: 301 });
    expect(advance(sim, 2 * tick).filter(e => e.type === 'house_shot')).toHaveLength(1);
    expect(sim.deskReturnIn).toBeCloseTo(.75, 1);
    // Past the time a sortie of three takes.
    expect(advance(sim, .5).some(e => e.type === 'desk_return')).toBe(false);
    expect(advance(sim, .4).some(e => e.type === 'desk_return')).toBe(true);
    expect(sim.houseHp).toBe(100 - damage);
    expect(sim.report()).toMatchObject({ shellsFired: 3, indoorKills: 3 });
  });

  it('holds an empty corridor for whoever is walking up to the open door, and he costs a shell, not the house', () => {
    const sim = atOpenDoor(1, 100, 20);
    const entrant = { ...sim.enemies[0]! };
    const damage = entrant.def.houseDamage;
    advance(sim, 4.2);
    // The corridor is empty and he would be at the desk in a moment; one more is on the path, three cells from the door.
    const path = LANES.verger.at(-4)!;
    sim.enemies.push({ ...entrant, id: 300, x: path.x + .5, y: path.y + .5 });
    const held = advance(sim, 1.3);
    expect(held.some(e => e.type === 'desk_return')).toBe(false);
    expect(sim.awayFromDesk).toBe(true);
    expect(sim.holdingCorridor).toBe(true);
    // The stairs are still ahead of him: the desk does not count down to nothing while he waits.
    expect(sim.deskReturnIn).toBeGreaterThanOrEqual(.75);
    const rest = advance(sim, 3);
    expect(rest.some(e => e.type === 'entered')).toBe(false);
    expect(rest.filter(e => e.type === 'house_shot')).toHaveLength(1);
    expect(rest.filter(e => e.type === 'desk_return')).toHaveLength(1);
    expect(sim.houseHp).toBe(100 - damage);
    expect(sim.report()).toMatchObject({ shellsFired: 2, indoorKills: 2 });
  });

  it('does not keep the desk empty for someone who dawdles on the doorstep: a few seconds, then the stairs', () => {
    const sim = atOpenDoor(1, 100, 20);
    const entrant = { ...sim.enemies[0]! };
    const damage = entrant.def.houseDamage;
    // Two cells from the open door, in a net that will not let go of him.
    const path = LANES.verger.at(-3)!;
    const caught = { ...entrant, id: 300, x: path.x + .5, y: path.y + .5, nettedFor: 600 };
    sim.enemies.push(caught);
    // The one in the corridor went down 2.5 s after he got up: he watches the door from then.
    advance(sim, 2.5 + HOUSE_WATCH_SECONDS - .2);
    expect(sim.awayFromDesk).toBe(true);
    expect(sim.holdingCorridor).toBe(true);
    expect(advance(sim, 1.2).filter(e => e.type === 'desk_return')).toHaveLength(1);
    expect(sim.report().indoorKills).toBe(1);
    // Out of the net on his breath: that one pays the house and waits in there, as anyone met by nobody does.
    caught.nettedFor = 0;
    const late = advance(sim, 3);
    expect(late.filter(e => e.type === 'entered')).toHaveLength(1);
    expect(late.some(e => e.type === 'house_defense')).toBe(false);
    expect(sim.intrudersInside).toBe(1);
    expect(sim.houseHp).toBe(100 - 2 * damage);
  });

  it('cuts his breath short once three wait in the house, and goes down for all of them', () => {
    const sim = atOpenDoor(1);
    const entrant = { ...sim.enemies[0]! };
    const damage = entrant.def.houseDamage;
    advance(sim, HOUSE_RETURN_SECONDS + .1);
    // Two get in on his breath: they pay the house and wait, and he gets his breath back.
    sim.enemies.push({ ...entrant, id: 300 }, { ...entrant, id: 301 });
    expect(advance(sim, 1).some(event => event.type === 'house_defense')).toBe(false);
    expect(sim.intrudersInside).toBe(2);
    expect(sim.sortieIn).toBeGreaterThan(DESK_RECOVERY_SECONDS - 1.5);
    // A third: as many as he faces at once. He goes down, breath or not.
    expect(HOUSE_FACED).toBe(3);
    sim.enemies.push({ ...entrant, id: 302 });
    expect(advance(sim, tick).filter(event => event.type === 'house_defense')).toHaveLength(1);
    expect(sim.intrudersInside).toBe(0);
    expect(sim.intrudersFaced).toBe(3);
    expect(sim.houseHp).toBe(100 - 4 * damage);
    const sortie = advance(sim, HOUSE_RETURN_SECONDS + .1);
    expect(sortie.filter(event => event.type === 'house_shot')).toHaveLength(3);
    expect(sortie.filter(event => event.type === 'desk_return')).toHaveLength(1);
  });

  it('never leaves a queue in the doorway while he is out: all of them get in, wait, and one sortie answers them', () => {
    const sim = atOpenDoor(6, 100, 20);
    const damage = sim.enemies[0]!.def.houseDamage;
    // Out with the crossbow or on the porch for as long as he likes: this used to freeze the last three on the doorstep.
    expect(advance(sim, 20, true).some(event => event.type === 'house_defense')).toBe(false);
    expect(sim.enemies.filter(e => e.alive && e.id >= 100 && e.id < 106)).toHaveLength(0);
    expect(sim.intrudersInside).toBe(6);
    expect(sim.houseHp).toBe(100 - 6 * damage);
    // More than he faces at once: nothing but the outing keeps him, so the desk shows no countdown.
    expect(sim.sortieIn).toBe(0);
    const events = advance(sim, 2.5 + 5 * .85 + .75 + .2);
    expect(events.filter(event => event.type === 'house_defense')).toHaveLength(1);
    expect(events.filter(event => event.type === 'house_shot')).toHaveLength(6);
    expect(events.filter(event => event.type === 'desk_return')).toHaveLength(1);
    expect(sim.intrudersInside).toBe(0);
    expect(sim.houseHp).toBe(100 - 6 * damage);
  });

  it('loses the house when the gun goes empty with someone still in the corridor', () => {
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

  it('does not hold the corridor past dawn: the night ends when the last one in the house is down', () => {
    const sim = atOpenDoor(1, 100, 20);
    const entrant = { ...sim.enemies[0]! };
    // One more on the doorstep, held in a net: before dawn he would keep him down there a few seconds.
    const path = LANES.verger.at(-3)!;
    sim.enemies.push({ ...entrant, id: 300, x: path.x + .5, y: path.y + .5, nettedFor: 600 });
    sim.dawnAt = sim.time + 1;
    const events = advance(sim, HOUSE_RETURN_SECONDS + .1);
    expect(events.filter(event => event.type === 'house_shot')).toHaveLength(1);
    expect(events.filter(event => event.type === 'desk_return')).toHaveLength(1);
    advance(sim, 3);
    expect(sim.outcome).toBe('survived');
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
