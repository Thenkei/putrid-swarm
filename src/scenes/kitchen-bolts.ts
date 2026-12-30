import './kitchen-bolts.css';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import { calmMotion } from '../render/lighting';

const PRESSURE_PERIOD = 3.4;
const PRESSURE_SPAN = 1.45;
/** Later than the gap the audio engine keeps between two door sounds (0.35 s), or the second kick is drawn and not heard. */
const SECOND_KNOCK = .42;

function knockAt(phase: number): number {
  return Math.max(0, 1 - phase / .20, phase < SECOND_KNOCK ? 0 : .72 * (1 - (phase - SECOND_KNOCK) / .24));
}

/** What stands in front of the door on the plate, and so does not move when the door does. */
export type DoorCover = 'stove' | 'bottle';
// The stove hides the door below its lid; the bottle strapped on it also hides the pane behind it (plate pixels).
const STOVE_TOP = 238, BOTTLE_LEFT = 1000, BOTTLE_TOP = 86;

/**
 * Paint just the door against the unchanged kitchen plate. The crop follows the room's close-up.
 * With the stove left in front of it, only what shows of the door around the stove gives under the knocks.
 */
export function watchKitchenDoor(image: HTMLImageElement, cover?: DoorCover) {
  const left = 944;
  const canvas = el('canvas', { class: 'kitchen-door-watch', style: { left: `${left / 1280 * 100}%` } });
  canvas.width = 224;
  canvas.height = 454;
  canvas.setAttribute('aria-hidden', 'true');
  image.after(canvas);
  const ctx = canvas.getContext('2d');
  let time = -.55;
  let lastFrame = 0;
  return (dt: number) => {
    const previous = time;
    time += dt;
    if (time < 0) return;
    const phase = time % PRESSURE_PERIOD;
    const before = previous < 0 ? PRESSURE_PERIOD : previous % PRESSURE_PERIOD;
    if (phase < before || (before < SECOND_KNOCK && phase >= SECOND_KNOCK)) {
      audio.play('door', phase < SECOND_KNOCK ? .29 : .19);
    }
    if (!ctx || !image.naturalWidth) return;
    const strength = calmMotion() ? 0 : Math.round(knockAt(phase) * 12) / 12;
    if (strength === lastFrame) return;
    lastFrame = strength;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!strength) return;
    ctx.save();
    ctx.translate(-left, 0);
    if (cover) {
      ctx.beginPath();
      if (cover === 'stove') ctx.rect(left, 0, canvas.width, STOVE_TOP);
      else {
        ctx.rect(left, 0, BOTTLE_LEFT - left, STOVE_TOP);
        ctx.rect(BOTTLE_LEFT, 0, left + canvas.width - BOTTLE_LEFT, BOTTLE_TOP);
      }
      ctx.clip();
    }
    // The oak slab flexes at the latch; the jamb and the rug stay registered.
    ctx.beginPath();
    ctx.moveTo(958, 2);
    ctx.lineTo(1159, 0);
    ctx.lineTo(1162, 447);
    ctx.lineTo(951, 434);
    ctx.closePath();
    ctx.clip();
    const shift = Math.round(strength * 5);
    const lift = Math.round(strength * 3);
    ctx.drawImage(image, 945, 0, 224, 454, 945 - shift, -lift, 224, 454);
    ctx.fillStyle = `rgba(15, 13, 14, ${strength * .72})`;
    ctx.fillRect(1157 - shift, 1, 5 + shift, 449);
    if (strength >= .25 && cover !== 'bottle') {
      // The lever pivots on the same rose. Sample a sliver of wood below it to expose the old position.
      ctx.drawImage(image, 1114, 246, 34, 9, 1114 - shift, 233 - lift, 34, 9);
      ctx.save();
      ctx.translate(1149 - shift, 236 - lift);
      ctx.rotate(-strength * .18);
      ctx.beginPath();
      ctx.roundRect(-35, -4, 40, 10, 4);
      ctx.clip();
      ctx.drawImage(image, 1114, 232, 40, 10, -35, -4, 40, 10);
      ctx.restore();
    }
    // The figures surge against the frosted pane a fraction more than the wood gives.
    ctx.beginPath();
    ctx.moveTo(972 - shift, 23);
    ctx.lineTo(1136 - shift, 12);
    ctx.lineTo(1136 - shift, 223);
    ctx.lineTo(969 - shift, 222);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(image, 966, 7, 174, 218, 964 - shift, 5 + Math.round(strength * 4), 179, 225);
    ctx.fillStyle = `rgba(19, 28, 38, ${strength * .16})`;
    ctx.fillRect(962 - shift, 8, 177, 220);
    ctx.restore();
  };
}

/** A second way to play the kitchen without finding the stove idea. A released bolt
 * stays where it is. Continued pressure from both sides makes it slide backwards. */
export function kitchenDoor(seated = false) {
  // On the frame, the plate of the keeper, and over the bar its loop; between the two, what is screwed to the door.
  const rails = [0, 1].map(() => el('div', { class: 'kitchen-bolt' }, [
    el('i', { class: 'bolt-catch' }),
    el('i', { class: 'bolt-mount' }, [el('i', { class: 'bolt-rail' }), el('i', { class: 'bolt-shaft' })]),
    el('i', { class: 'bolt-keep' }),
  ]));
  const door = el('div', { class: 'kitchen-door-detail' }, rails);
  door.setAttribute('aria-hidden', 'true');
  if (seated) for (const rail of rails) rail.style.setProperty('--slide', '100%');
  return { door, rails };
}

export function kitchenBolts(field: HTMLElement, note: HTMLElement, toggle: HTMLButtonElement, finish: () => void) {
  let time = 0, inserted = 0, travel = 0, pushing = false;
  void audio.prepareSample('bolt_slide');
  void audio.prepareSample('bolt_seat');
  let motion = 0;
  let wasKnocking = false;
  let lastPhase = PRESSURE_PERIOD;
  const { door, rails } = kitchenDoor();
  field.append(door);
  const status = el('span');
  status.setAttribute('role', 'status');
  const progress = el('progress');
  progress.max = 1;
  progress.setAttribute('aria-label', L('Course du verrou', 'Bolt travel'));
  note.replaceChildren(status, progress);
  // Beside the arrow of the gesture (lived-scene.ts), which stays in its place when the words change.
  const words = el('span');
  toggle.append(words);
  const label = () => {
    words.textContent = pushing ? L('Relâcher le verrou', 'Release bolt') : L('Pousser le verrou', 'Push bolt');
    toggle.setAttribute('aria-pressed', String(pushing));
  };
  const pressurePhase = () => (time + (inserted ? 0.64 : 0)) % PRESSURE_PERIOD;
  const pressure = () => pressurePhase() < PRESSURE_SPAN;
  const show = () => {
    const phase = pressurePhase();
    const knocking = phase < PRESSURE_SPAN;
    if (knocking && !wasKnocking) audio.play('door', .33);
    else if (knocking && phase >= SECOND_KNOCK && lastPhase < SECOND_KNOCK && phase - lastPhase < .18) audio.play('door', .21);
    lastPhase = phase;
    wasKnocking = knocking;
    door.dataset.pressure = String(knocking);
    door.style.setProperty('--bolt-recoil', calmMotion() ? '0px' : Math.round(knockAt(phase) * 6) + 'px');
    rails.forEach((rail, i) => {
      rail.style.setProperty('--slide', (i < inserted ? 100 : i === inserted ? travel * 100 : 0) + '%');
      rail.dataset.active = String(i === inserted);
    });
    const text = (inserted ? L('Verrou du bas', 'Lower bolt') : L('Verrou du haut', 'Upper bolt')) + ' · ' +
      (knocking ? L('Les coups repoussent le pêne.', 'The blows drive the bolt back.') : L('Le pêne est en face de la gâche.', 'The bolt lines up with the keeper.'));
    if (status.textContent !== text) status.textContent = text;
    progress.value = travel;
  };
  toggle.onclick = () => { pushing = !pushing; label(); };
  rails.forEach((rail, i) => rail.addEventListener('click', () => { if (i === inserted) toggle.click(); }));
  label(); show(); toggle.focus();
  return (dt: number) => {
    time += dt;
    const previous = travel;
    if (pushing) travel = Math.max(0, travel + dt * (pressure() ? -.8 : .70));
    const direction = Math.sign(travel - previous);
    if (direction !== motion) {
      audio.fadeOut('bolt_slide', .035);
      if (direction) audio.play('bolt_slide', direction > 0 ? .8 : .63, direction > 0 ? 1 : .78);
      motion = direction;
    }
    if (travel >= 1) {
      audio.fadeOut('bolt_slide', .035);
      motion = 0;
      audio.play('bolt_seat', .9, inserted ? .89 : 1);
      const seated = rails[inserted]!;
      seated.dataset.seated = 'true';
      seated.addEventListener('animationend', () => { delete seated.dataset.seated; }, { once: true });
      inserted++;
      if (inserted === rails.length) {
        show();
        finish();
        field.replaceChildren(door);
        door.dataset.pressure = 'false';
        door.style.removeProperty('--bolt-recoil');
        return;
      }
      pushing = false;
      travel = 0;
      label();
    }
    show();
  };
}
