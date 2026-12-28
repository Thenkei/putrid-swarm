import { HOUSE_CENTER } from '../core/map';
import { smoothstep } from './noise';
import { project, type Rot, type View } from './projection';
import { HOUSE_PAINT_SCALE, houseOffset } from './registration';
import { daylightAt } from './sky';
import { crownWind, windAt } from './wind';
import { shadowOutline } from './shadows';

type Brush = CanvasRenderingContext2D;

// In the same 760px space as the two facade paintings. Inset the wall masks
// from the outer ink so light can't leak onto the sky or the ground.
const faces = [
  {
    left: 'M46 330 L218 155 407 356 408 729 298 717 152 689 42 657Z',
    right: 'M415 354 L670 277 672 378 732 458 730 653 508 732 419 720Z',
    roof: 'M217 131 L492 35 715 241 417 341Z M148 460 L199 413 350 439 306 490Z M431 460 L675 382 746 440 514 512Z',
    eaves: 'M44 329 L219 147 411 350 680 268 679 303 411 395 215 198 43 361Z M145 473 L315 502 315 552 147 513Z M508 521 L729 458 729 487 509 558Z',
    panes: 'M220 281 L269 287 269 353 219 347Z M516 343 L551 330 551 387 516 399Z',
  },
  {
    left: 'M62 352 L202 200 422 430 413 728 263 686 65 634Z',
    right: 'M428 432 L707 342 712 625 425 726Z',
    roof: 'M211 162 L515 49 739 316 435 421Z M142 461 L184 421 311 454 273 495Z',
    eaves: 'M66 348 L202 192 425 423 707 333 707 377 423 468 200 240 65 389Z M138 470 L282 504 280 548 140 511Z',
    panes: 'M201 276 L250 287 250 312 202 303Z M199 337 L250 347 250 370 199 361Z M531 478 L598 457 598 627 531 652Z',
  },
] as const;

const masks = new Map<Rot, Record<keyof typeof faces[0], Path2D>>();
function facadeMasks(rot: Rot) {
  let mask = masks.get(rot);
  if (!mask) {
    const f = faces[rot];
    mask = { left: new Path2D(f.left), right: new Path2D(f.right), roof: new Path2D(f.roof),
      eaves: new Path2D(f.eaves), panes: new Path2D(f.panes) };
    masks.set(rot, mask);
  }
  return mask;
}

export function facadeLight(c: Brush, rot: Rot, progress: number, time: number, stage: number) {
  if (stage >= 5) return;
  const { sunset, twilight } = daylightAt(progress);
  const sun = Math.cos(progress * Math.PI) * (rot ? -1 : 1);
  const low = Math.abs(sun) * (1 - twilight);
  const m = facadeMasks(rot);
  c.save();
  c.globalCompositeOperation = 'multiply';
  c.fillStyle = '#58455d';
  c.globalAlpha = .04 + .22 * Math.max(0, sun) * (1 - twilight);
  c.fill(m.left);
  c.globalAlpha = .04 + .22 * Math.max(0, -sun) * (1 - twilight);
  c.fill(m.right);
  if (stage < 3) {
    c.globalAlpha = .15 + .09 * low;
    c.fill(m.eaves);
    c.globalAlpha = .17 * Math.max(0, -sun) * (1 - twilight);
    c.fill(m.roof);
  }
  // The orchard throws broken shadows across the masonry as the sun drops.
  const crown = shadowOutline('obj_trees_apple');
  if (crown && low > .08) {
    c.save();
    c.clip(sun > 0 ? m.right : m.left);
    c.globalAlpha = .23 * low;
    const drift = 23 * crownWind(time, 5, 12, rot);
    c.drawImage(crown, (sun > 0 ? 730 - low * 355 : -487 + low * 348) + drift, 235 + 90 * low, 510, 552);
    c.restore();
  }
  // The paint already contains the sunlit plaster, timber and tiles.
  // Reserve additive light for glass so the ink stays dark on the barn.
  if (stage < 4 && sunset > 0) {
    c.globalCompositeOperation = 'screen';
    c.clip(m.panes);
    const x = 245 + 360 * sunset;
    const shine = c.createLinearGradient(x - 195, 335, x + 116, 511);
    shine.addColorStop(0, '#ff9626');
    shine.addColorStop(.46, '#ffae45');
    shine.addColorStop(.5, '#fff3ba');
    shine.addColorStop(.55, '#ffdb78');
    shine.addColorStop(1, '#ff932e');
    c.fillStyle = shine;
    c.globalAlpha = .56 * sunset * (1 - twilight);
    c.fillRect(158, 250, 470, 435);
  }
  c.restore();
}

// Warm light projected past the sill, on the ground layer under feet and furnishings.
export function doorstepLight(c: Brush, view: View, progress: number, backGlazed: boolean) {
  const warmth = smoothstep(.62, .96, progress);
  if (!warmth) return;
  const root = project(view, HOUSE_CENTER.x, HOUSE_CENTER.y);
  const pool = (x: number, y: number, side: number, size: number, panes: boolean) => {
    const { dx, lift } = houseOffset(view.rot, x, y);
    c.save();
    c.translate(root.x + dx * view.zoom, root.y - lift * view.zoom);
    c.scale(side * view.zoom * size, view.zoom * size);
    c.transform(1, .47, -.75, .32, 0, 0);
    c.globalCompositeOperation = 'screen';
    const glow = c.createRadialGradient(0, 0, 0, 0, 0, 97);
    glow.addColorStop(0, '#ffae46');
    glow.addColorStop(.6, '#ed872370');
    glow.addColorStop(1, '#ce712400');
    c.fillStyle = glow;
    c.globalAlpha = warmth * (panes ? .24 : .54);
    c.fillRect(-97, -97, 194, 194);
    if (panes) {
      c.globalAlpha = warmth * .59;
      for (const x of [3, 37]) for (const y of [-20, 2]) c.fillRect(x, y, 31, 18);
    }
    c.restore();
  };
  if (view.rot === 0) pool(476, 733, 1, .86, false);
  else if (backGlazed) pool(564, 683, 1, 1, true);
  pool(216, view.rot ? 704 : 738, -1, .68, false);
}

// The left attic shutter is hinged at its right edge. Only the free end
// lifts, revealing a little more of its own shadow on the timber.
export function looseShutter(c: Brush, art: CanvasImageSource, time: number) {
  const opening = smoothstep(.44, .86, windAt(time, 11, 11, .38, 0));
  if (!opening) return;
  c.save();
  c.translate(202, 273);
  c.beginPath();
  c.moveTo(-37, -5); c.lineTo(0, 0); c.lineTo(0, 86); c.lineTo(-37, 80); c.closePath();
  c.clip();
  c.fillStyle = '#332015';
  c.fillRect(-40, -7, 42, 96);
  c.transform(1 - opening * .25, opening * .1, 0, 1, 0, 0);
  c.drawImage(art, 165, 266, 37, 96, -37, -7, 37, 96);
  c.restore();
}
