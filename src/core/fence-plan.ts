import type { Cell, DeviceInstance, Facing, GameState } from './types';
import { build, turnDevice, type YardError } from './yard';
import { sameWorkState } from './yard-history';

/** Project a single drag through the same rules as individual placements.
 * Nothing reaches the saved yard or the undo stack until release. */
export class FencePlan {
  after: GameState;
  posts: readonly DeviceInstance[] = [];
  /** Keep rejected squares visible even after the pointer reaches clear ground. */
  readonly gaps: Cell[] = [];
  problem: YardError | null = null;
  stopped = false;
  private first: number | null = null;

  constructor(readonly start: GameState, public facing: Facing) {
    this.after = start;
  }

  private preview(after: GameState, facing: Facing) {
    this.after = after;
    this.facing = facing;
    this.posts = after.yard.devices.slice(this.start.yard.devices.length);
  }

  turnSingle(facing: Facing) {
    if (this.stopped || this.posts.length !== 1 || this.first === null) return false;
    const result = turnDevice(this.after, this.first, facing);
    if (result.ok) this.preview(result.value, facing);
    return result.ok;
  }

  breakLine() {
    this.first = null;
  }

  paint(at: Cell, direction?: Facing) {
    if (this.stopped) return;
    if (this.posts.some(p => p.x === at.x && p.y === at.y)) {
      this.problem = null;
      return;
    }
    const facing = direction ?? this.facing;
    const id = this.after.yard.nextDeviceId;
    let result = build(this.after, 'fence', at.x, at.y, facing);
    // Keep an isolated post as selected until a neighbour can actually be paid for.
    if (result.ok && this.first !== null) result = turnDevice(result.value, this.first, facing);
    if (!result.ok) {
      this.problem = result.error;
      const skip = result.error.code === 'occupied' || result.error.code === 'not_buildable';
      // A refused starting tile still lets the player drag onto open ground.
      this.stopped = !skip && this.after !== this.start;
      if ((skip || this.stopped) && !this.gaps.some(p => p.x === at.x && p.y === at.y)) this.gaps.push(at);
      return;
    }
    this.problem = null;
    this.first = direction === undefined ? id : null;
    this.preview(result.value, facing);
  }

  finish(current: GameState): GameState | null {
    if (current.phase !== 'day' || current.where !== 'home' || !sameWorkState(current, this.start)) return null;
    if (this.after === this.start) return null;
    const { yard, inventory, hoursLeft } = this.after;
    return { ...current, yard, inventory, hoursLeft };
  }
}
