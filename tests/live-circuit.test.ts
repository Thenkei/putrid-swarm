import { expect, it } from 'vitest';
import { liveContact, planCircuit } from '../src/core/circuit-plan';
import { PUZZLE_CURVE, PUZZLE_LEVELS } from '../src/core/difficulty';
import { createRng } from '../src/core/rng';
import { circuitFreeTurns, circuitStep, circuitTiles, PORTS, turnTile, type CircuitBoard } from '../src/core/scavenge';

it('stops at the actual open lead, including a blocked inlet and a wire against the frame', () => {
  const board: CircuitBoard = { side: 3, tiles: [5, 6, 9, 12, 3, 10, 5, 6, 3], inlet: 0, outlet: 1, par: 5 };
  expect(liveContact(board)).toEqual({ cells: [], complete: false, port: 8, end: 0, blocked: 0 });
  board.tiles[0] = 10;
  expect(liveContact(board)).toEqual({ cells: [0], complete: false, port: 2, end: 0, blocked: 1 });
  board.tiles[1] = 9;
  expect(liveContact(board)).toEqual({ cells: [0, 1], complete: false, port: 1, end: 1, blocked: null });
});

it('flags a trapped pencil tip but does not choose an exit at an open elbow', () => {
  const board: CircuitBoard = { side: 3, tiles: [5, 6, 9, 12, 3, 10, 5, 6, 3], inlet: 0, outlet: 1, par: 5 };
  expect(planCircuit(board, [0, 1], 0).state).toBe('open');
  board.tiles[1] = board.tiles[2] = 5;
  expect(planCircuit(board, [0, 1, 2], 0)).toMatchObject({ state: 'trapped', errorAt: 2 });
  expect(planCircuit(board, [5, 4], 0).state).toBe('open');
});

it.each(PUZZLE_LEVELS)('keeps at least one route and prices every fit identically from either terminal, level %i', level => {
  for (let seed = 0; seed < 80; seed++) {
    const board = circuitTiles(createRng(seed), PUZZLE_CURVE[level].circuit);
    const spent = circuitFreeTurns(board) - 1;
    let fits = 0;
    function trace(path: number[]): void {
      const plan = planCircuit(board, path, spent);
      if (plan.state === 'complete') {
        fits++;
        expect(planCircuit(board, [...path].reverse(), spent)).toEqual(plan);
        const tiles = board.tiles.map((tile, i) => {
          for (let n = 0; n < plan.rotations[i]!; n++) tile = turnTile(tile);
          return tile;
        });
        expect(liveContact({ ...board, tiles })).toMatchObject({ cells: path, complete: true, port: 2, blocked: null });
      } else if (plan.state === 'open') {
        for (const port of PORTS) {
          const next = circuitStep(path.at(-1)!, port, board.side);
          if (next !== null && !path.includes(next)) trace([...path, next]);
        }
      }
    }
    trace([board.inlet * board.side]);
    expect(fits).toBeGreaterThan(0);
  }
});
