import { describe, expect, it } from 'vitest';
import { concludeNight, newCampaign, startNight } from '../src/core/game';
import { GRID_H, GRID_W, SPAWN_CELLS, idx } from '../src/core/map';
import { NightSim } from '../src/core/night';
import { NightTracks, trackCell, validTracks } from '../src/core/night-tracks';
import { deserialize, serialize } from '../src/core/save';
import { SECTOR_IDS } from '../src/core/types';

function dusk(day: number) {
  const started = startNight({ ...newCampaign(11), day });
  if (!started.ok) throw Error(started.error.code);
  return started.value;
}

function play(day: number) {
  const state = dusk(day);
  const sim = new NightSim(day, state.yard, state.seed, null, null, null, null, null, 28, state);
  const kills: number[] = [];
  for (let frame = 0; frame < 18000 && sim.outcome === 'ongoing'; frame++) {
    sim.step(1 / 60);
    for (const event of sim.drainEvents()) if (event.type === 'enemy_dead') kills.push(event.id);
  }
  expect(sim.outcome).not.toBe('ongoing');
  const end = concludeNight(state, sim);
  return { end, report: end.lastNight!, kills, remaining: sim.enemies.map(e => e.id) };
}

describe('what the ground remembers', () => {
  it.each([1, 2, 3, 4, 5, 6, 7])('keeps kills, withdrawals and indoor combat distinct on night %i', day => {
    const { end, report, kills, remaining } = play(day);
    const tracks = report.tracks!;
    expect(validTracks(tracks)).toBe(true);
    const entries = report.corridor ?? [];
    expect(entries.length).toBe(tracks.filter(track => track.finish === 'inside').length);
    expect(entries.filter(entry => entry.result === 'shot')).toHaveLength(report.indoorKills ?? 0);
    expect(deserialize(serialize(end))?.lastNight?.corridor).toEqual(report.corridor);
    expect(deserialize(serialize(end))?.lastNight?.tracks).toEqual(tracks);
    const outside = tracks.flatMap((t, i) => ['inside', 'left', 'yard'].includes(t.finish) ? [] : [i + 1]);
    expect(outside).toEqual(kills.sort((a, b) => a - b));
    expect(tracks.flatMap((t, i) => t.finish === 'yard' ? [i + 1] : [])).toEqual(remaining);
    expect(outside.length + (report.indoorKills ?? 0)).toBe(Object.values(report.kills).reduce((a, b) => a + b, 0));
    expect(tracks.filter(t => t.finish === 'inside').length).toBeGreaterThanOrEqual(report.indoorKills ?? 0);
    expect(tracks.filter(t => t.finish === 'spikes').length).toBe(Object.values(report.traps).reduce((sum, t) => sum + t.kills, 0));
    for (const track of tracks) {
      expect(SPAWN_CELLS[track.sector]).toContainEqual(trackCell(track.cells[0]!));
      expect(track.cells.every((cell, i) => cell !== track.cells[i - 1])).toBe(true);
      if (track.finish === 'inside') expect(track.doors).toHaveLength(1);
    }
    if (day === 7) {
      expect(tracks.some(t => t.type === 'dog' && t.sector === 'portail' && t.doors.includes('verger'))).toBe(true);
      expect(tracks.some(t => t.type === 'mayor' && t.finish === 'inside')).toBe(false);
    }
  });

  it('records a footprint only on a change of cell and remembers distinct doorsteps on a round', () => {
    const tracks = new NightTracks();
    const figure = { type: 'mail', id: 8, x: 10.1, y: 21.3 } as const;
    tracks.arrive(figure, 'portail', 2);
    tracks.step({ ...figure, x: 10.98 });
    const first = tracks.snapshot();
    for (const door of SECTOR_IDS) {
      tracks.doorstep(figure, door);
      tracks.doorstep(figure, door);
    }
    tracks.finish({ ...figure, x: 9.5 }, 'bolt');
    expect(first[0]?.cells).toEqual([idx(10, 21)]);
    expect(first[0]?.doors).toEqual([]);
    expect(first[0]?.finish).toBe('yard');
    expect(tracks.snapshot()).toEqual([{ type: 'mail', sector: 'portail', wave: 2, doors: SECTOR_IDS,
      cells: [idx(10, 21), idx(9, 21)], finish: 'bolt' }]);
  });

  it('does not replace older or damaged evidence with a predicted path', () => {
    const { end, report } = play(1);
    const t = report.tracks![0]!;
    const { tracks: _tracks, ...plain } = report;
    const restore = (tracks: unknown) => deserialize(JSON.stringify({ ...end, lastNight: { ...plain, tracks } }));
    // A sighting survives missing footage. Its pointer into the discarded tracks cannot.
    const { corridor: _entries, ...unlinked } = plain;
    const expected = { ...unlinked, traps: Object.fromEntries(Object.entries(plain.traps).map(([id, tally]) => {
      if (!tally.sighting) return [id, tally];
      const { trace, ...sighting } = tally.sighting;
      return [id, { ...tally, sighting }];
    })) };
    for (const tracks of [undefined, [], [null], {}, [{ ...t, cells: [] }], [{ ...t, cells: [GRID_H * GRID_W] }],
      [{ ...t, type: 'unknown' }], [{ ...t, doors: ['unknown'] }], [{ ...t, wave: 0 }],
      [{ ...t, finish: 'inside', doors: [] }], [{ ...t, finish: 'unknown' }]]) {
      const loaded = restore(tracks);
      expect(loaded?.phase).toBe('morning');
      expect(loaded?.lastNight).toEqual(expected);
    }
  });
});
