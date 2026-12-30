import { sprite, warmArt } from '../engine/assets';
import WALK from './hero-walk.json';
import { smoothstep } from './noise';
import { windAt } from './wind';
import type { Rot } from './projection';

const silhouettes = new Map<string, HTMLCanvasElement>();

const shadowKey = (oneArm: boolean) => oneArm ? 'walk_one_arm' : 'walk';

/**
 * Cuts his shadow out before the night begins. The atlas takes a tenth of a second to decode, and the first time he is
 * seen behind the curtain is the instant a door gives way.
 */
export async function prepareCurtainShadow(oneArm: boolean): Promise<void> {
  if (silhouettes.has(shadowKey(oneArm))) return;
  await warmArt(['hero_walk']);
  walkShadow(oneArm);
}

/**
 * The painted walk to the right (hero_walk, two rows of eight cels per painting, the two-armed one first, the
 * one-armed one next), cut out of the atlas and filled with the shadow colour: only those two rows, not the
 * whole atlas, which is many times larger.
 */
function walkShadow(oneArm: boolean) {
  const key = shadowKey(oneArm);
  let mask = silhouettes.get(key);
  if (mask) return mask;
  const art = sprite('hero_walk');
  if (!art) return;
  const atlasScale = art.w / (WALK.columns * WALK.cellWidth);
  const rows = WALK.frames / WALK.columns;
  mask = document.createElement('canvas');
  mask.width = WALK.columns * WALK.cellWidth;
  mask.height = rows * WALK.cellHeight;
  const g = mask.getContext('2d');
  if (!g) return;
  const top = (oneArm ? rows : 0) * WALK.cellHeight * atlasScale;
  g.drawImage(art.img, 0, top, art.w, mask.height * atlasScale, 0, 0, mask.width, mask.height);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#251c27';
  g.fillRect(0, 0, mask.width, mask.height);
  silhouettes.set(key, mask);
  return mask;
}

/** The older four-cel walk, kept for when the painted one is missing. */
function shadowSheet(oneArm: boolean) {
  const key = oneArm ? 'hero_departure_one_arm' : 'hero_departure';
  let mask = silhouettes.get(key);
  if (mask) return mask;
  const art = sprite(key);
  if (!art) return;
  mask = document.createElement('canvas');
  mask.width = art.w;
  mask.height = art.h;
  const g = mask.getContext('2d');
  if (!g) return;
  g.drawImage(art.img, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#251c27';
  g.fillRect(0, 0, art.w, art.h);
  silhouettes.set(key, mask);
  return mask;
}

export interface IndoorPassage { age: number; remaining: number; oneArm: boolean }

/** Pane coordinates in the two painted facades. Clip each pane separately to keep its mullions. */
export function curtainShadow(ctx: CanvasRenderingContext2D, rot: Rot, passage: IndoorPassage,
  atticIntact: boolean, flash: number, still: boolean) {
  const walk = walkShadow(passage.oneArm);
  const mask = walk ?? shadowSheet(passage.oneArm);
  if (!mask || (rot && !atticIntact)) return;
  const [x, y, w, h, slope] = !rot ? [513, 342, 42, 52, -.31] as const
    : [205, 289, 43, 72, .17] as const;
  const go = smoothstep(.05, 1.26, passage.age);
  const back = 1 - smoothstep(.02, .86, passage.remaining);
  const travel = go - back;
  const moving = go < 1 || back > 0;
  const frame = moving && !still ? Math.floor(passage.age * 7) % 4 : 1;
  const sw = mask.width / 4, sh = mask.height / 2;
  ctx.save();
  ctx.transform(1, slope, 0, 1, x, y);
  ctx.beginPath();
  const cols = 2, rows = 2;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++)
    ctx.rect(i * w / cols + 1, j * h / rows + 1, w / cols - 3, h / rows - 3);
  ctx.clip();
  if (rot) {
    // Keep the nailed diagonal board in front of both panes on the rear gable.
    ctx.beginPath();
    ctx.rect(-1, -1, w + 2, h + 2);
    ctx.moveTo(-1, 33);
    ctx.lineTo(w + 1, 13);
    ctx.lineTo(w + 1, 33);
    ctx.lineTo(-1, 53);
    ctx.closePath();
    ctx.clip('evenodd');
  }
  if (flash > 0) {
    ctx.fillStyle = 'rgba(255,222,159,' + (.63 * flash) + ')';
    ctx.fillRect(0, 0, w, h);
  }
  const width = h * 1.36, height = width * sh / sw;
  ctx.translate(w * (-.68 + 1.26 * travel), h * .015 + flash * 2);
  ctx.scale(back > 0 ? -1 : 1, 1);
  ctx.globalAlpha *= .84 + .16 * flash;
  if (walk) drawWalkShadow(ctx, walk, width / OLD_CELL.width, w * 1.26 * (go + back), moving && !still);
  else ctx.drawImage(mask, frame * sw, 0, sw, sh, -width * .5, -height * .04, width, height);
  ctx.restore();
}

/** Where the older sheet's figure stood in its 332 by 379.5 cell: its head and its boots, centred across it. */
const OLD_CELL = { width: 332, height: 379.5, head: 28, boots: 318 } as const;
/** The passing pose, standing tall on one leg, for a figure that does not walk. */
const STILL_CEL = 4;

/**
 * The painted walk as large as the older figure was and with the head where its head was, the cel chosen by
 * the distance the shadow has crossed the pane: a stride of the painting spans as much of the pane as the
 * shadow moves while it is shown, so the boots do not skate under it.
 */
function drawWalkShadow(ctx: CanvasRenderingContext2D, mask: HTMLCanvasElement, oldScale: number, walked: number, moving: boolean) {
  const way = WALK.right;
  const figure = way.height;
  const scale = oldScale * (OLD_CELL.boots - OLD_CELL.head) / figure;
  const stride = 2 * Math.abs(way.step[0]!) * scale;
  const cel = moving ? Math.floor(walked / stride * WALK.frames) % WALK.frames : STILL_CEL;
  const head = -OLD_CELL.height * oldScale * .04 + OLD_CELL.head * oldScale;
  const x = cel % WALK.columns * WALK.cellWidth, y = Math.floor(cel / WALK.columns) * WALK.cellHeight;
  ctx.drawImage(mask, x, y, WALK.cellWidth, WALK.cellHeight,
    -WALK.cellWidth / 2 * scale, head - (way.footY - figure) * scale, WALK.cellWidth * scale, WALK.cellHeight * scale);
}

export const MOTH_CONTACT = 2.2;
export const BARN_GLASS = { x: 472, y: 562 } as const;
const BARN_HOOK_Y = 528;
const LANTERN_FREQUENCY = 18;
const LANTERN_DAMPING = 3.2;
const MOTH_ESCAPE = 1.18;

export interface BarnLanternPose {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly intensity: number;
}

/** A knock starts a single departure; successive knocks only postpone the return. */
export class BarnMoth {
  constructor(public start = 0) { }
  flight: number | null = null;
  lastKnock = -Infinity;
  private swingAngle = 0;
  private swingRate = 0;
  private launchGlass: BarnLanternPose | null = null;
  private tapped = false;

  private swing(time: number) {
    const age = time - this.lastKnock;
    if (age < 0 || age > 2.2) return { angle: 0, rate: 0 };
    const cosine = Math.cos(LANTERN_FREQUENCY * age), sine = Math.sin(LANTERN_FREQUENCY * age);
    const b = (this.swingRate + LANTERN_DAMPING * this.swingAngle) / LANTERN_FREQUENCY;
    const decay = Math.exp(-LANTERN_DAMPING * age);
    const angle = decay * (this.swingAngle * cosine + b * sine);
    const rate = decay * LANTERN_FREQUENCY * (b * cosine - this.swingAngle * sine) - LANTERN_DAMPING * angle;
    return { angle, rate };
  }

  lantern(time: number, still: boolean): BarnLanternPose {
    const angle = still ? 0 : this.swing(time).angle;
    const radius = BARN_GLASS.y - BARN_HOOK_Y;
    return { x: BARN_GLASS.x - radius * Math.sin(angle), y: BARN_HOOK_Y + radius * Math.cos(angle), angle,
      intensity: still ? 1 : .56 + .44 * smoothstep(0, .34, time - this.lastKnock) };
  }

  knock(now: number) {
    if (now === this.lastKnock) return;
    if (this.flight === null) {
      this.launchGlass = this.lantern(now, false);
      this.flight = now;
    }
    const { angle, rate } = this.swing(now);
    this.swingAngle = angle;
    this.swingRate = Math.min(5.2, rate + 4.1);
    this.lastKnock = now;
  }

  step(now: number): boolean {
    if (this.flight !== null && now - this.lastKnock > 15) {
      this.start = now;
      this.flight = null;
      this.launchGlass = null;
      this.tapped = false;
    }
    if (this.flight !== null || this.tapped || now - this.start < MOTH_CONTACT) return false;
    this.tapped = true;
    return true;
  }

  pose(time: number, still: boolean) {
    const launch = this.flight;
    const age = (launch ?? time) - this.start;
    const escaping = launch !== null;
    const flight = launch === null ? 0 : time - launch;
    if (age < 0 || flight >= MOTH_ESCAPE || (still && escaping)) return null;
    const centre = this.launchGlass ?? this.lantern(time, still);
    const approach = 1 - smoothstep(.08, MOTH_CONTACT, age);
    const recoil = Math.sin(Math.PI * smoothstep(MOTH_CONTACT, MOTH_CONTACT + .45, age));
    const x = centre.x + 16 + (still ? 0 : 41 * Math.cos(age * 6) * approach + 12 * recoil);
    const y = centre.y - 5 + (still ? 0 : 27 * Math.sin(age * 6) * approach - 9 * recoil);
    const release = smoothstep(0, .66, flight);
    const flutter = escaping || age < MOTH_CONTACT + .45;
    return {
      x: x + flight * (57 + 58 * release),
      y: y - flight * (63 + 24 * release) + 6 * Math.sin(flight * 17) * release,
      alpha: (still ? 1 : smoothstep(0, .36, age)) * (1 - smoothstep(.8, MOTH_ESCAPE, flight)),
      spread: flutter && !still ? .5 + .5 * Math.cos(time * 38) : .22,
      angle: -.48 + flight * .9,
    };
  }
}

// The lantern hanging below the fixed iron hook, in front-facade paint coordinates.
let lantern: Path2D | undefined;
const lanternOutline = 'M469 528 Q472 526 478 531 L479 535 Q485 538 490 544 Q492 550 485 553 L485 575 Q492 579 487 582 L477 587 L474 591 L469 588 L457 582 Q451 579 457 575 L457 553 Q448 551 452 545 Q457 539 466 535 Z';
export function barnLamp(ctx: CanvasRenderingContext2D, painted: CanvasImageSource, time: number, moth: BarnMoth | undefined, still: boolean) {
  const angle = moth?.lantern(time, still).angle ??
    (still ? 0 : windAt(time, 12, 12, .5, 0) * (.068 + .04 * Math.sin(time * 4.7)));
  if (Math.abs(angle) > .002) {
    lantern ??= new Path2D(lanternOutline);
    ctx.save();
    ctx.clip(lantern);
    ctx.drawImage(painted, 444, 600, 37, 34, 448, 526, 45, 68);
    ctx.restore();
    ctx.save();
    ctx.translate(BARN_GLASS.x, BARN_HOOK_Y);
    ctx.rotate(angle);
    ctx.translate(-BARN_GLASS.x, -BARN_HOOK_Y);
    ctx.clip(lantern);
    ctx.drawImage(painted, 0, 0);
    ctx.restore();
  }
  const pose = moth?.pose(time, still);
  if (!pose) return;
  ctx.save();
  ctx.translate(pose.x, pose.y);
  ctx.globalAlpha *= pose.alpha;
  ctx.rotate(pose.angle);
  ctx.scale(1.03 + pose.spread * .7, 1.13);
  ctx.fillStyle = '#453d35';
  ctx.strokeStyle = '#49382d';
  ctx.lineWidth = 1.2;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    ctx.beginPath();
    ctx.moveTo(0, 1);
    ctx.quadraticCurveTo(2, -7, 7, -6);
    ctx.quadraticCurveTo(8, -2, 3, 3);
    ctx.closePath();
    ctx.fillStyle = '#d3c6a2';
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#927957';
    ctx.fillRect(3, -4, 2, 1);
    ctx.restore();
  }
  ctx.fillStyle = '#392c28';
  ctx.fillRect(-1.1, -4, 2.2, 7);
  ctx.restore();
}
