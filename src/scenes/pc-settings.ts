import { DEVICE_TYPE_IDS, SECTOR_IDS } from '../core/types';
import { bindings, buildKeys, cameraKeys, capture, conflict, dayActions, dayKey, defaults, nightActions, nightLabel,
  saveBindings, trapKeys, type Action, type DayAction, type NightAction } from '../engine/bindings';
import { el, keepTab } from '../engine/dom';
import { line as L, S } from '../engine/i18n';
import { alertLabel, hearKey, trapKeyLabels } from '../engine/keys';
import { getReadability, setReadability } from '../engine/readability';
import { closeSoftly } from '../engine/shade';
import './pc-settings.css';

function actionName(action: Action) {
  switch (action) {
    case 'map': return L('Carte du village', 'Village map');
    case 'notebook': return L('Carnet', 'Notebook');
    case 'flip': return S().day.flip;
    case 'rotate': return L('Tourner la défense', 'Rotate defense');
    case 'boot': return L('Coffre', 'Boot');
    case 'supplies': return L('Matériaux à trouver', 'Repair supplies');
    case 'alert': return L('Suivre l’alerte', 'Follow alert');
  }
  const i = Number(action.at(-1)) - 1;
  if (action.startsWith('build')) return S().device[DEVICE_TYPE_IDS[i]!].name;
  if (action.startsWith('cam')) return S().sector[SECTOR_IDS[i]!];
  return L('Piège ', 'Trap ') + (i + 1);
}

function keyName(action: Action) {
  if (action === 'alert') return alertLabel();
  if (action.startsWith('trap')) return trapKeyLabels()[Number(action.at(-1)) - 1]!;
  if (action.startsWith('cam')) return nightLabel(action as NightAction);
  return dayKey(action as DayAction);
}

export const preferencesName = () => L('Écran et touches', 'Display & keys');

export function openPreferences() {
  const panel = el('dialog', { class: 'pc-settings' });
  panel.setAttribute('aria-label', preferencesName());
  const close = el('button', { class: 'pc-close', onClick: () => closeSoftly(panel) }, [
    L('Retour', 'Back'), el('kbd', { text: L('Échap', 'Esc') }),
  ]);
  const pages = [L('Affichage', 'Display'), L('Journée', 'Day keys'), L('Défense de nuit', 'Night keys')];
  let page = 0;
  let listening: Action | null = null;
  let confirmReset = false;
  const tabs = pages.map((label, index) => el('button', { text: label, data: { page: String(index) }, onClick: () => {
    page = index;
    draw();
    tabs[index]?.focus();
  } }));
  const main = el('div', { class: 'pc-sheet' });
  const status = el('div', { class: 'pc-status' });
  status.setAttribute('role', 'status');
  const reset = el('button', { class: 'pc-reset', onClick: () => {
    if (!confirmReset) {
      draw();
      confirmReset = true;
      reset.textContent = L('Confirmer', 'Confirm');
      status.textContent = L('Rétablir les réglages de cette page ?', 'Restore defaults for this page?');
      return;
    }
    if (!page) setReadability({ size:'normal', contrast:false, reduceMotion:false });
    else {
      const next = { ...bindings() };
      for (const action of page === 1 ? dayActions : nightActions) delete next[action];
      saveBindings(next);
    }
    draw();
  } });
  panel.append(el('header', {}, [el('h2', { text: preferencesName() }), close]), el('nav', {}, tabs),
    main, el('footer', {}, [status, reset]));

  function bind(action: Action) {
    const button = el('button', { class: 'pc-bind', data: { action }, onClick: () => {
      const wasListening = listening === action;
      draw(wasListening ? null : action);
      focusAction(action);
    } }, [actionName(action), el('kbd', { text: listening === action ? '…' : keyName(action) })]);
    button.setAttribute('aria-pressed', String(listening === action));
    button.classList.toggle('changed', !!bindings()[action]);
    return button;
  }

  function focusAction(action: Action) {
    main.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)?.focus({ preventScroll:true });
  }

  function display() {
    const prefs = getReadability();
    const setting = (id: string, label: string, value: string, active: boolean, change: () => void) => {
      const toggle = el('button', { class:'pc-setting', data: { pref:id }, onClick: () => {
        change();
        draw();
        main.querySelector<HTMLButtonElement>(`[data-pref="${id}"]`)?.focus();
      } }, [label, el('span', { text:value })]);
      toggle.setAttribute('aria-pressed', String(active));
      return toggle;
    };
    const large = prefs.size === 'large';
    const preview = el('aside', { class:'pc-sample' }, [
      el('small', { text:L('Aperçu', 'Preview') }),
      el('strong', { text:S().map.title }),
      el('span', { text:L('Retour au refuge', 'Home by') }), el('time', { text:'18:30' }),
    ]);
    main.replaceChildren(el('div', { class: 'pc-display' }, [
      setting('size', L('Taille du texte', 'Text size'), large ? L('Grande', 'Large') : L('Normale', 'Standard'), large,
        () => setReadability({ size:large ? 'normal' : 'large' })),
      setting('contrast', L('Contraste', 'Contrast'), prefs.contrast ? L('Élevé', 'High') : L('Normal', 'Standard'), prefs.contrast,
        () => setReadability({ contrast:!prefs.contrast })),
      setting('motion', L('Animations', 'Motion'), prefs.reduceMotion ? L('Réduites', 'Reduced') : L('Système', 'System'), prefs.reduceMotion,
        () => setReadability({ reduceMotion:!prefs.reduceMotion })),
    ]), preview);
  }

  function draw(record: Action | null = null) {
    listening = record;
    confirmReset = false;
    reset.textContent = L('Par défaut', 'Reset page');
    tabs.forEach((button, i) => button.setAttribute('aria-pressed', String(page === i)));
    main.dataset.page = String(page);
    if (!page) display();
    else {
      const group = (name: string, actions: readonly Action[]) => el('section', {}, [
        el('h3', { text:name }), ...actions.map(bind),
      ]);
      if (page === 1) main.replaceChildren(
        group(L('Cour et fouilles', 'Yard and searches'), ['map','notebook','flip','rotate','boot','supplies']),
        group(L('Construction', 'Build'), buildKeys));
      else main.replaceChildren(
        group(L('Caméras', 'Cameras'), [...cameraKeys, 'alert']),
        group(L('Pièges manuels', 'Manual traps'), trapKeys));
    }
    status.replaceChildren(...(record ? [el('span', { text: L('Appuyez sur une touche · Échap pour annuler', 'Press a key · Esc to cancel') })]
      : page ? [el('span', { text:L('Choisissez une commande à modifier.', 'Select a control to rebind.') })]
      : [el('kbd', { text:'F1' }), el('span', { text:L('Maintenir pour voir les commandes', 'Hold to see current controls') })]));
  }

  panel.addEventListener('keydown', event => {
    event.stopPropagation();
    // Reset and Confirm share a button. Holding Enter must not activate both.
    if (event.repeat && event.key === 'Enter') {
      event.preventDefault();
      return;
    }
    if (event.code === 'Escape') {
      event.preventDefault();
      if (event.repeat) return;
      const origin = listening;
      if (origin || confirmReset) {
        draw();
        if (origin) focusAction(origin);
      } else closeSoftly(panel);
      return;
    }
    if (event.key === 'Tab') {
      if (listening) event.preventDefault();
      else keepTab(panel, event);
      return;
    }
    if (listening) {
      event.preventDefault();
      if (event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
      const action = listening;
      const binding = capture(action, event.code, event.key);
      if (!binding) {
        status.textContent = L('Touche réservée. Essayez une autre lettre.', 'Reserved key. Try another letter.');
        return;
      }
      const taken = conflict(bindings(), action, binding);
      if (taken) {
        status.textContent = L('Déjà utilisée pour ', 'Already used for ') + actionName(taken);
        return;
      }
      hearKey(event.code, event.key);
      const next = { ...bindings() };
      if (binding.key === defaults[action]) delete next[action];
      else next[action] = binding;
      const saved = saveBindings(next);
      draw();
      focusAction(action);
      status.textContent = actionName(action) + ' · ' + keyName(action) + (saved ? '' : L(' (session seule)', ' (session only)'));
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || !(event.target instanceof HTMLButtonElement)) return;
    const origin = event.target;
    if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
      event.preventDefault();
      if (origin.dataset.pref) origin.click();
      else tabs[(page + (event.code === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length]?.click();
    } else if (event.code === 'ArrowUp' || event.code === 'ArrowDown') {
      event.preventDefault();
      const list = [tabs[page]!, ...main.querySelectorAll('button'), reset, close];
      list[(list.indexOf(origin) + (event.code === 'ArrowUp' ? -1 : 1) + list.length) % list.length]?.focus();
    }
  });
  panel.addEventListener('close', () => panel.remove(), { once:true });
  draw();
  document.body.append(panel);
  panel.showModal();
  tabs[0]?.focus();
}
