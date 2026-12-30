// The town hall siren as the day shows it (core/siren.ts): the Wednesday test heard at noon wherever Hugo is, and the
// card that opens at the town hall once the box's circuit is mended. The box on the desk is a painted view like the
// rooms of the house (scenes/refuge-room.ts); the night's page is in core/beats.ts.

import { hearSirenTest, SIREN_TEST_DAY, SIREN_TEST_HOURS_LEFT, sirenTestDue } from '../core/siren';
import type { App } from '../engine/app';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L, S } from '../engine/i18n';
import { say, subtitleActive } from '../engine/voice';
import { closeSoftly } from '../engine/shade';
import sirenBox from '../assets/siren-box.webp';
import { discover } from './scene-evidence';
import './seal-rack.css';
import './siren-box.css';

/** Seconds one cycle of the siren's sound lasts: Hugo speaks once it has wound down. */
const CYCLE_SECONDS = 1.5;
/** How long his line waits for a paper being read or a line being said, before it is given up. */
const LINE_PATIENCE_SECONDS = 45;

/**
 * Called by every scene of the day as it draws (yard, map, place): the first picture after noon on day 4 sounds one
 * cycle, then Hugo's line, subtitled. Nothing else is shown, and nothing moves: it is the one noise nobody goes to.
 * His line waits out a paper open over the screen (its subtitle would be behind it) and whatever he is already saying.
 */
export function soundNoonTest(app: App): void {
  const state = app.state;
  if (!state || !sirenTestDue(state)) return;
  app.state = hearSirenTest(state);
  app.save();
  // An old save or a long drive may land well after the noon test.
  // The town hall lead remains in the notebook without a second noon.
  if (state.hoursLeft < SIREN_TEST_HOURS_LEFT - .5 - 1e-9) return;
  audio.play('siren_test');
  void audio.prepareSample('vo_siren_noon');
  const seed = state.seed;
  let waited = 0;
  const speak = (): void => {
    const now = app.state;
    // The day went on without him saying it (night fell, another run was loaded): the line is dropped, the note stays.
    if (!now || now.seed !== seed || now.day !== SIREN_TEST_DAY || now.phase !== 'day') return;
    // A quick departure can leave the timer running over a road conversation.
    // Wait for a clear beat even when muted. Never speak over the choices.
    if (app.ui.inert || audio.speaking || subtitleActive()
      || document.querySelector('dialog[open], .travel-hud, .road-talk, .crossing-card, .shutter')) {
      if (waited < LINE_PATIENCE_SECONDS) {
        waited += 0.4;
        window.setTimeout(speak, 400);
      }
      return;
    }
    say('vo_siren_noon');
  };
  window.setTimeout(speak, CYCLE_SECONDS * 1000);
}

/** The typed notice has two headings: each starts its own block, as on the sheet. */
const noticeBlocks = (notice: string): string[] => notice.split(/(?<=\. )(?=\p{Lu}{4,}\. )/u);

/**
 * The find at the town hall, in place of a line telling the player what to do: what the box is, the notice under its
 * lid and the Mayor's hand in its margin, then Hugo's thought, written under them (the subtitle band is behind the
 * card). The notebook takes the notice down under the Mayor's name. It says nothing of what to do with it.
 */
export function openSirenFind(app: App, closed: () => void): void {
  const s = S().siren;
  discover(app, 'sirenNotice');
  const art = el('img');
  art.src = sirenBox;
  art.alt = '';
  const take = el('button', { class: 'btn btn-primary', text: s.card.take, onClick: () => closeSoftly(dialog) });
  const dialog = el('dialog', { class: 'seal-dialog seal-reveal-dialog siren-find' }, [
    el('p', { class: 'siren-find-kicker', text: s.title }),
    el('h2', { text: s.card.name }),
    el('figure', { class: 'siren-find-art' }, [art]),
    el('p', { class: 'seal-caption', text: s.card.box }),
    el('blockquote', { class: 'siren-notice' }, noticeBlocks(s.card.notice).map(text => el('p', { text }))),
    el('p', { class: 'seal-caption siren-find-hand', text: s.card.hand }),
    el('p', { class: 'seal-caption siren-find-said', text: L('« ', '“') + S().voice.vo_siren_idea + L(' »', '”') }),
    el('div', { class: 'seal-actions' }, [take]),
  ]);
  dialog.setAttribute('aria-label', s.card.name);
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('close', () => { dialog.remove(); closed(); }, { once: true });
  app.ui.append(dialog);
  dialog.showModal();
  take.focus({ preventScroll: true });
  audio.play('loot');
  void audio.prepareSample('vo_siren_idea').then(() => {
    if (dialog.isConnected && dialog.open) say('vo_siren_idea', { interrupt: true, subtitle: false });
  });
}
