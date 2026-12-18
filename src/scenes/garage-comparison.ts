import { epicFlag } from '../core/epics';
import { garageModels, garageTracings, keyForGarageModel, takeGarageTracing } from '../core/garage-ignition';
import type { App } from '../engine/app';
import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import { keyDrawing, keys } from './garage-key-art';

/** Visual comparison only. Neither selecting a key nor moving the tracing tests the lock. */
export function compareKeys(app: App) {
  const state = app.state!;
  const copies = garageTracings(state);
  const tabs = el('div', { class: 'garage-tracings' });
  const paper = el('div', { class: 'garage-key-paper' });
  const impression = el('div', { class: 'garage-impression' });
  const brass = el('div', { class: 'garage-brass' });
  const drawings = el('div', { class: 'garage-blades' }, [impression, brass]);
  const rejected = el('strong', { text: L('Déjà essayée', 'Tried before') });
  rejected.setAttribute('role', 'status');
  paper.append(tabs, drawings, rejected);

  function chooseTracing(model: number) {
    const key = keys[keyForGarageModel(state.seed, model)]!;
    impression.replaceChildren(keyDrawing(key, true));
    impression.setAttribute('role', 'img');
    impression.setAttribute('aria-label', garageModels[model] + ' · ' + L(key.fr, key.en));
    for (const tab of tabs.children) tab.setAttribute('aria-pressed', String(tab.textContent === garageModels[model]));
  }

  garageModels.forEach((number, model) => {
    if (!(copies & (1 << model))) return;
    const tab = el('button', { text: number, onClick: () => {
      chooseTracing(model);
      app.state = takeGarageTracing(app.state!, model);
      app.save();
    } });
    tab.setAttribute('aria-label', L('Calque ', 'Tracing ') + number);
    tabs.append(tab);
  });
  const last = epicFlag(state, 'garageTracing') - 1;
  const first = garageModels.findIndex((_, i) => copies & (1 << i));
  if (first >= 0) {
    chooseTracing(last >= 0 && garageModels[last] && (copies & (1 << last)) ? last : first);
    const toggle = el('button', { class: 'garage-overlay-key', text: L('Superposer', 'Overlay'), onClick: () => {
      const together = drawings.classList.toggle('together');
      toggle.setAttribute('aria-pressed', String(together));
      toggle.textContent = together ? L('Séparer', 'Separate') : L('Superposer', 'Overlay');
    } });
    toggle.setAttribute('aria-pressed', 'false');
    paper.append(toggle);
  } else {
    impression.remove();
    tabs.replaceWith(el('span', { text: L('Aucun calque dans mon carnet', 'No tracing in my notebook') }));
  }

  function show(index: number) {
    const key = keys[index]!;
    brass.replaceChildren(keyDrawing(key));
    brass.setAttribute('role', 'img');
    brass.setAttribute('aria-label', L('Clé · ', 'Key · ') + L(key.fr, key.en));
    rejected.hidden = !(epicFlag(app.state!, 'garageRejectedKeys') & (1 << index));
  }
  return { paper, show };
}
