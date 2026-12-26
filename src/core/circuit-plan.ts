import { circuitOpposite, circuitStep, circuitTurnMinutes, PORTS, traceCircuit, turnTile, type CircuitBoard } from './scavenge';

export type Instrument = 'detector' | 'radios' | 'siren';
export const instrumentFor = (key: string, side: number): Instrument | null =>
  side === 4 && (key === 'detector' || key === 'radios' || key === 'siren') ? key : null;

/** Refit only paid turns, before following the copper for the final test. */
export function refit(board: CircuitBoard, rotations: readonly number[]): void {
  rotations.forEach((n, i) => {
    for (let j = 0; j < n; j++) board.tiles[i] = turnTile(board.tiles[i]!);
  });
}

/** The posts follow the line actually built, in current order even if drawn
 * backwards. A four-wide board always has at least four cells in that line.
 * The layout itself picks the fault and relay spacing, without another roll. */
export function circuitCheck(kind: Instrument, cells: readonly number[]) {
  const last = cells.length - 1;
  const layout = cells.reduce((n, cell, i) => n + (i + 1) * cell, 0);
  if (kind === 'detector') {
    const cut = 1 + layout % (last - 1);
    const pads = [cells[cut]!, cells[cut + 1]!];
    return { kind, pads, cut, answer: [pads[0]!] };
  }
  if (kind === 'radios') {
    const first = layout % Math.ceil(last / 3);
    const middle = Math.floor(last / 2);
    const end = last - Math.floor(layout / 3) % Math.floor(last / 3);
    const pads = [cells[first]!, cells[middle]!, cells[end]!];
    return { kind, pads, answer: [pads[0]!, pads[2]!] };
  }
  // The horn occupies the last cell. Count links, not screen distance.
  const back = 1 + layout % Math.min(5, last - 2);
  const steps = Math.max(2, back + Math.floor(layout / 5) % 3);
  const pads = [cells[last - back]!, cells[last - back - 1]!, cells[last - back - 2]!];
  return { kind, pads, steps, answer: [cells[last - steps]!] };
}
export type CircuitCheck = ReturnType<typeof circuitCheck>;

/** Revisit a clip to lift it, or start a fresh pair after both are down. */
export function setContact(check: CircuitCheck, contacts: readonly number[], cell: number): readonly number[] {
  if (!check.pads.includes(cell)) return contacts;
  const at = contacts.indexOf(cell);
  if (at >= 0) return contacts.slice(0, at);
  return contacts.length === check.answer.length ? [cell] : [...contacts, cell];
}

export function validContacts(board: CircuitBoard, kind: Instrument, contacts: readonly number[]): boolean {
  if (!contacts.length) return true;
  const { lit, complete } = traceCircuit(board);
  if (!complete) return false;
  const check = circuitCheck(kind, [...lit]);
  // A connected but reversed pair is a valid pending choice, until tested.
  return contacts.length <= check.answer.length && contacts.every(cell => check.pads.includes(cell));
}

/** Follow only the fitted copper, including the last half-lead leading to the open contact. */
export function liveContact(board: CircuitBoard) {
  const { side, inlet, tiles } = board;
  const { lit, complete } = traceCircuit(board);
  const cells = [...lit];
  const last = cells.at(-1), previous = cells.at(-2);
  if (last === undefined) return { cells, complete, port: 8, end: inlet * side, blocked: inlet * side };
  const entry = previous === undefined ? 8 : PORTS.find(p => circuitStep(last, p, side) === previous)!;
  const port = tiles[last]! ^ entry;
  return { cells, complete, port, end: last, blocked: circuitStep(last, port, side) };
}

export interface CircuitPlan {
  /** A count of clockwise quarter-turns per tile, in the same order as the board. */
  readonly rotations: readonly number[];
  readonly turns: number;
  readonly minutes: number;
  readonly state: 'open' | 'complete' | 'gap' | 'straight' | 'elbow' | 'trapped';
  readonly errorAt?: number;
}

/** Price only the player's line. A loose end has no chosen exit yet, so never guess its rotation. */
export function planCircuit(board: CircuitBoard, path: readonly number[], turned: number): CircuitPlan {
  const { side, tiles, inlet, outlet } = board;
  const rotations = tiles.map(() => 0);
  const cable = inlet * side, lamp = outlet * side + side - 1;
  const reverse = path[0] === lamp;
  let turns = 0, minutes = 0, entry = reverse ? 2 : 8;
  const result = (state: CircuitPlan['state'], errorAt?: number): CircuitPlan =>
    ({ rotations, turns, minutes, state, ...(errorAt === undefined ? {} : { errorAt }) });
  if (!reverse && path[0] !== cable) return result('gap', cable);
  const seen = new Set<number>();
  for (const [i, cell] of path.entries()) {
    seen.add(cell);
    const next = path[i + 1];
    const end = cell === (reverse ? cable : lamp);
    if (next === undefined && !end) {
      // Only a local dead end, never a look-ahead that would choose the next piece.
      const straight = tiles[cell] === 5 || tiles[cell] === 10;
      const room = PORTS.some(port => {
        const to = circuitStep(cell, port, side);
        return to !== null && !seen.has(to) && port !== entry && (circuitOpposite(entry) === port) === straight;
      });
      return room ? result('open') : result('trapped', cell);
    }
    const exit = end ? (reverse ? 8 : 2) : PORTS.find(port => circuitStep(cell, port, side) === next);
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
