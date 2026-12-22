import { carManeuver, type DepartureRoute } from '../core/car-path';
import { BrushPassage } from './brush';
import { GRAVEL } from './car-departure';
import { sampleApproach, type ApproachShot } from './hero-approach';
import { TOUCHDOWN } from './rail-load';
import { hash2, smoothstep } from './noise';
import { settleLeaf, type YardLeaf } from './yard-leaves';

/** Reuse the marks that produced the audio and dust, including the final
 * planted boot. */
export function departureBrush(approach: ApproachShot | null, route: DepartureRoute, rollAt: number, start: number) {
  const brush = new BrushPassage();
  if (approach) for (const { at, position } of approach.cues) {
    if (!position) continue;
    const from = sampleApproach(approach, at - .1).position;
    const dx = position.x - from.x, dy = position.y - from.y;
    const landing = approach.climbs.some(c => Math.abs(at - c.at - c.duration * TOUCHDOWN) < .001);
    brush.press({ ...position, at: start + at, radius: landing ? 1.24 : .91,
      direction: (dx - dy) / Math.max(.01, Math.hypot(dx, dy)) });
  }
  for (const {x, y, at, radius} of GRAVEL[route]) {
    const { yaw, distance } = carManeuver(at, route);
    const reverse = distance < carManeuver(at - .05, route).distance;
    brush.press({ x, y, at: start + rollAt + at, radius: .94 + .52 * radius,
      direction: (Math.sin(yaw) + Math.cos(yaw)) * (reverse ? 1 : -1) });
  }
  return brush;
}

/** A few small leaves displaced by a heavy landing, then a short skid on
 * the receiving surface. Evaluated at scene time, never per rendered frame. */
export function* landingLeaves(approach: ApproachShot, time: number): Generator<YardLeaf> {
  for (const { from, to, at, duration, fence } of approach.climbs) {
    const age = time - at - TOUCHDOWN * duration;
    if (age <= 0 || age > 1.35) continue;
    const heading = Math.atan2(to.y - from.y, to.x - from.x);
    for (let i = 0; i < 5; i++) {
      const rand = (seed: number) => hash2(fence.id, i, seed);
      const flight = .23 + rand(0) * .32, linger = .79;
      if (age > flight + linger) continue;
      const t = Math.min(1, age / flight);
      const angle = heading + (i % 2 ? 1 : -1) * (.54 + rand(1) * 1.68);
      const dx = Math.cos(angle), dy = Math.sin(angle);
      const r = .11 + (.34 + .57 * rand(2)) * t * (1.45 - .45 * t);
      const leaf = {
        x: to.x + r * dx, y: to.y + r * dy, height: 4 * (7 + 15 * rand(0)) * t * (1 - t),
        angle: angle + t * (3 + 6 * rand(3)), size: 1.55 + rand(4) * .92,
        turning: .26 + .74 * Math.abs(Math.cos(i + t * 9)),
        alpha: .9 * smoothstep(0, .08, t), colour: i,
      };
      yield age < flight ? leaf : settleLeaf(leaf, age - flight, dx * .25, dy * .25, linger);
    }
  }
}
