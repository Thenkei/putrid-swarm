import type { filmStrip } from './vhs-controls';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import { calmMotion } from '../render/lighting';
import { drawVhsRaster, drawVhsStreet, VHS_DURATION, VHS_STREET_SECONDS, vhsStreet } from '../render/vhs-street';

const W = 960, H = 412;
/** The morning recorder winds its tape back at this rate (scenes/cassette.ts): the whole film in two seconds. */
const REWIND_RATE = 14;
/** The gate shakes, lies down, and the snow settles. */
const FORWARD_SECONDS = 1;
/** The keys answer once the last burst of the film has had time to stop: nobody ejects by firing. */
const KEYS_AFTER = .9;
/** On Gérard's night, someone is already at a door of the house while the picture is frozen. */
const MUFFLED_KNOCK_AT = 1.5;

export interface GateHold {
  /** The film's last picture, frozen on the red gate. */
  readonly frame: HTMLCanvasElement;
  /** The film's score and the best one, kept in sight while the page holds. */
  readonly result: string;
  /** Whether a round was fired: the last burst rings on in the room. */
  readonly fired: boolean;
  readonly reel: ReturnType<typeof filmStrip>;
  readonly sleeve: boolean;
  readonly readLabel: () => void;
  /** Someone is at the door tonight: a first series of blows is heard under the frozen picture. */
  readonly knocking: boolean;
  /** The tape is rewound at the gate, as its label asks, or ejected there. `screen` is what the tube shows last. */
  readonly decide: (outcome: 'rewound' | 'jammed', screen: HTMLCanvasElement) => void;
}

/**
 * The end of the tape. The picture freezes on the red gate and the page holds, with no clock, on three keys of the
 * recorder. Rewinding is what the label has asked from the start. Winding on only looks clever: there is nothing
 * behind the gate on this copy, it costs nothing, and it is tried once. Ejecting is what the hand does by itself,
 * and it leaves the film stuck in the machine.
 */
export function holdVhsGate(field: HTMLElement, note: HTMLElement, actions: HTMLElement, { frame, result, fired, knocking, reel, sleeve, readLabel, decide }: GateHold) {
  // The arcade's own canvas goes with its page: keep its last picture.
  const last = el('canvas');
  last.width = W;
  last.height = H;
  last.getContext('2d')?.drawImage(frame, 0, 0, W, H);
  const screen = el('canvas', { class: 'vhs-track vhs-gate' });
  screen.width = W;
  screen.height = H;
  screen.tabIndex = 0;
  screen.style.objectFit = 'fill';
  screen.setAttribute('role', 'img');
  screen.setAttribute('aria-label', L('L’image figée sur un portail rouge.', 'The picture, frozen on a red gate.'));
  const ctx = screen.getContext('2d')!;
  field.replaceChildren(screen);

  const caption = el('span');
  caption.setAttribute('role', 'status');
  const heard = el('span');
  heard.setAttribute('role', 'status');
  note.replaceChildren(document.createTextNode(result + ' · '), caption, heard);
  caption.textContent = L('Le portail rouge se fige. L’image saute : la bande accroche.', 'The red gate freezes. The picture jumps: the tape snags.');

  let elapsed = 0, state: 'held' | 'forward' | 'snow' | 'rewinding' | 'done' = 'held';
  let since = 0, position = VHS_DURATION, armed = false, knocked = false, snowAt = -1;
  const key = (text: string, label: string, click: () => void) => {
    const button = el('button', { class: 'btn', text, onClick: click });
    button.setAttribute('aria-label', label);
    button.disabled = true;
    return button;
  };
  // A chance to check the original label at the precise moment it matters.
  // Keep the transport keys in place when the clue is read or the tape runs out.
  const text = el('span', { text: L('Lire l’étiquette', 'Read the label') });
  const label = el('button', { class: 'vhs-label' + (sleeve ? ' signed' : ''), disabled: true, onClick: () => {
    const open = label.getAttribute('aria-pressed') !== 'true';
    label.setAttribute('aria-pressed', String(open));
    if (open) readLabel();
    text.textContent = open
      ? L('« Rembobiner au portail rouge. »', '“Rewind at the red gate.”')
      : L('Lire l’étiquette', 'Read the label');
    audio.play('letter_fold', .22);
  } }, [el('i'), text]);
  label.setAttribute('aria-pressed', 'false');
  const eject = key(L('⏏ Éjecter', '⏏ Eject'), L('Éjecter', 'Eject'), () => {
    if (state === 'done' || state === 'rewinding') return;
    state = 'done';
    decide('jammed', screen);
  });
  const forward = key(L('▶▶ Avancer', '▶▶ Wind on'), L('Avancer', 'Wind on'), () => {
    if (state !== 'held') return;
    state = 'forward';
    since = 0;
    forward.replaceWith(el('span', { class: 'vhs-end', text: L('Fin de bande', 'End of tape') }));
    audio.play('signal_lost', .34);
    caption.textContent = L('Tu avances. Le portail tremble, se couche, puis de la neige. À force d’être rembobinée là, la bande n’a plus rien derrière. L’étiquette le disait à sa façon.',
      'You wind on. The gate shakes, lies down, then snow. Rewound at that spot so many times, the tape has nothing left behind it. The label said so, in its own way.');
    rewind.focus({ preventScroll: true });
  });
  const rewind = key(L('◀◀ Rembobiner', '◀◀ Rewind'), L('Rembobiner', 'Rewind'), () => {
    if (state === 'done' || state === 'rewinding') return;
    audio.play('vhs_play', .5, 1.6);
    caption.textContent = L('Le film repasse à l’envers : le garage, les rails, le cinéma, les halles.', 'The film runs backwards: the garage, the tracks, the cinema, the market hall.');
    heard.textContent = '';
    for (const held of [label, eject, forward, rewind]) held.disabled = true;
    if (calmMotion()) {
      position = 0;
      paintFilm(true);
      state = 'done';
      decide('rewound', screen);
      return;
    }
    state = 'rewinding';
  });
  const keys = el('div', { class: 'vhs-transport' }, [eject, forward, rewind]);
  actions.replaceChildren(reel.strip, label, keys);
  screen.focus({ preventScroll: true });

  function paintFilm(still: boolean) {
    const shot = vhsStreet(Math.max(0, Math.min(VHS_DURATION - .001, position)), 0, still);
    reel.show(shot.camera);
    drawVhsStreet(ctx, shot, position, still);
    drawVhsRaster(ctx, shot, still);
    if (still) return;
    // The head rides over the tape the wrong way: two bands tear across the picture.
    for (const offset of [0, .47]) {
      const y = Math.floor(H * ((position * 1.9 + offset) % 1));
      ctx.drawImage(screen, 0, y, W - 26, 9, 26, y, W - 26, 9);
      ctx.fillStyle = '#b6d2c770';
      ctx.fillRect(0, y + 8, W, 2);
    }
    ctx.font = 'bold 15px monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#16131dda';
    ctx.fillRect(13, 13, 62, 32);
    ctx.fillStyle = '#f7d990';
    ctx.fillText('◀◀', 25, 35);
  }

  function paintSnow(seed: number) {
    // Coarse grain, redrawn a few times a second: the tape has nothing there.
    const cell = 6;
    let n = (seed * 9301 + 49297) % 233280;
    for (let y = 0; y < H; y += cell) {
      for (let x = 0; x < W; x += cell) {
        n = (n * 9301 + 49297) % 233280;
        const v = 46 + Math.floor(n / 233280 * 150);
        ctx.fillStyle = `rgb(${v},${v + 6},${v + 2})`;
        ctx.fillRect(x, y, cell, cell);
      }
    }
    ctx.fillStyle = '#12131177';
    for (let y = 0; y < H; y += 3) ctx.fillRect(0, y, W, 1);
  }

  function draw() {
    const still = calmMotion();
    if (state === 'rewinding') { paintFilm(still); return; }
    if (state === 'snow' || (state === 'forward' && (still || since >= .62))) {
      const tick = still ? 0 : Math.floor(elapsed * 9);
      if (tick !== snowAt) paintSnow(tick + 1);
      snowAt = tick;
      return;
    }
    if (state === 'forward') {
      // The gate shakes, then lies down: the picture is pressed flat toward the bottom of the tube.
      const fall = Math.max(0, (since - .26) / .36);
      const shake = Math.round(Math.sin(since * 61) * 9 * (1 - fall));
      ctx.fillStyle = '#0d0e0c';
      ctx.fillRect(0, 0, W, H);
      const height = H * (1 - .93 * fall * fall);
      ctx.drawImage(last, 0, 0, W, H, shake, H - height, W, height);
      return;
    }
    ctx.drawImage(last, 0, 0);
    if (still) return;
    // It jumps where the head loses the tape: a band slips sideways, again and again at the same spot.
    const beat = elapsed % 1.3;
    if (beat < .5) {
      const row = Math.round(beat / .5 * (H - 20));
      const slip = Math.round(Math.sin(elapsed * 31) * 11);
      ctx.drawImage(last, 12, row, W - 24, 14, 12 + slip, row + 2, W - 24, 14);
      ctx.fillStyle = '#757d5f30';
      ctx.fillRect(0, row, W, 2);
    }
  }

  // The last burst rings on in the room for a moment, as it did when the tape stopped by itself.
  const echoes = fired ? [.06, .19, .51, .82, 1.13] : [];
  let echo = 0;
  draw();
  return (dt: number) => {
    if (state === 'done') return;
    elapsed += dt;
    since += dt;
    while (echo < echoes.length && elapsed >= echoes[echo]!) {
      audio.play('epic_tape', .63 - echo * .085, 1 - echo * .07);
      echo++;
    }
    if (!armed && elapsed >= KEYS_AFTER) {
      armed = true;
      for (const held of [label, eject, forward, rewind]) held.disabled = false;
    }
    if (knocking && !knocked && state !== 'rewinding' && elapsed >= MUFFLED_KNOCK_AT) {
      // Further off and lower than the blows that follow the ejection: a door of the house, not yet this one.
      knocked = true;
      audio.play('vhs_knock', .3, .8);
      heard.textContent = ' ' + L('Ça cogne encore, quelque part.', 'Something is still pounding, somewhere.');
    }
    if (state === 'forward' && since >= FORWARD_SECONDS) state = 'snow';
    if (state === 'rewinding') {
      const street = (at: number) => Math.min(VHS_DURATION / VHS_STREET_SECONDS - 1, Math.floor(at / VHS_STREET_SECONDS));
      const before = street(position);
      position = Math.max(0, position - dt * REWIND_RATE);
      // Each cut of the film goes by once more, the other way round.
      if (street(position) !== before) audio.play('camera', .22);
      draw();
      if (position <= 0) {
        state = 'done';
        decide('rewound', screen);
      }
      return;
    }
    draw();
  };
}
