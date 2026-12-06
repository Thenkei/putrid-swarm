import { calmMotion, type Light } from './lighting';
import { clamp01, smoothstep } from './noise';
import { unproject, type View } from './projection';

const ORIGIN_X = 448;
const ORIGIN_Y = 420;
export const PORCH_BURST_SECONDS = .45;
export const PORCH_RESIDUE_SECONDS = 1.12;
const REACH = 290;
const FRONT_SECONDS = .09;
const fraction = (n: number) => n - Math.floor(n);
const flameX = (aim: number, y: number) => ORIGIN_X + (aim - ORIGIN_X) * (ORIGIN_Y - y) / REACH;
const plumeWidth = (depth: number, turbulence = 0) => 3 + (87 + turbulence * 24) * depth * Math.sin(Math.PI * depth) ** .48;

/** Measure contact against the visible outer plume, allowing for the target's body. */
export function porchContact(aim: number, point: { x: number; y: number }): boolean {
  const depth = (ORIGIN_Y - point.y) / REACH;
  return depth >= 0 && depth <= 1 && point.x >= 0 && point.x <= 896 &&
    Math.abs(point.x - flameX(aim, point.y)) <= plumeWidth(depth) + 12;
}
export interface PorchBurst {
  readonly age: number;
  readonly aim: number;
  readonly wind: number;
  readonly contacts: readonly { x: number; y: number }[];
  /** Where the flame really leaves from and goes; without it, the flame's own upright space is the picture's. */
  readonly pose?: PorchPose;
}

/**
 * The flame is worked out in its own upright space: the nozzle at the bottom centre, straight up the picture.
 * A pose lays that space on the yard: the nozzle at the tip of the lance Hugo holds on the porch, the flame
 * toward where he aims, at the size it has from there.
 */
export interface PorchPose {
  readonly x: number;
  readonly y: number;
  /** Direction of the flame in the picture, in radians from the x axis. */
  readonly angle: number;
  readonly scale: number;
}
/** How far the flame carries from the lance, in the flame's own space. */
export const PORCH_REACH = REACH;
/** The aim of a posed flame: straight ahead in its own space. */
export const PORCH_AHEAD = ORIGIN_X;

export function porchPose(tip: { x: number; y: number }, toward: { x: number; y: number }, scale: number): PorchPose {
  return { x: tip.x, y: tip.y, angle: Math.atan2(toward.y - tip.y, toward.x - tip.x), scale };
}

/** A point of the flame's own space, in the picture. */
export function fromPose(pose: PorchPose | undefined, x: number, y: number): { x: number; y: number } {
  if (!pose) return { x, y };
  const turn = pose.angle + Math.PI / 2, cos = Math.cos(turn), sin = Math.sin(turn);
  const dx = (x - ORIGIN_X) * pose.scale, dy = (y - ORIGIN_Y) * pose.scale;
  return { x: pose.x + dx * cos - dy * sin, y: pose.y + dx * sin + dy * cos };
}

/** A point of the picture, in the flame's own space. */
export function toPose(pose: PorchPose, x: number, y: number): { x: number; y: number } {
  const turn = pose.angle + Math.PI / 2, cos = Math.cos(turn), sin = Math.sin(turn);
  const dx = x - pose.x, dy = y - pose.y;
  return { x: ORIGIN_X + (dx * cos + dy * sin) / pose.scale, y: ORIGIN_Y + (-dx * sin + dy * cos) / pose.scale };
}

function plumeReach(age: number, still: boolean): number {
  return still ? 1 : Math.min(1, .15 + age / FRONT_SECONDS);
}

function flamePower(age: number): number {
  return smoothstep(-.022, .069, age) * (1 - smoothstep(.25, PORCH_BURST_SECONDS, age));
}

function plumeCentre(burst: PorchBurst, depth: number, still: boolean, age = burst.age): number {
  const y = ORIGIN_Y - REACH * depth;
  const bend = still ? 0 : depth * (6 * Math.sin(depth * 17 - age * 24) + 10 * burst.wind * depth);
  return flameX(burst.aim, y) + bend;
}

function contactGlow(burst: PorchBurst, y: number, still: boolean): number {
  const depth = clamp01((ORIGIN_Y - y) / REACH);
  const arrival = still ? 0 : Math.max(0, depth - .15) * FRONT_SECONDS;
  const since = burst.age - arrival;
  return smoothstep(0, .058, since) * (1 - smoothstep(.23, .79, since));
}

/** Emit along the airborne flame and project its footprint onto the sloping yard. The night
 * light map multiplies this irradiance into the painted ground, obstacles and silhouettes. */
export function porchLights(view: View, burst: PorchBurst): Light[] {
  const { age, contacts } = burst;
  if (age < 0 || age >= PORCH_RESIDUE_SECONDS) return [];
  const still = calmMotion();
  const reach = plumeReach(age, still);
  const power = flamePower(age) * (still ? .63 : 1);
  const lights: Light[] = [];
  const emit = (ownX: number, ownY: number, radius: number, intensity: number, color: string, lift = 0) => {
    const { x, y } = fromPose(burst.pose, ownX, ownY);
    const { gx, gy } = unproject(view, x, y);
    lights.push({ gx, gy, radius, intensity, color, lift });
  };
  // Each pool is flattened in isometric space. Their overlap makes a continuous amber
  // reflection. The pale near-field falls away to red under the detached flame tips.
  for (let i = 0; i < 7 && power > 0; i++) {
    const depth = i / 6;
    if (depth > reach) break;
    const y = ORIGIN_Y - depth * REACH;
    const height = (8 + 23 * Math.sin(Math.PI * depth * .83)) * view.zoom;
    const intensity = power * (.58 - depth * .20) * (i === 0 || still ? 1 : smoothstep(0, .10, reach - depth + .05));
    emit(plumeCentre(burst, depth, still), y + height, 1.48 + .95 * depth,
      intensity, depth < .35 ? 'rgba(255,186,99,.92)' : 'rgba(255,121,49,.86)');
  }
  for (const point of contacts) {
    const bounce = contactGlow(burst, point.y, still) * (still ? .65 : 1);
    if (bounce <= 0) continue;
    emit(point.x, point.y + 2, 1.37, bounce * .65, 'rgba(255,121,42,.90)');
    emit(point.x, point.y, .80, bounce * .55, 'rgba(255,171,83,.91)', 14);
  }
  return lights;
}

function hotPlume(ctx: CanvasRenderingContext2D, burst: PorchBurst, still: boolean) {
  const power = flamePower(burst.age);
  if (power <= 0) return;
  const reach = plumeReach(burst.age, still);
  const wave = still ? .2 : burst.age / PORCH_BURST_SECONDS;
  // The lifted outer gases roll more strongly than the hot core at the nozzle.
  for (const [radius, alpha, color] of [[1,.61,'#ed5e26'], [.69,.73,'#ff9b38'], [.36,.86,'#ffdc83']] as const) {
    ctx.globalCompositeOperation = radius === 1 ? 'source-over' : 'screen';
    const length = reach * (.81 + .19 * radius);
    ctx.beginPath();
    for (const side of [-1, 1]) for (let i = 0; i <= 30; i++) {
      const p = side < 0 ? i / 30 : 1 - i / 30;
      const depth = p * length;
      const curl = Math.sin(p * 23 - wave * 16 + side * .81) * Math.sin(p * 11 + wave * 13);
      const x = plumeCentre(burst, depth, still) + side * plumeWidth(p, curl) * radius * Math.sqrt(length);
      const y = ORIGIN_Y - depth * REACH;
      if (side < 0 && i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.globalAlpha = alpha * power * (still ? .84 : 1);
    const gradient = ctx.createLinearGradient(0, ORIGIN_Y, 0, ORIGIN_Y - length * REACH);
    gradient.addColorStop(0, '#fff1be');
    gradient.addColorStop(.25, color);
    gradient.addColorStop(.72, color + 'c4');
    gradient.addColorStop(1, color + '18');
    ctx.fillStyle = gradient;
    ctx.fill();
  }
  ctx.globalAlpha = .35 * power;
  for (let i = 0; i < 8; i++) {
    const p = reach * (.23 + fraction(i * .382 + wave * .52) * .65);
    const x = plumeCentre(burst, p, still) + Math.sin(i * 17.1 + wave * 4) * plumeWidth(p) * .74;
    const y = ORIGIN_Y - p * REACH;
    const r = 7 + 16 * p;
    const curl = ctx.createRadialGradient(x, y, 0, x, y, r);
    curl.addColorStop(0, '#ffe6a9c5'); curl.addColorStop(.48, '#ffa74679'); curl.addColorStop(1, '#ed641600');
    ctx.fillStyle = curl; ctx.fillRect(x-r, y-r, 2*r, 2*r);
    const side = i % 2 ? 1 : -1;
    ctx.strokeStyle = '#ffbd688e';
    ctx.lineWidth = 1.15 + p * 1.28;
    ctx.beginPath();
    ctx.moveTo(x - side * r * .42, y + r * .49);
    ctx.quadraticCurveTo(x + side * r * .77, y - r * .75, x + side * r * .58, y - r * .89);
    ctx.stroke();
  }
}

function risingSmoke(ctx: CanvasRenderingContext2D, burst: PorchBurst) {
  ctx.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 8; i++) {
    const depth = .34 + fraction(i * .382) * .57;
    const emitted = .13 + i * .027 + depth * .09;
    const age = burst.age - emitted;
    if (age <= 0) continue;
    const opacity = smoothstep(0, .16, age) * (1 - smoothstep(.36, .86, age));
    if (opacity <= 0) continue;
    const y = ORIGIN_Y - depth * REACH - age * (49 + i * 2.4);
    const x = plumeCentre(burst, depth, false, emitted) + (fraction(i * .711) - .5) * 42 + burst.wind * age * 43;
    ctx.save(); ctx.translate(x, y); ctx.rotate(-.07 + burst.wind * .19); ctx.scale(1.33, .85);
    const radius = 13 + 19 * age + 11 * depth;
    const smoke = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    smoke.addColorStop(0, '#8a7772a5'); smoke.addColorStop(.43, '#625a59b6'); smoke.addColorStop(1, '#3f394300');
    ctx.globalAlpha = .42 * opacity;
    ctx.fillStyle = smoke; ctx.fillRect(-radius, -radius, 2 * radius, 2 * radius);
    ctx.restore();
  }
}

function emberTrail(ctx: CanvasRenderingContext2D, burst: PorchBurst) {
  ctx.globalCompositeOperation = 'screen';
  ctx.strokeStyle = '#ffca63'; ctx.lineWidth = 1.6;
  for (let i = 0; i < 24; i++) {
    const age = burst.age - fraction(i * .618) * .24;
    const life = .23 + fraction(i * .472) * .48;
    if (age <= 0 || age >= life) continue;
    const spread = fraction(i * .371) * 2 - 1;
    const y = ORIGIN_Y - age * (344 + 261 * fraction(i * .721)) + age * age * 145;
    const x = flameX(burst.aim, y) + (spread * 138 + burst.wind * 42) * age;
    ctx.globalAlpha = Math.min(1, age * 33) * (1 - age / life) ** 1.55;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + spread * 2, y - 3); ctx.stroke();
  }
}

/**
 * The sight, visible plume and light over the yard all start at the same nozzle. `held` is the view from behind
 * the nozzle, with the mitt at the edge of the picture; a flame posed on the yard is held by the figure drawn there.
 */
export function porchFlame(ctx: CanvasRenderingContext2D, aim: number, bursts: readonly PorchBurst[], heatAge: number, held = true) {
  const still = calmMotion();
  const last = bursts.at(-1);
  const firing = last && last.age < PORCH_BURST_SECONDS;
  ctx.save();
  for (const burst of bursts) {
    ctx.save();
    if (burst.pose) {
      ctx.translate(burst.pose.x, burst.pose.y);
      ctx.rotate(burst.pose.angle + Math.PI / 2);
      ctx.scale(burst.pose.scale, burst.pose.scale);
      ctx.translate(-ORIGIN_X, -ORIGIN_Y);
    }
    if (!still) risingSmoke(ctx, burst);
    hotPlume(ctx, burst, still);
    if (!still) emberTrail(ctx, burst);
    ctx.globalCompositeOperation = 'screen';
    for (const contact of burst.contacts) {
      const bounce = contactGlow(burst, contact.y, still);
      if (bounce <= 0) continue;
      const r = still ? 17 : 13 + 11 * smoothstep(0, .45, burst.age);
      const y = contact.y - 14;
      const heat = ctx.createRadialGradient(contact.x, y, 1, contact.x, y, r);
      heat.addColorStop(0, '#ffe4aa'); heat.addColorStop(.45, '#fc964b'); heat.addColorStop(1, '#e9511900');
      ctx.globalAlpha = (still ? .37 : .56) * bounce;
      ctx.fillStyle = heat; ctx.fillRect(contact.x - r, y - r, r * 2, r * 2);
    }
    ctx.restore();
  }
  ctx.restore();
  if (!held) return;
  if (!firing) {
    ctx.save();
    ctx.strokeStyle = '#ffdb9cc7';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 9]);
    ctx.beginPath(); ctx.moveTo(ORIGIN_X, ORIGIN_Y); ctx.lineTo(aim, 130); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = '#ffeac2';
    ctx.beginPath(); ctx.moveTo(aim - 15, 130); ctx.lineTo(aim - 5, 130);
    ctx.moveTo(aim + 5, 130); ctx.lineTo(aim + 15, 130);
    ctx.moveTo(aim, 123); ctx.lineTo(aim, 128); ctx.stroke();
    ctx.restore();
  }
  ctx.save();
  const recoil = firing && !still ? 6 * smoothstep(0, .05, last.age) * (1 - smoothstep(.06, .25, last.age)) : 0;
  ctx.translate(ORIGIN_X, ORIGIN_Y + recoil);
  ctx.rotate(Math.atan2((firing ? last.aim : aim) - ORIGIN_X, REACH));
  const tip = ctx.createLinearGradient(-13, 0, 13, 0);
  tip.addColorStop(0, '#2e2923'); tip.addColorStop(.35, '#927d64'); tip.addColorStop(.56, '#50493e'); tip.addColorStop(1, '#181714');
  ctx.fillStyle = tip; ctx.fillRect(-10, -29, 20, 39);
  ctx.fillStyle = '#ad9071'; ctx.fillRect(-12, -28, 24, 3);
  if (heatAge >= 0 && heatAge < .75) {
    ctx.save(); ctx.globalAlpha *= .8 * (1 - smoothstep(.14, .75, heatAge));
    ctx.fillStyle = '#ffc56d'; ctx.fillRect(-11, -28, 22, 3); ctx.restore();
  }
  // The browned seam and quilted check read as a familiar kitchen mitt at the edge of the view.
  ctx.fillStyle = '#875642';
  const mitt = new Path2D('M5 12 Q4 1 13 -4 Q13 -12 20 -13 Q26 -14 26 -8 Q35 -11 40 -3 L46 15 Z');
  ctx.fill(mitt); ctx.strokeStyle = '#352b23'; ctx.lineWidth = 2.3; ctx.stroke(mitt);
  ctx.save(); ctx.clip(mitt); ctx.strokeStyle = '#c6a17a'; ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let n = -10; n < 65; n += 7) {
    ctx.moveTo(n,-17); ctx.lineTo(n + 19,12); ctx.moveTo(n,12); ctx.lineTo(n + 19,-17);
  }
  ctx.stroke(); ctx.restore();
  ctx.restore();
}
