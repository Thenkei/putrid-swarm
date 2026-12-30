import brassUrl from '../assets/garage-key-brass.webp';
import { garageModels, keyForGarageModel } from '../core/garage-ignition';
import { pictureFor } from '../engine/assets';
import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';

// Positions of the cuts along each blade. The rubbing and the corresponding key
// share the same outline so the player can solve the puzzle by sight.
export const keys = [
  { cuts: [80, 100, 141], fr: 'deux crans côté anneau, un côté pointe', en: 'two cuts near the bow, one near the tip' },
  { cuts: [80, 124, 141], fr: 'un cran côté anneau, deux côté pointe', en: 'one cut near the bow, two near the tip' },
  { cuts: [80, 110, 141], fr: 'trois crans régulièrement espacés', en: 'three evenly spaced cuts' },
  { cuts: [91, 135], fr: 'deux crans très écartés', en: 'two widely spaced cuts' },
  { cuts: [90, 108, 126, 144], fr: 'quatre petits crans', en: 'four close cuts' },
] as const;
type Key = (typeof keys)[number];

function outline(key: Key): Path2D {
  const shape = new Path2D('M 54 24 Q 52 9 38 8 L 24 8 Q 9 9 9 27 L 9 37 Q 9 54 24 55 L 38 55 Q 51 54 54 40 L 61 40 L 62 44 L 69 44 L 69 38');
  for (const cut of key.cuts) {
    shape.lineTo(cut - 7, 38);
    shape.lineTo(cut, 29);
    shape.lineTo(cut + 6, 38);
  }
  shape.lineTo(153, 38);
  shape.lineTo(164, 28);
  shape.lineTo(155, 23);
  shape.lineTo(61, 23);
  shape.closePath();
  shape.moveTo(23, 18);
  shape.arc(18, 18, 5, 0, Math.PI * 2);
  return shape;
}

export function keyDrawing(key: Key, rubbing = false, scale = 2) {
  const canvas = el('canvas');
  canvas.width = 180 * scale;
  canvas.height = 65 * scale;
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  const shape = outline(key);
  if (!rubbing) {
    const brass = pictureFor(brassUrl);
    cutKey(ctx, shape, brass);
    if (!brass.complete) void brass.decode().then(() => cutKey(ctx, shape, brass), () => undefined);
    return canvas;
  }
  ctx.fillStyle = '#675849';
  ctx.strokeStyle = '#473b33';
  ctx.lineWidth = 1.5;
  ctx.fill(shape, 'evenodd');
  ctx.stroke(shape);
  ctx.save();
  ctx.clip(shape, 'evenodd');
  ctx.strokeStyle = '#d5c2a18a';
  ctx.lineWidth = .75;
  ctx.beginPath();
  for (let x = -40; x < 168; x += 2.4) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 35, 56);
  }
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#b8a68b';
  groove(ctx, 26);
  return canvas;
}

function groove(ctx: CanvasRenderingContext2D, y: number): void {
  ctx.beginPath();
  ctx.moveTo(60, y); ctx.lineTo(154, y);
  ctx.stroke();
}

/** Cuts a key out of the painted brass (tools/garage-key-brass.py): its edges catch the light above and lose it below. */
function cutKey(ctx: CanvasRenderingContext2D, shape: Path2D, brass: HTMLImageElement): void {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.save();
  ctx.clip(shape, 'evenodd');
  // Under the paint, and alone if the picture cannot be had: the riddle is in the outline.
  ctx.fillStyle = '#c99a50';
  ctx.fillRect(0, 0, 180, 65);
  if (brass.naturalWidth) ctx.drawImage(brass, 0, 0, 180, 65);
  ctx.lineWidth = 2.6;
  for (const [colour, dx, dy] of [['#fff0b8a6', .9, 1.2], ['#3f200c8c', -.8, -1.3]] as const) {
    ctx.save();
    ctx.translate(dx, dy);
    ctx.strokeStyle = colour;
    ctx.stroke(shape);
    ctx.restore();
  }
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = '#3d220fb0';
  groove(ctx, 27);
  ctx.lineWidth = .8;
  ctx.strokeStyle = '#ffe9ad99';
  groove(ctx, 28.2);
  ctx.restore();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = '#26150b';
  ctx.stroke(shape);
  ctx.restore();
}

export function garageRingSlots(seed: number, place: 'pocket' | 'cart', held: number) {
  const slots = place === 'pocket' ? [0, 1, 2] : [3, 4];
  return slots.map(slot => ({ slot, index: (slot + (seed >>> 0)) % keys.length }))
    .filter(({ index }) => held !== index + 1);
}

/** Where a key hangs from its ring, in hundredths of the ring's box, and how it leans. */
const LEFT = [39, 29, 118] as const, MIDDLE = [50, 32, 89] as const, RIGHT = [63, 29, 61] as const;
const hung = (slot: number) => slot === 1 ? MIDDLE : slot === 0 || slot === 3 ? LEFT : RIGHT;

/** The ring as it is seen across the room, some fifteen pixels wide: painted in one go for that size, in strokes a pixel
 * thick. The keys of the close-ups, shrunk and turned that far, broke up into steps. */
export function garageRingAfar(seed: number, place: 'pocket' | 'cart', held: number): HTMLCanvasElement {
  const canvas = el('canvas', { class: 'garage-ring-afar' });
  canvas.width = canvas.height = 32;
  const c = canvas.getContext('2d')!;
  c.scale(.32, .32);
  c.lineJoin = 'round';
  for (const [colour, width] of [['#1f1712', 8], ['#d6c9b2', 4.6]] as const) {
    c.strokeStyle = colour;
    c.lineWidth = width;
    c.beginPath();
    c.ellipse(50, 18, 16, 14, 0, 0, Math.PI * 2);
    c.stroke();
  }
  for (const { slot, index } of garageRingSlots(seed, place, held)) {
    const [x, y, lean] = hung(slot);
    const shape = outline(keys[index]!);
    c.save();
    c.translate(x, y);
    c.rotate(lean * Math.PI / 180);
    c.scale(76 / 180, 76 / 180);
    c.translate(-18, -18);
    c.strokeStyle = '#26150b';
    c.lineWidth = 13;
    c.stroke(shape);
    c.fillStyle = '#e4b769';
    c.fill(shape, 'evenodd');
    c.restore();
  }
  return canvas;
}

// The close-ups and the developed print share the notebook's key silhouettes.
export function garageRing(seed: number, place: 'pocket' | 'cart', held = 0, choose?: (index: number) => void) {
  const ring = el('span', { class: 'garage-door-ring' });
  for (const { slot, index } of garageRingSlots(seed, place, held)) {
    const key = keys[index]!;
    const [x, y, lean] = hung(slot);
    const props = {
      class: 'garage-ring-key', data: { slot: String(slot) },
      style: { left: `${x}%`, top: `${y}%`, transform: `translate(-10%,-27.7%) rotate(${lean}deg)` },
    };
    const drawing = keyDrawing(key);
    if (choose) {
      const pick = el('button', { ...props, onClick: () => choose(index) }, [drawing]);
      pick.setAttribute('aria-label', L('Examiner la clé · ', 'Inspect key · ') + L(key.fr, key.en));
      ring.append(pick);
    } else {
      ring.append(el('span', props, [drawing]));
    }
  }
  return ring;
}

export function notebookPage(seed: number, index: number, scale = 2) {
  const key = keys[keyForGarageModel(seed, index)]!;
  const page = el('figure', { class: 'garage-key-rubbing' }, [
    el('figcaption', { text: garageModels[index]! }), keyDrawing(key, true, scale),
  ]);
  page.setAttribute('role', 'img');
  page.setAttribute('aria-label', garageModels[index] + ' · ' + L(key.fr, key.en));
  return page;
}
