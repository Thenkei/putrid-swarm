import { MIGRATION_NIGHT } from '../core/data/waves';
import { checkMix, hallAction, hallOpen, HALL_HOURS, MIX, remember, remembers, type HallAction, type Levels } from '../core/band';
import { BOSS_NIGHT, LOCATIONS } from '../core/data/locations';
import { danceStage, readDance, takeDance } from '../core/last-dance';
import { clockLabel, returnMargin, searchStop } from '../core/game';
import { FAILED_ATTEMPT_NOISE } from '../core/street-noise';
import type { App } from '../engine/app';
import { hush } from '../engine/voice';
import { audio } from '../engine/audio';
import { el, keepTab, putAway } from '../engine/dom';
import { durationLabel, fmt, line as L, S } from '../engine/i18n';
import { calmMotion } from '../engine/motion';
import { onPointed, pointedAt, reached } from '../engine/pointing';
import { svg } from '../engine/svg';
import { speakIn } from './band-memories';
import { danceTicket } from './dance-ticket';
import { DESK_SIZE, mixingDesk } from './hall-desk';
import { leaveScene, livedScene } from './lived-scene';
import { paintedRoom, type Detail, type Outline, type PaintedRoom } from './painted-room';
import type { PlaceThings } from './place-things';
import hall from '../assets/band-hall.webp';
import cleared from '../assets/hall-cleared.webp';
import complaintSheet from '../assets/hall-complaint.webp';
import corner from '../assets/hall-corner.webp';
import crayon from '../assets/hall-crayon.webp';
import desk from '../assets/hall-desk.webp';
import foldedSheet from '../assets/hall-folded.webp';
import blueLight from '../assets/hall-lamp-blue.webp';
import greenLight from '../assets/hall-lamp-green.webp';
import redLight from '../assets/hall-lamp-red.webp';
import yellowLight from '../assets/hall-lamp-yellow.webp';
import stand from '../assets/hall-lamps.webp';
import posterSheet from '../assets/hall-poster.webp';
import posterBack from '../assets/hall-poster-back.webp';
import printed from '../assets/hall-print.webp';
import stub from '../assets/hall-stub.webp';
import ticketSheet from '../assets/hall-ticket.webp';
import wall from '../assets/hall-wall.webp';
import drums from '../assets/band-kit.mp3';
import bass from '../assets/band-bass.mp3';
import guitar from '../assets/band-guitar.mp3';

import './dance-hall.css';
import './dance-ticket.css';

type RepairWarning = (remaining: number) => string;
type Section = 'overview' | 'mix' | 'take' | 'feedback' | 'rack' | 'packed' | 'poster' | 'dance';

/** A part of the hall, in pixels of its painting: left, top, width, height. All have the shape of the screen's picture. */
type Crop = readonly [number, number, number, number];
const PAINTING = { width: 1536, height: 1024 };
/** The hall as one stands in its door, and what the eye is held on: the desk, the lamp stand, the wall with the poster (tools/dance-hall.py). */
const WHOLE: Crop = [0, 125, 1536, 653], DESK: Crop = [0, 575, 840, 357], STAND: Crop = [801, 462, 729, 310], WALL: Crop = [836, 125, 700, 298];

/** What can be gone to: the point it is seen from and its outline as far as it is in sight, traced in pixels of the painting. */
const traced = (x: number, y: number, outline: Outline) => ({
  x: x / PAINTING.width * 100, y: y / PAINTING.height * 100, shape: outline.map(([a, b]) => [a / PAINTING.width * 100, b / PAINTING.height * 100] as const),
});
const CONSOLE = traced(250, 690, [[0, 578], [60, 563], [394, 556], [412, 590], [428, 641], [600, 770], [619, 786], [0, 786]]);
const POSTER = traced(1405, 240, [[1353, 167], [1457, 142], [1458, 328], [1355, 336]]);
const RACK = traced(1165, 625, [[1087, 485], [1096, 479], [1289, 487], [1299, 497], [1299, 515], [1291, 522], [1292, 556], [1312, 588], [1319, 650], [1312, 740], [1302, 786],
  [1062, 786], [1077, 640]]);

/** The lamp stand from near, and its lamps in the order of their names: the middle and the reach of each lens, the light it adds to the picture. */
const STAND_SIZE = { width: 1458, height: 620 };
const LAMPS = [
  { at: [656, 182], reach: [50, 62], light: redLight, tint: '#d8402c' },
  { at: [832, 200], reach: [54, 66], light: greenLight, tint: '#3f9c50' },
  { at: [632, 436], reach: [50, 64], light: yellowLight, tint: '#e9b11d' },
  { at: [810, 468], reach: [54, 68], light: blueLight, tint: '#3a78c4' },
] as const;

/** What the hall is seen with from its door, and what comes at a press: asked for one step ahead, they are there when they are shown. */
const AT_DOOR = [hall, printed, wall, corner];
const AT_PRESS = [desk, stand, ...LAMPS.map(({ light }) => light), posterSheet, posterBack, crayon, foldedSheet, stub, complaintSheet, ticketSheet];
const fetchAhead = (urls: readonly string[]): void => { for (const url of urls) new Image().src = url; };

/** A piece of picture laid on the painting: over all of it, or over a part of the hall. */
function lay(url: string, part: Crop | null, name = 'hall-laid') {
  const image = el('img', { class: name });
  image.src = url;
  image.alt = '';
  if (part) Object.assign(image.style, {
    left: part[0] / PAINTING.width * 100 + '%', top: part[1] / PAINTING.height * 100 + '%',
    width: part[2] / PAINTING.width * 100 + '%', height: part[3] / PAINTING.height * 100 + '%',
  });
  return image;
}

export function hallDoor(app: App, things: PlaceThings, refresh: () => void, repairWarning: RepairWarning) {
  const state = app.state!;
  const title = L('Salle des fêtes', 'Village hall');
  const label = hallOpen(state) ? L('Pousser la porte', 'Open the door') : state.encounter
    ? L('La dispute bloque le passage.', 'The argument blocks the doorway.')
    : searchStop(state, LOCATIONS.townhall) ? S().streetNoise.tooLoud
    : L('Larsen · Salle fermée pour la journée', 'Feedback · Hall closed for the day');
  const door = el('button', { class: 'spot', data: { hall:'door' }, disabled: !hallOpen(state),
    onClick: () => openHall(app, title, refresh, repairWarning) }, [
    el('span', { class:'tag' }, [title, el('small', { text:label })]),
    el('b', { class:'band-sign', text:L('BAL', 'DANCE') }),
  ]);
  door.setAttribute('aria-label', title + ' · ' + label);
  things.dress(door, 'dance', false, [[384,82],[505,45],[505,280],[384,310]]);
  if (hallOpen(state)) fetchAhead(AT_DOOR);
  return door;
}

function openHall(app: App, title: string, refresh: () => void, repairWarning: RepairWarning) {
  if (!hallOpen(app.state!)) return;
  let stop = () => {};
  const clock = el('strong', { class: 'hall-clock' });
  const warning = el('small', { class: 'hall-warning' });
  const budget = el('div', { class: 'hall-budget' }, [clock, warning]);
  budget.setAttribute('role', 'status');
  let section: Section = 'overview';
  const returnToRoom = () => {
    if (section === 'overview' || section === 'feedback') leaveScene(dialog);
    else overview();
  };
  const scene = livedScene({ name: 'hall-room', title, leave: L('Mairie', 'Town hall'), heading: [budget],
    onEscape: () => { returnToRoom(); return true; }, onLeave: returnToRoom });
  const { dialog, frame, choices, note, said } = scene;
  const heading = dialog.querySelector('h2')!;
  heading.tabIndex = -1;
  // Around what is told: the day or the place before it, what follows it, and the thing under the pointer or the focus.
  const lead = el('p', { class: 'hall-lead' });
  const more = el('p', { class: 'lived-note hall-more' });
  const over = el('p', { class: 'hall-over' });
  over.setAttribute('aria-hidden', 'true');
  note.before(lead);
  note.after(more);
  scene.story.append(over);
  // Escape held down steps back once: it does not go on to leave the hall.
  dialog.addEventListener('keydown', event => {
    keepTab(dialog, event);
    if (event.key !== 'Escape' || !event.repeat) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  dialog.addEventListener('close', () => {
    hush();
    stop();
    refresh();
    const door = app.ui.querySelector<HTMLButtonElement>('[data-hall]');
    const row = door && app.ui.querySelector<HTMLButtonElement>('.place-list-item[data-line="' + door.dataset.line + '"]');
    const target = row?.offsetWidth ? row : door;
    (target?.disabled ? app.ui.querySelector<HTMLButtonElement>('.loc-leave button') : target)?.focus({ preventScroll: true });
  }, { once: true });
  const lights = L('Les projecteurs', 'Stage lights');
  const board = L('La table de mixage', 'Mixing desk');
  const flyer = L('Lire l’affiche', 'Read the poster');
  const complaint = L('La dernière danse', 'The last dance');
  const color = [L('Rouge', 'Red'), L('Vert', 'Green'), L('Jaune', 'Yellow'), L('Bleu', 'Blue')] as const;
  const order = [2, 0, 3, 1] as const;
  const levels: Levels = remembers(app.state!, 'mix') ? [...MIX] : [0, 0, 0];
  let count = 0;

  // --- The picture -----------------------------------------------------------------------------------------------------
  let room: PaintedRoom | null = null, seen = WHOLE;
  /** The eye goes to another part of the hall: the picture it leaves and the one that comes move as one. */
  function look(next: PaintedRoom, at: Crop) {
    const left = room, from = seen;
    room = next;
    seen = at;
    dialog.classList.remove('hall-holding');
    frame.style.setProperty('--room-ratio', String(next.ratio));
    for (const paper of frame.querySelectorAll<HTMLElement>(':scope > .hall-held')) putAway(paper);
    // One that is still giving way is done with.
    for (const gone of frame.querySelectorAll(':scope > .hall-gone')) gone.remove();
    frame.prepend(next.host);
    // On a phone held upright the picture is wider than its frame, and slides in it.
    if (!left || calmMotion() || window.matchMedia('(orientation:portrait)').matches) { left?.host.remove(); return; }
    left.host.classList.add('hall-gone');
    left.host.inert = true;
    /** How the picture of one part of the hall lies when it is another part that is looked at, on a board of another size. */
    const lies = (part: Crop, own: HTMLElement, looked: Crop, board: HTMLElement) => {
      const unit = board.offsetWidth / looked[2];
      return `translate(${board.offsetLeft - own.offsetLeft + (part[0] - looked[0]) * unit}px, ${board.offsetTop - own.offsetTop + (part[1] - looked[1]) * unit}px)`
        + ` scale(${part[2] * unit / own.offsetWidth})`;
    };
    const timing = { duration: 420, easing: 'cubic-bezier(.4, 0, .2, 1)' }, transformOrigin = ['0 0', '0 0'];
    next.host.classList.add('hall-comes');
    const comes = next.board.animate({ transformOrigin, transform: [lies(at, next.board, from, left.board), 'none'] }, timing);
    comes.onfinish = comes.oncancel = () => next.host.classList.remove('hall-comes');
    left.board.animate({ transformOrigin, transform: ['none', lies(from, left.board, at, next.board)] }, { ...timing, fill: 'forwards' });
    // Beside a picture narrower than the screen, the one that comes is seen at once.
    next.host.animate({ opacity: [0, 1] }, 200);
    // It gives way once the one that comes fills the screen, or nearly: before, there would be nothing under its sides.
    const goes = left.host.animate({ opacity: [1, 1, 0] }, { duration: 420, easing: 'ease-in-out', fill: 'forwards' });
    goes.onfinish = goes.oncancel = () => left.host.remove();
  }
  /** Hold the picture of the whole hall on a part of it. */
  function near(painted: PaintedRoom, part: Crop) {
    const small = part[2] / WHOLE[2], from = (i: 0 | 1) => (part[i] - WHOLE[i] * small) / (1 - small);
    painted.layer.style.transformOrigin = `${from(0) / PAINTING.width * 100}% ${from(1) / PAINTING.height * 100}%`;
    painted.layer.style.transform = `scale(${1 / small})`;
    painted.layer.classList.add('is-close');
  }
  /** The hall itself as it now stands, with what can be gone to in it. */
  function wide(points: Detail[] = [], go: (index: number) => void = () => {}) {
    const painted = paintedRoom(hall, PAINTING.width / PAINTING.height,
      L('Sous les lampions, trois aiguilles tremblent encore sur la console.', 'Under the lanterns three needles still flicker at the desk.'),
      points, index => { if (index !== null) go(index); },
      [WHOLE[0] / PAINTING.width, WHOLE[1] / PAINTING.height, WHOLE[2] / PAINTING.width, WHOLE[3] / PAINTING.height]);
    const stage = danceStage(app.state!), loaded = remembers(app.state!, 'lights');
    const bal = svg('text', { x: 0, y: 0, textLength: 70, lengthAdjust: 'spacingAndGlyphs', transform: 'matrix(.97 -.232 0 1 1371 206)' });
    bal.textContent = L('BAL', 'DANCE');
    const laid = [
      loaded ? lay(cleared, [1040, 470, 300, 312]) : null,
      ...(loaded ? [] : order.slice(0, count).map(i => lay(LAMPS[i]!.light, STAND, 'hall-light'))),
      // Pinned behind the poster, it shows as long as it hangs there.
      stage === 'hidden' || stage === 'read' ? lay(corner, [1376, 332, 36, 22]) : null,
      lay(printed, [1350, 196, 112, 84], 'hall-laid hall-ink'),
      svg('svg', { class: 'hall-bal', viewBox: `0 0 ${PAINTING.width} ${PAINTING.height}`, 'aria-hidden': 'true' }, [bal]),
      // In the hand, the poster is no longer on its nails.
      lay(wall, [1340, 128, 132, 224], 'hall-laid hall-bare'),
    ];
    painted.image.after(...laid.filter(node => node !== null));
    return painted;
  }

  // --- The story -------------------------------------------------------------------------------------------------------
  // Project the same debit as the actual action, including the reserved drive.
  // A missed personal target is a warning, not a reason to block the player.
  function forecast(action?: HallAction) {
    const state = app.state!;
    const after = action ? hallAction(state, action) : state;
    const blocked = !!action && after === state;
    const trip = LOCATIONS.townhall.travelHours;
    const arrival = (hours: number) => clockLabel(Math.max(0, hours - trip));
    const margin = returnMargin(state, after.hoursLeft);
    clock.textContent = L('Retour ', 'Home ') + arrival(state.hoursLeft)
      + (after !== state ? ' → ' + arrival(after.hoursLeft) : '');
    const late = margin !== null && margin < 0 ? L('Retard ', 'Late by ') + durationLabel(-margin / 60) : '';
    warning.textContent = blocked && action
      ? L('Il manque ', 'Short by ') + durationLabel(Math.max(1 / 60, trip + HALL_HOURS[action] - state.hoursLeft))
      : [late, repairWarning(after.hoursLeft)].filter(Boolean).join(' · ');
    return !blocked;
  }
  function commit(action: HallAction) {
    const next = hallAction(app.state!, action);
    if (next === app.state) return false;
    app.state = next;
    app.save();
    scene.pass(fmt(L('{duration} plus tard', '{duration} later'), { duration: durationLabel(HALL_HOURS[action]) }));
    return true;
  }
  const gesture = (text: string, onClick: () => void, keys?: string) =>
    el('button', { class: 'btn btn-primary', text, onClick, ...(keys && { data: { keys } }) });
  /** Another moment of the hall. The three stems stop with it, unless they are `playing` on under the next one. */
  function page(id: Section, label: string, tells: string, next = '', playing = false) {
    hush();
    if (!playing) {
      stop();
      stop = () => {};
    }
    section = id;
    dialog.dataset.section = id;
    scene.leave.textContent = id === 'overview' || id === 'feedback' ? L('Mairie', 'Town hall') : L('Salle', 'Hall');
    heading.textContent = label;
    lead.textContent = over.textContent = said.textContent = '';
    said.hidden = true;
    note.classList.remove('hot');
    more.textContent = next;
    choices.replaceChildren();
    scene.release();
    scene.narrate(tells);
    forecast();
    heading.focus({ preventScroll: true });
  }
  const inHand = () => frame.querySelector<HTMLElement>(':scope > .hall-held:not(.put-away)');
  /** What can be done here: `x` and `y` are where, in percent of the picture, or of the screen a paper is held to. */
  function offer(x: number, y: number, ...what: (HTMLElement | null)[]) {
    choices.replaceChildren(...what.filter(node => node !== null));
    scene.hold(inHand() ?? room!.board, { x, y });
  }
  /**
   * A paper held over the picture, which falls back behind it, out of reach. A press beside it puts it back, but not the
   * second one of a double click, which was meant for the thing on the wall.
   */
  function hold(paper: HTMLElement, back: () => void) {
    const last = inHand();
    if (last) putAway(last);
    room!.host.inert = true;
    dialog.classList.add('hall-holding');
    const held = el('div', { class: 'hall-held', onClick: event => { if (event.target === held && event.detail < 2) back(); } }, [paper]);
    frame.append(held);
  }

  // --- The hall --------------------------------------------------------------------------------------------------------
  function overview() {
    const last = section;
    const packed = remembers(app.state!, 'lights');
    const today = app.state!.day === 7;
    const stations = [
      { key: 'mix', name: board, price: remembers(app.state!, 'mix') ? L('Réécouter', 'Replay') : durationLabel(HALL_HOURS.mix), go: consoleView, ...CONSOLE },
      { key: 'poster', name: flyer, price: danceStage(app.state!) === 'hidden' ? L('Un coin rose', 'Pink corner') : L('Ordre du test', 'Test order'), go: () => poster('front'), ...POSTER },
      { key: 'rack', name: lights, price: durationLabel(HALL_HOURS.lights), go: rack, ...RACK },
      // Once loaded, the lamps are no longer in the hall.
    ].filter(({ key }) => key !== 'rack' || !packed);
    page('overview', title, today
      ? L('Une seule chaise a été dépliée face à la scène. Sur le dossier, ma veste de 2009.', 'A single chair faces the stage. My old jacket from 2009 hangs on the back.')
      : L('La dernière fois, il y avait une scène plus grande. Ou alors on était plus petits.', 'Last time the stage was bigger. Or maybe we were smaller.'));
    lead.textContent = today ? L('Samedi · Jour du bal', 'Saturday · Dance night') : L('Samedi prochain · 21 h', 'Saturday · 9 pm');
    const painted = wide(stations.map(({ name, price, x, y, shape }) => ({ x, y, shape, label: name + ' · ' + price, read: '', closeup: { y, scale: 1 } })),
      index => stations[index]!.go());
    const points = [...painted.layer.querySelectorAll<HTMLButtonElement>('.room-point')];
    points.forEach((point, i) => {
      const { key, name, price } = stations[i]!;
      point.dataset.station = key;
      // The one that is left loses the focus with the pointer still on it: it has nothing more to say.
      const tell = () => { if (section === 'overview') over.textContent = pointedAt(point) ? name + ' · ' + price : ''; };
      onPointed(point, tell);
    });
    look(painted, WHOLE);
    // The keyboard finds again the thing it comes back from.
    const from = last === 'take' ? 'mix' : last === 'dance' ? 'poster' : last;
    points.find(point => point.dataset.station === from)?.focus({ preventScroll: true });
  }

  // --- The poster and what is behind it --------------------------------------------------------------------------------
  function poster(side: 'front' | 'back') {
    const state = app.state!;
    app.state = remember(state, 'poster');
    if (app.state !== state) app.save();
    audio.play('letter_fold');
    const pink = danceStage(state);
    page('poster', flyer, L('Au dos, le test des spots de Gérard.', 'On the back, Gérard’s lighting test.'));
    if (seen === WHOLE) {
      near(room!, WALL);
      seen = WALL;
    }
    const back = seen === STAND ? rack : overview;
    const turned = (to: 'front' | 'back') => {
      const turnOver = L('Retourner l’affiche', 'Turn the poster over');
      const turn = el('button', { class: 'hall-turn', onClick: () => { audio.play('letter_fold', .7); turned(to === 'front' ? 'back' : 'front'); } });
      turn.setAttribute('aria-label', turnOver);
      const slip = pink === 'hidden' ? L('Le coin rose', 'Pink corner') : L('La plainte', 'Complaint');
      let sheet: HTMLElement;
      if (to === 'front') {
        sheet = el('div', { class: 'hall-poster' }, [turn,
          el('small', { text: L('COMITÉ DES FÊTES', 'VILLAGE COMMITTEE') }),
          el('h3', { text: L('Grand bal', 'Village dance') }),
          el('b', { text: L('Samedi · 21 h', 'Saturday · 9 pm') }),
          el('p', { text: L('« Les quatre d’avant. Enfin, les deux qui restent. »', '“All four of us. Well, both of us.”') }),
        ]);
      } else {
        const sequence = el('ol', { class: 'hall-sequence' }, order.map(i => {
          const item = el('li', { text: color[i] });
          item.style.setProperty('--bulb', LAMPS[i]!.tint);
          return item;
        }));
        const folded = el('button', { class: 'hall-folded', data: { dance: 'unfold' }, onClick: unfold }, [
          pink === 'hidden' || pink === 'read' ? el('i', { class: 'hall-pink' }) : null, el('i', { class: 'hall-quarter' })]);
        folded.setAttribute('aria-label', slip);
        sheet = el('div', { class: 'hall-poster hall-poster-back' }, [turn, sequence, folded]);
      }
      const held = inHand()?.querySelector(':scope > .hall-poster');
      const keys = !!held?.querySelector('.hall-turn:focus-visible');
      if (held) {
        sheet.classList.add('hall-turns');
        held.replaceWith(sheet);
      } else hold(sheet, back);
      if (to === 'front') offer(73, 42, gesture(turnOver, () => turn.click(), 'left'));
      else offer(67, 50, gesture(lights, rack, 'right'), gesture(slip, unfold, 'down'));
      // What had the keys is gone with the side it was on.
      (keys ? turn : heading).focus({ preventScroll: true });
    };
    turned(side);
  }
  function unfold() {
    const state = app.state!;
    const next = readDance(state);
    if (state !== next) { app.state = next; app.save(); }
    audio.play('letter_fold', .7);
    const found = remembers(next, 'fair');
    const stillHere = danceStage(next) === 'read';
    page('dance', complaint, found ? L('La seule plainte du bal de 2009. Elle était punaisée derrière l’affiche.', 'The one complaint from the 2009 dance. Pinned behind the poster.')
      : L('Derrière l’affiche de samedi, une réclamation pliée en quatre. Saint-Jean 2009.', 'A complaint folded into quarters behind Saturday’s poster. Midsummer 2009.'),
    L('Signé « Votre voisin ». Quatorze petits traits sous la signature.', 'Signed “Your neighbour”. Fourteen little strokes beneath the signature.'));
    const stub = stillHere ? el('button', { class: 'stub-corner', onClick: ticket }) : null;
    stub?.setAttribute('aria-label', L('Déplier le billet rose', 'Unfold the pink ticket'));
    hold(el('div', { class: 'fair-complaint' }, [
      el('b', { text: L('Saint-Jean · 2009', 'Midsummer · 2009') }),
      el('span', { text: L('Réclamation n° 1', 'Complaint no. 1') }),
      el('em', { text: L('« J’ai mis toute la soirée à inviter la fille à la marguerite. Elle m’a tendu la main. Vous avez débranché. »',
        '“It took me all evening to ask the girl with the daisy to dance. She held out her hand. You pulled the plug.”') }),
      el('em', { class: 'fair-name', text: L('Votre voisin', 'Your neighbour') }),
      el('div', { class: 'fair-count' }, Array.from({ length: 14 }, () => el('i'))),
      el('strong', { text: L('Sans suite', 'No action taken') }),
      stub,
    ]), () => poster('back'));
    const turn = gesture(L('Déplier le billet rose', 'Unfold the pink ticket'), ticket, 'right');
    turn.dataset.dance = 'turn';
    offer(86, 34, stillHere ? turn : gesture(L('Revoir l’affiche', 'Back to the poster'), () => poster('back'), 'left'));
  }
  function ticket() {
    const live = app.state!.day <= BOSS_NIGHT.mail;
    audio.play('letter_fold', .48);
    page('dance', complaint,
      L('Un mot au crayon daté de dimanche matin. « Hugo, vous lui donnerez ? La dame à la marguerite, tournée B. » Le Tondeur écrit ses B à l’envers.',
        'A pencil note dated Sunday morning. “Hugo, will you give her this? The lady with the daisy, Round B.” The Mower writes his Bs backwards.'),
      live ? L('Il reste une place au dos pour sa réponse.', 'There’s room on the back for her answer.')
        : L('J’aurais pu passer à la poste jeudi. À cette heure-ci, il n’y a plus personne au guichet.', 'I could have gone to the post office on Thursday. There’s nobody behind the counter now.'));
    hold(danceTicket(), unfold);
    const take = gesture(L('Le porter à la poste', 'Take it to the post office'), () => {
      const state = app.state!;
      const next = takeDance(state);
      if (next === state) return;
      app.state = next;
      app.save();
      audio.play('letter_fold', .65);
      page('dance', complaint,
        L('Le billet dépasse de ta poche. Tu le pousses du pouce pour ne pas froisser la fleur.',
          'The ticket sticks out of your pocket. You tuck it in with your thumb, careful of the petals.'),
        L('Passe voir la Factrice à la poste avant jeudi soir.', 'Catch the Mail Carrier at the post office before Thursday night.'));
      look(wide(), WHOLE);
      offer(50, 60, gesture(L('Revenir dans la salle', 'Back to the hall'), overview, 'down'));
    }, 'right');
    take.dataset.dance = 'take';
    offer(90, 40, live ? take : null, gesture(L('Le laisser sous la punaise', 'Leave it under the pin'), overview, 'left'));
  }

  // --- The lamps -------------------------------------------------------------------------------------------------------
  function rack() {
    if (remembers(app.state!, 'lights')) {
      page('packed', lights, L('Les quatre spots sont dans le break.', 'All four lamps are in the wagon.'));
      look(wide(), WHOLE);
      offer(75, 56, gesture(L('Revenir dans la salle', 'Back to the hall'), overview, 'down'));
      return;
    }
    page('rack', lights, '');
    const close = paintedRoom(stand, STAND_SIZE.width / STAND_SIZE.height, lights, [], () => {});
    const outlines = svg('svg', { class: 'room-shapes', viewBox: `0 0 ${STAND_SIZE.width} ${STAND_SIZE.height}`, 'aria-hidden': 'true' });
    const enough = forecast('lights');
    const lamps = LAMPS.map(({ light, at: [x, y], reach: [rx, ry] }, i) => {
      const beam = lay(light, null, 'hall-light');
      const outline = svg('ellipse', { class: 'room-shape', cx: x, cy: y, rx, ry });
      outlines.append(outline);
      const lens = el('button', { class: 'hall-lens', onClick: () => press(i), style: {
        left: x / STAND_SIZE.width * 100 + '%', top: y / STAND_SIZE.height * 100 + '%', width: 2 * rx / STAND_SIZE.width * 100 + '%', height: 2 * ry / STAND_SIZE.height * 100 + '%',
      } });
      lens.setAttribute('aria-label', color[i]!);
      const lit = () => {
        outline.classList.toggle('is-on', pointedAt(lens));
        outline.classList.toggle('is-focus', reached(lens));
        over.textContent = pointedAt(lens) ? color[i]! : '';
      };
      onPointed(lens, lit);
      return { beam, lens };
    });
    close.layer.append(...lamps.map(({ beam }) => beam), outlines, ...lamps.map(({ lens }) => lens));
    const pack = gesture(L('Charger le portique', 'Load the rig') + ' · ' + durationLabel(HALL_HOURS.lights), () => {
      if (count === order.length && commit('lights')) {
        audio.play('door');
        rack();
      }
    }, 'right right');
    const clue = gesture(remembers(app.state!, 'poster') ? L('Revoir l’ordre', 'Check the order') : flyer, () => poster(remembers(app.state!, 'poster') ? 'back' : 'front'), 'up');
    function press(i: number) {
      if (count === order.length) return;
      const correct = order[count] === i;
      const were = order.slice(0, count);
      count = correct ? count + 1 : 0;
      draw(!correct);
      const { beam } = lamps[i]!;
      if (correct) {
        audio.play('bulb', .55, .94 + count * .04);
        // The filament catches.
        if (!calmMotion()) beam.animate({ opacity: [0, .8, .25, 1] }, { duration: 320, easing: 'ease-out' });
        return;
      }
      // The relay trips: the one that was pressed flares up, and all that were lit go with it.
      audio.play('fuse_pop', .75);
      if (calmMotion()) return;
      beam.animate({ opacity: [0, 1, 0], filter: ['brightness(1)', 'brightness(1.6)', 'brightness(1)'] }, { duration: 300, easing: 'ease-out' });
      for (const lamp of were) lamps[lamp]!.beam.animate({ opacity: [1, 1, .15, .5, 0] }, { duration: 460, easing: 'ease-out' });
    }
    function draw(tripped = false) {
      lamps.forEach(({ beam, lens }, i) => {
        const lit = order.indexOf(i as 0 | 1 | 2 | 3) < count;
        beam.classList.toggle('is-out', !lit);
        lens.classList.toggle('lit', lit);
        lens.setAttribute('aria-pressed', String(lit));
        lens.setAttribute('aria-disabled', String(count === order.length));
      });
      pack.disabled = count < order.length || !enough;
      scene.narrate(count + '/' + order.length + ' · ' + (tripped
        ? L('Le relais saute. Reprends au début.', 'Relay tripped. Start again.')
        : count < order.length ? L('Ordre de test au dos de l’affiche.', 'Test order on the back of the poster.')
        : enough ? L('Ça rentre tout juste dans le break.', 'Just enough room in the wagon.')
        : L('Trop tard pour charger.', 'Too late to load.')));
      note.classList.toggle('hot', tripped);
      offer(50.8, 51, clue, pack);
    }
    look(close, STAND);
    draw();
  }

  // --- The mixing desk -------------------------------------------------------------------------------------------------
  function consoleView() {
    const replay = remembers(app.state!, 'mix');
    page('mix', board, '');
    const close = paintedRoom(desk, DESK_SIZE.width / DESK_SIZE.height, board, [], () => {});
    close.host.classList.add('hall-console');
    const sound = audio.rehearsal([drums, bass, guitar]);
    const table = mixingDesk(close.layer, { levels, heard: sound.heard,
      moved: () => {
        audio.play('knob', .22, .9 + .05 * Math.max(...levels));
        adjust();
        sound.mix(levels);
      },
      over: i => { shown.forEach((level, at) => level.classList.toggle('is-over', at === i)); } });
    const shown = table.names.map(name => el('span', {}, [name + ' ', el('b')]));
    const normalLabel = replay ? L('Réécouter la bande', 'Play the tape again')
      : L('Enregistrer', 'Record') + ' · ' + durationLabel(HALL_HOURS.mix);
    const check = gesture(normalLabel, () => {
      const result = checkMix(levels);
      if (result === 'unbalanced') {
        audio.play('relay_switch', .4);
        scene.narrate(L('Prise manquée. Aucun temps perdu.', 'Off the marks. No time lost.'));
        return;
      }
      if (result === 'feedback') {
        if (commit('feedback')) lost();
        return;
      }
      if (!replay && !commit('mix')) return;
      // Leave the three stems running under the count-in, until he steps away.
      audio.play('relay_switch', .4);
      table.lock();
      page('take', L('Prise 4 · 2009', 'Take 4 · 2009'), L('J’avais oublié sa voix sur la bande. Je la garde.', 'I’d forgotten his voice was on the tape. I’ll keep it.'), '', true);
      // The words go with this moment (`page`), and the voice with them: one still on its way is not heard in the next.
      const words = el('span', { text: S().voice.vo_band_rehearse });
      said.replaceChildren(words);
      said.hidden = false;
      speakIn(words, 'vo_band_rehearse');
      offer(38, 62, gesture(L('Reculer', 'Step back'), overview, 'down'));
    });
    check.classList.add('hall-record');
    function adjust() {
      const hot = checkMix(levels) === 'feedback';
      check.disabled = !forecast(hot ? 'feedback' : replay ? undefined : 'mix');
      check.textContent = hot ? L('Forcer la prise', 'Record anyway') + ' · ' + durationLabel(HALL_HOURS.feedback) : normalLabel;
      const tells = check.disabled ? L('Garde le temps du retour.', 'Save time for the drive home.')
        : hot ? L('Larsen · Bruit +', 'Feedback · Noise +') + FAILED_ATTEMPT_NOISE + L(' · Salle fermée pour la journée', ' · Hall closes for today')
        : L('Aligne les curseurs sur les traits de crayon.', 'Line up the faders with the pencil marks.');
      if (note.textContent !== tells) scene.narrate(tells);
      note.classList.toggle('hot', hot);
      shown.forEach((level, i) => {
        level.querySelector('b')!.textContent = String(levels[i]);
        level.classList.toggle('at-mark', levels[i] === MIX[i]);
        level.classList.toggle('over', levels[i]! >= 5);
      });
    }
    // Settings, not gestures: the arrow keys belong to the faders here.
    const settings = el('div', { class: 'hall-settings' }, [el('p', { class: 'hall-levels' }, shown), check]);
    settings.setAttribute('role', 'group');
    settings.setAttribute('aria-label', board);
    look(close, DESK);
    adjust();
    offer(38, 62, settings);
    scene.lookAt(close.board, 40);
    table.start();
    audio.setMusic('none');
    sound.mix(levels);
    stop = () => {
      sound.stop();
      audio.setMusic(app.state!.day === MIGRATION_NIGHT ? 'none' : 'day');
    };
  }
  /** The feedback has called them: the lamps of the hall go out, and something pushes at the door. */
  function lost() {
    audio.play('groan');
    page('feedback', L('Larsen', 'Feedback'), L('Une demi-heure sous la scène. Ils campent encore à la porte. La salle est perdue pour aujourd’hui.',
      'Half an hour under the stage. They’re still at the door. The hall is off limits for today.'));
    lead.textContent = L('La porte du fond tremble', 'The back door shakes');
    dialog.classList.add('hall-dark');
    look(wide(), WHOLE);
    if (!calmMotion()) for (const delay of [500, 1350]) room!.layer.animate(
      { translate: ['0 0', '-4px 1px', '4px -1px', '-3px 0', '2px 1px', '0 0'] }, { duration: 280, delay });
    offer(79, 45, gesture(L('Filer', 'Get out'), () => leaveScene(dialog), 'down'));
  }

  overview();
  fetchAhead(AT_PRESS);
  scene.open(app.ui);
  heading.focus({ preventScroll: true });
}
