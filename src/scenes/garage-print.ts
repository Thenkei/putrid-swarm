import pocketPlate from '../assets/garage-key-pocket.webp';
import { smoothstep } from '../core/math';
import { garageRing } from './garage-key-art';
import { calmMotion } from '../render/lighting';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import './garage-print.css';

const CONTACT = .19;
const LIFT_READY = .45;
const OUTLINE = 1;
const SHARP = 2.6;
const DARK = 5.4;
const SPOILED = 7;

/** Red safelight reflected by the water inside the painted tray. */
function paintWater(ctx: CanvasRenderingContext2D, dip: number, drain: number) {
  ctx.clearRect(0, 0, 640, 360);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(228, 172); ctx.lineTo(503, 167); ctx.lineTo(582, 263); ctx.lineTo(179, 263);
  ctx.closePath();
  ctx.clip();
  const ripple = (x: number, y: number, age: number, duration: number, width: number, strength: number) => {
    if (age <= 0 || age >= duration) return;
    const spread = smoothstep(0, duration, age);
    const glint = smoothstep(0, duration * .13, age) * (1 - smoothstep(duration * .27, duration, age));
    ctx.beginPath();
    ctx.ellipse(x, y, 4 + width * spread, 1 + width * spread * .20, 0, Math.PI * .83, Math.PI * 2.65);
    ctx.strokeStyle = `rgba(255,157,110,${strength * glint})`;
    ctx.lineWidth = 1.4 - spread * .75;
    ctx.stroke();
  };
  ripple(381, 246, dip - CONTACT, .85, 100, .55);
  ripple(355, 230, dip - .32, .91, 137, .28);
  for (const [x, at] of [[420, .23], [374, .31], [397, .43]] as const) {
    const fall = (drain - at) / .12;
    if (fall >= 0 && fall < 1) {
      const y = 221 + 26 * fall ** 2;
      ctx.strokeStyle = `rgba(255,179,128,${.62 - .35 * fall})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(x, y - 4); ctx.lineTo(x, y + 1); ctx.stroke();
    }
    ripple(x, 248, drain - at - .12, .28, 22, .58);
  }
  ctx.restore();
}

type PrintOutcome = 'early' | 'sharp' | 'spoiled';

/** Each print records the keys still on Gérard's ring when the camera caught it. */
function pocketPhoto(seed: number, held: number) {
  const emulsion = el('img', { class: 'garage-print-emulsion' });
  emulsion.alt = '';
  emulsion.decoding = 'async';
  emulsion.src = pocketPlate;
  const photo = el('span', { class: 'garage-print-photo' }, [emulsion, garageRing(seed, 'pocket', held)]);
  return { photo, emulsion };
}

/** The same sheet in the darkroom and back at the house. Only a clear print can be examined. */
export function garagePrint(seed: number, held: number, outcome: PrintOutcome) {
  const sheet = el('div', { class: 'garage-print-sheet', data: { outcome } });
  if (outcome !== 'sharp') {
    sheet.append(el('div', { class: 'garage-print-ruined' }), el('span', {
      text: outcome === 'early' ? L('Tirage trop clair', 'Pale print') : L('Tirage noirci', 'Blackened print'),
    }));
    return sheet;
  }
  const { photo } = pocketPhoto(seed, held);
  const label = el('span', { class: 'garage-print-zoom' });
  const button = el('button', { class: 'garage-print-inspect' }, [
    el('span', { class: 'garage-print-window' }, [photo]), label,
  ]);
  let close = false;
  function show() {
    button.setAttribute('aria-pressed', String(close));
    label.textContent = close ? L('Voir le tirage entier', 'Show full print') : L('Agrandir les clés', 'Enlarge the keys');
  }
  button.addEventListener('click', () => {
    close = !close;
    audio.play('click');
    show();
  });
  show();
  sheet.append(button);
  return sheet;
}

/** The paper develops on the night clock so pausing also holds the exposure. */
export function developGaragePrint(field: HTMLElement, note: HTMLElement, seed: number, held: number, onSharp: () => void, finish: (outcome: PrintOutcome) => void) {
  void audio.prepareSample('photo_dip');
  void audio.prepareSample('photo_lift');
  const { emulsion, photo } = pocketPhoto(seed, held);
  const frame = el('button', { class: 'garage-print-paper', disabled: true }, [photo]);
  frame.setAttribute('aria-label', L('Plonger le papier', 'Dip the paper'));
  const water = el('canvas', { class: 'garage-print-water' });
  water.width = 640;
  water.height = 360;
  water.setAttribute('aria-hidden', 'true');
  const bath = el('div', { class: 'garage-print-bath' }, [frame, water]);
  const status = el('span', { class: 'garage-print-status' });
  const strip = el('span', { class: 'garage-print-strip' });
  strip.setAttribute('aria-hidden', 'true');
  strip.style.setProperty('--clear', SHARP / SPOILED * 100 + '%');
  strip.style.setProperty('--dark', DARK / SPOILED * 100 + '%');
  const stages = [
    L('Le papier trempe', 'Paper in the bath'),
    L('Les contours apparaissent', 'Outlines emerging'),
    L('Les détails sont nets · Retire-la', 'Details are sharp · Lift the print'),
    L('Les ombres se bouchent', 'Shadows closing in'),
  ];
  function indicate(text: string, state: string) {
    status.textContent = text;
    status.dataset.stage = state;
  }
  let elapsed = 0;
  let stage = 0;
  let dipped = false;
  let finished = false;
  let lifting: boolean | null = null;
  let liftTime = 0;
  let pose = { lift: 1, tilt: -4.4 };
  let liftFrom = pose;
  let wet = 0, wetFrom = 0;
  const still = calmMotion();
  const waterCtx = still ? null : water.getContext('2d');
  function paperPosition(lift: number, tilt: number) {
    pose = { lift, tilt };
    frame.style.setProperty('--lift', String(lift));
    frame.style.setProperty('--tilt', tilt + 'deg');
  }
  paperPosition(still ? 0 : 1, still ? 0 : -4.4);
  const takeOut = (readable: boolean) => {
    if (finished || lifting !== null) return;
    lifting = readable;
    liftFrom = pose;
    wetFrom = wet;
    frame.disabled = true;
    audio.fadeOut('photo_dip', .045);
    audio.play('photo_lift');
    indicate(L('Le tirage s’égoutte', 'The print is draining'), 'draining');
  };
  frame.addEventListener('keydown', event => {
    if (event.repeat && event.key === 'Enter') event.preventDefault();
  });
  frame.addEventListener('click', () => {
    if (dipped) {
      // A double tap during the dip must not waste the only sheet.
      if (elapsed >= LIFT_READY) takeOut(stage === 2);
      return;
    }
    dipped = true;
    indicate(stages[0]!, 'wet');
    if (still) {
      audio.play('photo_dip');
      frame.style.setProperty('--wet', '.7');
    }
    frame.setAttribute('aria-label', L('Retirer le tirage', 'Lift the print'));
  });
  indicate(L('Le papier se prépare', 'Preparing the paper'), 'loading');
  field.replaceChildren(el('div', { class: 'garage-print-tray' }, [bath]));
  note.replaceChildren(status, strip, el('span', {
    class: 'garage-print-guide',
    text: L('Touche la feuille pour la plonger. Quand le trait atteint la bande claire, touche-la à nouveau.',
      'Tap the paper to dip it. When the marker reaches the light band, tap the paper again.'),
  }));
  function ready() {
    if (!frame.isConnected) return;
    emulsion.hidden = !emulsion.naturalWidth;
    indicate(L('Papier vierge · Une seule feuille', 'Blank paper · One sheet only'), 'ready');
    frame.disabled = false;
    const active = document.activeElement;
    if (active === document.body || (active?.matches('.epic-pause') && field.closest('dialog')?.contains(active))) {
      frame.focus({ preventScroll: true });
    }
  }
  if (emulsion.complete) ready();
  else void emulsion.decode().then(ready, ready);
  return (dt: number) => {
    if (!dipped || finished) return;
    if (lifting !== null) {
      liftTime += dt;
      if (!still) {
        const rise = smoothstep(0, .54, liftTime);
        paperPosition(liftFrom.lift + (1.12 - liftFrom.lift) * rise, liftFrom.tilt + (-5.8 - liftFrom.tilt) * rise);
        frame.style.setProperty('--wet', String(wetFrom * (1 - .5 * rise)));
        if (waterCtx && elapsed >= CONTACT) paintWater(waterCtx, elapsed + liftTime, liftTime);
      }
      if (liftTime >= (still ? .20 : .84)) {
        finished = true;
        audio.play(lifting ? 'ready' : 'deny', .40);
        finish(lifting ? 'sharp' : stage >= 2 ? 'spoiled' : 'early');
      }
      return;
    }
    const before = elapsed;
    elapsed += dt;
    if (!still && before < 1.24) {
      if (before < CONTACT && elapsed >= CONTACT) audio.play('photo_dip');
      const approach = smoothstep(0, .51, elapsed);
      const settle = .62 * Math.sin(Math.PI * smoothstep(.29, .66, elapsed));
      paperPosition(1 - approach, -4.4 + 3.4 * approach + settle);
      wet = smoothstep(CONTACT, .68, elapsed);
      frame.style.setProperty('--wet', String(wet));
      if (waterCtx) paintWater(waterCtx, elapsed, -1);
    }
    if (before < SHARP && elapsed >= SHARP) onSharp();
    const next = elapsed < OUTLINE ? 0 : elapsed < SHARP ? 1 : elapsed < DARK ? 2 : 3;
    // Even in reduced motion the marker must show how much of the clear band is left.
    if (!still || next !== stage || Math.floor(before * 5) !== Math.floor(elapsed * 5)) {
      strip.style.setProperty('--position', Math.min(1, elapsed / SPOILED) * 100 + '%');
    }
    if (next !== stage) {
      stage = next;
      indicate(stages[stage]!, stage === 2 ? 'sharp' : stage === 3 ? 'dark' : 'wet');
    }
    const emergence = still ? [0, .55, 1, 1][stage]! : smoothstep(CONTACT, SHARP, elapsed);
    const fogged = still ? Number(stage === 3) : smoothstep(4.6, SPOILED, elapsed);
    photo.style.opacity = String(emergence);
    // A print comes up flat and gains its blacks: contrast, not a blur (the game uses no blur filter).
    photo.style.filter = `grayscale(.86) sepia(.54) contrast(${(.55 + .45 * emergence).toFixed(3)}) brightness(${1 - .84 * fogged})`;
    if (elapsed >= SPOILED) takeOut(false);
  };
}
