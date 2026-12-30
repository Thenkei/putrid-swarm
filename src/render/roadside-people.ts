import { clamp01, smoothstep } from '../core/math';
import { sprite, type Sprite } from '../engine/assets';
import { CUTS, drawStepping, type Stepping } from './neighbour-steps';
import { hash2 } from './noise';
import { contactShadow } from './shadows';

type Pen = CanvasRenderingContext2D;

/** Who Hugo meets on foot, on the road and at his gate. `tools/roadside-people.py` cuts their pictures. */
export type Neighbour = 'mail' | 'camper' | 'mechanic';

const STANDING: Readonly<Record<Neighbour, string>> = { mail: 'road_mail', camper: 'road_camper', mechanic: 'road_mechanic' };

/** The camper's forearm: the elbow on his figure, the elbow on the arm's own picture, and that picture's scale to him. */
const FOREARM = { on: { x: 44.5, y: 85 }, joint: { x: 44, y: 132 }, scale: .5 } as const;

/** The picture with its feet at the origin, or on their way when they walk. */
function stand(c: Pen, who: Neighbour, art: Sprite, scale: number, stepping?: Stepping): void {
  c.scale(scale, scale);
  c.save();
  c.translate(-art.w * (art.footX ?? .5), -art.h * (art.footY ?? 1));
  if (stepping && who !== 'mail') drawStepping(c, art, CUTS[who], stepping);
  else c.drawImage(art.img, 0, 0, art.w, art.h);
  c.restore();
}

/**
 * A neighbour on the ground at the origin, `height` pixels tall. They breathe with `t` (nothing moves at 0), and the
 * camper shakes his folded sheet in short bursts, as much as `wave` says. `stepping`: they are walking.
 */
export function neighbourStanding(c: Pen, who: Neighbour, height: number, t: number, wave = 1, stepping?: Stepping): void {
  const art = sprite(STANDING[who]);
  if (!art) return;
  const breath = t ? Math.sin(t * 2.1) : 0;
  c.save();
  // Drawn for its light alone (`glowing`, world.ts), the figure has no shadow on the ground: that would be lit too.
  if (!c.shadowBlur) contactShadow(c, 0, 0, height * .23, height * .06, .62);
  c.scale(1 - .004 * breath, 1 + .006 * breath);
  stand(c, who, art, height / art.h, stepping);
  const arm = who === 'camper' ? sprite('road_camper_arm') : null;
  if (arm) {
    const burst = t ? wave * smoothstep(-.35, .35, Math.sin(t * 1.35 + .9)) : 0;
    c.translate(FOREARM.on.x - art.w * (art.footX ?? .5), FOREARM.on.y - art.h * (art.footY ?? 1));
    c.rotate(-.05 + .012 * breath + burst * .23 * Math.sin(t * 9.5));
    c.drawImage(arm.img, -FOREARM.joint.x * FOREARM.scale, -FOREARM.joint.y * FOREARM.scale, arm.w * FOREARM.scale, arm.h * FOREARM.scale);
  }
  c.restore();
}

const RUN_CELS = 16;
/** The letter carrier is painted at the same scale running and standing: a stride, of two steps, is this much of her full height. */
export const RUN_STRIDE = 1.06;

/**
 * The letter carrier running on the ground at the origin, toward the lower left. Her legs go by the ground she has
 * covered, in pixels, so that a planted foot stays where it is.
 */
export function carrierRunning(c: Pen, height: number, covered: number): void {
  const art = sprite('road_mail_run'), standing = sprite(STANDING.mail);
  if (!art || !standing) return;
  const w = art.w / RUN_CELS, scale = height / standing.h;
  const beat = covered / (height * RUN_STRIDE) * RUN_CELS;
  const cel = ((Math.floor(beat) % RUN_CELS) + RUN_CELS) % RUN_CELS;
  c.save();
  contactShadow(c, 0, 0, height * .25, height * .055, .5);
  c.scale(scale, scale);
  c.drawImage(art.img, cel * w, 0, w, art.h, -w / 2, -art.h, w, art.h);
  c.restore();
}

/** The front wheel of the painted bicycle, in the picture's own pixels, where its spokes are left out. */
const WHEEL = { x: 273.4, y: 168.8, rx: 42.8, ry: 60.8, spokes: 13 } as const;

/** How far the wheel has turned after `t` seconds: it runs down, and never quite stops while Hugo is there to see it. */
const wheelTurn = (t: number) => 58 * (1 - Math.exp(-t / 14));

/** Her bicycle where it fell, `length` pixels long and lying on its side, its front wheel still turning. */
export function fallenBicycle(c: Pen, length: number, t: number): void {
  const art = sprite('road_bicycle');
  if (!art) return;
  const k = length / art.w;
  c.save();
  contactShadow(c, length * .02, -length * .05, length * .5, length * .15, .6);
  // On its side: its length goes along the verge, its height falls back into the ditch.
  c.transform(k * .95, -k * .26, k * .5, k * .62, 0, 0);
  c.translate(-art.w * .5, -art.h * .96);
  const turn = wheelTurn(t);
  c.lineCap = 'round';
  for (let i = 0; i < WHEEL.spokes; i++) {
    const a = turn + i * Math.PI * 2 / WHEEL.spokes;
    c.strokeStyle = i % 2 ? '#cbb89ab0' : '#8f7d6ab0';
    c.lineWidth = 1.7;
    c.beginPath();
    c.moveTo(WHEEL.x, WHEEL.y);
    c.lineTo(WHEEL.x + WHEEL.rx * Math.cos(a), WHEEL.y + WHEEL.ry * Math.sin(a));
    c.stroke();
  }
  // The reflector between two spokes is what tells the eye that it turns.
  c.fillStyle = '#f0a33c';
  c.beginPath();
  c.ellipse(WHEEL.x + WHEEL.rx * .66 * Math.cos(turn + .24), WHEEL.y + WHEEL.ry * .66 * Math.sin(turn + .24), 6, 8, turn, 0, Math.PI * 2);
  c.fill();
  c.drawImage(art.img, 0, 0, art.w, art.h);
  c.restore();
}

/** One of the letters her satchel lost, flat on the ground; `lift` raises the corner the wind takes. */
function letter(c: Pen, x: number, y: number, size: number, angle: number, lift: number): void {
  c.save();
  c.translate(x, y);
  c.scale(1, .56);
  c.rotate(angle);
  const w = size, h = size * .66;
  c.fillStyle = '#2a190f70';
  c.beginPath(); c.ellipse(1, 3, w * .56, h * .6, 0, 0, Math.PI * 2); c.fill();
  c.beginPath();
  c.moveTo(-w / 2, -h / 2); c.lineTo(w / 2 - lift * w * .25, -h / 2 - lift * h); c.lineTo(w / 2, h / 2); c.lineTo(-w / 2, h / 2); c.closePath();
  c.fillStyle = '#ecd9b3'; c.fill();
  c.strokeStyle = '#3b2618'; c.lineWidth = 1.3; c.stroke();
  c.beginPath(); c.moveTo(-w / 2, -h / 2); c.lineTo(0, h * .12); c.lineTo(w / 2 - lift * w * .25, -h / 2 - lift * h);
  c.strokeStyle = '#8b6746'; c.lineWidth = 1; c.stroke();
  c.restore();
}

/** A stop at the side of the road, told from the seconds around it. */
export interface RoadMeeting {
  /** Seconds before the wagon stands still, 0 once it has. */
  readonly left: number;
  /** Seconds since Hugo stopped for the letter carrier, who then comes to his window. */
  readonly called?: number | undefined;
  /** Seconds since Hugo answered: the camper lowers what he was shaking. */
  readonly heard?: number | undefined;
}

/** Height of a grown-up beside the wagon of the road. */
export const ROAD_HEIGHT = 174;
/** From her bicycle to where she waits, along the road; when she sets off and when she is there, in seconds before the stop. */
export const DASH = { length: 322, from: 2.2, to: .2 } as const;
/** From there to the driver's window, on the far side of the wagon; how long she takes, and when she knocks (the two taps
 * of `window_knock`). */
export const TO_WINDOW = { x: -160, y: -21, seconds: .85, knocks: [1.02, 1.3] } as const;

/**
 * Whoever waits on the verge, before the wagon is drawn. The origin is where they stand when it has stopped, on a
 * canvas mirrored for the way out: the road goes on toward -x, by `slope` down for each pixel. `t` drives what lives.
 */
export function roadMeeting(c: Pen, who: 'mail' | 'camper', slope: number, t: number, meeting: RoadMeeting): void {
  if (who === 'camper') {
    // Painted looking to the side his sheet is on: turned back over, he faces the wagon.
    c.save();
    c.scale(-1, 1);
    const wave = (.75 + .25 * smoothstep(0, .6, meeting.left)) * (1 - smoothstep(0, .4, meeting.heard ?? 0));
    neighbourStanding(c, 'camper', ROAD_HEIGHT, t, wave);
    c.restore();
    return;
  }
  const back = (along: number, across = 0) => ({ x: along, y: -along * slope - across });
  const bike = back(DASH.length + 8, 62);
  c.save();
  c.translate(bike.x, bike.y);
  fallenBicycle(c, 196, t);
  c.restore();
  // What her satchel lost on the way: more of it near the fall, some on the road, some in the grass.
  for (let i = 0; i < 9; i++) {
    const r = (n: number) => hash2(i, n, 419);
    const p = back(DASH.length * (1 - (i + r(1)) / 9 * (.55 + .45 * i / 9)), 78 * r(2) - 16);
    const wind = t && i % 3 === 1 ? .5 * Math.max(0, Math.sin(t * 2.3 + 5 * r(3))) : 0;
    letter(c, p.x, p.y, 15 + 5 * r(4), r(5) * Math.PI, wind);
  }

  carrier(c, carrierPose(slope, meeting), t);
}

export interface CarrierPose {
  readonly x: number;
  readonly y: number;
  /** 0 standing, 1 running. */
  readonly running: number;
  /** 1 when she runs the way the wagon goes, -1 when she comes back to it. */
  readonly facing: 1 | -1;
  /** Ground covered since she set off, in pixels: her legs go by it. */
  readonly covered: number;
  /** 0 to 1: how far she leans to knock. */
  readonly lean: number;
}

/** Beside her bicycle until the wagon brakes, then along the verge ahead of it, then at the window if Hugo stops for her. */
export function carrierPose(slope: number, { left, called }: RoadMeeting): CarrierPose {
  if (called !== undefined) {
    const u = smoothstep(0, 1, clamp01(called / TO_WINDOW.seconds));
    return {
      // The canvas is mirrored: the window is behind her, toward +x.
      x: -TO_WINDOW.x * u, y: TO_WINDOW.y * u, facing: -1, covered: Math.hypot(TO_WINDOW.x, TO_WINDOW.y) * u,
      running: smoothstep(0, .1, called) * (1 - smoothstep(TO_WINDOW.seconds - .1, TO_WINDOW.seconds, called)),
      lean: Math.max(...TO_WINDOW.knocks.map(at => Math.max(0, 1 - Math.abs(called - at) / .11))),
    };
  }
  const u = smoothstep(0, 1, clamp01((left - DASH.to) / (DASH.from - DASH.to))), along = DASH.length * u;
  return {
    x: along, y: -along * slope, facing: 1, covered: (DASH.length - along) * Math.hypot(1, slope), lean: 0,
    running: smoothstep(DASH.to, DASH.to + .11, left) * (1 - smoothstep(DASH.from - .11, DASH.from, left)),
  };
}

/**
 * Her standing and running pictures. For the tenth of a second she takes to set off or to stop, the new one comes over
 * the old one before that one goes, so that nothing is ever seen through her.
 */
export function carrier(c: Pen, { x, y, running, facing, covered, lean }: CarrierPose, t: number, height = ROAD_HEIGHT): void {
  const alpha = c.globalAlpha;
  c.save();
  c.translate(x, y);
  if (running < 1) {
    c.save();
    c.globalAlpha = alpha * Math.min(1, 2 - 2 * running);
    c.rotate(-.045 * lean);
    c.translate(0, 2 * lean);
    neighbourStanding(c, 'mail', height, t);
    c.restore();
  }
  if (running > 0) {
    c.globalAlpha = alpha * Math.min(1, 2 * running);
    c.scale(facing, 1);
    carrierRunning(c, height, covered);
  }
  c.restore();
}
