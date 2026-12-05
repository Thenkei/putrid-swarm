import type { Enemy } from '../core/night';
import type { Cell, NeighborId } from '../core/types';
import type { Sfx } from '../engine/audio';
import { arrivalTravel } from './boss-acts';
import type { MobGesture } from './mob-signatures';
import { smoothstep } from './noise';
import { unproject, type View } from './projection';

interface Entrance {
  readonly gesture: MobGesture['kind'];
  readonly approach: number;
  readonly stride: number;
  readonly cues: readonly { readonly at: number; readonly sound: Sfx; readonly volume: number }[];
}

export const NEIGHBOR_ENTRANCES: Readonly<Record<NeighborId, Entrance>> = {
  mower: { gesture: 'rev', approach: 1.10, stride: 1.72, cues: [{ at: 1.16, sound: 'mower_start', volume: .58 }] },
  mechanic: { gesture: 'hoist', approach: .96, stride: 1.06, cues: [{ at: .98, sound: 'mechanic_chain', volume: .77 }] },
  mail: { gesture: 'registered', approach: 1.22, stride: 1.38, cues: [{ at: 1.25, sound: 'letter_fold', volume: .72 }] },
  chief: { gesture: 'whistle', approach: .90, stride: 1.04, cues: [{ at: 1.29, sound: 'chief_dawn_whistle', volume: .62 }] },
  mayor: { gesture: 'speech', approach: 1.16, stride: 1.21, cues: [{ at: 1.34, sound: 'megaphone', volume: .67 }] },
};

export interface EntrancePerformance {
  readonly id: number;
  readonly walking: boolean;
  readonly bracing: number;
  /** Seconds since he stopped: his painted stop (src/render/boss-acts.ts) plays from there. */
  readonly age: number;
  readonly gesture?: MobGesture;
}

/** A staged approach ending on the exact initial live position. Nothing is stepped or mutated. */
export function neighborEntranceAt<T extends Pick<Enemy, 'id' | 'x' | 'y' | 'fx' | 'fy' | 'travel'> & { readonly type?: Enemy['type'] }>(
  boss: NeighborId, actor: T, entry: Cell, elapsed: number, reduced: boolean,
) {
  const entrance = NEIGHBOR_ENTRANCES[boss];
  const facing = actor.fx !== 0 || actor.fy !== 0;
  const dx = facing ? actor.fx : entry.x + .5 - actor.x;
  const dy = facing ? actor.fy : entry.y + .5 - actor.y;
  const length = Math.hypot(dx, dy) || 1;
  const fx = dx / length, fy = dy / length;
  const progress = reduced ? 1 : smoothstep(0, entrance.approach, elapsed);
  const offset = entrance.stride * (1 - progress);
  const age = Math.max(0, elapsed - entrance.approach);
  const bracing = reduced ? Number(elapsed >= entrance.cues[0]!.at) : smoothstep(0, .28, age);
  const time = entrance.gesture === 'registered' ? .62 * bracing : Math.min(age, 2.45);
  const force = entrance.gesture === 'hoist' || entrance.gesture === 'registered' ? bracing : bracing * (1 - smoothstep(1.35, 2.45, age));
  const walking = progress < 1;
  // The approach ends on the first cel of his walk, which a painted stop starts from.
  const arrived = actor.type === undefined ? actor.travel + entrance.stride : arrivalTravel(actor.type, actor.id, actor.travel + entrance.stride);
  const performance: EntrancePerformance = {
    id: actor.id, walking, bracing, age,
    ...(bracing > 0 && (!reduced || entrance.gesture === 'registered' || entrance.gesture === 'hoist') && {
      gesture: { kind: entrance.gesture, time, force },
    }),
  };
  return {
    actor: { ...actor, x: actor.x - fx * offset, y: actor.y - fy * offset, fx, fy,
      travel: walking ? arrived - offset : actor.travel, action: walking ? 'walk' as const : 'idle' as const },
    performance,
  };
}

/** The close-up tracks the figure's chest, with its feet left in frame. */
export function neighborEntranceView(view: View, actor: Cell, height: number, elapsed: number, reduced: boolean): View {
  const punch = reduced ? 1 : smoothstep(.16, 1.85, elapsed);
  const zoom = view.zoom * (1.43 + .60 * punch);
  const tracked = { ...view, zoom, cx: actor.x, cy: actor.y };
  const centre = unproject(tracked, view.x + view.w / 2, view.y + view.h / 2 - height * zoom * .44);
  return { ...tracked, cx: centre.gx, cy: centre.gy };
}
