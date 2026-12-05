import { sprite } from '../engine/assets';
import { OWL_LANDS_AT, type NightOwl } from '../scenes/night-wildlife';
import { clamp01, smoothstep } from './noise';
import { depthOf, project, type View } from './projection';

// Breast registration in each painting: the feathers move around the torso.
const BREAST = [[.46, .60], [.46, .49], [.45, .44], [.46, .43]] as const;
const WINGBEAT = [0, 3, 1, 2, 1, 3] as const;
const PUSH_OFF = .17;

/** The same trajectory is sampled for the bird's depth, its body and the shadow on the post. */
export function owlMotion(owl: NightOwl) {
  const approach = (1 - clamp01(owl.age / OWL_LANDS_AT)) ** 1.65;
  const contact = { x: 3.2 * approach, y: -1.65 * approach, lift: 54 * approach };
  if (owl.flightAge === null) return { ...contact, phase: approach > 0 ? 'landing' : 'perch', time: owl.age } as const;
  const delay = approach > 0 ? 0 : PUSH_OFF;
  if (owl.flightAge <= delay && delay) return { x: 0, y: 0, lift: 0, phase: 'perch', time: owl.flightAge } as const;
  const t = Math.max(0, owl.flightAge - delay);
  // An interrupted approach flies from the current pose, with the wing already carrying it forward.
  const travel = t - (1 - Math.exp(-3.8 * t)) / 3.8 + .46 * approach * (1 - Math.exp(-4 * t));
  const lift = 78 * (1 - Math.exp(-1.7 * t)) + 13 * t;
  return { x: contact.x - 8.4 * travel, y: contact.y + 4.6 * travel, lift: contact.lift + lift, phase: 'flight', time: t } as const;
}

export function owlDrawable(ctx: CanvasRenderingContext2D, view: View, owl: NightOwl,
  gx: number, gy: number, perchX: number, perchY: number, still: boolean) {
  const motion = owlMotion(owl);
  const x = gx + motion.x, y = gy + motion.y;
  const root = project(view, gx, gy), ground = project(view, x, y);
  return {
    depth: depthOf(view.rot, x, y) + .42,
    draw() {
      if (still && (owl.age < OWL_LANDS_AT || owl.flightAge !== null)) return;
      const perched = sprite('night_owl');
      if (!perched) return;
      const flight = !still && motion.phase !== 'perch' ? sprite('night_owl_flight') : undefined;
      ctx.save();
      ctx.translate(perchX + ground.x - root.x, perchY + ground.y - root.y);
      ctx.scale(view.rot ? -view.zoom : view.zoom, view.zoom);
      ctx.globalAlpha *= owl.opacity;
      if (motion.lift < 13) {
        const weight = 1 - smoothstep(0, 13, motion.lift);
        ctx.fillStyle = `rgba(15,13,12,${.35 * weight})`;
        ctx.beginPath(); ctx.ellipse(-.5, 1.2, 6.1 * weight, 1.75 * weight, -.10, 0, Math.PI * 2); ctx.fill();
      }
      ctx.translate(0, -motion.lift);
      if (flight) {
        const landing = motion.phase === 'landing';
        const t = motion.time;
        const glide = landing ? t < .09 : t > 1.55;
        const flare = landing ? t > OWL_LANDS_AT - .12 : t < .09;
        const beat = t / (landing ? .31 : .43);
        const cel = flare ? 0 : glide ? 3 : WINGBEAT[Math.floor(beat * WINGBEAT.length) % WINGBEAT.length]!;
        const wingsOnArrival = 89 - 29 * smoothstep(.20, OWL_LANDS_AT, owl.age);
        const wingsOnExit = 88 - 5 * Math.min(t, 2);
        const width = landing ? wingsOnArrival : owl.age < OWL_LANDS_AT
          ? wingsOnArrival + (wingsOnExit - wingsOnArrival) * smoothstep(0, .25, t) : wingsOnExit;
        const sw = flight.w / 2, sh = flight.h / 2, height = width * sh / sw;
        const [ax, ay] = BREAST[cel];
        const bob = glide || flare ? 0 : 1.6 * Math.sin(beat * 2 * Math.PI);
        const brake = landing ? smoothstep(.13, .32, t) * (1 - smoothstep(.34, OWL_LANDS_AT, t)) : 0;
        ctx.rotate(.14 * brake - (landing ? 0 : .10 * (1 - smoothstep(0, .28, t))));
        ctx.drawImage(flight.img, cel % 2 * sw, Math.floor(cel / 2) * sh, sw, sh,
          -width * ax, -14 - height * ay + bob, width, height);
      } else {
        const crouch = owl.flightAge === null ? 0 : Math.sin(clamp01(owl.flightAge / PUSH_OFF) * Math.PI);
        const settle = 1 - smoothstep(OWL_LANDS_AT, OWL_LANDS_AT + .13, owl.age);
        const callAge = owl.calledAt === null ? -1 : owl.age - owl.calledAt;
        const throat = .047 * smoothstep(0, .14, callAge) * (1 - smoothstep(.25, .66, callAge));
        const breath = .014 * Math.sin(owl.age * 4);
        if (!still) {
          ctx.scale(1 + .08 * crouch + .07 * settle, 1 + breath + throat - .22 * crouch - .13 * settle);
          ctx.rotate(.035 * Math.sin(owl.age * 2.7) - .12 * crouch);
        }
        ctx.drawImage(perched.img, -12.5, -34.2, 26.5, 40);
      }
      ctx.restore();
    },
  };
}
