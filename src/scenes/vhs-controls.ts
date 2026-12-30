import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import { streetName, VHS_DURATION, VHS_STREET_SECONDS, vhsStreet } from '../render/vhs-street';

/** One still from the player's own run per street. Cut once on entry,
 * after tracking settles. The score starts where the previous shot ended. */
export function filmStrip() {
  const shots = Array.from({ length: VHS_DURATION / VHS_STREET_SECONDS }, (_, i) => {
    const name = streetName(vhsStreet(i * VHS_STREET_SECONDS, 0, true));
    const picture = el('canvas');
    picture.width = 224;
    picture.height = 96;
    const points = el('span', { text: '· · ·' });
    const still = el('figure', {}, [picture, el('figcaption', {}, [points])]);
    return { name, picture, points, still, captured: false };
  });
  const strip = el('div', { class: 'vhs-strip' }, shots.map(s => s.still));
  let previous = -1;
  let before = 0;
  let total = 0;
  function show(index: number) {
    if (previous === index) return;
    if (previous >= 0) shots[previous]!.still.classList.remove('current');
    shots[index]!.still.classList.add('current');
    previous = index;
  }
  function record(index: number, elapsed: number, source: HTMLCanvasElement, score: number) {
    if (index !== previous) {
      before = total;
      show(index);
    }
    const shot = shots[index]!;
    if (!shot.captured && elapsed - index * VHS_STREET_SECONDS >= .6) {
      shot.picture.getContext('2d')!.drawImage(source, 0, 0, shot.picture.width, shot.picture.height);
      shot.captured = true;
    }
    if (total === score && shot.still.hasAttribute('aria-label')) return;
    total = score;
    const delta = score - before;
    const text = (delta > 0 ? '+' : delta < 0 ? '−' : '') + Math.abs(delta) + ' pts';
    shot.points.textContent = text;
    shot.still.setAttribute('aria-label', shot.name + ' · ' + text);
    shot.still.title = shot.name;
    shot.still.classList.toggle('loss', delta < 0);
  }
  return { strip, record, show };
}

interface FilmStatus {
  lane: number;
  score: number;
  combo: number;
  misses: number;
  remaining: number;
  street: string;
  cart?: { lane: number; depth: number; speed: number };
  feedback: string;
}

/** After a lane swipe a touch browser can drop the next synthetic click.
 * Require both press and release on a switch, including for ejection. */
function transportButton(name: string, text: string, press: () => void) {
  const button = el('button', { class: 'btn ' + name, text });
  button.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
  });
  button.addEventListener('pointerup', event => {
    if (!event.isPrimary || event.button !== 0 || !button.hasPointerCapture(event.pointerId)) return;
    const r = button.getBoundingClientRect();
    if (event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom) press();
  });
  button.addEventListener('click', event => { if (!event.detail) press(); });
  return button;
}

/** The same counter and reel controls on both sides of a rotation. The
 * three keys line up with the road, leaving the picture clear under a thumb. */
export function vhsControls(note: HTMLElement, actions: HTMLElement, toggle: () => boolean,
  choose: (lane: number) => void, eject: () => void) {
  const lanes = [L('gauche', 'left'), L('milieu', 'centre'), L('droite', 'right')];
  const score = el('b');
  const streak = el('span');
  const place = el('span');
  const time = el('b');
  const hits = el('span');
  const street = el('span');
  const message = el('b');
  const keys = lanes.map((name, i) => {
    const key = el('button', { class: 'vhs-lane', data: { lane: String(i - 1) },
      onClick: event => { if (!event.detail) choose(i - 1); },
    }, [el('b', { text: name }), el('span')]);
    return key;
  });
  const pad = el('div', { class: 'vhs-lanes' }, keys);
  pad.setAttribute('role', 'group');
  pad.setAttribute('aria-label', L('Maintenir une voie pour tirer', 'Hold a lane to fire'));
  const fire = transportButton('vhs-auto', L('Tir automatique', 'Auto fire'), () =>
    fire.setAttribute('aria-pressed', String(toggle())));
  fire.setAttribute('aria-pressed', 'false');
  const out = transportButton('vhs-eject', L('Éjecter', 'Eject'), eject);
  const reel = filmStrip();
  const strip = el('div', { class: 'vhs-console' }, [
    el('div', { class: 'vhs-counter' }, [street, message]),
    reel.strip, pad, el('div', { class: 'vhs-switches' }, [fire, out]),
  ]);
  // Avoid a live announcement for every burst. The status remains readable
  // on demand and a new obstacle is announced once, without the countdown.
  const alert = el('span', { class: 'vhs-alert' });
  alert.setAttribute('role', 'status');
  strip.append(alert);
  actions.replaceChildren(strip);
  note.setAttribute('aria-live', 'off');
  note.replaceChildren(score, streak, place, time, hits);

  const write = (node: Element, value: string) => {
    if (node.textContent !== value) node.textContent = value;
  };
  const hold = L('Maintenez Espace pour tirer', 'Hold Space to fire');
  const auto = L('Tir automatique actif', 'Auto fire on');
  const warning = L('Obstacle', 'Obstacle');
  const decimal = L(',', '.');
  const steer = L('Évitez l’obstacle', 'Dodge the obstacle');
  const run = L('Série ', 'Streak ');
  const bumps = L('Chocs ', 'Hits ');

  function update(s: FilmStatus) {
    const cart = s.cart;
    const active = s.lane === cart?.lane;
    write(score, s.score + ' pts');
    write(streak, ' · ' + run + s.combo);
    write(place, ' · ' + lanes[s.lane + 1]);
    write(time, ' · ' + Math.ceil(s.remaining) + ' s');
    write(hits, ' · ' + bumps + s.misses);
    write(street, s.street);
    write(message, active ? steer : s.feedback || (fire.getAttribute('aria-pressed') === 'true' ? auto : hold));
    message.classList.toggle('danger', active);
    write(alert, cart ? warning + ' · ' + lanes[cart.lane + 1] : '');
    keys.forEach((key, index) => {
      const lane = index - 1;
      const pressed = String(lane === s.lane);
      if (key.getAttribute('aria-pressed') !== pressed) key.setAttribute('aria-pressed', pressed);
      const blocked = cart?.lane === lane;
      key.classList.toggle('blocked', blocked);
      if (blocked) {
        const tenths = Math.ceil(10 * (1 - cart.depth) / cart.speed);
        write(key.lastElementChild!, warning + ' ' + (tenths / 10).toFixed(1).replace('.', decimal) + ' s');
      } else {
        write(key.lastElementChild!, lane === s.lane ? '▲' : '―');
      }
    });
  }
  return { pad, update, reel };
}
