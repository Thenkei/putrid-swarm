import pocketPlate from '../assets/garage-key-pocket.webp';
import { smoothstep } from '../core/math';
import { garageRing } from './garage-key-art';
import { calmMotion } from '../render/lighting';
import { audio } from '../engine/audio';
import { el, giveKeys, magnified } from '../engine/dom';
import { line as L } from '../engine/i18n';
import './garage-print.css';

const CONTACT = .19;
const LIFT_READY = .45;
const OUTLINE = 1;
const SHARP = 2.6;
const DARK = 5.4;
const SPOILED = 7;
/** How the paper is held over the bath: its height, and its tilt in degrees. */
interface Pose { readonly lift: number; readonly tilt: number }
/** Lying in the tray, where the page before had painted it; then held over it, dry; then draining. */
const IN_TRAY: Pose = { lift: 0, tilt: -1 };
const HELD: Pose = { lift: 1, tilt: -4.4 };
const DRAINED: Pose = { lift: 1.12, tilt: -5.8 };
/** Seconds: the painted sheet has faded into this one before it is lifted out of the tray. */
const TAKEN_UP = { from: .3, to: .88 } as const;
/** Seconds from there until the last drop off the paper has left its ripple. */
const DRIPPED = .85;
/** How far the paper leans back, in degrees: flat in the tray as it is painted, up towards the eyes once it is lifted. */
const lean = (lift: number): number => 40 - 20 * lift;
/** The distance it is seen from, in widths of the painting (`perspective` in garage-print.css). */
const EYES = .55;
/** Milliseconds the print takes from there to the eyes. */
const TO_THE_EYES = 640;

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

/** Where the bath and the paper over it were on the screen as the print was taken away. */
interface Drained { readonly bath: DOMRect; readonly paper: DOMRect; readonly paperWidth: number }

/** The print out of its bath: it comes to the eyes from where it was draining, and the bench falls into the dark behind it. */
export function showGaragePrint(field: HTMLElement, seed: number, held: number, outcome: PrintOutcome, from: Drained): void {
  const bench = el('div', { class: 'garage-print-bench' });
  const sheet = garagePrint(seed, held, outcome);
  field.replaceChildren(el('div', { class: 'garage-print-result' }, [bench, sheet]));
  if (calmMotion()) return;
  const timing = { duration: TO_THE_EYES, easing: 'cubic-bezier(.35, 0, .2, 1)' };
  const pixel = magnified(bench);
  const since = (was: DOMRect, now: DOMRect) =>
    `${(was.x + was.width / 2 - now.x - now.width / 2) / pixel}px ${(was.y + was.height / 2 - now.y - now.height / 2) / pixel}px`;
  const wide = bench.getBoundingClientRect();
  bench.animate([{ translate: since(from.bath, wide), scale: String(from.bath.width / wide.width) }, {}], timing);
  bench.animate([{ opacity: 0 }, {}], { ...timing, pseudoElement: '::after' });
  const seen = `perspective(${EYES * from.bath.width / pixel}px)`;
  sheet.animate([{
    translate: since(from.paper, sheet.getBoundingClientRect()), rotate: DRAINED.tilt + 'deg',
    transform: `${seen} rotateX(${lean(DRAINED.lift)}deg) scale(${from.paperWidth / sheet.offsetWidth})`,
    boxShadow: '0 14px 16px #100807af',
  }, { transform: seen + ' rotateX(0deg) scale(1)' }], timing);
  // It is still red from the lamp.
  sheet.animate([{ opacity: 1 }, {}], { ...timing, pseudoElement: '::after' });
}

/** The paper develops on the night clock so pausing also holds the exposure. */
export function developGaragePrint(field: HTMLElement, note: HTMLElement, seed: number, held: number, onSharp: () => void,
  finish: (outcome: PrintOutcome, from: Drained) => void) {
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
  let pose = IN_TRAY;
  /** Where the hand had it when it began to dip it, or to lift it. */
  let moved = pose;
  let opened = 0;
  let wet = 0, wetFrom = 0;
  const still = calmMotion();
  const waterCtx = still ? null : water.getContext('2d');
  function paperPosition(lift: number, tilt: number) {
    pose = { lift, tilt };
    frame.style.setProperty('--lift', String(lift));
    frame.style.setProperty('--lean', lean(lift) + 'deg');
    frame.style.setProperty('--tilt', tilt + 'deg');
  }
  const paperBetween = (a: Pose, b: Pose, along: number, more = 0) =>
    paperPosition(a.lift + (b.lift - a.lift) * along, a.tilt + (b.tilt - a.tilt) * along + more);
  paperPosition(IN_TRAY.lift, IN_TRAY.tilt);
  const takeOut = (readable: boolean) => {
    if (finished || lifting !== null) return;
    lifting = readable;
    moved = pose;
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
    moved = pose;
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
    if (active === document.body || (active?.matches('.epic-pause') && field.closest('dialog')?.contains(active))) giveKeys(frame);
  }
  if (emulsion.complete) ready();
  else void emulsion.decode().then(ready, ready);
  return (dt: number) => {
    if (finished) return;
    if (!dipped) {
      if (still || opened >= TAKEN_UP.from + DRIPPED) return;
      const before = opened;
      opened += dt;
      if (before < TAKEN_UP.from && opened >= TAKEN_UP.from) audio.play('photo_lift', .34);
      paperBetween(IN_TRAY, HELD, smoothstep(TAKEN_UP.from, TAKEN_UP.to, opened));
      if (waterCtx && opened > TAKEN_UP.from) paintWater(waterCtx, 0, opened - TAKEN_UP.from);
      return;
    }
    if (lifting !== null) {
      liftTime += dt;
      if (!still) {
        const rise = smoothstep(0, .54, liftTime);
        paperBetween(moved, DRAINED, rise);
        frame.style.setProperty('--wet', String(wetFrom * (1 - .5 * rise)));
        if (waterCtx && elapsed >= CONTACT) paintWater(waterCtx, elapsed + liftTime, liftTime);
      }
      if (liftTime >= (still ? .20 : .84)) {
        finished = true;
        audio.play(lifting ? 'ready' : 'deny', .40);
        finish(lifting ? 'sharp' : stage >= 2 ? 'spoiled' : 'early', {
          bath: bath.getBoundingClientRect(), paper: frame.getBoundingClientRect(), paperWidth: frame.offsetWidth * (1 + .07 * pose.lift),
        });
      }
      return;
    }
    const before = elapsed;
    elapsed += dt;
    if (!still && before < 1.24) {
      if (before < CONTACT && elapsed >= CONTACT) audio.play('photo_dip');
      const approach = smoothstep(0, .51, elapsed);
      const settle = .62 * Math.sin(Math.PI * smoothstep(.29, .66, elapsed));
      paperBetween(moved, IN_TRAY, approach, settle);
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
