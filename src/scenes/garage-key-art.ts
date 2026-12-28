import { garageModels, keyForGarageModel } from '../core/garage-ignition';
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

export function keyDrawing(key: Key, rubbing = false, scale = 2) {
  const canvas = el('canvas');
  canvas.width = 180 * scale;
  canvas.height = 65 * scale;
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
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
  const brass = ctx.createLinearGradient(0, 8, 0, 53);
  brass.addColorStop(0, '#ffdfa0');
  brass.addColorStop(.42, '#d3a153');
  brass.addColorStop(.65, '#f1c77b');
  brass.addColorStop(1, '#946534');
  ctx.fillStyle = rubbing ? '#675849' : brass;
  ctx.strokeStyle = rubbing ? '#473b33' : '#4b321b';
  ctx.lineWidth = 1.5;
  ctx.fill(shape, 'evenodd');
  ctx.stroke(shape);
  if (rubbing) {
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
  }
  ctx.strokeStyle = rubbing ? '#b8a68b' : '#936431';
  ctx.beginPath();
  ctx.moveTo(60, 26); ctx.lineTo(154, 26);
  ctx.stroke();
  return canvas;
}

export function garageRingSlots(seed: number, place: 'pocket' | 'cart', held: number) {
  const slots = place === 'pocket' ? [0, 1, 2] : [3, 4];
  return slots.map(slot => ({ slot, index: (slot + (seed >>> 0)) % keys.length }))
    .filter(({ index }) => held !== index + 1);
}

// The close-ups and the developed print share the notebook's key silhouettes.
export function garageRing(seed: number, place: 'pocket' | 'cart', held = 0, choose?: (index: number) => void) {
  const ring = el('span', { class: 'garage-door-ring' });
  for (const { slot, index } of garageRingSlots(seed, place, held)) {
    const key = keys[index]!;
    const props = { class: 'garage-ring-key', data: { slot: String(slot) } };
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
