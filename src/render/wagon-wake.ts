import sweep from './wagon-turn.json';
import { calmMotion } from './lighting';
import { clamp01, hash2, smoothstep } from './noise';
import { windAt } from './wind';

export const ROAD_PX_PER_METRE = 34;
const leaves = ['#b95621', '#d08027', '#a94620', '#dba136'];

/** Local coordinates of the low beams. Near the bumper they are still
 * separate, then merge and fade at the end of the painted pools. */
export function beamLight(side: number, along: number) {
  const width = .30 + .16 * (along - 1.36);
  return smoothstep(1.36, 2.1, along) * (1 - smoothstep(3.2, 6.5, along))
    * (1 - smoothstep(.16, Math.max(.17, width), Math.abs(Math.abs(side) - .42)));
}

/** Windborne seeds in fixed world cells. Only the ones currently in a
 * low beam catch the light. The tyre wake behind the car stays dark. */
export function beamDust(c: CanvasRenderingContext2D, gx: number, gy: number, yaw: number, time: number, power: number) {
  if (power <= 0 || calmMotion()) return;
  const co = Math.cos(yaw), si = Math.sin(yaw);
  const ix = Math.floor(gx - si * 3.8), iy = Math.floor(gy + co * 3.8);
  c.save();
  c.globalCompositeOperation = 'screen';
  c.fillStyle = '#ffeeaf';
  const light = c.globalAlpha * power;
  for (let x = ix - 4; x <= ix + 4; x++) for (let y = iy - 4; y <= iy + 4; y++) {
    const phase = hash2(x, y, 52) * 6.28;
    const dx = x - gx + hash2(x, y, 61) + .21 * Math.sin(1.3 * time + phase);
    const dy = y - gy + hash2(x, y, 71) + .09 * Math.cos(.8 * time + phase);
    const u = co * dx + si * dy, v = -si * dx + co * dy;
    const level = beamLight(u, v);
    if (level <= 0) continue;
    // Both axes have the same vertical contribution to the isometric
    // projection. Subtract the lift before transforming to car space.
    const lift = .09 + .34 * hash2(x, y, 43) + .06 * Math.sin(2.2 * time + phase);
    const r = .014 + .026 * hash2(x, y, 39);
    c.globalAlpha = light * level * (.63 + .30 * Math.sin(time * 4 + phase));
    c.beginPath();
    c.arc(u - lift * (co + si), v - lift * (co - si), r, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

function leaf(c: CanvasRenderingContext2D, x: number, y: number, angle: number, size: number, colour: string) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(size, size * (.35 + .65 * Math.abs(Math.cos(angle * 1.6))));
  c.fillStyle = '#77391b';
  c.beginPath();
  c.moveTo(-1, 0);
  c.quadraticCurveTo(.12, 1.08, 1, 0);
  c.fill();
  c.beginPath();
  c.moveTo(-1, 0);
  c.quadraticCurveTo(-.15, -.98, 1, 0);
  c.fillStyle = colour;
  c.fill();
  c.restore();
}

/** Revisit the last few metres of tyre contact. Each kick belongs to a
 * particular patch of dirt, so it travels with the ground through braking. */
export function drawRoadWake(c: CanvasRenderingContext2D, cx: number, cy: number,
  metres: number, speed: number, time: number, wet: number, offset: number, pxPerTile: number): void {
  if (speed <= 0) return;
  const force = clamp01(speed / 9.6);
  const opacity = c.globalAlpha * smoothstep(0, 4, speed);
  const dust = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  const tint = `${245 - 52 * wet},${199 - 26 * wet},${128 + 17 * wet}`;
  dust.addColorStop(0, `rgb(${tint})`);
  dust.addColorStop(.52, `rgba(${tint},.4)`);
  dust.addColorStop(1, `rgba(${tint},0)`);
  c.save();
  const last = Math.floor(metres * 2);
  for (let i = last - 24; i <= last; i++) {
    const rand = (n: number) => hash2(i, n, 319);
    const behind = metres - (i + .85 * rand(0)) / 2;
    if (behind <= 0) continue;
    // The wagon was moving faster when it kicked up the distant dust.
    const age = 2 * behind / (speed + Math.sqrt(speed * speed + 10 * (1 - force) * behind));
    if (age >= 1.2) continue;
    const far = i % 3 === 0;
    const x = cx + (far ? 26 : 110) + behind * ROAD_PX_PER_METRE;
    const y = cy - (far ? 50 : 14) - behind * ROAD_PX_PER_METRE * sweep.slope;
    const phase = rand(1) * 6.28;
    const life = age / (1.2 - wet * .55);
    // Sample the gust at the tyre patch, never at the scrolling screen x.
    const drift = age * 23 * windAt(time - .5 * age, (x + offset) / pxPerTile, far ? -.57 : .57, rand(1), 0);
    if (life < 1) {
      const radius = (20 + life * 66) * (.8 + .44 * rand(2));
      c.save();
      c.translate(x + 24 * age + drift, y - age * (21 + 60 * rand(3)) + 8 * Math.sin(time * 4 + phase));
      c.rotate(-.38);
      c.scale(radius, radius * (.57 + age * .28));
      c.fillStyle = dust;
      c.globalAlpha = opacity * (.29 - .2 * wet) * force * (1 - life) ** 2;
      c.fillRect(-1, -1, 2, 2);
      c.restore();
    }

    // Stones bounce once. A leaf turns edge-on and drifts further before landing.
    const foliage = rand(4) < .16;
    const t = age / ((foliage ? .75 : .32) * (.78 + .45 * rand(5)));
    if (t > 1) continue;
    const size = foliage ? 5 + 3 * rand(6) : 1 + 1.5 * rand(6);
    const dx = (54 + 58 * rand(7)) * t * (2 - t);
    const px = x + dx + (foliage ? Math.sin(t * 9 + phase) * 18 * t + drift : 0);
    const ground = y - dx * sweep.slope + (far ? -1 : 1) * (8 + 50 * rand(8)) * t;
    const hop = foliage ? t : t < .7 ? t / .7 : (t - .7) / .3;
    const height = 4 * hop * (1 - hop) * (foliage ? 52 : t < .7 ? 17 : 4) * force;
    c.globalAlpha = opacity * (1 - smoothstep(.62, 1, t));
    c.fillStyle = '#38190862';
    c.beginPath();
    c.ellipse(px, ground, size, size * .32, -.38, 0, Math.PI * 2);
    c.fill();
    if (foliage) leaf(c, px, ground - height, phase + t * 9, size, leaves[Math.floor(rand(9) * 4)]!);
    else {
      c.fillStyle = rand(9) < .5 ? '#503a2a' : '#d1a96e';
      c.beginPath();
      c.ellipse(px, ground - height, size, size * .66, phase + t * 7, 0, Math.PI * 2);
      c.fill();
    }
  }
  c.restore();
}
