import type { DeviceTypeId, GameState, SectorId } from './types';
import { undoLastBuild } from './yard';

export type Work =
  | { kind: 'build' | 'turn' | 'dismantle' | 'move'; type: DeviceTypeId }
  | { kind: 'repair'; target: DeviceTypeId | SectorId | 'house' | number }
  | { kind: 'upgrade'; target: SectorId };

export type Direction = 'undo' | 'redo';
type Frame = Pick<GameState, 'day' | 'seed' | 'inventory' | 'yard' | 'hoursLeft'>;
type Entry = { work: Work; before: Frame; after: Frame };

function frame({ day, seed, inventory, yard, hoursLeft }: GameState): Frame {
  return { day, seed, inventory, yard, hoursLeft };
}

function matches(state: GameState, snapshot: Frame) {
  return state.seed === snapshot.seed && state.day === snapshot.day && state.yard === snapshot.yard &&
    state.inventory === snapshot.inventory && state.hoursLeft === snapshot.hoursLeft;
}

/** One visit to the yard. Keep the immutable parts paid for by a gesture, never
 * a campaign snapshot. Reading a clue survives undo. Spending stock or time
 * elsewhere ends the sequence, even if a later action would pay it back. */
export class YardHistory {
  private readonly done: Entry[] = [];
  private readonly undone: Entry[] = [];

  private sync(state: GameState) {
    const current = this.done.at(-1)?.after ?? this.undone.at(-1)?.before;
    const home = state.phase === 'day' && state.where === 'home';
    if (!home || (current && !matches(state, current))) {
      this.done.length = this.undone.length = 0;
    }
    return home;
  }

  record(before: GameState, after: GameState, work: Work, stroke?: GameState) {
    if (!this.sync(before) || before.yard === after.yard) return;
    this.undone.length = 0;
    const last = this.done.at(-1);
    // Each post is paid and saved immediately. Only the posts actually laid
    // by this drag, including the first one's alignment, come back together.
    if (stroke && work.kind === 'build' && work.type === 'fence' &&
      last?.work.kind === 'build' && last.work.type === 'fence' && matches(stroke, last.before)) {
      last.after = frame(after);
    } else {
      this.done.push({ before: frame(before), after: frame(after), work });
    }
  }

  peek(state: GameState, direction: Direction) {
    if (!this.sync(state)) return;
    let entry = direction === 'undo' ? this.done.at(-1) : this.undone.at(-1);
    // On returning to the yard, today's undamaged builds still come back
    // individually under the existing salvage rules, even in older saves.
    if (!entry && direction === 'undo') {
      const result = undoLastBuild(state);
      if (result.ok) entry = {
        work: { kind: 'build', type: result.value.device.type },
        before: frame(result.value.state), after: frame(state),
      };
    }
    if (!entry) return;
    const { yard, inventory, hoursLeft } = direction === 'undo' ? entry.before : entry.after;
    return { entry, state: { ...state, yard, inventory, hoursLeft } };
  }

  take(state: GameState, direction: Direction) {
    const next = this.peek(state, direction);
    if (!next) return;
    if (direction === 'undo') {
      this.done.pop();
      this.undone.push(next.entry);
    } else {
      this.undone.pop();
      this.done.push(next.entry);
    }
    return next;
  }
}
