import type { DeviceTypeId, Facing } from '../core/types';
import { sprite } from '../engine/assets';
import { defensePaintMatrix, deviceArt } from './defenses';
import WALK from './hero-walk.json';
import ACTS from './hero-acts.json';
import { smoothstep } from './noise';
import type { Point, Rot } from './projection';
import { contactShadow } from './shadows';
import { BUILD_CONTACT, BUILD_SEAT, BUILD_SETTLED, WORK_CONTACT, WORK_SECONDS } from './yard-work';

type Brush = CanvasRenderingContext2D;
type XY = readonly [number, number];
type Task = 'build' | 'repair';

// The post, latch, clamp or board being driven home, measured on the front
// and back 200-unit paintings. Aim for the fixed base, already present on
// the first knock. Register to the restored art throughout a repair so a
// collapsing part cannot drag Hugo's boots along.
const joints: Record<DeviceTypeId, readonly [XY, XY]> = {
  fence: [[28, 106], [24, 108]],
  spikes: [[98, 152], [82, 154]],
  net: [[46, 169], [55, 119]],
  log: [[38, 108], [42, 110]],
  horn: [[81, 115], [105, 118]],
  barrier: [[68, 158], [65, 159]],
  floodlight: [[118, 131], [119, 134]],
};

export function fastener(type: DeviceTypeId, facing: Facing | undefined, rot: Rot): XY {
  // Reach for the nearer post with either orientation of a two-post frame.
  if (type === 'fence') {
    if (facing === 1) return [175, 124];
    if (facing === 2) return [21, 107];
    if (facing === 3) return [100, 152];
  }
  if (facing === 1 && type === 'log') return [145, 106];
  if (facing === 1 && type === 'net') return rot ? [159, 149] : [157, 114];
  return joints[type][rot];
}

export function deviceJoint(type: DeviceTypeId, facing: Facing | undefined, rot: Rot) {
  const art = deviceArt(type, facing, 'resting', rot);
  const image = sprite(art.key);
  const [a,b,,d,e,f] = defensePaintMatrix(art, image ? image.w / image.h : .95);
  const [x,y] = fastener(type, facing, rot);
  return { x: (art.flip ? -1 : 1) * (a*x + e), y: b*x + d*y + f };
}

// All pivots below refer to cel 5 of hero_tin, the painted crouch.
// The hidden forearm is braced against a knee. Only the right hand swings.
// The palms of the two paintings are a few pixels apart.
const SCALE = 78 / WALK.up.height;
const HIP: XY = [141, 188];
const HAMMER_FACE: XY = [57, 17];
const FOREARM: XY = [38, 38];
const SOLE = 312;

function rotate([x,y]: XY, angle: number): XY {
  return [x*Math.cos(angle) - y*Math.sin(angle), x*Math.sin(angle) + y*Math.cos(angle)];
}

function around([x,y]: XY, [cx,cy]: XY, angle: number): XY {
  const [dx,dy] = rotate([x-cx, y-cy], angle);
  return [cx+dx,cy+dy];
}

/** Both build strokes meet the game's audio cues. Repairs have a single
 * decisive knock, a little kickback and a pause to check the seated joint. */
export function workPose(task: Task, age: number, oneArm: boolean, height: number) {
  const build = task === 'build';
  const end = build ? BUILD_SETTLED : WORK_SECONDS;
  const hit = build ? BUILD_CONTACT : WORK_CONTACT;
  const last = build ? BUILD_SEAT : WORK_CONTACT;
  const opacity = smoothstep(0,.085,age) * (1-smoothstep(end-.18,end,age));
  const wind = 1-smoothstep(hit-.115, hit, age);
  const second = build ? smoothstep(hit, hit+.17, age) * (1-smoothstep(hit+.17,BUILD_SEAT,age)) : 0;
  const lift = (.82*wind + second) * (oneArm ? .91 : 1);
  const bounce = smoothstep(last,last+.07,age) * (1-smoothstep(last+.07,last+.18,age));
  const check = smoothstep(last+.08,end-.28,age);
  const rise = smoothstep(end-.34,end,age);
  const body = -.136*lift - .045*bounce + .037*check - .19*rise;

  const elbow: XY = oneArm ? [170,185] : [174,190];
  const reach: XY = [FOREARM[0]+HAMMER_FACE[0], FOREARM[1]+HAMMER_FACE[1]];
  // Choose the resting angle once for the height of the joint. The anchor
  // is the steel face at contact and stays fixed through the backswing.
  const level = Math.min(34,Math.max(13,height));
  const rest = Math.asin((SOLE - level / SCALE - elbow[1])/Math.hypot(...reach)) - Math.atan2(reach[1],reach[0]);
  const [dx,dy] = rotate(reach,rest);
  const origin: XY = [elbow[0]+dx,elbow[1]+dy];
  const arm = rest - (.86+.57*rest)*lift - .19*bounce - .18*check + .21*rise;
  const tool = rest - (1.39+rest)*lift - .32*bounce - .16*check - .36*rise;
  const [ex,ey] = around(elbow,HIP,body);
  const [px,py] = rotate(FOREARM,arm);
  const hand: XY = [ex+px,ey+py];
  return { origin, opacity, body, elbow, arm, hand, tool };
}

function hammer(ctx: Brush): void {
  // A worn ash handle, the eye of the head, claw and polished striking face.
  const fill = (path: string, colour: string, outline = 0) => {
    const shape = new Path2D(path);
    ctx.fillStyle = colour;
    ctx.fill(shape);
    if (outline) {
      ctx.lineWidth = outline;
      ctx.strokeStyle = '#281c18';
      ctx.stroke(shape);
    }
  };
  ctx.lineJoin = 'round';
  fill('M-25 -5 Q-17 -4 -9 -5 L58 -4 L58 4 L-8 5 Q-16 4 -25 6 Q-29 1 -25 -5Z','#965124',2.4);
  fill('M-25 -4 L54 -3 L51 -1 L-22 0Z','#e7a458');
  fill('M13 1 L22 0 L40 2 L32 1 L27 2Z M34 -3 L41 -4 L47 -3 L42 -2Z','#653319');
  fill('M-23 3 L45 1 L48 3 L-23 5Z','#5d301e');
  fill('M47 -4 Q48 -19 69 -23 Q58 -15 64 -3 L63 2 L61 6 L62 10 L65 11 L65 17 L49 17 L49 11 L52 9 L52 5 L47 3Z','#56575b',2.4);
  fill('M48 -3 Q50 -14 62 -19 L58 -12 L55 -7 L55 1 L48 2Z','#a39f8e');
  fill('M50 12 L64 11 L64 15 L50 16Z','#88898d');
  fill('M50 12 L62 11 L56 13 L50 14Z','#f0deb5');
  fill('M56 -5 L63 -4 L63 2 L57 3Z','#353238');
  fill('M47 -1 L49 -7 L51 -9 L49 1Z','#f6d69d');
  // Thumb tucked round the handle, fingers closing over it.
  fill('M-16 -5 Q-14 -14 -5 -14 L4 -11 L8 -7 L12 -5 L10 7 Q6 13 -4 10 L-10 8 L-15 5Z','#ab6748',2);
  fill('M-12 -4 L-8 -10 L4 -9 Q10 -8 10 -4 L9 6 L4 8 L-4 7 L-10 3Z','#c88358');
  fill('M-11 -7 L-6 -11 L8 -8 L10 -4 L7 2 L2 0 L-3 2 L-9 0Z','#e9a978');
  fill('M-8 -11 Q-6 -15 -3 -13 L6 -9 L6 -7 L-5 -9Z','#ffcb92');
  fill('M-3 -5 L-3 5 L-5 4Z M2 -5 L2 7 L0 7Z M7 -4 L7 6 L5 7Z','#854731');
  fill('M-8 -5 L-3 -6 L-6 -3Z M-2 -4 L2 -6 L1 -2Z M4 -6 L6 -5 L4 -3Z','#ffe0af');
}

/** A local joint is the visual origin. Work never moves the object or
 * changes the locations used for picking and pathfinding. */
export function drawHeroWork(ctx: Brush, at: Point, zoom: number, oneArm: boolean, task: Task, age: number, height: number) {
  const art = sprite('hero_tin');
  if (!art) return;
  const pose = workPose(task, age, oneArm, height);
  if (!pose.opacity) return;
  const { cellWidth,cellHeight } = WALK;
  const sw = art.w/ACTS.tin.cels, sh = art.h/2;
  const layer = (mask: string) => {
    ctx.save();
    ctx.clip(new Path2D(mask));
    ctx.drawImage(art.img, 5*sw, oneArm ? sh : 0, sw, sh, 0, 0, cellWidth, cellHeight);
    ctx.restore();
  };
  const hinge = ([x,y]: XY, angle: number) => {
    ctx.translate(x,y); ctx.rotate(angle); ctx.translate(-x,-y);
  };
  ctx.save();
  ctx.globalAlpha *= pose.opacity;
  ctx.translate(at.x,at.y);
  ctx.scale(zoom*SCALE,zoom*SCALE);
  ctx.translate(-pose.origin[0],-pose.origin[1]);

  contactShadow(ctx,151,309,87,20,.32);
  contactShadow(ctx,119,318,33,8,.72);
  contactShadow(ctx,186,299,36,8,.72);
  layer('M75 186 L135 177 L158 200 L183 218 L204 218 L204 243 L226 272 L226 330 L74 330Z');

  // Extend the dark cloth under the cuff so raising the arm exposes the knee.
  const cloth = ctx.createLinearGradient(158,220,218,191);
  cloth.addColorStop(0,'#271d1df2');
  cloth.addColorStop(.68,'#321f1d4d');
  cloth.addColorStop(1,'#53383066');
  ctx.fillStyle = cloth;
  ctx.strokeStyle = '#281c18';
  ctx.lineWidth = 2;
  const knee = new Path2D('M139 188 Q176 180 201 196 Q224 197 204 232 Q202 224 184 224 Q174 220 157 215Z');
  ctx.save();
  ctx.clip(knee);
  ctx.fillStyle = '#584136';
  ctx.fill(knee);
  ctx.translate(198,211); ctx.rotate(-.32); ctx.scale(1.34,.88); ctx.translate(-144,-224);
  layer('M117 197 H158 V238 H117Z');
  ctx.restore();
  ctx.fill(knee); ctx.stroke(knee);
  ctx.save();
  hinge(HIP,pose.body);
  layer(oneArm
    ? 'M83 64 H234 V169 L179 163 L175 196 L148 189 Q119 177 104 202 H80Z'
    : 'M83 64 H234 V213 L199 212 L187 192 L176 199 L149 191 Q119 181 106 204 H80Z');
  hinge(pose.elbow,pose.arm-pose.body);
  layer(oneArm
    ? 'M154 180 Q160 170 176 174 L205 207 L195 226 Q163 211 154 180Z'
    : 'M158 185 Q165 173 180 180 L211 214 L197 232 Q168 217 158 185Z');
  ctx.restore();
  ctx.translate(...pose.hand);
  ctx.rotate(pose.tool);
  hammer(ctx);
  ctx.restore();
}
