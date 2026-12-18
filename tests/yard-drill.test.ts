import { describe, expect, it } from 'vitest';
import { newCampaign } from '../src/core/game';
import { ENTRIES, LANES } from '../src/core/map';
import { LOG_CONTACT_SECONDS } from '../src/core/night';
import { trackCell } from '../src/core/night-tracks';
import { SECTOR_IDS, type GameState } from '../src/core/types';
import { build, dismantle, undoLastBuild } from '../src/core/yard';
import { DRILL_SIZE, DRILL_STEP, YardDrill } from '../src/core/yard-drill';
import { approachFrom } from '../src/core/yard-forecast';

function advance(run: YardDrill) {
  for (let i = 0; i < 65 / DRILL_STEP && run.phase === 'running'; i++) run.step();
  expect(run.phase).not.toBe('running');
}

describe('daytime trap practice', () => {
  it('pauses the clock and waits for real contact before crediting a log kill', () => {
    const game = newCampaign(51);
    const original = structuredClone(game);
    const run = new YardDrill(game.yard, 'portail');
    const log = run.sim.manualDevicesIn('portail')[0]!;
    expect(run.phase).toBe('ready');
    expect(run.fire(log.id)).toBe(false);
    run.play();
    run.step();
    run.pause();
    const t = run.sim.time;
    expect(run.step()).toEqual([]);
    expect(run.sim.time).toBe(t);
    expect(run.fire(log.id)).toBe(false);
    run.play();
    expect(run.fire(run.sim.devices.find(d => d.type === 'spikes')!.id)).toBe(false);
    advance(run);
    expect([run.phase, run.aim, run.stopped]).toEqual(['aim', log.id, 1]);
    expect(run.sim.opportunity(log.id)).toMatchObject({ now: true, targets: 2 });
    expect(run.fire(-1)).toBe(false);
    expect(run.step()).toEqual([]);
    expect(run.fire(log.id)).toBe(true);
    expect(run.fire(log.id)).toBe(false);
    run.step();
    expect(run.stopped).toBe(1);
    advance(run);
    expect([run.phase, run.door, run.stopped]).toEqual(['clear', null, DRILL_SIZE]);
    expect(run.sim.report().tracks?.map(track => track.finish)).toEqual(['spikes', 'log', 'log']);
    expect(run.sim.report().traps[log.id]?.kills).toBe(2);
    run.play();
    expect(run.phase).toBe('clear');
    expect(game).toEqual(original);
  });

  it.each(SECTOR_IDS)('starts all three walkers on the displayed %s lane with the guide off', sector => {
    const { yard } = newCampaign(51);
    const original = structuredClone(yard);
    const run = new YardDrill(yard, sector);
    const path = approachFrom(yard, run.trail);
    expect(path.routes).toEqual([LANES[sector]]);
    run.guided = false;
    run.play();
    advance(run);
    expect([run.phase, run.door]).toEqual(['reached', sector]);
    const tracks = run.sim.report().tracks!;
    expect(tracks).toHaveLength(DRILL_SIZE);
    for (const track of tracks) expect(trackCell(track.cells[0]!)).toEqual(path.routes[0]![0]);
    expect(run.sim.barricades[sector].hp).toBeLessThan(yard.barricades[sector].hp);
    expect(yard).toEqual(original);
  });

  it('can let the first opportunity pass without getting stuck in the guide', () => {
    const run = new YardDrill(newCampaign(51).yard, 'portail');
    run.play();
    advance(run);
    expect(run.phase).toBe('aim');
    run.play();
    advance(run);
    expect(run.phase).toBe('reached');
    expect(run.missed).toBe(false);
  });

  it('reports an empty swing only once the log reaches the lane', () => {
    const run = new YardDrill(newCampaign(51).yard, 'portail');
    run.play();
    expect(run.fire(run.sim.manualDevicesIn('portail')[0]!.id)).toBe(true);
    const contact = run.sim.time + LOG_CONTACT_SECONDS;
    for (let i = 0; i < 60 && run.sim.time < contact; i++) {
      expect(run.missed).toBe(false);
      run.step();
    }
    expect(run.missed).toBe(true);
  });

  it('never waits for a missing or broken log, even at an open door', () => {
    const game = newCampaign(51);
    const { yard } = game;
    const log = yard.devices.find(d => d.type === 'log')!;
    const removed = dismantle(game, log.id);
    if (!removed.ok) throw Error(removed.error.code);
    const broken = yard.devices.map(d => d === log ? { ...d, hp: 0, broken: true } : d);
    for (const devices of [removed.value.yard.devices, broken]) {
      const barricades = { ...yard.barricades, portail: { ...yard.barricades.portail, hp: 0 } };
      const run = new YardDrill({ ...yard, devices, barricades }, 'portail');
      run.play();
      expect(run.fire(log.id)).toBe(false);
      advance(run);
      expect([run.phase, run.door]).toEqual(['reached', 'portail']);
      expect(run.sim.report().tracks?.some(t => t.finish === 'inside')).toBe(true);
    }
  });

  it.each([
    ['portail', 'grange', 14, 13],
    ['grange', 'portail', 14, 14],
    ['arriere', 'grange', 13, 9],
    ['verger', 'portail', 8, 13],
  ] as const)('keeps the %s file running while operating the %s log', (start, door, x, y) => {
    const base = newCampaign(51);
    let game: GameState = { ...base, yard: { ...base.yard, devices: [] } };
    const entry = ENTRIES[start];
    for (const [dx,dy] of [[0,1],[0,-1],[1,0],[-1,0]] as const) {
      const wall = build(game, 'fence', entry.x+dx, entry.y+dy);
      if (wall.ok) game = wall.value;
    }
    const log = build(game, 'log', x, y);
    if (!log.ok) throw Error(log.error.code);
    const yard = log.value.yard;
    const before = structuredClone(yard);
    const id = yard.devices.at(-1)!.id;
    const run = new YardDrill(yard, start);
    expect(run.path.doors).toEqual([door]);
    expect(run.onRoute.has(id)).toBe(true);
    expect(run.controls).toBe(door);
    run.play();
    run.step();
    const t = run.sim.time;
    run.selectControls(start);
    expect(run.manual).toHaveLength(0);
    expect(run.sim.time).toBe(t);
    advance(run);
    expect([run.phase, run.aim, run.controls]).toEqual(['aim', id, door]);
    run.selectControls(start);
    expect(run.manual[0]?.id).toBe(id);
    expect(run.fire(id)).toBe(true);
    advance(run);
    expect(run.stopped).toBe(2);
    expect(run.sim.report().traps[id]).toMatchObject({ fired:1, hits:2, kills:2 });
    expect(run.door).toBe(door);
    expect(run.trail.sector).toBe(start);
    expect(yard).toEqual(before);
  });

  it('uses the new detour around a palisade', () => {
    const added = build(newCampaign(51), 'fence', 11, 5);
    if (!added.ok) throw Error(added.error.code);
    const { yard } = added.value;
    const run = new YardDrill(yard, 'arriere');
    const route = approachFrom(yard, run.trail).routes[0]!;
    expect(route).not.toContainEqual({ x: 11, y: 5 });
    run.play();
    advance(run);
    // A diagonal can briefly cross an adjacent tile. Compare the actual crossing at the fence.
    const crossing = route.find(cell => cell.y === 5)!;
    expect(crossing.x).not.toBe(11);
    for (const track of run.sim.report().tracks!) {
      const cells = track.cells.map(trackCell);
      expect(cells).not.toContainEqual({ x: 11, y: 5 });
      if (cells.some(cell => cell.y === 5)) expect(cells).toContainEqual(crossing);
    }
    expect(run.sim.report().tracks![0]!.cells.map(trackCell)).toContainEqual(crossing);
    expect(run.door).toBe('arriere');
  });

  it('replays the same barn file after building and undoing a log', () => {
    const game = newCampaign(51);
    const before = new YardDrill(game.yard, 'grange');
    before.play();
    advance(before);
    expect([before.phase, before.stopped]).toEqual(['reached', 1]);
    const added = build(game, 'log', 16, 11);
    if (!added.ok) throw Error(added.error.code);
    const paid = structuredClone(added.value);
    const after = new YardDrill(added.value.yard, 'grange');
    expect(approachFrom(added.value.yard, after.trail).cover).toBe(2);
    after.play();
    advance(after);
    expect(after.fire(after.aim!)).toBe(true);
    advance(after);
    expect([after.phase, after.stopped]).toEqual(['clear', DRILL_SIZE]);
    expect(added.value).toEqual(paid);
    const undo = undoLastBuild(added.value);
    if (!undo.ok) throw Error(undo.error.code);
    const again = new YardDrill(undo.value.state.yard, 'grange');
    again.play();
    advance(again);
    expect(again.sim.report()).toEqual(before.sim.report());
  });
});
