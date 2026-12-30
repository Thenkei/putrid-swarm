import { SEARCH_HOURS } from '../core/data/locations';
import { units } from '../core/encounters';
import { clockLabel } from '../core/game';
import { LURE_MINUTES, NOISE_PER_LOST_SEARCH, noiseLosses } from '../core/street-noise';
import type { SearchReview } from '../core/search-review';
import type { Cost } from '../core/types';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, fmt, line as L, S } from '../engine/i18n';
import { costLine, shellChip } from './common';
import { windowView } from './search-stories';
import './search-review.css';

export type ReviewActions = ({
  practice: Pick<SearchReview, 'spent' | 'noise'> & { street?: number; divertedAt?: number; retry?: boolean; info?: string };
} | {
  report: SearchReview;
  confirm: (home: number, proceed: () => void) => boolean;
  cover: () => void;
  leave: () => void;
}) & { lure?: () => ReviewActions | null };

export function haulMarks(haul: { kept: Cost; shells: number }) {
  const supplies = units(haul.kept);
  return el('span', { class: 'cost' }, [
    supplies ? costLine(haul.kept, undefined, '+') : null,
    haul.shells ? shellChip('+' + haul.shells) : null,
    !supplies && !haul.shells ? '+0' : null,
  ]);
}

function returnTime(option: SearchReview['now'], report: SearchReview) {
  const late = option.margin !== null && option.margin < 0 ? '+' + durationLabel(-option.margin / 60) : '';
  const work = !option.enoughTime && report.now.enoughTime ? L('Travaux écourtés', 'Less repair time') : '';
  const warning = [late, work].filter(Boolean).join(' · ');
  return el('span', { class: 'review-time' + (warning ? ' late' : '') }, [
    el('b', { text: clockLabel(option.home) }), warning ? el('small', { text: warning }) : null,
  ]);
}

/** Replace the spent puzzle with its consequences. The room photograph and
 * the noise meter belong to the same visit, including the record throw. */
export function showSearchReview(root: HTMLElement, photo: HTMLElement, name: string, message: string, advice: string,
  retry: () => void, back: () => void, inspect: () => void, actions: ReviewActions) {
  const practice = 'practice' in actions;
  const report = practice ? undefined : actions.report;
  const bill = practice ? actions.practice : actions.report;
  const s = S();
  const heading = el('h2', { text: name });
  heading.tabIndex = -1;
  const spent = bill.spent;
  const street = bill.street ?? bill.noise;
  const rang = bill.divertedAt === street;
  const lost = report?.lost ?? (rang ? 0 : noiseLosses(street) - noiseLosses(street - bill.noise));
  const charge = el('strong', { class: 'search-cost paid', text: fmt(s.scavenge.spent, { duration: durationLabel(spent) }) });
  const loss = lost ? fmt(L('−{n} {n:fouille|fouilles}', '−{n} {n:search|searches}'), { n: lost }) : '';
  // The noise that costs a search fills the gauge. It is empty again from the next one: shown so here, it read as silence.
  const level = street % NOISE_PER_LOST_SEARCH || (lost ? NOISE_PER_LOST_SEARCH : 0);
  const noise = el('span', { class: 'review-noise', title: s.streetNoise.hint }, [
    s.streetNoise.label + ' +' + bill.noise + ' ',
    el('b', { text: '●'.repeat(level) + '○'.repeat(NOISE_PER_LOST_SEARCH - level) }),
    loss ? ' · ' + loss : '',
  ]);
  const stamp = el('div', { class: 'review-stamp' }, [charge, noise]);
  const inspectButton = el('button', { class: 'review-inspect', text: L('Revoir le geste', 'Review attempt'), onClick: inspect });
  inspectButton.setAttribute('aria-keyshortcuts', 'H ?');
  const art = el('aside', { class: 'review-photo' }, [windowView(photo.dataset.place, street, bill.divertedAt), inspectButton, stamp]);
  if (photo.dataset.light) art.dataset.light = photo.dataset.light;
  art.style.backgroundImage = photo.style.backgroundImage;
  art.style.backgroundPosition = photo.style.backgroundPosition;
  const detail = photo.querySelector('.salvage-detail');
  if (detail) art.prepend(detail.cloneNode());
  const reason = el('p', { class: 'review-message', text: message });
  reason.setAttribute('role', 'status');
  const stop = !report || report.retry ? '' : report.lure ? L('Ils bloquent la fenêtre.', 'They’re at the window.')
    : report.stop === 'escorted' ? s.loc.escorted
    : report.stop === 'noise' ? s.streetNoise.tooLoud : s.loc.noTime;

  const choices = el('div', { class: 'review-options' });
  const add = (kind: string, label: string, detail: string | HTMLElement | null, action: () => void, option?: SearchReview['now']) => {
    const button = el('button', { class: 'review-option salvage-' + kind, onClick: event => {
      if (!button.isConnected || button.disabled || event.detail > 1) return;
      const proceed = () => {
        if (!button.isConnected || button.disabled) return;
        button.disabled = true;
        action();
      };
      // Check the projected return before closing the review. Cancelling
      // leaves every offer available, including the ten-minute diversion.
      if (!practice && option && option.cost > 0 && !actions.confirm(option.home, proceed)) return;
      proceed();
    } }, [
      el('span', { class: 'review-offer' }, [
        el('strong', { class: kind === 'retry' ? 'search-return' : '', text: label }),
        typeof detail === 'string' ? el('small', { text: detail }) : detail,
      ]),
      option && report ? returnTime(option, report) : null,
    ]);
    if (kind === 'retry' && practice) button.setAttribute('aria-keyshortcuts', 'R');
    choices.append(button);
  };

  if (practice ? actions.practice.retry !== false : report?.retry) {
    const haul = report?.reduced;
    const gains = haul ? el('small', { class: 'review-haul' }, [
      haul.loaded ? L('Avec la mob si réussi', 'If solved with moped') : L('Lot réduit en cas de succès', 'Reduced haul if solved'),
      haulMarks(haul),
    ]) : null;
    add('retry', practice ? L('Rejouer la même donne', 'Try this deal again')
      : s.scavenge.ifRetry + durationLabel(report?.retry?.cost ?? SEARCH_HOURS), gains, retry, report?.retry ?? undefined);
  }
  if (actions.lure) {
    const wind = actions.lure;
    add('lure', L('Les éloigner', 'Draw them away') + ' · ' + durationLabel(LURE_MINUTES / 60),
      L('+1 fouille · une fois par visite', '+1 search · once per visit'), () => {
        const next = wind();
        if (!next) return;
        audio.play('alarm_clock', .7);
        showSearchReview(root, photo, name, message, advice, retry, back, inspect, next);
      }, report?.lure ?? undefined);
  }
  if (!practice && report?.cover) {
    add('cover', s.stashCover.target + ' · ' + durationLabel(report.cover.cost),
      L('Moins de risques de pillage', 'Less likely to be looted'), actions.cover, report.cover);
  }
  if (!practice && report?.canLeave) add('home', s.loc.leave, null, actions.leave, report.now);

  const aim = report?.target === undefined ? '' : L('Objectif ', 'Target ') + clockLabel(report.target / 60);
  const banner = el('div', { class: 'review-columns' }, [
    el('span', { text: aim || L('Suite de la visite', 'Next move') }),
    el('span', { text: L('Retour prévu', 'Home at') }),
  ]);
  const status = report && !report.now.enoughTime ? L('Trop tard pour tout réparer.', 'Too late for all repairs.') : '';
  const covered = report?.covered ? s.stashCover.intact : '';
  const diverted = rang ? L('Ils s’éloignent. +1 fouille.', 'They turn away. +1 search.') : '';
  const note = [diverted, stop, covered, status].filter(Boolean).join(' ');
  const info = practice ? actions.practice.info : undefined;
  const summary = note || info ? el('p', { class: 'review-stop' }, [
    note, info && note ? el('br') : null, info || null,
  ]) : null;
  const backButton = el('button', { class: 'salvage-back', text: practice ? L('Retour au carnet', 'Back to practice')
    : L('Rester sur place', 'Back to the room'), onClick: back });
  root.replaceChildren(el('section', { class: 'search-review' }, [
    art, el('div', { class: 'review-page' }, [
      heading, reason, choices.querySelector('.salvage-retry') && el('p', { class: 'review-advice', text: advice }), summary,
      report && choices.childElementCount ? banner : null, choices,
    ]), backButton,
  ]));
  root.setAttribute('aria-label', name + ' · ' + charge.textContent);
  if (diverted) heading.setAttribute('aria-label', name + '. ' + diverted);
  // A held Enter must never pay for another attempt or start the car.
  heading.addEventListener('keydown', event => {
    if (event.key === 'Tab') {
      event.preventDefault();
      if (event.shiftKey) backButton.focus();
      else inspectButton.focus();
    }
  });
  heading.focus({ preventScroll: true });
}
