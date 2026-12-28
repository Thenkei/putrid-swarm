import { CLOTHESLINE, CLOTHESLINE_POSTS } from '../core/map';
import type { Enemy } from '../core/night';
import { sprite } from '../engine/assets';
import { smoothstep } from './noise';
import { world, type Rot } from './projection';
import { windAt } from './wind';
import postUrl from '../assets/laundry-timber-post.webp';

/** Local painting coordinates shared with the cub moving beneath the hem. */
export const laundryMount = { x: 447, y: 338, scale: .36 };
const centre = world(0, CLOTHESLINE.x, CLOTHESLINE.y);
function paintedPost(post: typeof CLOTHESLINE_POSTS[number]) {
  const foot = world(0, post.x, post.y);
  return { x: laundryMount.x + (foot.x-centre.x)/laundryMount.scale,
    foot: laundryMount.y + (foot.y-centre.y)/laundryMount.scale, w: 67, h: 172 };
}
const farPost = paintedPost(CLOTHESLINE_POSTS[0]);
const nearPost = paintedPost(CLOTHESLINE_POSTS[1]);
const span = nearPost.x - farPost.x;
export const laundry = { left: farPost.x + .15*span, right: nearPost.x - .15*span, top:192, hem:338 };

// Measure contact along the wire in world space. The opposite camera sees the
// same two feet in reverse order, with the nearer one still lower on screen.
export function laundryX(gx: number, rot: Rot) {
  const t = (gx-CLOTHESLINE_POSTS[0].x)/(CLOTHESLINE_POSTS[1].x-CLOTHESLINE_POSTS[0].x);
  return farPost.x + (rot === 0 ? t : 1-t)*span;
}
type Post = typeof farPost;
let timber: HTMLImageElement | undefined;

// The painted upright meets the stone at 47% of its width. Each rope threads a
// different iron eye along the crossbeam, including in the reversed yard view.
function eye(post: Post, u: number, v: number) {
  return { x: post.x + (u - .47) * post.w, y: post.foot - (1 - v) * post.h };
}
const lines = ([[.88,.074,7], [.57,.144,12], [.24,.21,9]] as const).map(([u,v,sag]) => ({
  from: eye(farPost,u,v), to: eye(nearPost,u,v), sag,
}));
const carryingLine = lines[1]!;
function wireY(line: typeof carryingLine, x: number) {
  const t = (x-line.from.x)/(line.to.x-line.from.x);
  return line.from.y + (line.to.y-line.from.y)*t + 4*line.sag*t*(1-t);
}

function drawPeg(ctx: CanvasRenderingContext2D, x: number, tilt: number) {
  ctx.save();
  ctx.translate(x, wireY(carryingLine, x));
  ctx.rotate(tilt);
  ctx.fillStyle = '#544333'; ctx.fillRect(-2, -4, 4.5, 11);
  ctx.fillStyle = '#d7ba84'; ctx.fillRect(-1.6, -4, 2.7, 9);
  ctx.fillStyle = '#6e6c62'; ctx.fillRect(-2, .5, 4.5, 1.4);
  ctx.restore();
}

function drawPost(ctx: CanvasRenderingContext2D, post: Post) {
  ctx.fillStyle = '#26221852';
  ctx.beginPath();
  ctx.ellipse(post.x + 5, post.foot - 1, 16, 4, -.09, 0, Math.PI*2);
  ctx.fill();
  if (timber?.naturalWidth) {
    ctx.drawImage(timber, post.x - .47*post.w, post.foot - post.h, post.w, post.h);
  } else {
    ctx.fillStyle = '#75614b';
    ctx.fillRect(post.x-5,post.foot-post.h+10,10,post.h-10);
    ctx.fillRect(post.x-18,post.foot-post.h+10,40,5);
  }
}

interface ClothContact { x: number; pressure: number; width: number }

/** A shoulder has to meet the hanging fabric, not just overlap it on screen. */
export function zombieClothContacts(enemies: readonly Pick<Enemy,'x'|'y'|'alive'|'type'|'crawlDepth'>[], rot: Rot = 0): ClothContact[] {
  const contacts: ClothContact[] = [];
  for (const enemy of enemies) {
    if (!enemy.alive) continue;
    const dx = enemy.x - CLOTHESLINE.x, dy = enemy.y - CLOTHESLINE.y;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) continue;
    const x = laundryX(enemy.x, rot);
    if (x < laundry.left-30 || x > laundry.right+30) continue;
    const pressure = 1-smoothstep(.06,.48,Math.abs(dy));
    if (pressure <= 0) continue;
    const low = enemy.type === 'dog' || enemy.type === 'boar';
    contacts.push({x, pressure:pressure*(low ? .55 : 1-.5*enemy.crawlDepth), width:enemy.type === 'brute' ? 74 : low ? 38 : 54});
  }
  return contacts;
}

export function drawBarnLaundry(ctx: CanvasRenderingContext2D, cubX: number | null, trailingX: number, time: number, pressure: number, sheet = true, bodies: readonly ClothContact[] = [], rot: Rot = 0) {
  if (!timber) { timber = new Image(); timber.src = postUrl; }
  const cloth = sprite('moon_laundry');
  const { left, right, top, hem } = laundry;
  const width = right - left, height = hem - top;
  ctx.save();
  drawPost(ctx, farPost);
  drawPost(ctx, nearPost);
  for (const line of lines) {
    const { from, to, sag } = line;
    ctx.beginPath();
    ctx.moveTo(from.x,from.y);
    ctx.quadraticCurveTo((from.x+to.x)/2,(from.y+to.y)/2+2*sag,to.x,to.y);
    ctx.strokeStyle = '#464239'; ctx.lineWidth = 2.7; ctx.stroke();
    ctx.strokeStyle = '#b1a68d'; ctx.lineWidth = 1.15; ctx.stroke();
  }
  // The spare pegs stay clipped together at the end nearest the house.
  for (const offset of [12,20,29]) {
    const x = rot === 0 ? farPost.x+offset : nearPost.x-offset;
    drawPeg(ctx, x, (offset - 20) * .012);
  }
  if (!sheet || !cloth) { ctx.restore(); return; }
  // The thread on the wire stays pinned. The lower fabric catches the yard's gust a beat later.
  const strips = 64, seam = .42, overlap = 1.2;
  const w = width / strips, sw = cloth.w / strips, sh = cloth.h * seam;
  const sign = rot === 0 ? 1 : -1;
  const [first, last] = CLOTHESLINE_POSTS;
  function profile(x: number) {
    const contact = cubX === null ? 0 : 1 - smoothstep(6, 55, Math.abs(x - cubX));
    const trailing = cubX === null ? 0 : 1 - smoothstep(3, 47, Math.abs(x - trailingX));
    let shoulder = 0;
    for (const body of bodies) {
      const bulge = 1-smoothstep(4,body.width,Math.abs(x-body.x));
      shoulder = Math.max(shoulder,body.pressure*bulge);
    }
    const lift = Math.max(pressure*Math.max(37*contact,24*trailing), 68*shoulder);
    const u = (x - farPost.x) / span;
    const gx = first.x + (last.x - first.x) * (rot === 0 ? u : 1 - u);
    const breeze = windAt(time, gx, CLOTHESLINE.y, .46, 0);
    const hemBreeze = windAt(time - .17, gx, CLOTHESLINE.y, .46, 0);
    const fullness = Math.sin(Math.PI * (x - left) / width);
    const drag = sign * (13 * hemBreeze + 3 * breeze) * (.55 + .45 * fullness);
    const pinnedY = wireY(carryingLine,x) - 4;
    return {
      pin: { x, y: pinnedY },
      fold: { x: x + drag * .25, y: pinnedY + height * seam - lift * .12 - 14 * shoulder },
      hem: { x: x + drag, y: pinnedY + height - lift - fullness * (4 * Math.abs(hemBreeze) + 2 * (breeze - hemBreeze)) },
    };
  }
  let a = profile(left);
  for (let i = 0; i < strips; i++) {
    const b = profile(left + (i + 1) * w);
    const covered = i < strips - 1 ? w + overlap : w;
    const sampled = covered * cloth.w / width;
    // Let neighbouring ribbons overlap by a thread so fractional transforms don't open seams.
    ctx.save();
    ctx.transform((b.pin.x - a.pin.x) / w, (b.pin.y - a.pin.y) / w,
      (a.fold.x + b.fold.x - a.pin.x - b.pin.x) / (2 * sh),
      (Math.max(a.fold.y - a.pin.y, b.fold.y - b.pin.y) + .8) / sh, a.pin.x, a.pin.y);
    ctx.drawImage(cloth.img, i * sw, 0, sampled, sh, 0, 0, covered, sh);
    ctx.restore();
    const lower = cloth.h - sh;
    ctx.save();
    ctx.transform((b.hem.x - a.hem.x) / w, (b.hem.y - a.hem.y) / w,
      (a.hem.x + b.hem.x - a.fold.x - b.fold.x) / (2 * lower),
      (Math.max(a.hem.y - a.fold.y, b.hem.y - b.fold.y) + .8) / lower, a.hem.x, a.hem.y);
    ctx.drawImage(cloth.img, i * sw, sh, sampled, lower, 0, -lower, covered, lower);
    ctx.restore();
    a = b;
  }
  drawPeg(ctx, left + 4, -.14);
  drawPeg(ctx, right - 4, .11);
  ctx.restore();
}
