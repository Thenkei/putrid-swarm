import { describe, expect, it } from 'vitest';
import { boltsLeft, QUIVER, spendBolt, takeCrossbow } from '../src/core/crossbow';
import { boltTargets, COCK_LATCH, OPENINGS, SORTIE, sillOf, sortieRefusal } from '../src/core/crossbow-night';
import { cyclePick, firstPick, pickable, pickAt, pickOrder, SHOULDER_SECONDS, standIn, Trip, tripCockSoundAt, tripSeconds, type SightBody, type TripEvent } from '../src/core/crossbow-pick';
import { LOCATIONS } from '../src/core/data/locations';
import { newGame } from '../src/core/game';
import { GRID_H, GRID_W, sectorOf } from '../src/core/map';
import { NEIGHBOUR_BOLTS, NightSim, type BoltHit, type Enemy } from '../src/core/night';
import { SECTOR_IDS, type GameState, type SectorId, type YardState } from '../src/core/types';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';
import { pickTickAt, spreadTicks, TICK_WIDTH } from '../src/render/crossbow-sight';

const STEP = 1 / 60;
const CASE = LOCATIONS.garage.spots.findIndex(spot => spot.key === 'crossbow');

function bareYard(seed = 11): YardState {
  const yard = newGame(seed).yard;
  const barricades = Object.fromEntries(SECTOR_IDS.map(s => [s, { ...yard.barricades[s], hp: 100000 }])) as YardState['barricades'];
  return { ...yard, devices: [], barricades, houseHp: 100000 };
}

function armed(): GameState {
  const base = newGame(7);
  const garage = { ...base.locations.garage, searched: [CASE] };
  return takeCrossbow({ ...base, locations: { ...base.locations, garage } });
}

const inSector = (sector: SectorId) => (x: number, y: number) => sectorOf(Math.floor(x), Math.floor(y)) === sector;

/** Cells of that side well out from the sill, nearest the sill first: nobody standing there can push a door shut on him. */
function cellsOut(sector: SectorId): { x: number; y: number; d: number }[] {
  const sill = sillOf(sector);
  const cells: { x: number; y: number; d: number }[] = [];
  for (let y = 0; y < GRID_H; y++) for (let x = 0; x < GRID_W; x++) {
    const d = Math.hypot(x + 0.5 - sill.x, y + 0.5 - sill.y);
    if (sectorOf(x, y) === sector && d > 3.5 && d < 7) cells.push({ x: x + 0.5, y: y + 0.5, d });
  }
  if (cells.length < 3) throw new Error(`no cells out on ${sector}`);
  return cells.sort((a, b) => a.d - b.d);
}
const outThere = (sector: SectorId, n = 0) => {
  const cell = cellsOut(sector)[n * 4]!;
  return { x: cell.x, y: cell.y };
};

/** A night with `n` ordinary infected standing still out on that side, nearest the sill first, and nobody else on the lot. */
function crowd(sector: SectorId, n: number, night = 3): { sim: NightSim; them: Enemy[] } {
  const sim = new NightSim(night, bareYard(), 11);
  while (sim.enemies.filter(e => e.alive && !e.def.boss).length < n) { sim.step(STEP); sim.drainEvents(); }
  const them = sim.enemies.filter(e => e.alive && !e.def.boss).slice(0, n);
  them.forEach((e, i) => Object.assign(e, outThere(sector, i), { stunnedFor: 1e6, crawlDepth: 0 }));
  for (const other of sim.enemies) if (!them.includes(other)) other.alive = false;
  return { sim, them };
}

/** A night with somebody standing still, out on that side, for the bolt to be for. */
function standing(sector: SectorId, night = 3): { sim: NightSim; e: Enemy } {
  const { sim, them } = crowd(sector, 1, night);
  return { sim, e: them[0]! };
}

/** Night 5 with la Factrice standing on that side, and `n` ordinary infected out there beside her. */
function withFactrice(sector: SectorId, n: number): { sim: NightSim; factrice: Enemy; them: Enemy[] } {
  const sim = new NightSim(5, bareYard(), 11);
  while (!(sim.enemies.some(e => e.alive && e.type === 'mail') && sim.enemies.filter(e => e.alive && !e.def.boss).length >= n)) { sim.step(STEP); sim.drainEvents(); }
  const factrice = sim.enemies.find(e => e.alive && e.type === 'mail')!;
  const them = sim.enemies.filter(e => e.alive && !e.def.boss).slice(0, n);
  Object.assign(factrice, outThere(sector, 0), { stunnedFor: 1e6 });
  them.forEach((e, i) => Object.assign(e, outThere(sector, i + 1), { stunnedFor: 1e6, crawlDepth: 0 }));
  for (const other of sim.enemies) if (other !== factrice && !them.includes(other)) other.alive = false;
  return { sim, factrice, them };
}

/** Nobody but `keep` on the lot: whoever else the night sends in is dropped as he comes, so no newcomer takes a bolt meant for the test. */
const onlyThese = (keep: readonly Enemy[]) => (sim: NightSim) => {
  for (const e of sim.enemies) if (e.alive && !keep.includes(e)) e.alive = false;
};

/** Runs one trip as the desk would, the night stepped with nobody at it while he is out. */
function runTrip(sim: NightSim, trip: Trip, shoot: (id: number) => BoltHit = id => sim.boltKill(id), each?: (sim: NightSim) => void) {
  const at: Partial<Record<TripEvent, number>> = {};
  const into: number[] = [];
  const counted = (id: number) => { into.push(id); return shoot(id); };
  while (trip.away) {
    sim.step(STEP, trip.away);
    sim.drainEvents();
    each?.(sim);
    const event = trip.tick(sim, counted);
    if (event) at[event] ??= sim.time - trip.started;
  }
  return { at, shots: into.length, into };
}

describe('no choice of mode', () => {
  it('the title screen no longer names the crossbow among its options', () => {
    for (const strings of [fr, en]) {
      expect('crossbow' in strings.title).toBe(false);
      expect('crossbowMode' in strings.title).toBe(false);
    }
  });
});

describe('who can be picked', () => {
  it('whatever a bolt can take on the side the camera shows, and nobody on another side', () => {
    const sim = new NightSim(3, bareYard(), 11);
    while (sim.enemies.filter(e => e.alive).length < 4) { sim.step(STEP); sim.drainEvents(); }
    for (const sector of SECTOR_IDS) {
      const ids = pickable(sim, inSector(sector));
      expect(ids).toEqual(boltTargets(sim, inSector(sector)));
      for (const id of ids) {
        const e = sim.enemies.find(e => e.id === id)!;
        expect(e.alive).toBe(true);
        expect(sectorOf(Math.floor(e.x), Math.floor(e.y))).toBe(sector);
      }
    }
  });

  it('a neighbour with one bolt in him can be picked again; with his count, never', () => {
    const sim = new NightSim(5, bareYard(), 11);
    while (!sim.enemies.some(e => e.alive && e.type === 'mail')) { sim.step(STEP); sim.drainEvents(); }
    const factrice = sim.enemies.find(e => e.alive && e.type === 'mail')!;
    const side = inSector(sectorOf(Math.floor(factrice.x), Math.floor(factrice.y)));
    expect(pickable(sim, side)).toContain(factrice.id);
    sim.boltKill(factrice.id);
    expect(pickable(sim, side)).toContain(factrice.id);
    sim.boltKill(factrice.id);
    expect(factrice.bolt?.hits).toBe(NEIGHBOUR_BOLTS);
    expect(pickable(sim, () => true)).not.toContain(factrice.id);
  });

  it('offers first the one nearest the sill, and follows the pointer with some slack, the one in front when two overlap', () => {
    const { sim, them } = crowd('portail', 2);
    expect(firstPick(sim, them.map(e => e.id), 'portail')).toBe(them[0]!.id);
    expect(firstPick(sim, [them[1]!.id], 'portail')).toBe(them[1]!.id);
    expect(firstPick(sim, [], 'portail')).toBeNull();
    const bodies: SightBody[] = [{ id: 1, x: 100, y: 200, w: 24, h: 50 }, { id: 2, x: 300, y: 210, w: 24, h: 50 }, { id: 3, x: 200, y: 190, w: 24, h: 50 }];
    expect(pickAt({ x: 100, y: 180 }, bodies, 30)).toBe(1);
    // Beside the figure, still near his chest.
    expect(pickAt({ x: 125, y: 172 }, bodies, 30)).toBe(1);
    expect(pickAt({ x: 160, y: 60 }, bodies, 30)).toBeNull();
    const overlapping = [{ id: 1, x: 100, y: 200, w: 30, h: 60 }, { id: 2, x: 110, y: 220, w: 30, h: 60 }];
    expect(pickAt({ x: 105, y: 180 }, overlapping, 0)).toBe(2);
    expect(pickAt({ x: 95, y: 150 }, overlapping, 0)).toBe(1);
  });
});

describe('a crowd at a door', () => {
  const at = (id: number, x: number): SightBody => ({ id, x, y: 300, w: 24, h: 50 });

  it('← → walk the marks left to right as they stood when offered', () => {
    const order = pickOrder([], [at(4, 300), at(9, 100), at(2, 200)]);
    expect(order).toEqual([9, 2, 4]);
    expect(cyclePick(order, null, 1)).toBe(9);
    expect(cyclePick(order, null, -1)).toBe(4);
    expect(cyclePick(order, 9, 1)).toBe(2);
    expect(cyclePick(order, 4, 1)).toBe(9);
    expect(cyclePick(order, 9, -1)).toBe(4);
    expect(cyclePick([], 9, 1)).toBeNull();
    // Standing on the same spot, they still have an order: by entry.
    expect(pickOrder([], [at(7, 150), at(3, 150), at(5, 150)])).toEqual([3, 5, 7]);
  });

  it('keeps that order while they shuffle, drops whoever left, and slots a newcomer in where he stands', () => {
    const first = pickOrder([], [at(1, 100), at(2, 200), at(3, 300)]);
    // 1 and 3 have crossed: the order the player is stepping through does not jump.
    const shuffled = pickOrder(first, [at(1, 320), at(2, 200), at(3, 90)]);
    expect(shuffled).toEqual([1, 2, 3]);
    expect(cyclePick(shuffled, 1, 1)).toBe(2);
    // 2 fell; 4 walked in between the other two, as they now stand.
    expect(pickOrder(shuffled, [at(1, 320), at(3, 90), at(4, 250)])).toEqual([4, 1, 3]);
    expect(pickOrder(shuffled, [])).toEqual([]);
  });

  it('their ticks stand over each head, and in a row where they huddle, in the order the arrows walk, none on another', () => {
    const apart = spreadTicks([{ id: 1, x: 100, y: 200 }, { id: 2, x: 300, y: 180 }], [1, 2]);
    expect(apart.get(1)).toEqual({ x: 100, y: 200 });
    expect(apart.get(2)).toEqual({ x: 300, y: 180 });
    // Three on one spot at the door and a fourth close by: one row over the huddle.
    const huddle = spreadTicks([{ id: 7, x: 314, y: 222 }, { id: 3, x: 314, y: 222 }, { id: 5, x: 314, y: 210 }, { id: 9, x: 322, y: 230 }], [3, 5, 7, 9]);
    const row = [3, 5, 7, 9].map(id => huddle.get(id)!);
    for (let i = 1; i < row.length; i++) expect(row[i]!.x - row[i - 1]!.x).toBeGreaterThan(TICK_WIDTH);
    expect(new Set(row.map(p => p.y))).toEqual(new Set([210]));
    expect((row[0]!.x + row[3]!.x) / 2).toBeCloseTo((314 * 3 + 322) / 4);
    for (const [id, point] of huddle) expect(pickTickAt({ x: point.x, y: point.y - 6 }, huddle)).toBe(id);
    expect(pickTickAt({ ...row[0]!, y: row[0]!.y - 16 }, huddle)).toBeNull();
  });

  it('a camera crowd of ordinary infected is all pickable, each once', () => {
    const { sim, them } = crowd('portail', 4);
    expect(pickable(sim, inSector('portail')).sort()).toEqual(them.map(e => e.id).sort());
  });
});

describe('a trip for one bolt', () => {
  it('by a door: 2.5 s out, the bolt, 2.5 s back; by a window: 3.5 s out, the bolt, 4 s back', () => {
    for (const sector of SECTOR_IDS) {
      const opening = OPENINGS[sector];
      const { sim, e } = standing(sector);
      const trip = new Trip(sim, sector, e.id, false, inSector(sector));
      const { at, shots } = runTrip(sim, trip);
      expect(at.arrived, sector).toBeCloseTo(SORTIE[opening].reach, 1);
      expect(at.shot, sector).toBeCloseTo(SORTIE[opening].reach + SHOULDER_SECONDS, 1);
      expect(at.home, sector).toBeCloseTo(tripSeconds(opening, false), 1);
      expect(at.retargeted).toBeUndefined();
      expect(shots).toBe(1);
      expect(trip.hit).toBe('killed');
      expect(e.alive).toBe(false);
    }
    expect(tripSeconds('door', false)).toBeCloseTo(2.5 + SHOULDER_SECONDS + 2.5);
    expect(tripSeconds('window', false)).toBeCloseTo(3.5 + SHOULDER_SECONDS + 4);
  });

  it('with one arm the bolt waits for the stirrup at a door; at a window it is cocked before the shutter is off', () => {
    const door = standing('portail');
    const byDoor = runTrip(door.sim, new Trip(door.sim, 'portail', door.e.id, true, inSector('portail')));
    expect(byDoor.at.shot).toBeCloseTo(SORTIE.cockOneArm, 1);
    expect(byDoor.at.home).toBeCloseTo(SORTIE.cockOneArm + SORTIE.door.back, 1);
    expect(tripSeconds('door', true)).toBeCloseTo(SORTIE.cockOneArm + SORTIE.door.back);
    const win = standing('verger');
    const byWindow = runTrip(win.sim, new Trip(win.sim, 'verger', win.e.id, true, inSector('verger')));
    expect(byWindow.at.shot).toBeCloseTo(SORTIE.window.reach + SHOULDER_SECONDS, 1);
    expect(tripSeconds('window', true)).toBe(tripSeconds('window', false));
  });

  it('the cocking is heard on the way out, its latch landing as the bolt seats on the string', () => {
    const sim = new NightSim(3, bareYard(), 11);
    for (const oneArm of [false, true]) {
      const trip = new Trip(sim, 'portail', -1, oneArm, inSector('portail'));
      expect(tripCockSoundAt(oneArm) + COCK_LATCH[oneArm ? 'one' : 'two']).toBeCloseTo(trip.cockedAt - trip.started);
      expect(tripCockSoundAt(oneArm)).toBeGreaterThan(0);
    }
    expect(COCK_LATCH.two).toBeLessThan(SORTIE.cock);
    expect(COCK_LATCH.one).toBeLessThan(SORTIE.cockOneArm);
  });

  it('one bolt per trip: a neighbour who takes two needs two trips', () => {
    const { sim, factrice } = withFactrice('portail', 0);
    const first = new Trip(sim, 'portail', factrice.id, false, inSector('portail'));
    const one = runTrip(sim, first, undefined, () => Object.assign(factrice, outThere('portail')));
    expect(one.shots).toBe(1);
    expect(first.hit).toBe('planted');
    expect(factrice.alive).toBe(true);
    const second = new Trip(sim, 'portail', factrice.id, false, inSector('portail'));
    const two = runTrip(sim, second, undefined, () => Object.assign(factrice, outThere('portail')));
    expect(two.shots).toBe(1);
    expect(['marked', 'felled']).toContain(second.hit);
  });

  it('rushed at a door: pushed back in, the bar crooked, the bolt kept', () => {
    const { sim, e } = standing('arriere');
    const trip = new Trip(sim, 'arriere', e.id, false, inSector('arriere'));
    const before = sim.barricades.arriere.hp;
    const sill = sillOf('arriere');
    const r = runTrip(sim, trip, undefined, s => {
      if (trip.phase === 'sill' || s.time - trip.started > SORTIE.door.reach - 0.2) Object.assign(e, { x: sill.x + 0.3, y: sill.y - 0.3, stunnedFor: 0, nettedFor: 0 });
    });
    expect(trip.outcome).toBe('pushed');
    expect(r.shots).toBe(0);
    // The crooked bar, and whatever the one on the step does to the door after.
    expect(sim.barricades.arriere.hp).toBeLessThanOrEqual(before - SORTIE.pushLoss);
    expect(r.at.home).toBeCloseTo(SORTIE.door.reach + SORTIE.door.back, 1);
  });

  it('a window is never rushed: the one at its foot still takes the bolt', () => {
    const { sim, e } = standing('grange');
    // Right under the window, on the barn side: the window's own sill cell belongs to the back camera.
    const sill = sillOf('grange');
    Object.assign(e, { x: sill.x + 1.2, y: sill.y + 0.4 });
    expect(sectorOf(Math.floor(e.x), Math.floor(e.y))).toBe('grange');
    const trip = new Trip(sim, 'grange', e.id, false, inSector('grange'));
    const r = runTrip(sim, trip);
    expect(trip.outcome).toBe('shot');
    expect(r.shots).toBe(1);
  });

  it('nothing is spent on a bolt that finds nobody to take it: he comes back with it', () => {
    const { sim, e } = standing('portail');
    const trip = new Trip(sim, 'portail', e.id, false, inSector('portail'));
    const r = runTrip(sim, trip, () => 'none');
    expect(trip.outcome).toBe('gone');
    expect(trip.hit).toBeNull();
    expect(r.shots).toBe(1);
    expect(e.alive).toBe(true);
  });

  it('the desk answers nothing for exactly the trip, and answers again on the next step', () => {
    for (const [sector, oneArm] of [['portail', false], ['grange', true]] as const) {
      const { sim, e } = standing(sector);
      const trip = new Trip(sim, sector, e.id, oneArm, inSector(sector));
      let away = 0;
      const looks = new Set<string>();
      while (trip.away) {
        sim.step(STEP, trip.away);
        sim.drainEvents();
        trip.tick(sim, id => sim.boltKill(id));
        if (trip.away) {
          away += STEP;
          looks.add(sim.act({ kind: 'look', sector: 'verger' }));
        }
      }
      expect(looks).toEqual(new Set(['refused']));
      expect(away).toBeCloseTo(tripSeconds(OPENINGS[sector], oneArm), 1);
      sim.step(STEP, trip.away);
      expect(sim.act({ kind: 'look', sector: 'verger' })).toBe('done');
    }
  });

  it('the night ending while he is out brings him home with nothing more to do', () => {
    const { sim, e } = standing('portail');
    const trip = new Trip(sim, 'portail', e.id, false, inSector('portail'));
    sim.step(STEP, true);
    trip.tick(sim, id => sim.boltKill(id));
    sim.outcome = 'survived';
    expect(trip.tick(sim, id => sim.boltKill(id))).toBe('home');
    expect(trip.away).toBe(false);
  });

  it('says how long the desk has left to stand empty, down to nothing', () => {
    const { sim, e } = standing('portail');
    const trip = new Trip(sim, 'portail', e.id, false, inSector('portail'));
    expect(trip.remaining(sim.time)).toBeCloseTo(tripSeconds('door', false));
    let last = Infinity;
    while (trip.away) {
      sim.step(STEP, true);
      trip.tick(sim, id => sim.boltKill(id));
      const left = trip.remaining(sim.time);
      expect(left).toBeLessThanOrEqual(last + 1e-9);
      last = left;
    }
    expect(trip.remaining(sim.time)).toBe(0);
  });
});

describe('the one chosen is gone when he gets there', () => {
  it('another infected on that side takes the bolt: the nearest to the sill, turned to as he arrives', () => {
    for (const sector of ['grange', 'portail'] as const) {
      const { sim, them } = crowd(sector, 3);
      const [near, middle, far] = them as [Enemy, Enemy, Enemy];
      let state = armed();
      const trip = new Trip(sim, sector, far.id, false, inSector(sector));
      // A trap drops him on the way.
      const r = runTrip(sim, trip, id => { state = spendBolt(state); return sim.boltKill(id); }, s => { onlyThese(them)(s); if (s.time - trip.started > 1) far.alive = false; });
      const reach = SORTIE[OPENINGS[sector]].reach;
      expect(r.at.retargeted, sector).toBeCloseTo(reach, 1);
      expect(trip.turned?.from).toBe(far.id);
      expect(trip.target).toBe(near.id);
      expect(r.into).toEqual([near.id]);
      expect(trip.outcome).toBe('shot');
      // Turning to him is the shouldering he does on arriving anyway: the trip is no longer.
      expect(r.at.shot).toBeCloseTo(reach + SHOULDER_SECONDS, 1);
      expect(r.at.home).toBeCloseTo(tripSeconds(OPENINGS[sector], false), 1);
      expect(near.alive).toBe(false);
      expect(middle.alive).toBe(true);
      expect(boltsLeft(state)).toBe(QUIVER - 1);
    }
  });

  it('gone while he shoulders: he turns to the next, and the bolt waits as long again so the turn is seen', () => {
    const { sim, them } = crowd('verger', 2);
    const [near, far] = them as [Enemy, Enemy];
    const trip = new Trip(sim, 'verger', near.id, false, inSector('verger'));
    const dropAt = SORTIE.window.reach + 0.3;
    const r = runTrip(sim, trip, undefined, s => { onlyThese(them)(s); if (s.time - trip.started >= dropAt) near.alive = false; });
    expect(r.at.retargeted).toBeCloseTo(dropAt, 1);
    expect(r.at.shot).toBeCloseTo(dropAt + SHOULDER_SECONDS, 1);
    expect(r.into).toEqual([far.id]);
    expect(r.at.home).toBeCloseTo(dropAt + SHOULDER_SECONDS + SORTIE.window.back, 1);
  });

  it('walked to another side counts as gone; whoever is on another side is never the stand-in', () => {
    const { sim, them } = crowd('portail', 2);
    const [chosen, other] = them as [Enemy, Enemy];
    Object.assign(other, outThere('verger'));
    const trip = new Trip(sim, 'portail', chosen.id, false, inSector('portail'));
    const r = runTrip(sim, trip, undefined, s => { onlyThese(them)(s); Object.assign(chosen, outThere('arriere')); });
    expect(r.shots).toBe(0);
    expect(trip.outcome).toBe('gone');
    expect(chosen.alive && other.alive).toBe(true);
  });

  it('nobody left on that side: no bolt leaves, it is kept, and he comes straight back', () => {
    const { sim, e } = standing('grange');
    let state = armed();
    const trip = new Trip(sim, 'grange', e.id, false, inSector('grange'));
    const { at, shots } = runTrip(sim, trip, id => { state = spendBolt(state); return sim.boltKill(id); }, s => { onlyThese([e])(s); if (s.time - trip.started > 1) e.alive = false; });
    expect(shots).toBe(0);
    expect(boltsLeft(state)).toBe(QUIVER);
    expect(trip.outcome).toBe('gone');
    expect(at.retargeted).toBeUndefined();
    expect(at.gone).toBeCloseTo(SORTIE.window.reach, 1);
    expect(at.home).toBeCloseTo(SORTIE.window.reach + SORTIE.window.back, 1);
  });

  it('a bolt chosen for an infected never goes into a neighbour, however near she stands', () => {
    const { sim, factrice, them } = withFactrice('portail', 1);
    const chosen = them[0]!;
    expect(standIn(sim, 'portail', inSector('portail'), false)).toBe(chosen.id);
    const trip = new Trip(sim, 'portail', chosen.id, false, inSector('portail'));
    const r = runTrip(sim, trip, undefined, s => { onlyThese([factrice, chosen])(s); if (s.time - trip.started > 1) chosen.alive = false; });
    expect(r.shots).toBe(0);
    expect(trip.outcome).toBe('gone');
    expect(factrice.bolt ?? null).toBeNull();
  });

  it('a bolt chosen for a neighbour is hers or nobody’s: gone from that side, the infected beside her are left alone', () => {
    const { sim, factrice, them } = withFactrice('portail', 2);
    const trip = new Trip(sim, 'portail', factrice.id, false, inSector('portail'));
    const r = runTrip(sim, trip, undefined, s => { onlyThese([factrice, ...them])(s); Object.assign(factrice, outThere('verger')); });
    expect(r.shots).toBe(0);
    expect(trip.outcome).toBe('gone');
    expect(trip.turned).toBeNull();
    expect(them.every(e => e.alive)).toBe(true);
    // And with her count already in her, the same.
    const again = withFactrice('portail', 1);
    again.factrice.bolt = { hits: NEIGHBOUR_BOLTS, fallAt: null };
    const counted = new Trip(again.sim, 'portail', again.factrice.id, false, inSector('portail'));
    expect(runTrip(again.sim, counted).shots).toBe(0);
    expect(counted.outcome).toBe('gone');
  });

  it('a neighbour chosen and still there takes the bolt even with infected nearer the sill', () => {
    const { sim, factrice, them } = withFactrice('portail', 1);
    Object.assign(them[0]!, outThere('portail', 0));
    Object.assign(factrice, outThere('portail', 1));
    const trip = new Trip(sim, 'portail', factrice.id, false, inSector('portail'));
    const r = runTrip(sim, trip, undefined, () => Object.assign(factrice, outThere('portail', 1)));
    expect(r.into).toEqual([factrice.id]);
    expect(trip.hit).toBe('planted');
  });
});

describe('the selector refuses what a trip refuses', () => {
  it('a breached side, someone on the step, the cub’s night, before any choosing, with the same lines', () => {
    const sim = new NightSim(3, bareYard(), 11);
    expect(sortieRefusal(sim, 'portail', 3)).toBeNull();
    sim.barricades.portail.hp = 0;
    expect(sortieRefusal(sim, 'portail', 3)).toBe('breached');
    const moon = new NightSim(6, bareYard(), 11);
    while (!(moon.moonCub !== null && moon.enemies.some(e => e.alive))) { moon.step(STEP); moon.drainEvents(); }
    for (const sector of SECTOR_IDS) expect(sortieRefusal(moon, sector, 3)).toBe('cub');
  });

  it('its own words are narration, none of them under `voice`, and every one has its English', () => {
    const lines = Object.values(fr.crossbowNight.pick);
    for (const line of lines) expect(Object.values(fr.voice)).not.toContain(line);
    expect(Object.keys(en.crossbowNight.pick)).toEqual(Object.keys(fr.crossbowNight.pick));
    expect(Object.keys(en.crossbowNight).sort()).toEqual(Object.keys(fr.crossbowNight).sort());
  });
});
