import { afterEach, expect, it, vi } from 'vitest';
import { clockLabel, newGame, nightClockLabel } from '../src/core/game';
import { outboundStop } from '../src/core/outbound';
import { serialize } from '../src/core/save';
import { CampaignStorage } from '../src/engine/campaign-storage';

class LimitedStorage {
  private readonly data = new Map<string, string>();
  limit = Infinity;
  getItem(key: string) { return this.data.get(key) ?? null; }
  setItem(key: string, value: string) {
    if (value.length > this.limit) throw new Error('Storage quota exceeded');
    this.data.set(key, value);
  }
  removeItem(key: string) { this.data.delete(key); }
}

function browser() {
  const stores = { localStorage: new LimitedStorage(), sessionStorage: new LimitedStorage() };
  vi.stubGlobal('window', stores);
  return stores;
}

afterEach(() => vi.unstubAllGlobals());

it('resumes a road choice separately from the point before departure, even without an existing dawn', () => {
  const { localStorage } = browser();
  const key = 'putrid-swarm.save.v1';
  const home = { ...newGame(11), day: 2, hoursLeft: 3 };
  const pending = outboundStop(home, 'hardware', new Map([['hardware', 1]]))!;
  const storage = new CampaignStorage();
  storage.save(home, 'outing', 'hardware');
  storage.save(pending);
  const reload = new CampaignStorage();
  expect(reload.load()?.outbound).toEqual(pending.outbound);
  expect(reload.history(pending)).toMatchObject([{ moment: 'outing', destination: 'hardware' }]);
  expect(reload.history(pending)[0]!.state.outbound).toBeUndefined();
  const bad = { moment: 'morning', state: pending };
  localStorage.setItem(key, JSON.stringify({ ...pending, checkpoints: [bad] }));
  const older = new CampaignStorage();
  expect(older.load()?.outbound).toEqual(pending.outbound);
  expect(older.history(pending)).toEqual([]);
});

it('ignores a damaged rewind point without making the active campaign unreadable', () => {
  const { localStorage } = browser();
  const game = newGame(17);
  const broken = { ...game, yard: { ...game.yard, devices: [null] } };
  const checkpoints = [{ moment: 'morning', state: game }, { moment: 'outing', state: broken }];
  localStorage.setItem('putrid-swarm.save.v1', JSON.stringify({ ...game, hoursLeft: 7, checkpoints }));
  const saves = new CampaignStorage();
  expect(saves.load()?.hoursLeft).toBe(7);
  expect(saves.history(game).map(p => p.moment)).toEqual(['morning']);
});

it('saves the week and rewind points on disk even when a single set of photos is too large', () => {
  const { localStorage } = browser();
  const game = newGame(17);
  const saves = new CampaignStorage();
  saves.save(game);
  localStorage.limit = localStorage.getItem('putrid-swarm.save.v1')!.length + 100;
  const image = 'data:image/webp;base64,' + 'A'.repeat(localStorage.limit);
  saves.save({ ...game, hoursLeft: 6, chapterPrints: { orchard0: image }, moonPrints: [{ camera: 0, image }] });
  expect(saves.scope).toBe('device');
  const reload = new CampaignStorage();
  expect(reload.load()?.hoursLeft).toBe(6);
  expect(reload.history(game)[0]?.state.hoursLeft).toBe(12);
});

it('prioritizes the newer checkpoint in this tab and returns to durable storage when space is available', () => {
  const { localStorage } = browser();
  const first = newGame(17);
  const saves = new CampaignStorage();
  saves.save(first);
  localStorage.limit = 0;
  saves.save({ ...first, hoursLeft: 7 });
  expect(saves.scope).toBe('tab');
  const reload = new CampaignStorage();
  expect(reload.load()?.hoursLeft).toBe(7);
  expect(reload.scope).toBe('tab');
  localStorage.limit = Infinity;
  reload.save({ ...first, hoursLeft: 6 });
  expect(reload.scope).toBe('device');
  expect(new CampaignStorage().load()?.hoursLeft).toBe(6);
});

it('keeps the campaign on disk if the optional morning recording alone exceeds quota', () => {
  const { localStorage } = browser();
  const morning = { ...newGame(23), phase: 'morning' as const };
  const tape = { image: 'data:image/jpeg;base64,AAAA', times: [0, .25] };
  localStorage.limit = serialize(morning).length;
  const saves = new CampaignStorage();
  saves.save({ ...morning, morningTape: tape });
  expect(saves.scope).toBe('device');
  const loaded = new CampaignStorage().load();
  expect(loaded?.phase).toBe('morning');
  expect(loaded?.morningTape).toBeUndefined();
});

it('keeps the latest explicit save in memory when both writes fail and clears every copy on reset', () => {
  const { localStorage, sessionStorage } = browser();
  const saves = new CampaignStorage();
  saves.save(newGame(9));
  localStorage.limit = 0;
  saves.save(newGame(10));
  sessionStorage.limit = 0;
  saves.save(newGame(11));
  expect(saves.scope).toBe('page');
  expect(saves.load()?.seed).toBe(11);
  saves.clear();
  expect(saves.load()).toBeNull();
  expect(new CampaignStorage().load()).toBeNull();
});

it('shows the yard close and the night shift on their respective clocks', () => {
  expect(clockLabel(0)).toBe('19:00');
  expect([0, 1 / 3, 1].map(nightClockLabel)).toEqual(['21:00', '00:00', '06:00']);
});

it.each(['device', 'tab', 'page'] as const)('distinguishes an interrupted night from a late day in %s storage', scope => {
  const { localStorage, sessionStorage } = browser();
  const saves = new CampaignStorage();
  const yard = { ...newGame(11), day: 3, hoursLeft: 0 };
  saves.save(yard);
  expect(saves.load()).toMatchObject({ phase: 'day', hoursLeft: 0 });
  if (scope !== 'device') localStorage.limit = 0;
  if (scope === 'page') sessionStorage.limit = 0;
  const dusk = { ...yard, phase: 'night' as const, flags: { 'epic.moped': 1, 'crossbow:found': 1 } };
  saves.save(dusk);
  saves.save({ ...dusk, flags: { ...dusk.flags, 'epic.spent': 1, 'crossbow:shot': 2, 'epic.gardenShut': 1 } });
  const reader = scope === 'page' ? saves : new CampaignStorage();
  const active = reader.load()!;
  expect(reader.scope).toBe(scope);
  expect(active).toMatchObject({ phase: 'night', day: 3, hoursLeft: 0, where: 'home', inventory: yard.inventory });
  expect(active.flags).toEqual({ ...dusk.flags, 'epic.spent': 1, 'crossbow:shot': 2 });
  expect(reader.history(active)[0]!.state.flags).toEqual(dusk.flags);
  reader.save(yard);
  expect(reader.load()!.phase).toBe('day');
});

it('offers a restart for an old night without history and keeps the yard for a normal day', () => {
  const { localStorage } = browser();
  const saves = new CampaignStorage();
  const late = { ...newGame(19), hoursLeft: 0 };
  localStorage.setItem('putrid-swarm.save.v1', serialize({ ...late, phase: 'night' }));
  const dusk = saves.load()!;
  expect(dusk.phase).toBe('night');
  expect(saves.history(dusk)).toEqual([]);
  localStorage.setItem('putrid-swarm.save.v1', serialize(late));
  expect(saves.load()!.phase).toBe('day');
});

it('keeps the previous day, first dusk and last departure across a reload, then drops the abandoned future', () => {
  browser();
  const saves = new CampaignStorage();
  const start = newGame(42);
  saves.save(start);
  for (const day of [2, 3]) {
    const morning = { ...start, day };
    saves.save(morning);
    saves.save({ ...morning, hoursLeft: 9 }, 'outing', 'garage');
    saves.save({ ...morning, hoursLeft: 5, rng: 401 }, 'outing', 'hardware');
    saves.save({ ...morning, hoursLeft: 4 });
    saves.save({ ...morning, phase: 'night', hoursLeft: 0 });
    saves.save({ ...morning, phase: 'night', hoursLeft: 0, rng: 999 });
  }
  const reloaded = new CampaignStorage();
  const active = reloaded.load()!;
  expect(active).not.toHaveProperty('checkpoints');
  const points = reloaded.history(active);
  expect(points.map(p => [p.moment, p.state.day, p.state.hoursLeft])).toEqual([
    ['night', 3, 0], ['outing', 3, 5], ['morning', 3, 12],
    ['night', 2, 0], ['outing', 2, 5], ['morning', 2, 12],
  ]);
  expect(points[0]!.state).toMatchObject({ phase: 'night', rng: start.rng });
  const outing = points[4]!;
  expect(outing.destination).toBe('hardware');
  expect(outing.state).not.toHaveProperty('destination');
  reloaded.rewind(outing);
  reloaded.save(outing.state);
  const restored = new CampaignStorage();
  const back = restored.load()!;
  expect(back).toMatchObject({ rng: 401, day: 2, hoursLeft: 5 });
  expect(restored.history(back).map(p => p.moment)).toEqual(['outing', 'morning']);
  expect(restored.history(back)[0]?.destination).toBe('hardware');
  restored.save(newGame(88));
  expect(restored.history(start)).toEqual([]);
});

it('keeps the destination even when the browser can only store a history without photos', () => {
  const { localStorage } = browser();
  const game = newGame(17);
  localStorage.limit = serialize(game).length * 3;
  const image = 'data:image/webp;base64,' + 'A'.repeat(localStorage.limit);
  const saves = new CampaignStorage();
  saves.save({ ...game, chapterPrints: { orchard0: image } }, 'outing', 'post');
  const reload = new CampaignStorage();
  const loaded = reload.load()!;
  expect(loaded.chapterPrints).toBeUndefined();
  expect(reload.history(loaded)[0]?.destination).toBe('post');
});

it('keeps old departures, ignoring invalid or misplaced destination labels', () => {
  const { localStorage } = browser();
  const today = { ...newGame(23), day: 2 };
  const checkpoints = [
    { moment: 'outing', state: { ...today, day: 1 } },
    { moment: 'morning', state: today, destination: 'shed' },
    { moment: 'outing', state: today, destination: 'constructor' },
  ];
  localStorage.setItem('putrid-swarm.save.v1', JSON.stringify({ ...today, checkpoints }));
  const reload = new CampaignStorage();
  const history = reload.history(reload.load()!);
  expect(history.map(p => p.moment)).toEqual(['outing', 'morning', 'outing']);
  for (const point of history) expect(point.destination).toBeUndefined();
});

it('keeps the orchard decision on the following calendar day and filters broken or foreign snapshots', () => {
  const { localStorage } = browser();
  const saves = new CampaignStorage();
  const start = newGame(7);
  saves.save({ ...start, phase: 'morning', day: 2, orchard: 'cut' });
  saves.save({ ...start, day: 3, orchard: 'maimed' });
  saves.save({ ...start, day: 4, orchard: 'maimed' });
  const key = 'putrid-swarm.save.v1';
  const data = JSON.parse(localStorage.getItem(key)!);
  data.checkpoints.push(null, { moment: 'outing', state: { ...start, day: 4, seed: 8 } }, { moment: 'night', state: {} });
  localStorage.setItem(key, JSON.stringify(data));
  const reload = new CampaignStorage();
  const history = reload.history(reload.load()!);
  expect(history.map(p => p.moment)).toEqual(['morning', 'morning', 'chapter']);
  expect(history[2]?.state.orchard).toBe('cut');
});
