import morningPlate from '../assets/epic-stove-morning.webp';
import { smoothstep } from '../core/math';
import { keyFumble, keySway, keyTolerance } from '../core/stove';
import { sprite } from '../engine/assets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line } from '../engine/i18n';
import { calmMotion } from '../render/lighting';
import { hash2, valueNoise } from '../render/noise';
import { houseRoomMark } from './house-room';
import { livedScene } from './lived-scene';
import { paintedRoom } from './painted-room';
import './stove-return.css';

/** Broken bands of soot from the same fingertips, on both sides of dawn. */
function sootPrint(): HTMLCanvasElement {
  const canvas = el('canvas', { class: 'stove-soot-print' });
  canvas.width = 120;
  canvas.height = 112;
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  for (const [x, y, r, angle] of [[27, 40, 10, -.43], [50, 22, 11, -.17], [72, 25, 10, .02], [91, 37, 8, .27], [39, 77, 16, -.75]] as const) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(1, 1.44);
    const stain = ctx.createRadialGradient(0, 0, 1, 1, 2, r + 2);
    stain.addColorStop(0, '#211b16ac');
    stain.addColorStop(1, '#302a2000');
    ctx.fillStyle = stain;
    ctx.fillRect(-r - 4, -r - 4, r * 2 + 8, r * 2 + 8);
    ctx.strokeStyle = '#1c1915ae';
    for (let ridge = 2; ridge < r; ridge += 2) {
      ctx.beginPath();
      ctx.arc(0, 1, ridge, .8 + ridge * .036, 5.4 + Math.cos(ridge));
      ctx.stroke();
    }
    ctx.restore();
  }
  return canvas;
}

/** What the kitchen shows on a morning after: what the yard says under its name, its painting, and what Hugo finds there. */
export interface KitchenMorning {
  hint: string;
  art: string;
  ratio: number;
  alt: string;
  told: string;
  /** His fingers left their print on the front-door lock: it is in the picture. */
  soot?: boolean;
}

/**
 * The kitchen on the morning after the stove left it, entered like any room of the house, by pressing the house: the
 * painting is the screen and what Hugo finds is told under it (scenes/lived-scene.ts). There is nothing left to do
 * in there. `seen` runs each time he steps in: what the notebook keeps of it is written then.
 */
export function kitchenMorning(look: KitchenMorning, seen?: () => void): HTMLButtonElement {
  const title = line('Cuisine', 'Kitchen');
  const plaque: HTMLButtonElement = houseRoomMark('kitchen-morning', 'kitchen', [el('strong', { text: title }), el('small', { text: look.hint })], () => {
    seen?.();
    const scene = livedScene({ name: 'kitchen-morning', title, leave: line('Revenir à la cour', 'Back to the yard') });
    const room = paintedRoom(look.art, look.ratio, look.alt, [], () => {});
    if (look.soot) room.layer.append(sootPrint());
    scene.frame.style.setProperty('--room-ratio', String(room.ratio));
    scene.frame.replaceChildren(room.host);
    scene.dialog.addEventListener('close', () => plaque.focus({ preventScroll: true }), { once: true });
    scene.narrate(look.told);
    scene.open(plaque.closest<HTMLElement>('#ui') ?? document.body);
    scene.leave.focus({ preventScroll: true });
  });
  plaque.setAttribute('aria-label', line('Entrer dans la cuisine', 'Step into the kitchen') + ' · ' + look.hint);
  plaque.setAttribute('aria-haspopup', 'dialog');
  return plaque;
}

/** Day 3, the stove fired on the porch: a clean patch of lino where it stood, and what was eaten cold. */
export function stoveMorning(soot: boolean, seen?: () => void): HTMLButtonElement {
  return kitchenMorning({
    hint: line('Rectangle de lino propre', 'Clean patch of lino'),
    art: morningPlate, ratio: 860 / 573,
    alt: line('La boîte de raviolis ouverte, une fourchette dedans, à la place de la gazinière.', 'An open tin of ravioli with a fork where the stove used to stand.'),
    told: line('La gazinière est restée sur le perron, le four en morceaux. À sa place, un rectangle de lino propre. Deux raviolis. Froids.', 'The stove stayed out on the porch, its oven in pieces. Where it stood, a clean rectangle of lino. Two ravioli. Cold.') +
      (soot ? line(' Tes doigts ont laissé du noir autour de la serrure.', ' Your fingertips left soot around the lock.') : ''),
    soot,
  }, seen);
}

/** Darkens finger pads given as ellipses (fractions of the picture), stippled into its painted shadows. */
function soot(ctx: CanvasRenderingContext2D, w: number, h: number, deposits: ReadonlyArray<readonly [number, number, number, number]>, depth: number) {
  const skin = ctx.getImageData(0, 0, w, Math.ceil(h * depth));
  for (let y = 0; y < skin.height; y++) for (let x = 0; x < skin.width; x++) {
    const i = 4 * (y * w + x);
    if (!skin.data[i + 3]) continue;
    let coverage = 0;
    for (const [cx, cy, rx, ry] of deposits) {
      const dx = (x / w - cx) / rx, dy = (y / h - cy) / ry;
      coverage = Math.max(coverage, 1 - dx * dx - dy * dy);
    }
    if (coverage === 0) continue;
    const grit = valueNoise(x * .13, y * .065, 63) * .56 + hash2(x, y, 91) * .44;
    const density = Math.min(.93, coverage * (.5 + grit * .77));
    for (let c = 0; c < 3; c++) {
      const value = skin.data[i + c]!;
      skin.data[i + c] = value + (value * .09 + 14 - value) * density;
    }
  }
  ctx.putImageData(skin, 0, 0);
}

/** His hand closed on the key, sooted at the finger pads once the lance has been fired. */
function handSprite(blackened: boolean) {
  const hand = el('canvas', { class: 'stove-hand' });
  const art = sprite('shed_hands_key');
  if (!art) return hand;
  hand.width = art.w;
  hand.height = art.h;
  const ctx = hand.getContext('2d');
  if (!ctx) return hand;
  ctx.drawImage(art.img, 0, 0, art.w, art.h);
  // Stippled into the painted shadows of the fingers and of the knuckles.
  if (blackened) soot(ctx, art.w, art.h, [[.22,.164,.17,.047], [.46,.151,.20,.045], [.65,.203,.17,.052], [.59,.277,.095,.054]], .37);
  return hand;
}

/** The key's turn in the lock as it goes in, in degrees: the guide's. */
const GRIP_ANGLE = -26;
/** Where the keyhole is on the door's painting, and where the key waits just under it (percent of the door). */
const LOCK = { x: 50, y: 51 } as const;
const HOVER_Y = 57;
/** How far the hand strays to either side of the lock, in percent of the door's width. */
const SWAY = 10;

export function stoveReturn(field: HTMLElement, note: HTMLElement, tap: HTMLButtonElement,
  windowExit: HTMLButtonElement, blackened: boolean, onMiss: () => void, rememberPrint: () => void, finish: () => void,
  cornered: () => boolean = () => false) {
  const reduced = calmMotion();
  const tolerance = keyTolerance(reduced);
  const plate = el('div', { class: 'stove-door-plate' });
  // What tells him the key is in front of the hole: the brass around it catches the light.
  const glint = el('i', { class: 'stove-keyhole' });
  const grip = handSprite(blackened);
  const door = el('div', { class: 'epic-key-door stove-return', data: { beat: 'fumble' } }, [plate, glint, grip]);
  door.setAttribute('aria-hidden', 'true');
  field.append(door);
  const fumble = keyFumble(reduced);
  const insertTime = .12, unlockTime = .26, withdrawTime = .4, finishTime = .58;
  let t = 0, missedAt = -2, caughtAt = -1, takenAt = -1, catchSway = 0;
  let previouslyAligned = false;
  let finished = false;
  const swayAt = () => keySway(Math.max(0, t - fumble), reduced);
  const aligned = () => Math.abs(swayAt()) < tolerance;
  const keyX = (sway: number) => LOCK.x + SWAY * sway;
  function pose(x: number, y: number, angle: number) {
    grip.style.left = x + '%';
    grip.style.top = y + '%';
    grip.style.setProperty('--hand-angle', angle + 'deg');
  }
  note.setAttribute('aria-live', 'polite');
  tap.classList.add('stove-catch');
  tap.setAttribute('aria-disabled', 'true');
  tap.addEventListener('click', () => {
    if (t < fumble || caughtAt >= 0) return;
    if (aligned()) {
      caughtAt = t;
      catchSway = swayAt();
      door.dataset.beat = 'caught';
      glint.hidden = true;
      tap.setAttribute('aria-disabled', 'true');
      windowExit.disabled = true;
      audio.play('shop_keys', .38);
      note.textContent = line('Elle est dedans.', 'It is in.');
    } else {
      missedAt = t;
      onMiss();
      audio.play('tin', .25, .8);
      // With one of them on the porch there is no window left to climb through.
      note.textContent = cornered()
        ? line('Raté. La clé ripe sur la plaque, la porte encaisse.', 'Missed. The key skids on the plate and the door takes it.')
        : line('Raté. La clé ripe sur la plaque, la porte encaisse. Respire, ou passe par la fenêtre.', 'Missed. The key skids on the plate and the door takes it. Breathe, or use the window.');
    }
  });
  function draw(dt: number) {
    if (finished) return;
    t += dt;
    if (takenAt >= 0) {
      // Pulled back from his own door: the key goes with the hand that held it.
      const drop = reduced ? 0 : smoothstep(.12, .7, t - takenAt);
      pose(keyX(catchSway) + 7 * drop, HOVER_Y - 1.6 * catchSway * catchSway + 62 * drop, GRIP_ANGLE + 9 + 6 * catchSway - 26 * drop);
      return;
    }
    if (caughtAt >= 0) {
      const age = t - caughtAt;
      plate.style.removeProperty('transform');
      const insert = reduced ? 1 : smoothstep(0, insertTime, age);
      const turn = smoothstep(insertTime, unlockTime + .04, age);
      const withdraw = smoothstep(withdrawTime, finishTime, age);
      const x = keyX(catchSway);
      pose(x + (LOCK.x - x) * insert + 1.8 * withdraw, HOVER_Y + (LOCK.y - HOVER_Y) * insert + 7 * withdraw,
        GRIP_ANGLE + 9 + 25 * turn - 8 * withdraw);
      if (age >= unlockTime && door.dataset.beat !== 'unlock') {
        door.dataset.beat = 'unlock';
        audio.play('door', .7);
        if (blackened) {
          door.insertBefore(sootPrint(), grip);
          rememberPrint();
        }
      }
      if (age >= finishTime) {
        finished = true;
        finish();
      }
      return;
    }
    const intro = Math.min(1, t / fumble);
    const sway = swayAt();
    const ready = intro === 1 && aligned();
    if (ready && !previouslyAligned) audio.play('tin', .25, 1.35);
    previouslyAligned = ready;
    glint.dataset.aligned = String(ready);
    if (intro < 1) {
      // The key comes up out of his pocket, already shaking.
      const rise = smoothstep(0, 1, intro);
      pose(keyX(sway) + 9 * (1 - rise), HOVER_Y + 46 * (1 - rise), GRIP_ANGLE + 9 - 12 * (1 - rise));
      return;
    }
    if (tap.hasAttribute('aria-disabled')) tap.removeAttribute('aria-disabled');
    const age = t - missedAt;
    const missed = age < .36;
    door.dataset.beat = missed ? 'missed' : 'wait';
    // A miss: the key stabs at the plate beside the hole, skids, and the hand comes back down.
    const stab = missed && !reduced ? Math.sin(Math.min(1, age / .3) * Math.PI) : 0;
    // The shake of the fingers themselves, on top of the sway: worse once one of them is on the porch.
    const shiver = reduced ? 0 : (cornered() ? .7 : .35) * Math.sin(t * 31);
    pose(keyX(sway) + .25 * shiver, HOVER_Y - 1.6 * sway * sway + .5 * shiver - 5.2 * stab, GRIP_ANGLE + 9 + 6 * sway + 1.4 * shiver - 5 * stab);
    if (missed && !reduced) {
      const rattle = Math.cos(age * 56) * (1 - smoothstep(0, .27, age)) * .55;
      plate.style.transform = `translateX(${rattle}%) scale(${1 + Math.abs(rattle) * .027})`;
    } else if (plate.style.transform) plate.style.removeProperty('transform');
  }
  draw(0);
  /** One of them has him: he will not get the key in. */
  const taken = () => {
    if (caughtAt >= 0 || takenAt >= 0) return;
    takenAt = t;
    catchSway = swayAt();
    glint.hidden = true;
    door.dataset.beat = 'taken';
    plate.style.removeProperty('transform');
  };
  /** The frame to draw, whether the key is in the lock (nothing can take him after that), and what takes him before it is. */
  return Object.assign(draw, { caught: () => caughtAt >= 0, taken });
}
