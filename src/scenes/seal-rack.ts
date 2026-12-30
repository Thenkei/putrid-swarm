// The crossbow's search, in the scenes: the pink receipt at the bottom of the case, the Chief's register on the counter,
// the rack of four sealed parcels, and the report he leaves at dawn after his night. Every word on the papers is
// written here, over pictures that carry none.

import receiptArt from '../assets/crossbow-receipt.webp';
import registerArt from '../assets/police-register.webp';
import rackArt from '../assets/police-rack-close.webp';
import gapArt from '../assets/police-rack-close-gaps.webp';
import unsealedArt from '../assets/crossbow-unsealed.webp';
import reportArt from '../assets/chief-report.webp';
import type { ChiefReport } from '../core/chief-report';
import {
  breakSeal, emptyPlace, parcelBroken, rackParcels, rackPlace, rackVisible, readRegister, receiptDigit, registerDigit, registerNotesMissingSeal,
  registerRead, registerReadable, sealHours, sealNumber, sealRefusal, sealsLeft, WRONG_SEALS_TO_BACKROOM, wrongSeals, type ParcelContent,
} from '../core/crossbow-search';
import { caseOpened, hasCrossbow } from '../core/crossbow';
import { LOCATIONS } from '../core/data/locations';
import { chiefAllowance, clockLabel, neighborStatus } from '../core/game';
import { readSeizure, registerNotesMissingShells } from '../core/shell-trail';
import type { GameState } from '../core/types';
import type { App } from '../engine/app';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, fmt, line as L, S } from '../engine/i18n';
import { say } from '../engine/voice';
import { closeSoftly, closeThenAnswer } from '../engine/shade';
import { platePoint } from './common';
import { fitPaper, putPaperDown } from './hand-paper';
import './seal-rack.css';

/** The digit the grease or the ink has eaten, drawn as a blot over a blank. */
const blot = () => {
  const mark = el('span', { class: 'seal-blot', text: '▒' });
  mark.setAttribute('aria-label', L('chiffre illisible', 'illegible digit'));
  return mark;
};

/** The crossbow is lifted once its kraft is off: after the seal_break recording's tear. */
const CROSSBOW_LIFT_AFTER_MS = 900;

/** What the decoys held. */
export function parcelContent(content: Exclude<ParcelContent, 'crossbow'>): string {
  switch (content) {
    case 'rod': return L('Une canne à pêche.', 'A fishing rod.');
    case 'cue': return L('Une queue de billard, cassée net.', 'A billiard cue, snapped clean.');
    case 'umbrella': return L('Un parapluie noir à manche de bois.', 'A black umbrella with a wooden handle.');
  }
}

/** The pink carbon from the bottom of the case: only the last digit of the seal survived the grease. */
export function receiptPaper(seed: number): HTMLElement {
  const paper = el('figure', { class: 'seal-paper seal-receipt' }, [
    el('span', { class: 'seal-stamp', text: L('Poste de police', 'Police station') }),
    el('p', { class: 'seal-printed', text: L('Reçu.', 'Receipt.') }),
    el('p', { text: L('Saisie : une arbalète.', 'Seized: one crossbow.') }),
    el('p', {}, [L('Scellé n° ', 'Seal no. '), blot(), String(receiptDigit(seed)), '.']),
    el('p', { text: L('Carreaux : néant.', 'Bolts: none.') }),
  ]);
  paper.style.backgroundImage = `url("${receiptArt}")`;
  return paper;
}

/** The register's open page. Its later line is written the day after he finds the seal missing. */
export function registerPaper(state: GameState): HTMLElement {
  const seal = sealNumber(state.seed);
  const shells = S().shellTrail.register;
  const missingShells = registerNotesMissingShells(state);
  const entries = [
    el('li', { text: L('Bicyclette trouvée devant l’église. Déposée au poste.', 'Bicycle found outside the church. Left at the station.') }),
    // Where the locker's « cartouches de chasse » come from: half of a box left on the seat of a tow truck that is never shut (core/shell-trail.ts).
    el('li', { data: { entry: 'seized' }, text: shells.seized }),
    el('li', {}, [
      L('Pleine lune. Chemin des bois. Un inconnu, une arbalète. Saisie. Scellé n° ', 'Full moon. Woods lane. A stranger, a crossbow. Seized. Seal no. '),
      String(registerDigit(state.seed)), blot(), L('. Carreaux : néant.', '. Bolts: none.'),
    ]),
    el('li', { text: L('Borne d’incendie heurtée, rue de la Poste. Constat.', 'Fire hydrant hit, rue de la Poste. Report made.') }),
    // His own detector, left for repair: the same line whether Hugo took it or not. He waits his turn and tells nothing of what he sees outside.
    el('li', { text: L('Détecteur de mouvement du poste. Déposé à la quincaillerie. Prêt jeudi. Jeudi : pas prêt. Repasser.',
      'Station’s motion detector. Left at the hardware shop. Ready Thursday. Thursday: not ready. Call again.') }),
    registerNotesMissingSeal(state) ? el('li', { class: 'seal-register-late', text:
      L(`Scellé n° ${seal} : manquant. Carreaux : toujours néant. Se rendre chemin du lavoir.`,
        `Seal no. ${seal}: missing. Bolts: still none. Call at chemin du lavoir.`) }) : null,
    // The day after the locker was emptied under his eye: he notes it, and does not come for it.
    missingShells > 0 ? el('li', { class: 'seal-register-late', data: { entry: 'shells' }, text: fmt(shells.missing, { n: missingShells }) }) : null,
  ];
  const paper = el('figure', { class: 'seal-paper seal-register' }, [
    el('h3', { text: L('Main courante', 'Day register') }),
    el('ol', {}, entries),
  ]);
  paper.style.backgroundImage = `url("${registerArt}")`;
  return paper;
}

/**
 * A close-up looked at over the place (the rack, the opened case), with one button to go back to it. A paper is held instead
 * (`paperDialog`). `leadsOn` tells whether another window comes next: that one opens over it as it goes, and the place does
 * not flash between the two.
 */
export function sealDialog(app: App, heading: string, body: HTMLElement[], closed: () => void, backLabel = L('Reprendre la fouille', 'Keep searching'), leadsOn = () => false) {
  let gone = false;
  const done = () => {
    if (gone) return;
    gone = true;
    dialog.remove();
    closed();
  };
  const leave = () => (leadsOn() ? closeThenAnswer(dialog, done) : closeSoftly(dialog));
  const back = el('button', { class: 'btn', text: backLabel, onClick: leave });
  const dialog = el('dialog', { class: 'seal-dialog' }, [el('h2', { text: heading }), ...body, el('div', { class: 'seal-actions' }, [back])]);
  dialog.setAttribute('aria-label', heading);
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('cancel', event => {
    if (!leadsOn()) return;
    event.preventDefault();
    leave();
  });
  dialog.addEventListener('close', done);
  app.ui.append(dialog);
  dialog.showModal();
  back.focus({ preventScroll: true });
  return { dialog, back, leave };
}

/**
 * A paper read over the place, held as every paper is (scenes/hand-paper.ts): the paper itself over the dimmed room,
 * what Hugo makes of it at the foot of the screen, the way back to the search at the top left, and a press beside
 * the paper to put it back. No heading: its name is written on it.
 */
export function paperDialog(app: App, label: string, paper: HTMLElement, foot: readonly HTMLElement[], closed: () => void, backLabel = L('Reprendre la fouille', 'Keep searching')) {
  const back = el('button', { class: 'lived-leave', text: backLabel, onClick: () => putPaperDown(dialog) });
  back.setAttribute('aria-label', backLabel);
  const stage = el('div', { class: 'paper-stage' }, [paper]);
  stage.tabIndex = -1;
  const dialog = el('dialog', { class: 'paper-scene seal-read' }, [back, stage, el('div', { class: 'paper-foot' }, [...foot])]);
  dialog.setAttribute('aria-label', label);
  // A short viewport can't fit the entire page at a readable scale. Let the player
  // move a screenful at a time, keeping a line in common between the two views.
  const allowPaging = paper.matches('.seal-register, .seal-receipt');
  const more = el('button', { class: 'seal-read-more', onClick: () => {
    if (atEnd()) stage.scrollTop = 0;
    else stage.scrollTop += Math.max(1, stage.clientHeight - 36);
  } });
  const atEnd = () => stage.scrollHeight - stage.clientHeight - stage.scrollTop <= 2;
  const update = () => {
    more.hidden = stage.scrollHeight <= stage.clientHeight + 2;
    more.textContent = atEnd() ? L('↑ Début', '↑ Top') : L('Suite ↓', 'More ↓');
  };
  if (allowPaging) {
    dialog.append(more);
    stage.addEventListener('scroll', update);
  }
  const fit = () => {
    fitPaper(stage, paper, allowPaging ? .88 : undefined);
    if (allowPaging) update();
  };
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('click', event => { if (!(event.target as Element).closest('.seal-paper, button')) putPaperDown(dialog); });
  dialog.addEventListener('cancel', event => { event.preventDefault(); putPaperDown(dialog); });
  dialog.addEventListener('close', () => { window.removeEventListener('resize', fit); dialog.remove(); closed(); }, { once: true });
  window.addEventListener('resize', fit);
  app.ui.append(dialog);
  dialog.showModal();
  fit();
  if (allowPaging) {
    // While it settles in the hand the paper leans, and reaches past its stage: whether it has a rest is only known after.
    more.hidden = true;
    void Promise.allSettled(paper.getAnimations().map(settling => settling.finished)).then(update);
  }
  // The focus goes to the paper being read: nothing on it is pointed out from code.
  stage.focus({ preventScroll: true });
  return { dialog, back };
}

/** Reading the register spends no daylight, and he does not mind it being read. */
export function openRegister(app: App, closed: () => void): void {
  const state = app.state!;
  if (!registerReadable(state)) return;
  // The page carries the half box seized off the tow truck's seat: reading it reads that line too.
  const next = readSeizure(readRegister(state));
  if (next !== state) {
    app.state = next;
    app.save();
  }
  audio.play('letter_fold', .6);
  paperDialog(app, L('La main courante', 'The day register'), registerPaper(app.state!), [], closed);
}

/** Hugo can unfold a copy without searching the station again. Only the half he actually saw is legible. */
function sealClue(app: App, source: 'receipt' | 'register', backLabel: string) {
  const state = app.state!;
  const receipt = source === 'receipt';
  const label = receipt ? L('Reçu rose', 'Pink receipt') : L('Main courante', 'Day register');
  const digit = String(receipt ? receiptDigit(state.seed) : registerDigit(state.seed));
  const clue = el('button', { class: 'seal-clue', data: { source }, onClick: () => {
    audio.play('letter_fold', .6);
    const paper = receipt ? receiptPaper(state.seed) : registerPaper(state);
    paperDialog(app, label, paper, [], () => clue.focus({ preventScroll: true }), backLabel);
  } }, [
    el('span', { text: label }),
    el('b', {}, receipt ? [blot(), digit] : [digit, blot()]),
  ]);
  const missing = L('chiffre illisible', 'illegible digit');
  clue.setAttribute('aria-label', [label, ...(receipt ? [missing, digit] : [digit, missing])].join(' · '));
  clue.setAttribute('aria-haspopup', 'dialog');
  return clue;
}

/** The first reveal. Print Hugo's line inside the modal so it also reads with the sound off. */
export function revealCase(app: App, art: string | undefined, closed: () => void) {
  const s = S().scavenge.crossbow;
  const found = hasCrossbow(app.state!);
  const thought = found ? 'vo_crossbow_case_bolts' : 'vo_crossbow_case_idea';
  const image = el('img', { class: 'crossbow-art' });
  image.alt = '';
  if (art) image.src = art;
  const { dialog, back } = sealDialog(app, s.name, [
    image,
    el('div', { class: 'crossbow-caption' }, [
      el('p', { class: 'crossbow-kicker', text: found ? L('Trois carreaux pour l’arbalète', 'Three bolts for the crossbow') : s.title }),
      el('p', { text: s.text }),
      el('p', { class: 'crossbow-tips', text: s.tips }),
    ]),
    sealClue(app, 'receipt', L('Revenir à la housse', 'Back to the case')),
    el('p', { class: 'crossbow-voice', text: S().voice[thought] }),
  ], closed, s.take);
  dialog.classList.add('crossbow-reveal');
  back.classList.add('btn-primary');
  audio.play('loot');
  void audio.prepareSample(thought).then(() => {
    if (dialog.open && dialog.isConnected) say(thought, { interrupt: true, subtitle: false });
  });
}

/** Where the rack hotspot stands: at the foot of the counter, or at the cell's barred door once he has locked it in there. */
const RACK_AT = { floor: { x: .42, y: .52 }, backroom: { x: .655, y: .43 } } as const;
const REGISTER_AT = { x: .672, y: .628 };

/** What lights up there (place-shapes.ts): the rack with the gap its parcel has left, or the cell's barred door. */
export function rackOutline(state: GameState): string {
  if (rackPlace(state) !== 'floor') return 'rack-backroom';
  const gap = emptyPlace(state);
  return gap === null ? 'rack-floor' : `rack-floor-${gap}`;
}

/** The register and the rack, on the station plate. Unchanged hud when the station is not today's place. */
export function policeProps(app: App, open: { register: () => void; rack: () => void }, plate: string, veil: number): HTMLElement[] {
  const state = app.state!;
  if (state.where !== 'police' || !registerReadable(state)) return [];
  const props: HTMLElement[] = [];
  const place = rackPlace(state);
  const gap = emptyPlace(state);
  if (place === 'floor') {
    const rack = el('span', { class: 'police-rack' });
    if (veil > 0) rack.style.setProperty('--veil', veil.toFixed(3));
    leaveGap(rack, gap);
    props.push(rack);
  }
  // Its close-up is ready before it is opened: the parcel is not seen on it for a blink.
  if (gap !== null) new Image().src = gapArt;
  const spot = (at: { x: number; y: number }, name: string, note: string, onClick: (() => void) | null, kind: string, spent = false) => {
    const p = platePoint(plate, at.x, at.y);
    // Under lock it can still be looked at: it says where it is, and nothing opens.
    const button = el('button', { class: `spot seal-spot ${onClick ? '' : 'blocked'} ${spent ? 'spent' : ''}`, data: { seal: kind }, style: { left: `${p.x}px`, top: `${p.y}px` },
      title: note, ...(onClick && { onClick }) }, [
      el('span', { class: 'ring', text: '?' }),
      el('span', { class: 'tag' }, [name, el('small', { text: note })]),
    ]);
    if (!onClick) button.setAttribute('aria-disabled', 'true');
    return button;
  };
  props.push(spot(REGISTER_AT, L('Main courante', 'Day register'), L('Lecture libre', 'Free to read'), open.register, 'register'));
  const rackName = L('Râtelier des saisies', 'Rack of seized goods');
  if (place === 'locked') props.push(spot(RACK_AT.backroom, rackName, L('Sous clé, dans la cellule', 'Locked in the cell'), null, 'rack'));
  // Once the crossbow is out of it, nothing glints there any more: the gap says it all. The other seals can still be broken.
  else props.push(spot(RACK_AT[place], rackName, place === 'backroom' ? L('Dans la cellule, porte ouverte', 'In the cell, door open') : sealCount(sealsLeft(state)), open.rack, 'rack', gap !== null));
  return props;
}

/** The crossbow's parcel is gone for good: a picture of the rack shows the gap it leaves (the four of them are side by side in one picture). */
function leaveGap(rack: HTMLElement, place: number | null): void {
  if (place === null) return;
  rack.dataset.gap = String(place);
  rack.style.setProperty('--gap', String(place));
}

/** The seals still whole on the rack. */
function sealCount(left: number): string {
  switch (left) {
    case 4: return L('Quatre scellés', 'Four seals');
    case 3: return L('Trois scellés', 'Three seals');
    case 2: return L('Deux scellés', 'Two seals');
    case 1: return L('Un scellé', 'One seal');
    default: return L('Plus aucun scellé', 'No seals left');
  }
}

/** What the rack's close-up says before a seal is chosen. */
function rackStatus(state: GameState): string {
  if (neighborStatus('chief', state.day) === 'alive') {
    if (chiefAllowance(state, LOCATIONS.police) <= 0) return L('Le Chef a refermé sa montre. La fouille est terminée.', 'The Chief shut his watch. No more searches.');
    if (wrongSeals(state) + 1 >= WRONG_SEALS_TO_BACKROOM) return L('Encore une erreur et le Chef enferme le râtelier dans la cellule.', 'One more mistake and the Chief locks the rack in the cell.');
    return L('Le Chef te surveille. Un mauvais scellé et la visite s’arrête.', 'The Chief is watching. One wrong seal ends the visit.');
  }
  return rackPlace(state) === 'backroom'
    ? L('La cellule est ouverte. Personne au bureau.', 'The cell is open. Nobody at the desk.')
    : L('Le râtelier est toujours là. Personne au bureau.', 'The rack is still here. Nobody at the desk.');
}

/**
 * The four parcels, their numbers on their tags. A parcel is chosen first, then its seal broken: under the Chief's eye
 * half an hour and one of his two searches, with nobody at the desk nothing. `closed` is told whether a wrong seal has just ended the visit.
 */
export function openRack(app: App, refresh: () => void, closed: () => void): void {
  if (!rackVisible(app.state!)) return;
  // Load the counter close-up while Hugo is looking at the seals.
  new Image().src = unsealedArt;
  for (const sample of ['seal_break_1', 'seal_break_2', 'crossbow_lift', 'chief_watch']) void audio.prepareSample(sample);
  const initial = app.state!;
  const parcels = rackParcels(initial.seed);
  const backLabel = L('Revenir au râtelier', 'Back to the rack');
  const notes = el('div', { class: 'seal-notes' }, [
    registerRead(initial) ? sealClue(app, 'register', backLabel) : null,
    caseOpened(initial) ? sealClue(app, 'receipt', backLabel) : null,
  ]);
  const status = el('p', { class: 'seal-status', text: rackStatus(initial) });
  const forecast = el('p', { class: 'seal-forecast' });
  status.setAttribute('role', 'status');
  const picture = el('div', { class: 'seal-rack' });
  // The parcel opened just now is unwrapped where it stands: its gap is there the next time the rack is looked at.
  const gap = emptyPlace(initial);
  leaveGap(picture, gap);
  picture.style.backgroundImage = (gap === null ? '' : `url("${gapArt}"), `) + `url("${rackArt}")`;
  let chosen = -1;
  // After the Chief's night the same seal no longer costs time.
  const hours = sealHours(initial);
  const breakButton = el('button', { class: 'btn btn-primary seal-break', onClick: crack });
  breakButton.hidden = true;
  // The larger tags and those tied to the parcels are the same choices, in the same order.
  const numbers = el('div', { class: 'seal-numbers' });
  const labels = parcels.map((parcel, index) => {
    const label = el('button', { text: String(parcel.number), onClick: () => choose(index) });
    numbers.append(label);
    return label;
  });
  const tags = parcels.map((parcel, index) => {
    const tag = el('button', { class: 'seal-parcel', data: { parcel: String(index) }, onClick: () => choose(index) }, [
      el('span', { class: 'seal-tag', text: String(parcel.number) }),
    ]);
    // Keep a single tab stop per parcel on the larger labels.
    tag.tabIndex = -1;
    return tag;
  });
  // An opened parcel: its end gaping, the kraft folded back over the front, the wax split on the cut string, the tag left on.
  const opened = parcels.map((_, index) => {
    const mark = el('span', { class: 'seal-open', data: { open: String(index) } }, [
      el('span', { class: 'seal-mouth' }), el('span', { class: 'seal-wax-bed' }),
      el('span', { class: 'seal-string' }), el('span', { class: 'seal-flap' }),
      el('span', { class: 'seal-wax' }), el('span', { class: 'seal-chips' }),
    ]);
    mark.setAttribute('aria-hidden', 'true');
    return mark;
  });
  picture.append(...opened, ...tags);
  let revealTimer: number | undefined;
  const art = el('div', { class: 'seal-display' }, [picture]);
  const { dialog, back, leave } = sealDialog(app, L('Râtelier des saisies', 'Rack of seized goods'), [art, notes, numbers, status, forecast], () => {
    if (revealTimer !== undefined) {
      window.clearTimeout(revealTimer);
      if (app.state?.where === 'police' && !app.ui.inert) {
        audio.play('crossbow_lift', .8);
        revealUnsealed(app, closed);
        return;
      }
    }
    closed();
  }, undefined, () => revealTimer !== undefined);
  dialog.classList.add('seal-inspect');
  dialog.querySelector('.seal-actions')!.append(breakButton);
  paint();

  function paint(done = false) {
    const state = app.state!;
    tags.forEach((tag, index) => {
      const broken = parcelBroken(state, index);
      opened[index]!.hidden = !broken || index === gap;
      tag.hidden = index === gap;
      for (const button of [tag, labels[index]!]) {
        button.classList.toggle('broken', broken);
        button.setAttribute('aria-pressed', String(index === chosen));
        button.setAttribute('aria-label', L('Colis n° ', 'Parcel no. ') + parcels[index]!.number + (broken ? L(' · ouvert', ' · open') : ''));
        button.disabled = done || !rackVisible(state);
      }
    });
  }

  function choose(index: number) {
    const state = app.state!;
    const refusal = sealRefusal(state, index);
    chosen = index;
    paint();
    breakButton.hidden = refusal !== null;
    forecast.replaceChildren();
    const parcel = parcels[index]!;
    if (refusal === 'broken') {
      status.textContent = parcel.content === 'crossbow' ? L('L’arbalète était ici.', 'The crossbow was here.') : parcelContent(parcel.content);
      return;
    }
    status.textContent = refusal === 'no_time' ? S().loc.noTime : rackStatus(state);
    if (refusal !== null) return;

    const arrival = state.hoursLeft - LOCATIONS.police.travelHours - hours;
    const goal = state.outing?.yardMinutes;
    const before = chiefAllowance(state, LOCATIONS.police);
    const allowance = !Number.isFinite(before) ? L('Gratuit', 'Free')
      : before === 1 ? L('Dernière fouille', 'Last search')
      : L('1 fouille sur ', '1 search of ') + before;
    forecast.append(el('span', { text: allowance }), el('span', { text: L('Retour ', 'Home ') + clockLabel(arrival) }));
    if (goal !== undefined) {
      const late = arrival * 60 < goal;
      forecast.append(el('span', { class: late ? 'late' : '',
        text: (late ? L('Retard sur ', 'Past ') : L('Objectif ', 'Target ')) + clockLabel(goal / 60),
      }));
    }
    breakButton.textContent = L('Briser le scellé ', 'Break seal ') + parcel.number + (hours > 0 ? ' · ' + durationLabel(hours) : '');
  }

  function crack() {
    if (chosen < 0 || breakButton.hidden) return;
    const outcome = breakSeal(app.state!, chosen);
    if (outcome.result === 'refused') { audio.play('deny', .3); return; }
    app.state = outcome.state;
    app.save();
    refresh();
    breakButton.hidden = true;
    forecast.replaceChildren();
    paint(outcome.result === 'crossbow' || !!outcome.chief);
    if (outcome.result === 'crossbow') notes.inert = true;
    opened[chosen]!.classList.add('unwrapping');
    // The wax cracks, the string goes, the kraft comes off a long parcel.
    audio.play('seal_break', .8);
    if (outcome.result === 'crossbow') {
      status.textContent = L('La cire se fend. La ficelle retombe.', 'The wax splits. The string falls slack.');
      back.textContent = L('Déballer le colis', 'Unwrap the parcel');
      back.focus({ preventScroll: true });
      revealTimer = window.setTimeout(() => { if (dialog.isConnected) leave(); }, CROSSBOW_LIFT_AFTER_MS);
      return;
    }
    const content = parcelContent(outcome.parcel.content as Exclude<ParcelContent, 'crossbow'>);
    if (outcome.chief) {
      // The watch closes after the string falls so its click is distinct from the wax.
      window.setTimeout(() => { if (dialog.isConnected && dialog.open) audio.play('chief_watch', .8); }, 440);
      const chief = L('Le Chef referme sa montre. “Circulez.”', 'The Chief snaps his watch shut. “Move along.”');
      const after = outcome.chief === 'warned' ? L('“Encore un, et je mets tout au coffre.”', '“One more, and it all goes under lock.”')
        : L('Il emporte le râtelier dans la cellule et donne deux tours de clé.', 'He carries the rack into the cell and turns the key twice.');
      status.textContent = `${content} ${chief} ${after}`;
      back.textContent = L('Sortir', 'Leave the desk');
    } else {
      status.textContent = content;
    }
    back.focus({ preventScroll: true });
  }
}

/** The second reveal: the crossbow out of its kraft. */
function revealUnsealed(app: App, closed: () => void): void {
  const art = el('img');
  art.alt = L('L’arbalète déballée sur le comptoir.', 'The unwrapped crossbow on the counter.');
  const picture = el('figure', { class: 'seal-counter' }, [art]);
  art.addEventListener('load', () => { picture.dataset.ready = 'true'; }, { once: true });
  art.src = unsealedArt;
  const { dialog, back } = sealDialog(app, S().scavenge.crossbow.name, [
    picture,
    el('p', { class: 'seal-caption', text: L('Scellé n° ', 'Seal no. ') + sealNumber(app.state!.seed) + ' · ' +
      L('Sous le kraft, une arbalète. La corde est restée tendue.', 'Under the kraft, a crossbow. The string has stayed drawn.') }),
  ], closed, L('Prendre l’arbalète', 'Take the crossbow'));
  dialog.classList.add('seal-reveal-dialog', 'seal-unwrapped');
  back.classList.add('btn-primary');
}

/** The report he left: read at dawn and through the next day, beside his whistle or at the gate. */
export function chiefReportDetail(report: ChiefReport, onInspect?: () => void) {
  const label = L('Procès-verbal', 'Official report') + ' · ' + S().sector[report.sector];
  const row = (text: string, cls = '') => el('li', { class: cls, text });
  const others = report.others.map(parcel => row(
    L(`Bris de scellé n° ${parcel.number}. `, `Seal no. ${parcel.number} broken. `) + parcelContent(parcel.content as Exclude<ParcelContent, 'crossbow'>)));
  const bolts = report.bolts === 'none' ? L('Carreaux : néant.', 'Bolts: none.')
    : report.bolts === 'three' ? L('Carreaux : trois.', 'Bolts: three.')
    : report.bolts === 'threeOneInHim' ? L('Carreaux : trois, dont un dans le rédacteur.', 'Bolts: three, one of them in the undersigned.')
    : L('Carreaux : trois, dont deux dans le rédacteur.', 'Bolts: three, two of them in the undersigned.');
  // He wanted eleven; he records ten, and does not explain it.
  const detector = report.detector ? [row(L('Un détecteur de mouvement du poste, retrouvé chez le contrevenant. Réparation non conforme : dix secondes.',
    'One motion detector of the station, found at the offender’s. Repair not to standard: ten seconds.'))] : [];
  // The shells of his locker add a line to his count; they are never what he came for.
  const shells = report.shells ? [row(fmt(S().shellTrail.register.report, { n: report.shells }), 'chief-report-shells')] : [];
  const sheet = el('div', { class: 'seal-paper chief-report-sheet' }, [
    el('span', { class: 'seal-stamp', text: L('Poste de police', 'Police station') }),
    el('h3', { text: L('Procès-verbal', 'Official report') }),
    el('ul', {}, report.seal === undefined ? [
      // The crossbow never left its seal: the report opens on the deposit, and has no line for bolts.
      row(L('Retrait d’un dépôt sans bon, quincaillerie.', 'Deposit withdrawn without a ticket, hardware shop.')),
      ...detector,
      ...others,
      ...shells,
    ] : [
      row(L(`Bris de scellé n° ${report.seal}.`, `Seal no. ${report.seal} broken.`)),
      row(L('Une arbalète, retrouvée chez le contrevenant.', 'One crossbow, found at the offender’s.')),
      ...others,
      ...detector,
      ...shells,
      row(bolts, 'chief-report-bolts'),
    ]),
    el('p', { class: 'chief-report-close', text: L('Fait chemin du lavoir, à l’aube.', 'Done at chemin du lavoir, at dawn.') }),
  ]);
  sheet.style.backgroundImage = `url("${reportArt}")`;
  const detail = el('details', { class: 'chief-report' }, [el('summary', { text: label }), sheet]);
  detail.name = 'refuge-curiosity';
  // Picked up (scenes/held-thing.ts), the report is held as it is: it is a sheet of paper already.
  detail.dataset.held = 'paper';
  void audio.prepareSample('letter_fold');
  detail.addEventListener('toggle', () => {
    if (!detail.open || !detail.isConnected) return;
    onInspect?.();
    audio.play('letter_fold', .72);
  });
  return { detail, label, sector: report.sector };
}
