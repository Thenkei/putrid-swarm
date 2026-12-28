import { sprite, type ArtImage } from '../engine/assets';
import type { NightSim } from '../core/night';
import { THRESHOLDS, VISIBLE_DOORS } from '../house-layout';
import { clipAtSill, doorSwing, outsideSillDepth } from './house';
import { calmMotion } from './lighting';
import { smoothstep } from '../core/math';
import { depthOf, groundMatrix, project, TW, TH, type View } from './projection';
import { windAt } from './wind';

import { MOPED_RUN_SECONDS, MOPED_EXIT_SECONDS, MOPED_BLAST_RADIUS, BLADE_HALF_WIDTH, BLADE_REACH, mopedLane, mopedImpact } from '../core/epics';
import type { SectorId } from '../core/types';
import blastSheet from './epic-moped-blast.webp';
import blastCelSheet from './epic-moped-blast-cels.webp';
import blastLayout from './moped-blast.json';
const STEEL = '#b7ada0';
// Grid-space blast diameter projected along the horizontal screen axis at unit zoom.
const BLAST_WIDTH = MOPED_BLAST_RADIUS * Math.SQRT2 * TW;
const paintedCels: HTMLCanvasElement[] = [];

/** The tyre bottoms in the 480×320 painting are (86,315) and (401,315).
 * Lay their common baseline along the projected lane and keep height vertical. */
const paintedTyres = { rear: -31 + 86 * 62 / 480, front: -31 + 401 * 62 / 480, y: -34 + 315 * 41.33 / 320 };
const fallbackTyres = { rear: -11, front: 12, y: 6 };

export function mopedMount(angle: number, painted: boolean) {
  const dx = Math.cos(angle), dy = Math.sin(angle);
  const tyres = painted ? paintedTyres : fallbackTyres;
  const centre = (tyres.rear + tyres.front) / 2;
  return [dx, dy, 0, 1, -centre * dx, -centre * dy - tyres.y] as const;
}

function compressFork(ctx: CanvasRenderingContext2D, kick: number) {
  ctx.translate(4, 0);
  ctx.transform(1 - .07 * kick, -.17 * kick, 0, 1, 0, 0);
  ctx.translate(-4, 0);
}

/** The garage and CCTV use the same registered vehicle. The tips extend beyond the front tyre
 * so the special wheel keeps its silhouette in the small feeds and behind the night grading. */
export function drawPaintedMoped(ctx: CanvasRenderingContext2D, rotation = 0, fork = 0): boolean {
  const painted = sprite('epic_moped_art');
  if (!painted) return false;
  // Seven identical blades share a turn; six cels cover the sweep at both garage and CCTV sizes.
  const period = 2 * Math.PI / 7;
  const index = Math.floor((((rotation % period) + period) % period) / period * 6);
  let cel = paintedCels[index];
  if (!cel) {
    cel = document.createElement('canvas');
    cel.width = 210;
    cel.height = 138;
    const paint = cel.getContext('2d')!;
    paint.setTransform(3, 0, 0, 3, 99, 105);
    paintWheelCel(paint, painted.img, index * period / 6);
    paintedCels[index] = cel;
  }
  if (fork) {
    // The headstock is x=4 in the registered painting. The two halves meet
    // along that fixed line while the front axle rises into the fork.
    ctx.drawImage(cel, 0, 0, 111, 138, -33, -35, 37, 46);
    ctx.save();
    compressFork(ctx, fork);
    ctx.drawImage(cel, 111, 0, 99, 138, 4, -35, 33, 46);
    ctx.restore();
  } else {
    ctx.drawImage(cel, -33, -35, 70, 46);
  }
  return true;
}

function paintWheelCel(ctx: CanvasRenderingContext2D, image: ArtImage, rotation: number) {
  ctx.drawImage(image, -31, -34, 62, 41.33);
  ctx.save();
  ctx.translate(20.8, -4.5);
  ctx.scale(.94, 1);
  ctx.rotate(rotation);
  ctx.lineJoin = 'round';
  ctx.lineWidth = .9;
  for (let i = 0; i < 7; i++) {
    ctx.rotate(Math.PI * 2 / 7);
    ctx.fillStyle = '#c4c7c0';
    ctx.strokeStyle = '#302e29';
    ctx.beginPath();
    ctx.moveTo(4.4, -1.2);
    ctx.lineTo(8.3, -2.4);
    ctx.lineTo(14.5, -4.3);
    ctx.lineTo(10.1, 1.2);
    ctx.lineTo(5, 1.45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#fff3c7';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(8.3, -2.4);
    ctx.lineTo(14.0, -4.0);
    ctx.stroke();
  }
  ctx.fillStyle = '#685c49';
  ctx.beginPath(); ctx.arc(0, 0, 3.7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#d5b980';
  ctx.beginPath(); ctx.arc(-.4, -.6, 1.7, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // Put the painted fork back in front of the disc.
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(16,-20); ctx.lineTo(18,-21); ctx.lineTo(21.6,-5.8);
  ctx.lineTo(20.1,-4.5); ctx.closePath(); ctx.clip();
  ctx.drawImage(image, -31, -34, 62, 41.33);
  ctx.restore();
}

function wheel(ctx: CanvasRenderingContext2D, x: number, turn: number, blades: boolean) {
  ctx.save();
  ctx.translate(x, 0);
  ctx.fillStyle = '#231f1d';
  ctx.beginPath();
  ctx.ellipse(0, 0, 7, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#97897b';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.rotate(turn);
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 2);
    ctx.strokeStyle = '#786e62';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(5.5, 0);
    ctx.stroke();
    if (blades) {
      ctx.fillStyle = STEEL;
      ctx.beginPath();
      ctx.moveTo(2, 0);
      ctx.lineTo(9, -2);
      ctx.lineTo(6, 1.2);
      ctx.fill();
    }
  }
  ctx.restore();
}

type Ride = Pick<NonNullable<NightSim['mopedRide']>, 'sector' | 'path' | 'start' | 'contact' | 'blastAt' | 'impact'>;

/** Keep the readable skid on the filmed body; the blades still hit the original simulated path. */
export function mopedStruckPose<T extends { id: number; x: number; y: number }>(actor: T, contact: Ride['contact'], time: number): T {
  if (!contact || actor.id !== contact.id || calmMotion()) return actor;
  const age = time - contact.at;
  const settle = contact.fatal ? 1 : 1 - smoothstep(.17, .48, age);
  const slide = .73 * smoothstep(0, .17, age) * settle;
  if (!slide) return actor;
  return { ...actor, x: actor.x + slide * contact.pushX, y: actor.y + slide * contact.pushY };
}

export function mopedDoorOpen(age: number): number {
  return doorSwing(age, 1.05, 1.40);
}

/** The headlamp lands on the ground along its lane, below bodies and yard objects. */
export function drawMopedHeadlamp(ctx: CanvasRenderingContext2D, view: View, gx: number, gy: number, heading: number, strength: number) {
  if (strength <= 0) return;
  ctx.save();
  ctx.transform(...groundMatrix(view));
  ctx.translate(gx, gy);
  ctx.rotate(heading);
  ctx.translate(.64, 0);
  ctx.scale(2.15, .55);
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha *= strength;
  const pool = ctx.createRadialGradient(.49, 0, 0, .74, 0, .78);
  pool.addColorStop(0, '#ffdf9a9c');
  pool.addColorStop(.38, '#ffc37253');
  pool.addColorStop(1, '#ed944800');
  ctx.fillStyle = pool;
  ctx.fillRect(-.04, -.78, 1.56, 1.56);
  ctx.restore();
}

export function drawMopedLens(ctx: CanvasRenderingContext2D, painted: boolean, strength = 1) {
  ctx.save();
  ctx.globalAlpha *= strength;
  ctx.fillStyle = '#fff2bf';
  ctx.fillRect(painted ? 20 : 10, painted ? -24 : -14, painted ? 3 : 2, 1.8);
  ctx.restore();
}

/** The same blade edges and blast circle on the grass, the feed and the morning print. */
export function drawMopedTarget(ctx: CanvasRenderingContext2D, view: View, sector: SectorId, crowd: boolean, monitor = true) {
  const { start, end, ux, uy, length } = mopedLane(sector);
  const point = (along: number, side: number) => project(view,
    start.x + ux * along - uy * side, start.y + uy * along + ux * side);
  const centre = project(view, end.x, end.y);
  const rx = BLAST_WIDTH * view.zoom / 2;
  const ry = rx * TH / TW;
  const ink = crowd ? '#ffe09a' : '#cfc1a1';
  ctx.save();
  ctx.beginPath();
  ctx.rect(view.x, view.y, view.w, view.h);
  ctx.clip();
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const side of [-BLADE_HALF_WIDTH, BLADE_HALF_WIDTH]) {
    const a = point(-BLADE_REACH, side), b = point(length + BLADE_REACH, side);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }
  ctx.strokeStyle = '#1e150ba8';
  ctx.lineWidth = monitor ? 3 : 5;
  ctx.stroke();
  ctx.strokeStyle = ink;
  ctx.lineWidth = monitor ? 1.3 : 2.5;
  ctx.stroke();
  ctx.translate(centre.x, centre.y);
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.setLineDash([8, 10]);
  ctx.strokeStyle = 'rgba(27,20,12,.85)';
  ctx.lineWidth = monitor ? 3 : 5;
  ctx.stroke();
  ctx.strokeStyle = ink;
  ctx.lineWidth = monitor ? (crowd ? 1.7 : 1) : 2.5;
  ctx.stroke();
  if (!monitor) { ctx.restore(); return; }
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(-8, -4); ctx.lineTo(8, 4);
  ctx.moveTo(8, -4); ctx.lineTo(-8, 4);
  ctx.moveTo(2, -8); ctx.lineTo(10, -24); ctx.lineTo(20, -24);
  ctx.strokeStyle = '#30291c'; ctx.lineWidth = 4; ctx.stroke();
  ctx.strokeStyle = ink; ctx.lineWidth = 1.8; ctx.stroke();
  ctx.fillStyle = '#242019';
  ctx.fillRect(19, -34, 64, 20);
  ctx.font = 'bold 13px monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = ink;
  ctx.fillText('IMPACT', 26, -23);
  ctx.restore();
}

/** Mark current feet on the live feed. No future positions or unseen arrivals. */
export function drawMopedMarks(ctx: CanvasRenderingContext2D, view: View,
  drawn: readonly { x: number; y: number; id: number }[], ids: readonly number[], crowd: boolean) {
  if (!ids.length) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(view.x, view.y, view.w, view.h);
  ctx.clip();
  ctx.beginPath();
  // Leave the legs visible. In the gate surge a full arc per walker would
  // connect into bright stripes across the picture.
  const dense = smoothstep(5, 18, ids.length);
  const radius = 14 - 10 * dense;
  ctx.globalAlpha *= 1 - .25 * dense;
  for (const actor of drawn) {
    if (!ids.includes(actor.id)) continue;
    const p = project(view, actor.x, actor.y);
    ctx.moveTo(p.x + radius, p.y - 2);
    ctx.ellipse(p.x, p.y - 2, radius, radius * .5, 0, 0, Math.PI);
  }
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#211505e6';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = crowd ? '#ffda73' : '#f5e1b4';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();
}

const FIRST_ROLL = .22;

function mopedPosition(ride: Ride, age: number) {
  const sill = THRESHOLDS[ride.sector];
  const [start, next] = ride.path;
  const dx = next.x - start.x, dy = next.y - start.y;
  const progress = Math.min(1, Math.max(0, (age - MOPED_EXIT_SECONDS) / MOPED_RUN_SECONDS));
  // Move along the same line through the painted sill and onto the simulated blade path.
  const t = Math.min(1, Math.max(0, (age - FIRST_ROLL) / (MOPED_EXIT_SECONDS - FIRST_ROLL)));
  const emergence = 2.25 * t * t * (1.8 - .8 * t) - 1.25;
  return {
    gx: sill.gx + (start.x - sill.gx) * emergence + dx * progress,
    gy: sill.gy + (start.y - sill.gy) * emergence + dy * progress,
    distance: (emergence + 1.25) * Math.hypot(start.x - sill.gx, start.y - sill.gy) + progress * Math.hypot(dx, dy),
  };
}

/** Revisit each tyre contact from the ride clock so the dust stays behind when the bike leaves. */
export function mopedTyreDust(ride: Ride, time: number) {
  const age = time - ride.start;
  const firstContact = .72;
  if (age < firstContact || calmMotion()) return [];
  const [start, end] = ride.path;
  const distance = Math.hypot(end.x - start.x, end.y - start.y);
  const ux = (end.x - start.x) / distance, uy = (end.y - start.y) / distance;
  const period = .13, life = .65;
  const last = Math.floor((Math.min(age, MOPED_EXIT_SECONDS + MOPED_RUN_SECONDS) - firstContact) / period);
  const first = Math.max(0, Math.ceil((age - firstContact - life) / period));
  const dust = [];
  for (let i = first; i <= last; i++) {
    const at = firstContact + i * period;
    const since = age - at;
    const p = mopedPosition(ride, at);
    const breeze = windAt(ride.start + at, p.gx, p.gy, .31, 0) * since * .48;
    dust.push({ kind: 'dust' as const, age: since, life, radius: .72,
      x: p.gx - .38 * ux + breeze, y: p.gy - .38 * uy - breeze * .5 });
  }
  return dust;
}

export function mopedRideDrawable(ctx: CanvasRenderingContext2D, view: View, ride: Ride, time: number) {
  const age = time - ride.start;
  if (age < FIRST_ROLL || ride.blastAt !== null) return;
  const front = VISIBLE_DOORS[view.rot].includes(ride.sector);
  if (!front && age < MOPED_EXIT_SECONDS) return;
  const [start, next] = ride.path;
  const position = mopedPosition(ride, age);
  const contact = ride.contact;
  const contactAge = contact ? time - contact.at : Infinity;
  const still = calmMotion();
  const kick = contactAge < .37 && !still
    ? smoothstep(0, .06, contactAge) * (1 - smoothstep(.06, .37, contactAge)) : 0;
  const gx = position.gx - (contact?.pushX ?? 0) * kick * .18;
  const gy = position.gy - (contact?.pushY ?? 0) * kick * .18;
  const { x, y } = project(view, gx, gy);
  const radius = 220 * view.zoom;
  if (x + radius < view.x || x - radius > view.x + view.w || y + radius < view.y || y - radius > view.y + view.h) return;
  const origin = project(view, start.x, start.y);
  const end = project(view, next.x, next.y);
  const facing = end.x >= origin.x ? 1 : -1;
  const angle = Math.atan2(end.y - origin.y, end.x - origin.x);
  const depth = depthOf(view.rot, gx, gy);
  const heading = Math.atan2(next.y - start.y, next.x - start.x);
  const beam = smoothstep(.56, .87, age) * (1 - .25 * kick);
  return {
    depth: front ? outsideSillDepth(view.rot, depth) : depth,
    drawGround: () => drawMopedHeadlamp(ctx, view, gx, gy, heading, beam),
    draw: () => {
      ctx.save();
      ctx.beginPath(); ctx.rect(view.x, view.y, view.w, view.h); ctx.clip();
      if (front && age < 1.05) clipAtSill(ctx, view, ride.sector, facing);
      ctx.translate(x, y); ctx.scale(view.zoom, view.zoom);
      const painted = !!sprite('epic_moped_art');
      ctx.transform(...mopedMount(angle, painted));
      drawRiderlessMoped(ctx, age, position.distance, kick, contactAge, painted, still);
      ctx.restore();
    },
  };
}

function drawRiderlessMoped(ctx: CanvasRenderingContext2D, age: number, distance: number, kick: number, contactAge: number, painted: boolean, still: boolean) {
  const tyres = painted ? paintedTyres : fallbackTyres;
  ctx.fillStyle = '#17141078';
  ctx.beginPath();
  ctx.ellipse((tyres.rear + tyres.front) / 2, tyres.y, 18, 3.8, 0, 0, Math.PI * 2);
  ctx.fill();

  const roll = age - .46;
  const lift = !still && roll > 0 && roll < .38 ? -.16 * Math.sin(Math.PI * roll / .38) : 0;
  if (lift || kick > 0) {
    ctx.translate(tyres.rear, tyres.y);
    ctx.rotate(lift + (kick > 0 ? Math.sin(contactAge * 26) * kick * .13 : 0));
    ctx.translate(-tyres.rear, -tyres.y);
  }
  const turn = still ? 0 : distance / .23;
  if (!drawPaintedMoped(ctx, turn, kick)) {
    drawFallbackFrame(ctx, turn);
  }

  if (kick && painted) compressFork(ctx, kick);
  drawMopedLens(ctx, painted, .68 + .32 * smoothstep(.32, .67, age));
  if (!still && painted) {
    ctx.translate(20.8, -4.5);
    ctx.strokeStyle = '#fce8b1b8';
    ctx.lineWidth = 1.2;
    for (const a of [turn, turn + Math.PI]) {
      ctx.beginPath(); ctx.arc(0,0,14.2,a,a+.58); ctx.stroke();
    }
  }
}

export function drawFallbackFrame(ctx: CanvasRenderingContext2D, rotation: number) {
  wheel(ctx, -11, rotation, false);
  wheel(ctx, 12, rotation, true);
  ctx.lineWidth = 2.6;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#da8857';
  ctx.beginPath();
  ctx.moveTo(-11, 0);
  ctx.lineTo(-7, -11);
  ctx.lineTo(0, -4);
  ctx.lineTo(7, -11);
  ctx.lineTo(12, 0);
  ctx.stroke();
  ctx.fillStyle = '#625d56';
  ctx.fillRect(-5, -6, 8, 6);
  ctx.fillStyle = '#ddd1ad';
  ctx.fillRect(-17, -10, 7, 2);
  ctx.strokeStyle = '#2e2924';
  ctx.beginPath();
  ctx.moveTo(-11,-12);
  ctx.lineTo(-3,-12);
  ctx.moveTo(8,-10);
  ctx.lineTo(6,-17);
  ctx.lineTo(2,-17);
  ctx.stroke();
  ctx.fillStyle = '#ffe5ad';
  ctx.fillRect(8,-15,4,3);
  ctx.fillStyle = '#bb4f38';
  ctx.fillRect(-16,-9,3,2);
}

// Each vignette is registered at ground contact, including the separate, flat scorch decal.
const blastArt = typeof Image === 'undefined' ? null : new Image();
if (blastArt) blastArt.src = blastSheet;

let scorch: HTMLCanvasElement | undefined;

/** The soot is in the ground pass so devices, bodies and the wreck can sit on top of it. */
export function drawMopedScorch(ctx: CanvasRenderingContext2D, view: View, sector: SectorId) {
  if (!blastArt?.naturalWidth) return;
  if (!scorch) {
    scorch = document.createElement('canvas');
    scorch.width = 140; scorch.height = 112;
    const ink = scorch.getContext('2d')!;
    // Take only earth and splinters from the fourth cel. The loose wheel is animated separately.
    ink.drawImage(blastArt, 498, 643, 125, 112, 0, 0, 140, 112);
    ink.globalCompositeOperation = 'destination-in';
    ink.scale(70, 56);
    const edge = ink.createRadialGradient(1, 1, .42, 1, 1, 1);
    edge.addColorStop(0, '#000'); edge.addColorStop(1, '#0000');
    ink.fillStyle = edge; ink.fillRect(0, 0, 2, 2);
  }
  const impact = mopedImpact(sector);
  const p = project(view, impact.x, impact.y);
  ctx.save();
  ctx.translate(p.x, p.y);
  const scale = view.zoom * (view.rot ? -1 : 1);
  ctx.scale(scale, scale);
  ctx.drawImage(scorch, -83, -27, 166, 54);
  ctx.restore();
}

// The third painting leans into the wind; its plume starts well left of the cel centre.
const blastFeet = [[188, 346], [177, 352], [128, 354]] as const;
function blastCel(ctx: CanvasRenderingContext2D, cel: 0 | 1 | 2, width: number,
  alpha: number, drift = 0, lift = 0) {
  if (!blastArt?.complete || !blastArt.naturalWidth || alpha <= 0) return;
  const [x, y] = blastFeet[cel];
  const inherited = ctx.globalAlpha;
  ctx.globalAlpha = inherited * Math.min(1, alpha);
  ctx.drawImage(blastArt, (cel % 2) * 384, Math.floor(cel / 2) * 384, 384, 384,
    drift - x * width / 384, -lift - y * width / 384, width, width);
  ctx.globalAlpha = inherited;
}

// The blast painted frame by frame (tools/moped-blast.py): flash, fireball, the fire sinking into its smoke, the smoke
// rising and thinning. Each cel stands on the impact point; the older three paintings stay for reduced motion.
const blastCels = typeof Image === 'undefined' ? null : new Image();
if (blastCels) blastCels.src = blastCelSheet;
/** When each painted cel comes up, in seconds after the blast. The fire is a flipbook; the smoke cels dissolve into one another. */
export const BLAST_CEL_TIMES = [0, .05, .11, .18, .30, .44, .60, .78, .98, 1.18, 1.40, 1.64, 1.90, 2.16, 2.42] as const;
export const BLAST_SECONDS = 2.75;
/** The first cel that is smoke rather than fire: from its time on the smoke drifts on the wind. */
export const SMOKE_FROM = 8;
/** The older fireball painting's width on screen, as a share of the blast's footprint. */
const FIRE_WIDTH = .85;

/** Which painted cel shows `age` seconds after the blast, and how far the next one has dissolved over it. */
export function blastCelAt(age: number): { cel: number; next: number; mix: number } {
  let cel = 0;
  while (cel + 1 < BLAST_CEL_TIMES.length && age >= BLAST_CEL_TIMES[cel + 1]!) cel++;
  const last = cel + 1 >= BLAST_CEL_TIMES.length;
  if (cel < SMOKE_FROM - 1 || last) return { cel, next: cel, mix: 0 };
  const start = BLAST_CEL_TIMES[cel]!, end = BLAST_CEL_TIMES[cel + 1]!;
  return { cel, next: cel + 1, mix: smoothstep(.55, 1, (age - start) / (end - start)) };
}

function paintedBlastCel(ctx: CanvasRenderingContext2D, cel: number, width: number, alpha: number, drift: number): void {
  if (!blastCels || alpha <= 0) return;
  const { columns, cellW, cellH, footX, footY, fireCel } = blastLayout;
  const k = width * FIRE_WIDTH / fireCel;
  const inherited = ctx.globalAlpha;
  ctx.globalAlpha = inherited * Math.min(1, alpha);
  ctx.drawImage(blastCels, (cel % columns) * cellW, Math.floor(cel / columns) * cellH, cellW, cellH,
    drift - footX * k, -footY * k, cellW * k, cellH * k);
  ctx.globalAlpha = inherited;
}

/** The ignition and the flame share one light envelope on the ground and across the CCTV feeds. */
export function mopedBlastLight(age: number, still: boolean): number {
  if (age < 0) return 0;
  if (still) return .38 * (1 - smoothstep(.5, 1.45, age));
  const flash = 1 - smoothstep(.06, .33, age);
  const fire = smoothstep(.035, .17, age) * (1 - smoothstep(.26, 1.12, age));
  return .8 * flash + .2 * fire;
}

/** The flash falls on the ground. The upright fire and smoke sort with their impact point. */
export function mopedBlastDrawable(ctx: CanvasRenderingContext2D, view: View, ride: Ride, time: number) {
  if (ride.blastAt === null) return;
  const age = time - ride.blastAt;
  if (age < 0 || age >= 2.75) return;
  const { x, y } = project(view, ride.impact.x, ride.impact.y);
  const width = BLAST_WIDTH;
  const reach = width * view.zoom;
  if (x + reach < view.x || x - reach > view.x + view.w || y + reach < view.y || y - reach > view.y + view.h) return;
  const still = calmMotion();
  return {
    depth: depthOf(view.rot, ride.impact.x, ride.impact.y),
    drawGround() {
      const light = mopedBlastLight(age, still);
      if (light <= 0) return;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(view.zoom, view.zoom * TH / TW);
      const pool = ctx.createRadialGradient(0, 0, 0, 0, 0, width * .53);
      pool.addColorStop(0, 'rgba(255,211,112,' + (.68 * light) + ')');
      pool.addColorStop(.52, 'rgba(249,137,61,' + (.42 * light) + ')');
      pool.addColorStop(1, 'rgba(238,100,27,0)');
      ctx.fillStyle = pool; ctx.fillRect(-width * .53, -width * .53, width * 1.06, width * 1.06);
      ctx.restore();
    },
    draw() {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(view.rot ? -view.zoom : view.zoom, view.zoom);
      if (still) {
        blastCel(ctx, age < 1 ? 1 : 2, width * .64, age < 1 ? .9 : .62);
      } else if (blastCels?.complete && blastCels.naturalWidth) {
        const { cel, next, mix } = blastCelAt(age);
        // The smoke leaves on the wind once the fire is out; the last wisps fade away.
        const breeze = windAt(time - .18, ride.impact.x, ride.impact.y, .41, 0);
        const drift = Math.max(0, age - BLAST_CEL_TIMES[SMOKE_FROM]!) * (3 + breeze * 18);
        const fade = 1 - smoothstep(2.3, BLAST_SECONDS, age);
        paintedBlastCel(ctx, cel, width, fade * (1 - mix * mix), drift);
        if (next !== cel) paintedBlastCel(ctx, next, width, fade * mix, drift);
      } else {
        const swell = Math.min(1, age / .33);
        blastCel(ctx, 0, width * (.42 + .32 * swell), Math.max(0, 1 - age / .30));
        const fire = Math.min(1, age / .16) * Math.max(0, Math.min(1, (1.05 - age) / .50));
        blastCel(ctx, 1, width * (.49 + .39 * swell), fire);
        const smoke = smoothstep(.41, .99, age) * (1 - smoothstep(1.25, 2.75, age));
        const breeze = windAt(time - .18, ride.impact.x, ride.impact.y, .41, 0);
        const rise = Math.max(0, age - .42);
        blastCel(ctx, 2, width * (.55 + Math.min(rise, 2) * .105), smoke * .81, rise * (7 + breeze * 31), rise * 19);
      }
      ctx.restore();
    },
  };
}
