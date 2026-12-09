import roomUrl from '../assets/epic-vhs-room.webp';
import handUrl from '../assets/epic-vhs-eject-hand.webp';
import cassetteUrl from '../assets/epic-vhs-cassette.webp';
import type { TapeOutcome } from '../core/tape';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import { say, type VoiceId } from '../engine/voice';
import { calmMotion } from '../render/lighting';

function image(url: string) {
  const art = new Image();
  art.src = url;
  return art;
}

let art: { room: HTMLImageElement; hand: HTMLImageElement; cassette: HTMLImageElement } | undefined;
export function warmVhsRoom() {
  return art ??= { room: image(roomUrl), hand: image(handUrl), cassette: image(cassetteUrl) };
}

function ease(t: number) {
  const p = Math.max(0, Math.min(1, t));
  return p * p * (3 - 2 * p);
}

const SCREEN = { x: 183, y: 48, w: 258, h: 189 };
/** How far the film comes out when its ribbon holds it back: half-way. */
const JAM_TRAVEL = .46;

/** The carriage lifts in the slot, then the tape slides against its stop. */
function drawCassette(ctx: CanvasRenderingContext2D, cassette: HTMLImageElement, travel: number) {
  const y = 312 + travel * 15;
  const height = 13 + travel * 27;
  ctx.save();
  // The slot lip hides the back of the tape until the carriage has pushed it forward.
  ctx.beginPath();
  ctx.rect(179, 316, 229, 64);
  ctx.clip();
  ctx.fillStyle = `rgba(27, 16, 11, ${.26 * travel})`;
  ctx.beginPath();
  ctx.ellipse(291, y + height - 2, 108, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.drawImage(cassette, 185 - 6 * travel, y, 212 + 12 * travel, height);
  ctx.restore();
}

/**
 * A loop of tape pulled out of the shell and back into the machine: seen nearly edge-on where it leaves the slot,
 * flat where it sags over the face of the cassette, with one line of light along it.
 */
function drawRibbon(ctx: CanvasRenderingContext2D, slack: number) {
  if (slack <= 0) return;
  const sag = 318 + 30 * slack;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(320.5, 317);
  ctx.bezierCurveTo(325, sag + 3, 364, sag + 9, 371.5, 317);
  ctx.lineTo(367.5, 317);
  ctx.bezierCurveTo(361, sag - 2, 329, sag - 7, 324.5, 317);
  ctx.closePath();
  ctx.fillStyle = '#2a170d';
  ctx.fill();
  ctx.strokeStyle = '#0d0705';
  ctx.lineWidth = .8;
  ctx.stroke();
  ctx.strokeStyle = '#efc993c4';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(322.5, 319);
  ctx.bezierCurveTo(327, sag, 362.5, sag + 5, 369.5, 319);
  ctx.stroke();
  ctx.restore();
}

/** The film stopped half-way out of the recorder, held by its ribbon. */
function drawJam(ctx: CanvasRenderingContext2D, cassette: HTMLImageElement) {
  drawCassette(ctx, cassette, JAM_TRAVEL);
  drawRibbon(ctx, 1);
}

function drawTube(ctx: CanvasRenderingContext2D, frame: HTMLCanvasElement, age: number, still: boolean) {
  const { x, y, w, h } = SCREEN;
  const decay = ease((age + .08) / .23);
  if (decay >= 1) return;
  const pictureHeight = still ? 112 : Math.max(2, 112 * (1 - decay));
  const centerY = y + h / 2;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.clip();
  // Light from the picture shrinks into the centre of the tube as the signal drops.
  ctx.globalAlpha = .85 * (1 - decay * .74);
  ctx.drawImage(frame, x - 1, centerY - pictureHeight / 2, w + 2, pictureHeight);
  if (!still && decay > 0) {
    ctx.fillStyle = `rgba(142, 189, 166, ${decay * .24})`;
    ctx.fillRect(x, centerY - pictureHeight / 2, w, pictureHeight);
  }
  ctx.fillStyle = '#253b3977';
  for (let row = centerY - pictureHeight / 2; row < centerY + pictureHeight / 2; row += 3) ctx.fillRect(x, row, w, .65);
  ctx.restore();
}

/**
 * The corner seen again in daylight, with no knock or score event: the film stuck in the recorder, the recorder
 * shut on the cameras' tape once the film came out whole, or, for a save from before the difference was kept,
 * the cassette out of the slot as that scene always left it.
 */
export function cassetteOnDesk(tape: 'jammed' | 'away' | 'out') {
  const canvas = el('canvas');
  canvas.width = 960;
  canvas.height = 412;
  const { room, cassette } = warmVhsRoom();
  void Promise.all([room.decode(), cassette.decode()]).then(() => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(room, 0, 0, canvas.width, canvas.height);
    if (tape === 'jammed') drawJam(ctx, cassette);
    else if (tape === 'out') drawCassette(ctx, cassette, 1);
  }).catch(() => {});
  return canvas;
}

/** The stuck film alone, to lay over the painting of the television corner by day: same size as the painting. */
export function jammedTape() {
  const canvas = el('canvas', { class: 'room-overlay' });
  canvas.width = 1440;
  canvas.height = 618;
  canvas.setAttribute('aria-hidden', 'true');
  const { cassette } = warmVhsRoom();
  void cassette.decode().then(() => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(canvas.width / 960, canvas.height / 412);
    drawJam(ctx, cassette);
  }).catch(() => {});
  return canvas;
}

/** One ejection of the film: what was on screen, how the tape leaves the recorder, and who is listening. */
export interface Ejection {
  /** The tape's last picture, null for a tape ejected unplayed. */
  readonly frame: HTMLCanvasElement | null;
  /** How the tape leaves the recorder (core/tape.ts): whole, or stopped half-way by its ribbon at the red gate. */
  readonly outcome: TapeOutcome;
  readonly rightHand: boolean;
  /** The film's score, null for a tape ejected unplayed. */
  readonly result: string | null;
  /** Called when someone is at the door; null leaves the scene on the cassette. */
  readonly hearKnock: (() => void) | null;
  /** What Hugo says once the tape has stopped. Whoever is at the door waits for the end of it. */
  readonly says?: VoiceId;
}

/** What the room says as the key goes down, and once the tape has stopped. */
function captions(outcome: TapeOutcome): readonly [string, string] {
  const backwards = L('Le film repasse à l’envers : le garage, les rails, le cinéma, les halles.', 'The film runs backwards: the garage, the tracks, the cinema, the market hall.');
  const stab = L('Tu écrases la touche.', 'You stab the key.');
  switch (outcome) {
    case 'rewound': return [backwards, backwards + L(' Clac. La cassette ressort, rembobinée. Sur la tranche, une étiquette : « RETOUR ». Tu remets Mamie.', ' Clack. The cassette slides out, rewound. On its spine, a label: “RETURN”. You put Gran back in.')];
    case 'jammed': return [stab, stab + L(' La cassette sort à moitié et s’arrête : un ruban brillant la retient au fond de l’appareil. Tu n’insistes pas. Mamie reste sur le bureau. Cette nuit, les caméras n’enregistrent rien.', ' The cassette comes half-way out and stops: a shiny ribbon holds it to the back of the machine. You do not force it. Gran stays on the desk. Tonight the cameras record nothing.')];
    default: return [L('Tu cherches le bouton d’éjection.', 'You reach for the eject button.'),
      L('Clac. La cassette ressort. Sur la tranche : « RETOUR ». Tu remets Mamie.', 'Clack. The cassette slides out. On its spine: “RETURN”. You put Gran back in.')];
  }
}

/**
 * All cues follow the desk clock. Leaving the insert discards the remaining beats.
 * What the tape does is written first and stays; what is heard at the door is written after it.
 */
export function ejectVhs(field: HTMLElement, note: HTMLElement, { frame, outcome, rightHand, result, hearKnock, says }: Ejection) {
  const { room, hand, cassette } = warmVhsRoom();
  const canvas = el('canvas');
  canvas.className = 'vhs-room';
  const w = canvas.width = 960, h = canvas.height = 412;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', L('Le magnétoscope du refuge, à côté de la porte verrouillée.', 'The VCR in the shelter, beside the bolted front door.'));
  field.replaceChildren(canvas);
  const ctx = canvas.getContext('2d')!;
  const caption = el('span');
  caption.setAttribute('role', 'status');
  const door = el('span');
  door.setAttribute('role', 'status');
  note.replaceChildren(...(result === null ? [] : [document.createTextNode(result + ' · ')]), caption, door);
  const [reaching, stopped] = captions(outcome);
  caption.textContent = reaching;
  const jam = outcome === 'jammed';

  const press = .85;
  // With nobody at the door the scene rests once the cassette has stopped and the hand is gone.
  let knock = Infinity, settleAt = press + .73;
  type Cue = { at: number; play: () => void };
  const cues: Cue[] = [{ at: press, play: () => {
    audio.play('vhs_eject', .83);
    caption.textContent = stopped;
  } }];
  /** Three blows, then three more. The recording has three impacts, at 0, 320 and 620 milliseconds. */
  const atDoor = (at: number, heard: () => void) => {
    knock = at;
    settleAt = at + 1.95;
    cues.push(
      { at, play: () => {
        heard();
        audio.play('vhs_knock', .76);
        // Nothing was playing when the cassette was ejected unread: the knocking is new, not still going.
        door.textContent = ' ' + (frame
          ? L('L’écran est noir. Ça cogne encore.', 'The screen is dark. The pounding carries on.')
          : L('L’écran est noir. On cogne à la porte.', 'The screen is dark. Someone is pounding on the door.'));
      } },
      { at: at + 1.05, play: () => {
        audio.play('vhs_knock', .65, .94);
        door.textContent = ' ' + L('Ça recommence. Trois coups du plat de la main, comme sur un établi.', 'There it is again. Three blows with the flat of the hand, as on a workbench.');
      } },
    );
  };
  if (says) {
    // He speaks once the tape has stopped; the door waits for him to finish.
    const at = press + .9;
    settleAt = at + 1;
    cues.push({ at, play: () => {
      const seconds = say(says, { interrupt: true });
      settleAt = at + seconds + .3;
      if (hearKnock) atDoor(at + seconds + .35, hearKnock);
    } });
  } else if (hearKnock) atDoor(press + .31, hearKnock);

  let elapsed = 0, cue = 0, settled = false;
  function draw() {
    const still = calmMotion();
    if (!room.complete || !room.naturalWidth) {
      // The tube stays on its last picture, or dark for an unplayed tape, until the room has loaded.
      if (frame) ctx.drawImage(frame, 0, 0, w, h);
      else {
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, w, h);
      }
      return;
    }
    ctx.drawImage(room, 0, 0, w, h);
    const ejected = elapsed - press;
    if (frame) drawTube(ctx, frame, ejected, still);
    if (ejected >= .10 && cassette.naturalWidth) {
      // Carriage, brief catch, break free. All three are timed from the eject clack.
      const release = ease((ejected - .25) / .30);
      if (jam) {
        // The ribbon pays out behind it, goes taut, and the cassette stops with a shudder.
        const out = still ? 1 : ease((ejected - .10) / .22);
        const shudder = still ? 0 : .05 * Math.sin((ejected - .32) * 38) * Math.exp(-Math.max(0, ejected - .32) * 9) * (ejected > .32 ? 1 : 0);
        drawCassette(ctx, cassette, JAM_TRAVEL * out + shudder);
        drawRibbon(ctx, still ? 1 : ease((ejected - .26) / .34));
      } else {
        const travel = still ? 1 : .22 * ease((ejected - .10) / .15) + .78 * release + .05 * Math.sin(Math.PI * release);
        drawCassette(ctx, cassette, travel);
      }
    }
    const reach = ease((elapsed - .10) / .66) * (1 - ease((ejected - .13) / .50));
    if (!still && reach > 0 && hand.naturalWidth) {
      const touch = Math.max(0, 1 - Math.abs(ejected - .035) * 17);
      ctx.save();
      ctx.translate(432 + (rightHand ? 1 : -1) * (1 - reach) * 63, 320 + (1 - reach) * 105 + touch * 2);
      if (rightHand) ctx.scale(-1, 1);
      ctx.rotate((1 - reach) * .17);
      ctx.drawImage(hand, -165, -3, 171, 85.5);
      ctx.restore();
    }
    const since = elapsed - knock;
    if (!still && since >= 0 && since < 1.94) {
      // Move the door leaf and its ironwork together against the fixed jamb.
      const beat = since < 1.05 ? since : (since - 1.05) * .94;
      const hit = beat >= .62 ? beat - .62 : beat >= .32 ? beat - .32 : beat;
      const shift = 2.6 * Math.sin(hit * 56) * Math.exp(-hit * 15);
      ctx.drawImage(room, room.naturalWidth * .749, 0, room.naturalWidth * .251, room.naturalHeight,
        719 + shift, 0, 243, h);
    }
  }
  draw();
  return (dt: number) => {
    if (settled) return;
    elapsed += dt;
    // A cue may add later ones (the door, once Hugo has spoken): keep them in order.
    for (;;) {
      cues.sort((a, b) => a.at - b.at);
      const next = cues[cue];
      if (!next || elapsed < next.at) break;
      cue++;
      next.play();
    }
    draw();
    if (elapsed < settleAt || !room.complete || !cassette.complete || !hand.complete) return;
    settled = true;
  };
}
