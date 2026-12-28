import type { Direction, YardHistory } from '../core/yard-history';
import { RESOURCE_IDS, type GameState } from '../core/types';
import { clockLabel } from '../core/game';
import { el } from '../engine/dom';
import { S } from '../engine/i18n';

type Change = NonNullable<ReturnType<YardHistory['peek']>>;

export function workLabel({ entry, state }: Change, action: 'work' | 'undone' | 'redone') {
  const s = S();
  const { work, before, after } = entry;
  let subject: string;
  if ('type' in work) {
    const count = after.yard.devices.length - before.yard.devices.length;
    subject = s.device[work.type].name + (count > 1 ? ' × ' + count : '');
  } else {
    const target = work.target;
    const name = typeof target === 'number' ? '× ' + target : { ...s.sector, ...s.device, house: s.day.house }[target];
    subject = typeof name === 'string' ? name : name.name;
  }
  return [s.day[action][work.kind], subject, clockLabel(state.hoursLeft)].join(' · ');
}

export function workControls(state: GameState, history: YardHistory, run: (direction: Direction) => void) {
  const s = S();
  const buttons = (['undo', 'redo'] as const).map(direction => {
    const next = history.peek(state, direction);
    const undo = direction === 'undo';
    const name = s.day[direction];
    const changes = next ? RESOURCE_IDS.flatMap(id => {
      const n = next.state.inventory[id] - state.inventory[id];
      return n ? [(n > 0 ? '+' : '−') + Math.abs(n) + ' ' + (Math.abs(n) === 1 ? s.resOne[id] : s.res[id].toLowerCase())] : [];
    }) : [];
    const title = next ? [name, workLabel(next, 'work'), ...changes].join(' · ') :
      undo ? s.err.nothing_to_undo : s.day.redoNone;
    const arrow = el('span', { html: '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 4 3 9l5 5M3 9h11a6 6 0 0 1 0 12h-2"/></svg>' });
    const button = el('button', { class: 'btn', data: { work: direction }, disabled: !next,
      title, onClick: () => run(direction) }, [arrow, name]);
    button.setAttribute('aria-label', next ? title : name);
    button.setAttribute('aria-keyshortcuts', undo ? 'Backspace Control+Z Meta+Z' : 'Control+Y Control+Shift+Z Meta+Shift+Z');
    return button;
  });
  return el('div', { class: 'tool-row undo-build' }, buttons);
}
