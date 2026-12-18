import pocketPlate from '../assets/garage-key-pocket.webp';
import { smoothstep } from '../core/math';
import { garageRing } from './garage-key-art';
import { calmMotion } from '../render/lighting';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import './garage-print.css';

const CONTACT = .19;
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

/** The paper develops on the night clock so pausing also holds the exposure. */
export function developGaragePrint(field: HTMLElement, note: HTMLElement, actions: HTMLElement, seed: number, onSharp: () => void, finish: (outcome: 'early' | 'sharp' | 'spoiled') => void) {
  void audio.prepareSample('photo_dip');
  void audio.prepareSample('photo_lift');
  const emulsion = el('img', { class: 'garage-print-emulsion' });
  emulsion.alt = '';
  emulsion.decoding = 'async';
  emulsion.src = pocketPlate;
  const photo = el('span', { class: 'garage-print-photo' }, [emulsion, garageRing(seed, 'pocket')]);
  const frame = el('button', { class: 'garage-print-paper', disabled: true }, [photo]);
  frame.setAttribute('aria-label', L('Plonger le papier', 'Dip the paper'));
  const water = el('canvas', { class: 'garage-print-water' });
  water.width = 640;
  water.height = 360;
  water.setAttribute('aria-hidden', 'true');
  const bath = el('div', { class: 'garage-print-bath' }, [frame, water]);
  const status = el('output', { class: 'garage-print-status' });
  status.setAttribute('aria-live', 'polite');
  const stages = [L('Papier vierge', 'Blank paper'), L('Les contours apparaissent', 'Outlines emerging'),
    L('Les détails sont nets', 'Details are sharp'), L('Les ombres se bouchent', 'Shadows closing in')];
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
    status.value = L('Le tirage s’égoutte', 'The print is draining');
  };
  frame.addEventListener('click', () => {
    if (dipped) { takeOut(stage === 2); return; }
    dipped = true;
    if (still) {
      audio.play('photo_dip');
      frame.style.setProperty('--wet', '.7');
    }
    frame.setAttribute('aria-label', L('Retirer le tirage', 'Lift the print'));
  });
  status.value = L('Le papier se prépare', 'Preparing the paper');
  field.replaceChildren(el('div', { class: 'garage-print-tray' }, [bath, status]));
  actions.replaceChildren();
  note.textContent = L('Touche le papier pour le plonger, puis retire-le quand les détails sont nets. Une exposition trop longue efface les ombres.',
    'Touch the paper to dip it, then lift it when the details are sharp. Leave it too long and the shadows fill in.');
  function ready() {
    if (!frame.isConnected) return;
    emulsion.hidden = !emulsion.naturalWidth;
    status.value = stages[0]!;
    frame.disabled = false;
    if (document.activeElement === document.body) frame.focus({ preventScroll: true });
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
    if (next !== stage) {
      stage = next;
      status.value = stages[stage]!;
      if (stage === 2) {
        status.value += L(' · Un anneau de laiton dépasse de la poche.', ' · A brass ring peeks out of the pocket.');
      }
    }
    const emergence = still ? [0, .55, 1, 1][stage]! : smoothstep(CONTACT, SHARP, elapsed);
    const fogged = still ? Number(stage === 3) : smoothstep(4.6, SPOILED, elapsed);
    photo.style.opacity = String(emergence);
    // A print comes up flat and gains its blacks: contrast, not a blur (the game uses no blur filter).
    photo.style.filter = `grayscale(.86) sepia(.54) contrast(${(.55 + .45 * emergence).toFixed(3)}) brightness(${1 - .84 * fogged})`;
    if (elapsed >= SPOILED) takeOut(false);
  };
}
