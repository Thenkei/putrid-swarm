import './kitchen-bolts.css';
import glassArt from '../assets/kitchen-glass.webp';
import { pictureFor } from '../engine/assets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import { cutRoom, KNOCK_EVERY, knockAt, lidJumps, Pane, PANE, readGlass, ROOM, SECOND_KNOCK, shakeRoom, type Glass } from '../render/kitchen-glass';
import { calmMotion } from '../render/lighting';

const PRESSURE_SPAN = 1.45;
/** Seconds before the first blow on a door he has only just come to. */
const COMES = .55;
/** Seconds from one picture to the next: behind a frosted glass thirty a second are enough while they strike, and twenty while they only shift their weight. */
const STRIKING = .025, WAITING = .045;

/** Where the stove is on the plate: at its wall with its lid up, left in front of the door, there with the gas bottle strapped on it, or out of the room. */
export type StovePlace = 'wall' | 'door' | 'bottled' | 'gone';
// What stands in front of the door does not move when the door does. The stove hides it below its lid; the bottle strapped on it also hides the pane behind it (plate pixels).
const STOVE_TOP = 238, BOTTLE_LEFT = 1000, BOTTLE_TOP = 86;
/** The box of the door on the plate. */
const DOOR = { x: 944, y: 0, w: 224, h: 454 } as const;
/** The closed lid of the stove left in front of the door (pixels of its plate). */
const CLOSED_LID = [[973, 244.5], [1117, 246.5], [1119.5, 250], [1119, 257], [1110.5, 275.5], [1030, 274.5], [950, 272], [947, 268.5], [947, 264], [950, 261]] as const;

function inkOn(width: number, height: number, read = false): CanvasRenderingContext2D | null {
  const canvas = el('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d', { willReadFrequently: read });
}

/** A canvas laid on a box of the plate: it follows the room's close-up. */
function laidOn(plate: HTMLImageElement, x: number, w: number, h: number): CanvasRenderingContext2D | null {
  const canvas = el('canvas', { class: 'kitchen-door-watch', style: { left: `${x / 12.8}%`, width: `${w / 12.8}%`, height: `${h / 5.4}%` } });
  canvas.width = w;
  canvas.height = h;
  canvas.setAttribute('aria-hidden', 'true');
  plate.after(canvas);
  return canvas.getContext('2d');
}

function pixelsOf(picture: HTMLImageElement, x: number, y: number, width: number, height: number): ImageData | undefined {
  const ink = inkOn(width, height, true);
  ink?.drawImage(picture, -x, -y);
  return ink?.getImageData(0, 0, width, height);
}

/** Those behind the pane, and what their blows shake in the room. */
interface Night {
  push(door: CanvasRenderingContext2D, t: number, awake: number, shift: number, lift: number): void;
  shake(room: CanvasRenderingContext2D, since: number): boolean;
}

/** Null until the sheet has come, undefined where a page may not read back what it draws. */
let glass: Glass | undefined | null = null;

/** The night of this plate. Undefined while the pictures are on their way. */
function nightOf(plate: HTMLImageElement, stove: StovePlace): Night | undefined {
  const sheet = pictureFor(glassArt), { naturalWidth: width, naturalHeight: height } = sheet;
  if (!width || !plate.naturalWidth) return undefined;
  if (glass === null) {
    const read = pixelsOf(sheet, 0, 0, width, height);
    glass = read && readGlass(read);
    // The pane waits for the next picture: both at once would hold up the page.
    return undefined;
  }
  if (!glass) return undefined;
  const ink = inkOn(PANE.w, PANE.h), cut = inkOn(width, height), painting = pixelsOf(plate, PANE.x, PANE.y, PANE.w, PANE.h);
  if (!painting || !ink || !cut) return undefined;
  const pane = new Pane(glass, painting, stove === 'bottled'), picture = new ImageData(pane.picture, PANE.w, PANE.h);
  cutRoom(cut, sheet, plate);
  return {
    push(door, t, awake, shift, lift) {
      pane.paint(t, awake, shift, lift);
      ink.putImageData(picture, 0, 0);
      door.drawImage(ink.canvas, PANE.x + shift, PANE.y + lift);
    },
    shake(room, since) {
      room.clearRect(0, 0, ROOM.w, ROOM.h);
      return shakeRoom(room, { img: sheet }, { img: cut.canvas }, since, stove === 'wall');
    },
  };
}

/** The door that is pushed at, and the seconds since its first blow: negative before it. */
export interface KitchenDoor { readonly time: number; update(dt: number): void }

/**
 * Paint just the door, and what its blows shake, against the unchanged kitchen plate.
 * With the stove left in front of it, only what shows of the door around the stove gives under the knocks.
 * Painted again from nearer or farther, it goes on from the `time` it had: nobody behind it starts again.
 */
export function watchKitchenDoor(image: HTMLImageElement, stove: StovePlace, from?: number): KitchenDoor {
  const ctx = laidOn(image, DOOR.x, DOOR.w, DOOR.h), room = laidOn(image, 0, ROOM.w, ROOM.h);
  let time = from ?? -COMES, night: Night | undefined;
  let wakes = from === undefined ? NaN : -Infinity, drawnAt = -Infinity, gave = 0, clean = true;
  if (room) room.canvas.hidden = true;
  const paint = (door: CanvasRenderingContext2D, beside: CanvasRenderingContext2D, strength: number, phase: number): void => {
    const shakes = night?.shake(beside, phase) ?? false;
    if (beside.canvas.hidden === shakes) beside.canvas.hidden = !shakes;
    door.clearRect(0, 0, DOOR.w, DOOR.h);
    clean = !night && !strength;
    if (clean) return;
    door.save();
    door.translate(-DOOR.x, -DOOR.y);
    if (strength) doorGives(door, image, strength, stove, !night);
    night?.push(door, time, time - wakes, -Math.round(strength * 5), -Math.round(strength * 3));
    if (night && stove === 'door') lidOnDoor(door, image, lidJumps(phase));
    door.restore();
  };
  const update = (dt: number): void => {
    const previous = time;
    time += dt;
    const phase = time < 0 ? KNOCK_EVERY : time % KNOCK_EVERY, before = previous < 0 ? KNOCK_EVERY : previous % KNOCK_EVERY;
    if (phase < before || (before < SECOND_KNOCK && phase >= SECOND_KNOCK)) audio.play('door', phase < SECOND_KNOCK ? .29 : .19);
    if (!ctx || !room || !image.naturalWidth) return;
    const strength = calmMotion() ? 0 : Math.round(knockAt(phase) * 12) / 12;
    night = calmMotion() ? undefined : night ?? nightOf(image, stove);
    if (night && Number.isNaN(wakes)) wakes = time;
    const every = phase < .8 || phase > KNOCK_EVERY - .3 ? STRIKING : WAITING;
    // A blow does not wait for its turn.
    if (strength === gave && (night ? time - drawnAt < every : clean)) return;
    gave = strength;
    drawnAt = time;
    paint(ctx, room, strength, phase);
  };
  return { get time() { return time; }, update };
}

/** The lid of the stove in front of the door jumps at each blow, over the dark of the slit it lies on. */
function lidOnDoor(ctx: CanvasRenderingContext2D, image: HTMLImageElement, jumps: number): void {
  if (!jumps) return;
  const outline = (): void => {
    ctx.beginPath();
    for (const [x, y] of CLOSED_LID) ctx.lineTo(x, y);
    ctx.closePath();
  };
  ctx.save();
  outline();
  ctx.fillStyle = '#170d09';
  ctx.fill();
  ctx.translate(0, -jumps);
  outline();
  ctx.clip();
  ctx.drawImage(image, DOOR.x, 240, DOOR.w, 40, DOOR.x, 240, DOOR.w, 40);
  ctx.restore();
}

/** The oak slab flexes at the latch; the jamb and the rug stay registered. `glazed`: with the painted pane in it, when nobody moves behind. */
function doorGives(ctx: CanvasRenderingContext2D, image: HTMLImageElement, strength: number, stove: StovePlace, glazed: boolean): void {
  const shift = Math.round(strength * 5), lift = Math.round(strength * 3);
  ctx.save();
  if (stove === 'door' || stove === 'bottled') {
    ctx.beginPath();
    if (stove === 'door') ctx.rect(DOOR.x, 0, DOOR.w, STOVE_TOP);
    else {
      ctx.rect(DOOR.x, 0, BOTTLE_LEFT - DOOR.x, STOVE_TOP);
      ctx.rect(BOTTLE_LEFT, 0, DOOR.x + DOOR.w - BOTTLE_LEFT, BOTTLE_TOP);
    }
    ctx.clip();
  }
  ctx.beginPath();
  ctx.moveTo(958, 2);
  ctx.lineTo(1159, 0);
  ctx.lineTo(1162, 447);
  ctx.lineTo(951, 434);
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(image, 945, 0, 224, 454, 945 - shift, -lift, 224, 454);
  ctx.fillStyle = `rgba(15, 13, 14, ${strength * .72})`;
  ctx.fillRect(1157 - shift, 1, 5 + shift, 449);
  if (strength >= .25 && stove !== 'bottled') {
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
  if (glazed) paneSurges(ctx, image, strength, shift);
  ctx.restore();
}

/** The figures surge against the frosted pane a fraction more than the wood gives. */
function paneSurges(ctx: CanvasRenderingContext2D, image: HTMLImageElement, strength: number, shift: number): void {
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
  let lastPhase = KNOCK_EVERY;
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
  const pressurePhase = () => (time + (inserted ? 0.64 : 0)) % KNOCK_EVERY;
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
