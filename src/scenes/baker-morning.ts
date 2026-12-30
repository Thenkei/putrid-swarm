import gateUrl from '../assets/baker-gate.webp';
import groundUrl from '../assets/baker-bundle-ground.webp';
import thresholdUrl from '../assets/baker-threshold.webp';
import reachUrl from '../assets/baker-reach.webp';
import bowlUrl from '../assets/baker-bowl.webp';
import { epicFlag } from '../core/epics';
import { SHED } from '../core/shed';
import type { GameState } from '../core/types';
import { bakerKindling } from '../render/baker-kindling';
import { calmMotion } from '../render/lighting';
import { el } from '../engine/dom';
import { audio } from '../engine/audio';
import { line } from '../engine/i18n';
import { livedScene } from './lived-scene';
import { lyingThing } from './yard-things';
import './baker-morning.css';

function painting(src: string) {
  const img = new Image();
  img.src = src;
  return img;
}

const WIDTH = 720, HEIGHT = 405;
/** The scene fills the screen, and its paintings are finer than the measures it is laid out in. */
const DENSITY = 2;
const CONTACT = .74, RELEASE = 1.49;
/** Where the lane lends the bundle its ground (tools/baker-bundle-ground.py): what lies under it, then what lies over its foot. */
const GROUND = { x: 120, y: 220, w: 360, h: 155 } as const;
const eased = (t: number) => {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
};

function drawGround(ctx: CanvasRenderingContext2D, ground: HTMLImageElement, over: boolean) {
  const { naturalWidth: w, naturalHeight: h } = ground;
  ctx.drawImage(ground, 0, over ? h / 2 : 0, w, h / 2, GROUND.x, GROUND.y, GROUND.w, GROUND.h);
}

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

/** Cut across the grain on the exposed end of the top log. Hugo's fresh cut is paler. */
function drawNotches(ctx: CanvasRenderingContext2D, age: number, still: boolean) {
  ctx.save();
  ctx.translate(198, 173);
  ctx.rotate(-.27);
  for (const [i, x] of [0, 10, 21, 37].entries()) {
    const depth = i === 3 && !still ? eased((age - .8) / .56) : 1;
    if (!depth) continue;
    const tip = x + (i % 2 ? 3 : 2) * depth;
    const bottom = (i === 1 ? 12 : 14) * depth;
    ctx.fillStyle = '#331708';
    ctx.beginPath();
    ctx.moveTo(x - 1, 0); ctx.lineTo(x + 2, 1); ctx.lineTo(tip, bottom);
    ctx.fill();
    ctx.fillStyle = i === 3 ? '#ffdb91' : '#e3a358';
    ctx.beginPath();
    ctx.moveTo(x + 2, 1); ctx.lineTo(x + 3, 3); ctx.lineTo(tip + 1, bottom - 2); ctx.lineTo(tip, bottom);
    ctx.fill();
  }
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

/**
 * The wood and the quarter hour of upkeep have already settled in shedDawn. This is the player's view of that
 * visit, including on a restored day: something lying in the yard (scenes/yard-things.ts) that is gone to, its
 * painting the whole screen and what Hugo sees told under it (scenes/lived-scene.ts).
 */
export function bakerMorning(state: GameState) {
  const freed = state.shed === 'freed';
  const label = freed ? line('Un fagot au portail', 'A bundle at the gate')
    : line('Apporter l’eau à la remise', 'Take water to the shed');
  const key = state.day === 7 && epicFlag(state, 'firstFragments') >= 2;
  const signal = !key && epicFlag(state, 'fourthKnock') > 0;
  const description = key ? (freed
    ? line('Tu ramasses le fagot. Ta clé tinte contre le portail. De l’autre côté de la haie, une autre clé lui répond.',
      'Your key clinks against the gate as you pick up the bundle. Beyond the hedge, another key answers.')
    : line('Ta clé tinte contre le bol. Il rentre la main d’un coup. Derrière la porte, tu l’entends tirer sur sa chaîne.',
      'Your key clinks against the bowl. His hand jerks back. Behind the door you hear him pulling at his chain.'))
    : signal ? (freed
      ? line('Trois encoches dans le bois du dessus. Avec la pointe de ta clé, tu creuses la quatrième.',
        'Three notches in the top stick. With the tip of your key you carve the fourth.')
      : line('Il pousse le bol vide jusqu’au seuil. Cette fois, c’est lui qui tape les trois coups. Tu lui rends le quatrième.',
        'He pushes the empty bowl to the sill. This time he knocks three times. You answer with the fourth.'))
    : freed ? line('Le nœud est encore serré. Sur le morceau de sac, un épi et le tampon de la boulangerie.',
    'The knot is still tight. On the strip of flour sack, a wheat ear and the bakery stamp.')
    : line('Il pousse le bol vide jusqu’au seuil et retire sa main.', 'He pushes the empty bowl over to the sill and draws his hand back.');
  const canvas = el('canvas');
  canvas.width = WIDTH * DENSITY; canvas.height = HEIGHT * DENSITY;
  canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', description);
  /** Whether he is standing in front of it: the picture only moves while it is looked at. */
  let looking = false;
  function open() {
    if (looking) return;
    const scene = livedScene({ name: 'baker-scene', title: label, leave: line('Revenir à la cour', 'Back to the yard') });
    const board = el('div', { class: 'room-board' }, [el('div', { class: 'room-painting' }, [canvas])]);
    board.style.setProperty('--ratio', String(WIDTH / HEIGHT));
    scene.frame.style.setProperty('--room-ratio', String(WIDTH / HEIGHT));
    scene.frame.replaceChildren(el('div', { class: 'room-mat' }, [board]));
    scene.dialog.addEventListener('close', () => {
      looking = false;
      thing.querySelector<HTMLElement>('.yard-mark')?.focus({ preventScroll: true });
    }, { once: true });
    scene.narrate(description);
    looking = true;
    thing.classList.add('held-read');
    scene.open(thing.closest<HTMLElement>('#ui') ?? document.body);
    scene.leave.focus({ preventScroll: true });
  }
  const thing = lyingThing(label, open);
  const background = painting(freed ? gateUrl : thresholdUrl);
  const bundle = freed ? bakerKindling() : null;
  const ground = freed ? painting(groundUrl) : null;
  const hand = freed ? null : painting(reachUrl);
  const bowl = freed ? null : painting(bowlUrl);
  if (!freed) void audio.prepareSample('baker_bowl_slide');
  if (key || (freed && signal)) void audio.prepareSample('shop_keys');
  const loaded = (img: HTMLImageElement) => img.complete && img.naturalWidth > 0;
  const ctx = canvas.getContext('2d');
  ctx?.scale(DENSITY, DENSITY);
  let age = 0, finished = false;
  function update(dt: number) {
    if (!looking || document.hidden || !ctx || finished || !loaded(background)) return;
    if ([bundle, ground, hand, bowl].some(img => img && !loaded(img))) return;
    const before = age;
    age += dt;
    const still = calmMotion();
    if (bundle && ground) {
      ctx.save();
      // Move the gate, its ground and the bundle as one shot so it stays planted.
      const zoom = 1 + (still ? 0 : .065 * eased(age / .86));
      ctx.translate(295 * (1 - zoom), 270 * (1 - zoom));
      ctx.scale(zoom, zoom);
      ctx.drawImage(background, 0, 0, WIDTH, HEIGHT);
      drawGround(ctx, ground, false);
      drawBundle(ctx, bundle, age, still);
      drawGround(ctx, ground, true);
      if (signal) drawNotches(ctx, age, still);
      ctx.restore();
      if ((signal || key) && before < .8 && age >= .8) audio.play('shop_keys', .72);
      if (key && before < 2.4 && age >= 2.4) audio.play('shop_keys', .44, .85);
      finished = key ? age >= 2.4 : signal ? age >= 1.4 : still || age >= 1.3;
    } else if (bowl && hand) {
      ctx.drawImage(background, 0, 0, WIDTH, HEIGHT);
      drawSlip(ctx, hand, bowl, age, still);
      if (before < CONTACT && age >= CONTACT) audio.play('baker_bowl_slide', .60);
      if (key && before < RELEASE && age >= RELEASE) audio.play('shop_keys', .72);
      if (key && before < 1.8 && age >= 1.8) audio.play('chain', .55);
      if (signal) {
        for (const tap of SHED.knocks) {
          const at = RELEASE + tap;
          if (before < at && age >= at) audio.play('stick_tap', .75, tap === SHED.knocks[3] ? 1 : .7);
        }
      }
      finished = age >= (signal ? RELEASE + SHED.knocks[3] : 2.25);
    }
  }
  return { thing, open, update, label, freed };
}
