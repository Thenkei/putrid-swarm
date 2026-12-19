import { REACHABLE_ENDINGS, type EndingId } from '../core/endings';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { fmt, line as L, S } from '../engine/i18n';
import { endingsTally, seenEndings } from '../engine/progress';
import './ending-album.css';
import { endingNames } from './escape-story';

function captions(): Record<EndingId, string> {
  const { end, orchard, shed, radio } = S();
  const escape = endingNames();
  return {
    'orchard.spared': L('Le lapin dans la brume', 'The rabbit in the mist'),
    'orchard.maimed': orchard.ending.maimed.title,
    'orchard.throat': end.fate.throat.title,
    'orchard.turned': end.fate.turned.title,
    'orchard.bled': end.fate.bled.title,
    'shed.freed': shed.ending.freed.title,
    'shed.finished': shed.ending.finished.title,
    'shed.chained': shed.ending.chained.title,
    'shed.emptied': shed.ending.emptied.title,
    'shed.bitten': end.fate.bitten.title,
    'radio.trusted': radio.ending.trusted.title,
    'radio.bargained': radio.ending.bargained.title,
    'radio.lied': radio.ending.lied.title,
    'radio.refused': radio.ending.refused.title,
    'radio.silence': radio.ending.silence.title,
    'radio.off': radio.ending.off.title,
    'finale.desk': end.lostTitle,
    'finale.rampage': '',
    'finale.dawn': end.dawn.title,
    'finale.chord': L('Le dernier accord', 'The last chord'),
    'moon.outside': end.fate.outside.title,
    'moon.parents': end.fate.werewolves.title,
    'town.lift': end.fate.lift.title,
    'town.horn': end.fate.horn.title,
    'town.charred': end.fate.charred.title,
    'escape.detour': escape.detour,
    'escape.cold': escape.cold,
    'escape.bus': escape.bus,
    'escape.survivors': escape.survivors,
    'escape.sunday': escape.sunday,
  };
}

/** Unknown endings have no caption, even to screen readers. Nothing here loads a campaign. */
export function albumButton(place: 'crt' | 'end'): HTMLButtonElement | null {
  const { seen, total } = endingsTally();
  if (!seen && place === 'crt') return null;
  const count = fmt(place === 'crt' ? S().title.endings : S().end.seen, { n: seen, total });
  const button = el('button', { class: place === 'crt' ? 'crt-endings' : 'end-seen', text: count, onClick: () => {
    const known = seenEndings();
    const names = captions();
    const list = el('ol', {}, REACHABLE_ENDINGS.map((id, i) => {
      const found = known.includes(id);
      return el('li', { class: found ? 'seen' : '' }, [
        el('b', { text: String(i + 1).padStart(2, '0') }),
        el('span', { text: found ? names[id] : '···' }),
      ]);
    }));
    const dialog = el('dialog', { class: 'ending-album' }, [
      el('header', {}, [el('h2', { text: count }), el('button', {
        class: 'btn', text: S().title.back, onClick: () => dialog.close(),
      })]), list,
    ]);
    dialog.setAttribute('aria-label', count);
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    dialog.addEventListener('keydown', event => event.stopPropagation());
    document.body.append(dialog);
    dialog.showModal();
    audio.play('letter_fold');
  } });
  button.setAttribute('aria-haspopup', 'dialog');
  return button;
}
