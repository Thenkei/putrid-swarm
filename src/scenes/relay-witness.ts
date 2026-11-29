import windowUrl from '../render/garden-window.webp';
import { relayWitnesses, type RelayWitness } from '../core/last-watch';
import { smoothstep } from '../core/math';
import { audio } from '../engine/audio';
import { line as L } from '../engine/i18n';
import { el } from '../engine/dom';
import { calmMotion } from '../render/lighting';

const FLASHES = [.22, 1.04, 1.86];
/** A child's run on the gravel, then two longer strides coming for him. */
const CHILD_STEPS = [.30, .52, .74, .96];
const ADULT_STEPS = [2.35, 2.72];
function plate(url: string) {
  const art = new Image();
  art.decoding = 'async';
  art.src = url;
  return art;
}

/** A lamp reflected in the curved tube. */
function reflectedWindow(ctx: CanvasRenderingContext2D, image: HTMLImageElement, light: number) {
  ctx.save();
  // Mirror the neighbour's lamp and shutters as seen from the operator's desk.
  ctx.transform(-1, .035, -.035, 1, 682, -22);
  if (image.complete && image.naturalWidth) {
    ctx.globalAlpha = .61;
    ctx.drawImage(image, 0, 0, 1024, 454, 0, 0, 660, 291);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'screen';
  const bloom = ctx.createRadialGradient(215, 86, 3, 215, 86, 109);
  bloom.addColorStop(0, 'rgba(255,238,167,' + (.88 * light) + ')');
  bloom.addColorStop(.27, 'rgba(255,193,105,' + (.52 * light) + ')');
  bloom.addColorStop(1, '#c4874000');
  ctx.fillStyle = bloom;
  ctx.fillRect(106, -23, 218, 218);
  ctx.restore();
  // The offset second glint and the feathered edges belong to the CRT's outer glass.
  // Only the lamp changes exposure. The house and the night sky behind it stay still.
  ctx.fillStyle = 'rgba(255,215,152,' + (.28 * light) + ')';
  ctx.beginPath(); ctx.ellipse(458, 74, 6, 2.6, -.28, 0, Math.PI * 2); ctx.fill();
  const falloff = ctx.createLinearGradient(0, 0, 720, 150);
  falloff.addColorStop(0, '#0f1d1bfd'); falloff.addColorStop(.14, '#0e1c1cca');
  falloff.addColorStop(.44, '#14232036'); falloff.addColorStop(.75, '#1c29210a'); falloff.addColorStop(1, '#101f1bf4');
  ctx.fillStyle = falloff; ctx.fillRect(0, 0, 720, 230);
  const rim = ctx.createLinearGradient(0, 119, 0, 230);
  rim.addColorStop(0, '#14211f00'); rim.addColorStop(1, '#12211fec');
  ctx.fillStyle = rim; ctx.fillRect(0, 119, 720, 111);
}

/**
 * Whoever gives a figure of the signal, one after the other: the neighbour's lamp in the glass, the child
 * at the gate, heard and not seen (the night after the full moon the family are people again), and the
 * mower behind the wall for the first setting nobody came to give.
 */
export function relayWitness(screen: HTMLElement, caption: HTMLElement, neighbour: boolean, child: boolean,
  dials: { frequency: number; phase: number }, give: (setting: 'frequency' | 'phase', witness: RelayWitness) => void) {
  const who = relayWitnesses(neighbour, child);
  const mowerGives = who.frequency === 'mower' ? 'frequency' as const : who.phase === 'mower' ? 'phase' as const : null;
  const windowArt = neighbour ? plate(windowUrl) : null;
  const childAt = neighbour ? 2.68 : .12;
  const childEnds = child ? childAt + 3.1 : childAt;
  // Alone it coughs at once. After someone, it waits for them to finish.
  const mowerAt = mowerGives === null ? null : neighbour || child ? childEnds + .5 : .36;
  const ends = mowerAt !== null ? mowerAt + 1.04 : child ? childEnds : 2.64;
  const still = calmMotion();
  const canvas = el('canvas', { class: 'relay-witness' });
  canvas.width = 720; canvas.height = 230;
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  if (neighbour) screen.prepend(canvas);
  if (child) void audio.prepareSample('step_gravel');
  let time = 0, lastPaint = -1, lastCaption = '', done = false;
  function paint() {
    if (!ctx || !canvas.isConnected || !windowArt) return;
    ctx.fillStyle = '#112020'; ctx.fillRect(0, 0, 720, 230);
    let light = 0;
    for (const at of FLASHES) {
      const age = time - at;
      if (still) light += .28 * Number(age >= 0);
      else if (age >= 0 && age <= .66) light = Math.sin(age / .66 * Math.PI) ** 2;
    }
    reflectedWindow(ctx, windowArt, light);
    const glass = ctx.createRadialGradient(364, 111, 89, 360, 119, 396);
    glass.addColorStop(0, '#13201d00'); glass.addColorStop(.80, '#10201c33'); glass.addColorStop(1, '#0b1a16d4');
    ctx.fillStyle = glass; ctx.fillRect(0, 0, 720, 230);
    ctx.fillStyle = '#09161030';
    for (let y = 1; y < 230; y += 4) ctx.fillRect(0, y, 720, 1);
  }
  const figure = (setting: 'frequency' | 'phase') => (setting === 'frequency'
    ? L('Fréquence ', 'Frequency ') + dials.frequency : L('Phase ', 'Phase ') + dials.phase) + '.';
  function describe() {
    const text = mowerAt !== null && mowerGives && time >= mowerAt
      ? L('La tondeuse tousse une fois derrière la cloison.', 'The mower coughs once on the other side of the wall.') + ' ' + figure(mowerGives)
      : child && time >= childAt + ADULT_STEPS[0]! ? L('Des pas d’adulte le rejoignent. ', 'Grown-up steps catch up with him. ') + figure('phase')
      : child && time >= childAt + CHILD_STEPS[0]! ? L('Au portail, des pas d’enfant sur le gravier. ', 'At the gate, a child’s steps on the gravel. ') + figure('phase')
      : neighbour && time >= FLASHES[2]! ? L('Trois éclats dans le verre. ', 'Three flashes in the glass. ') + figure('frequency')
      : neighbour ? L('Dans le verre du poste, la lampe du voisin se lève.', 'Reflected in the tube, your neighbour raises his lamp.')
      : '';
    if (text !== lastCaption) { caption.textContent = text; lastCaption = text; }
  }
  describe();
  // A slow image download can finish after the scene's last animated frame.
  if (windowArt) void windowArt.decode().then(paint, () => {});
  return {
    interference: () => !neighbour || still || time >= FLASHES[2]! ? 0 : 6 * (1 - smoothstep(0, 2, time)),
    /** Everything that can still sound when the panel closes. */
    hush() {
      audio.fadeOut('step_gravel', .12);
      audio.fadeOut('mower_start', .12);
    },
    tick(dt: number) {
      if (done) return false;
      const before = time;
      time += dt;
      const crossed = (at: number) => before < at && time >= at;
      if (neighbour && crossed(FLASHES[2]!)) give('frequency', 'lamp');
      if (child) {
        if (crossed(childAt + CHILD_STEPS[0]!)) give('phase', 'child');
        for (const at of CHILD_STEPS) if (crossed(childAt + at)) audio.play('step_gravel', .46, 1.38);
        for (const at of ADULT_STEPS) if (crossed(childAt + at)) audio.play('step_gravel', .5, .9);
      }
      if (mowerAt !== null && mowerGives && crossed(mowerAt)) {
        give(mowerGives, 'mower');
        audio.play('mower_start', .40, .82);
        // Stop on the starter's cough, even if the desk clock is paused mid-cue.
        audio.fadeOut('mower_start', .88);
      }
      describe();
      done = time >= ends;
      if (!windowArt || (!done && time - lastPaint < 1 / 30)) return false;
      lastPaint = time;
      paint();
      return true;
    },
  };
}
