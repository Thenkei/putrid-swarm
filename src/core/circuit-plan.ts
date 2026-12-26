import { circuitOpposite, circuitStep, circuitTurnMinutes, PORTS, turnTile, type CircuitBoard } from './scavenge';

export interface CircuitPlan {
  /** A count of clockwise quarter-turns per tile, in the same order as the board. */
  readonly rotations: readonly number[];
  readonly turns: number;
  readonly minutes: number;
  readonly state: 'open' | 'complete' | 'gap' | 'straight' | 'elbow';
  readonly errorAt?: number;
}

/** Price only the player's line. A loose end has no chosen exit yet, so never guess its rotation. */
export function planCircuit(board: CircuitBoard, path: readonly number[], turned: number): CircuitPlan {
  const { side, tiles, inlet, outlet } = board;
  const rotations = tiles.map(() => 0);
  let turns = 0, minutes = 0, entry = 8;
  const result = (state: CircuitPlan['state'], errorAt?: number): CircuitPlan =>
    ({ rotations, turns, minutes, state, ...(errorAt === undefined ? {} : { errorAt }) });
  if (path[0] !== inlet * side) return result('gap', inlet * side);
  const seen = new Set<number>();
  for (const [i, cell] of path.entries()) {
    seen.add(cell);
    const next = path[i + 1];
    const end = cell === outlet * side + side - 1;
    if (next === undefined && !end) return result('open');
    const exit = end ? 2 : PORTS.find(port => circuitStep(cell, port, side) === next);
    if (!exit || (next !== undefined && (end || seen.has(next)))) return result('gap', cell);
    let tile = tiles[cell]!;
    const required = entry | exit;
    let n = 0;
    while (tile !== required && n < 4) {
      tile = turnTile(tile);
      n++;
    }
    if (n === 4) return result(tile === 5 || tile === 10 ? 'straight' : 'elbow', cell);
    rotations[cell] = n;
    for (let j = 0; j < n; j++) {
      turns++;
      minutes += circuitTurnMinutes(board, turned + turns);
    }
    entry = circuitOpposite(exit);
    if (end) return result('complete');
  }
  return result('open');
}
