import gateUrl from '../assets/baker-gate.webp';
import thresholdUrl from '../assets/baker-threshold.webp';
import reachUrl from '../assets/baker-reach.webp';
import bowlUrl from '../assets/baker-bowl.webp';
import { bakerKindling } from '../render/baker-kindling';
import { calmMotion } from '../render/lighting';
import { el } from '../engine/dom';
import { audio } from '../engine/audio';
import { line } from '../engine/i18n';
import './baker-morning.css';

function painting(src: string) {
  const img = new Image();
  img.src = src;
  return img;
}

const WIDTH = 720, HEIGHT = 405;
const CONTACT = .74, RELEASE = 1.49;
const eased = (t: number) => {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
};

/** Wind bends the free end of the flour sack around the knot. The wrapped part and the logs hold. */
function drawBundle(ctx: CanvasRenderingContext2D, bundle: HTMLImageElement, age: number, still: boolean) {
  ctx.drawImage(bundle, 143, 89, 308, 219);
  if (still || age > 1.3) return;
  const fold = Math.sin(age * 15) * (1 - eased(age / 1.3));
  ctx.save();
  ctx.translate(143, 89);
  ctx.scale(308 / bundle.naturalWidth, 219 / bundle.naturalHeight);
  // Keep the lift inside the silhouette, over the side of the cloth facing the light.
  ctx.beginPath();
  ctx.moveTo(310, 49);
  ctx.quadraticCurveTo(345, 3, 399, 4);
  ctx.quadraticCurveTo(417, 6, 412, 14);
  ctx.quadraticCurveTo(390, 26, 369, 38);
  ctx.lineTo(327, 60);
  ctx.closePath();
  ctx.clip();
  ctx.save();
  ctx.translate(321, 57);
  ctx.rotate(fold * .037);
  ctx.drawImage(bundle, -321, -57);
  ctx.restore();
  const light = ctx.createLinearGradient(319, 51, 398, 11);
  light.addColorStop(0, 'transparent');
  light.addColorStop(1, fold > 0 ? `rgba(255, 227, 163, ${.26 * fold})` : `rgba(55, 33, 18, ${-.32 * fold})`);
  ctx.fillStyle = light;
  ctx.fillRect(308, 0, 111, 63);
  ctx.restore();
}

function drawSlip(ctx: CanvasRenderingContext2D, hand: HTMLImageElement, bowl: HTMLImageElement, age: number, still: boolean) {
  const push = still ? Number(age >= 1.12) : eased((age - CONTACT) / (RELEASE - CONTACT));
  const reach = still ? Number(age >= .4) : eased((age - .08) / .66);
  const withdraw = still ? Number(age >= 1.8) : eased((age - RELEASE) / .65);
  const settle = Math.max(0, age - RELEASE);
  const wobble = still || settle > .55 ? 0 : Math.sin(settle * 34) * Math.exp(-settle * 8);
  const slide = 6 * (still ? push : eased(settle / .18));
  const x = Math.round(210 + 121 * push + slide), y = Math.round(139 + 26 * push);
  const size = 110 + 13 * push;
  const armEnd = x + 17 - 153 * (1 - reach) - 374 * withdraw - slide;

  ctx.save();
  // The doorpost stays in front of his sleeve. Only the hand reaches into the warm light.
  ctx.beginPath();
  ctx.rect(36, 0, 528, 230);
  ctx.clip();
  if (reach > 0 && armEnd > 36) {
    const armTop = Math.round(y - 98 - 26 * (1 - reach + withdraw));
    const shadow = ctx.createRadialGradient(armEnd - 53, y + 3, 3, armEnd - 53, y + 3, 85);
    shadow.addColorStop(0, `rgba(26, 17, 12, ${.27 * reach * (1 - withdraw)})`);
    shadow.addColorStop(1, 'transparent');
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.ellipse(armEnd - 53, y + 3, 85, 16, -.09, 0, Math.PI * 2);
    ctx.fill();
    ctx.filter = 'brightness(.82)';
    ctx.drawImage(hand, Math.round(armEnd) - 356, armTop, 356, 106);
    ctx.filter = 'none';
  }
  ctx.restore();

  ctx.fillStyle = '#231b177d';
  ctx.beginPath();
  ctx.ellipse(x + size * .52, y + 4, size * .47, 6, -.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(x + size / 2, y + 5);
  ctx.rotate(wobble * .065);
  ctx.drawImage(bowl, -size / 2, 1 - size * .54, size, size * .54);
  ctx.restore();

  if (still || age <= CONTACT || settle > .28) return;
  for (let i = 0; i < 6; i++) {
    const life = (age - CONTACT - i * .12) / .43;
    if (life <= 0 || life >= 1) continue;
    const start = eased(i * .12 / (RELEASE - CONTACT));
    ctx.fillStyle = `rgba(218, 180, 122, ${.45 * (1 - life)})`;
    ctx.fillRect(Math.round(217 + 121 * start - life * (7 + i)), Math.round(140 + 26 * start - 17 * life * (1 - life)), 2, 2);
  }
}

/** The wood and the quarter hour of upkeep have already settled in shedDawn.
 * This is the player's view of that first visit, including on a restored day. */
export function bakerMorning(freed: boolean) {
  const label = freed ? line('Un fagot au portail', 'A bundle at the gate')
    : line('Apporter l’eau à la remise', 'Take water to the shed');
  const description = freed ? line('Le nœud est encore serré. Sur le morceau de sac, un épi et le tampon de la boulangerie.',
    'The knot is still tight. On the strip of flour sack, a wheat ear and the bakery stamp.')
    : line('Il pousse le bol vide jusqu’au seuil et retire sa main.', 'He pushes the empty bowl over to the sill and draws his hand back.');
  const canvas = el('canvas');
  canvas.width = WIDTH; canvas.height = HEIGHT;
  canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', description);
  const summary = el('summary', { text: label });
  const caption = el('p', { text: description });
  const back = el('button', { class: 'btn', text: line('Revenir à la cour', 'Back to the yard'), onClick: closePortrait });
  const dialog = el('dialog', { class: 'baker-dialog' }, [el('h2', { text: label }), back]);
  dialog.setAttribute('aria-label', label);
  dialog.addEventListener('keydown', event => event.stopPropagation());
  const detail = el('details', { class: 'epic-object baker-morning' }, [summary, canvas, caption, dialog]);
  detail.name = 'refuge-curiosity';
  function closePortrait() {
    detail.open = false;
    if (dialog.open) dialog.close();
    detail.insertBefore(canvas, dialog);
    detail.insertBefore(caption, dialog);
    summary.focus({ preventScroll: true });
  }
  detail.addEventListener('toggle', () => {
    if (!detail.open) {
      if (dialog.open) closePortrait();
      return;
    }
    if (dialog.open || !detail.isConnected || !matchMedia('(max-width:680px) and (orientation:portrait)').matches) return;
    dialog.insertBefore(canvas, back);
    dialog.insertBefore(caption, back);
    dialog.showModal();
  });
  dialog.addEventListener('cancel', event => { event.preventDefault(); closePortrait(); });
  dialog.addEventListener('close', () => {
    if (!dialog.open && canvas.parentElement === dialog) closePortrait();
  });
  const background = painting(freed ? gateUrl : thresholdUrl);
  const bundle = freed ? bakerKindling() : null;
  const hand = freed ? null : painting(reachUrl);
  const bowl = freed ? null : painting(bowlUrl);
  if (!freed) void audio.prepareSample('baker_bowl_slide');
  const loaded = (img: HTMLImageElement) => img.complete && img.naturalWidth > 0;
  const ctx = canvas.getContext('2d');
  let age = 0, finished = false;
  function update(dt: number) {
    if (!detail.open || document.hidden || !ctx || finished || !loaded(background)) return;
    if (canvas.parentElement === dialog && !dialog.open) return;
    if ((bundle && !loaded(bundle)) || (hand && !loaded(hand)) || (bowl && !loaded(bowl))) return;
    const before = age;
    age += dt;
    const still = calmMotion();
    if (bundle) {
      ctx.save();
      // Move the gate, its shadow and the bundle as one shot so it stays planted.
      const zoom = 1 + (still ? 0 : .065 * eased(age / .86));
      ctx.translate(295 * (1 - zoom), 270 * (1 - zoom));
      ctx.scale(zoom, zoom);
      ctx.drawImage(background, 0, 0, WIDTH, HEIGHT);
      ctx.save();
      ctx.translate(257, 299);
      ctx.scale(1, .32);
      const shadow = ctx.createRadialGradient(0, 0, 2, 0, 0, 129);
      shadow.addColorStop(0, '#21170fce'); shadow.addColorStop(1, '#21170f00');
      ctx.fillStyle = shadow;
      ctx.fillRect(-129, -129, 258, 258);
      ctx.restore();
      drawBundle(ctx, bundle, age, still);
      ctx.restore();
      finished = still || age >= 1.3;
    } else if (bowl && hand) {
      ctx.drawImage(background, 0, 0, WIDTH, HEIGHT);
      drawSlip(ctx, hand, bowl, age, still);
      if (before < CONTACT && age >= CONTACT) audio.play('baker_bowl_slide', .60);
      finished = age >= 2.25;
    }
  }
  return { detail, update, label, freed };
}
