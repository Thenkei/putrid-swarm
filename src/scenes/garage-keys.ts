import { calmMotion } from '../engine/motion';
import { discover } from './scene-evidence';
import { audio } from '../engine/audio';
import type { App } from '../engine/app';
import { epicFlag, markEpic } from '../core/epics';
import { garageDrawerOpen, openGarageDrawer } from '../core/garage-drawer';
import { forceGarageKey, GARAGE_KEY_HOURS, garageModel, garageModels, hasTimeForGarageKey, takeGarageTracing, keyForGarageModel, tryGarageKey } from '../core/garage-ignition';
import { LOCATIONS } from '../core/data/locations';
import { clockLabel } from '../core/game';
import { garageRing, garageRingAfar, garageRingSlots, keyDrawing, keys, notebookPage } from './garage-key-art';
import { garageLock, type IgnitionResult } from './garage-lock';
import { compareKeys } from './garage-comparison';
import { assetUrl, warmPictures } from '../engine/assets';
import { el } from '../engine/dom';
import { line as L, S } from '../engine/i18n';
import { say } from '../engine/voice';
import { closeOnAnswer, closeSoftly } from '../engine/shade';
import closedDrawerArt from '../assets/garage-drawer-closed.webp';
import cartArt from '../assets/garage-key-cart.webp';
import pocketArt from '../assets/garage-key-pocket.webp';
import ringArt from '../assets/garage-key-ring.webp';
import './garage-keys.css';

// The plate is painted with the drawer open: its shut front is fetched with the scene, before the garage is ever shown.
if (typeof Image !== 'undefined') new Image().src = closedDrawerArt;

/** What the key has done is written under the close-up: it stays long enough to be read (ms). The button in focus leaves sooner. */
const OUTCOME_READ = 1700;

export type GarageFind = 'notebook' | 'pocket' | 'cart' | 'model';

function modelBadge(seed: number) {
  return el('span', { class: 'garage-frame-number', text: garageModels[garageModel(seed)]! });
}

function mopedProp(seed: number, inspect?: () => void) {
  const picture = el('img');
  picture.alt = '';
  const art = assetUrl('epic_moped_art');
  if (art) picture.src = art;
  const bike = inspect ? el('button', { class: 'garage-parked-moped', onClick: inspect }, [picture, modelBadge(seed)])
    : el('span', { class: 'garage-parked-moped' }, [picture, modelBadge(seed)]);
  if (inspect) bike.setAttribute('aria-label', L('Examiner la mob', 'Inspect the moped'));
  return el('div', { class: 'garage-moped-occlusion' }, [bike]);
}

export function parkedGarageMoped(app: App, inspect: () => void,
  /** Gérard is at his bench: the moped is looked at and left alone, and Hugo keeps his idea for later. */
  watched = false) {
  const caption = el('span', { class: 'garage-moped-memory',
    text: watched ? L('Pas sous son nez.', 'Not under his nose.') : S().voice.vo_moped_discovery });
  if (!watched && !epicFlag(app.state!, 'garageNoticed')) void audio.prepareSample('vo_moped_discovery');
  caption.id = 'garage-moped-memory';
  caption.hidden = true;
  const prop = mopedProp(app.state!.seed, () => {
    if (watched) {
      showCaption(true);
      return;
    }
    if (epicFlag(app.state!, 'garageNoticed')) {
      showCaption(false);
      inspect();
      return;
    }
    app.state = markEpic(app.state!, 'garageNoticed');
    app.save();
    showCaption(true);
    void audio.prepareSample('vo_moped_discovery').then(() => {
      if (caption.isConnected && !caption.hidden) say('vo_moped_discovery', { subtitle: false, interrupt: true });
    });
  });
  const bike = prop.querySelector('button')!;
  if (watched) caption.setAttribute('role', 'status');
  bike.setAttribute('aria-controls', caption.id);
  function showCaption(open: boolean) {
    caption.hidden = !open;
    bike.setAttribute('aria-expanded', String(open));
  }
  showCaption(false);
  bike.addEventListener('blur', () => showCaption(false));
  return el('div', { class: 'garage-moped-prop' }, [prop, caption]);
}

/** The drawer pushed shut, laid over the open one of the plate. `veil` is the dusk the canvas has drawn over the room. */
export function closedGarageDrawer(veil = 0) {
  const drawer = el('span', { class: 'garage-drawer-closed' });
  if (veil > 0) drawer.style.setProperty('--veil', veil.toFixed(3));
  return drawer;
}

/** The drawer of the plate on its way out from under the bench, over the cabinet as it stood while it was `shut`. */
function drawerSliding(shut: HTMLElement) {
  const sliding = el('span', { class: 'garage-drawer-sliding' }, [
    shut, shut.cloneNode(), el('span', { class: 'garage-drawer-way' }, [el('span', { class: 'garage-drawer-open' })]),
  ]);
  sliding.style.setProperty('--veil', shut.style.getPropertyValue('--veil') || '0');
  sliding.addEventListener('animationend', () => sliding.remove(), { once: true });
  return sliding;
}

/** Pulls the shut drawer open, and hands the focus to the notebook it shows. */
export function pullGarageDrawer(app: App, refresh: () => void) {
  const next = openGarageDrawer(app.state!);
  if (next === app.state) return;
  const shut = app.ui.querySelector<HTMLElement>('.place-art > .garage-drawer-closed');
  app.state = next;
  app.save();
  refresh();
  if (shut && !calmMotion()) app.ui.querySelector('.place-art')?.prepend(drawerSliding(shut));
  audio.play('bolt_slide', .3, .8);
  app.ui.querySelector<HTMLButtonElement>('.garage-key-spot[data-place="notebook"]')?.focus();
  app.toast(L('Tu tires le tiroir de l’établi. Un carnet, posé sur les clés plates.', 'You pull the bench drawer open. A notebook, lying on the spanners.'));
}

export function garageFinds(seed: number, held: number, inspect: (place: GarageFind) => void,
  /** A shut drawer hides the notebook: it is pulled open first, when there is nobody at the bench to see it done. */
  drawer: { readonly shut: boolean; readonly pull?: (() => void) | undefined } = { shut: false }) {
  const pull = drawer.pull;
  if (drawer.shut && pull) void audio.prepareSample('bolt_slide');
  // A close-up does not open on a bare ground, nor its keys on nothing.
  void warmPictures([pocketArt, cartArt, ringArt]);
  const inDrawer = !drawer.shut ? ['notebook'] as const : pull ? ['drawer'] as const : [];
  const buttons = ([...inDrawer, 'pocket', 'cart'] as const).map(place => {
    const label = place === 'drawer' ? L('Tiroir de l’établi', 'Workbench drawer')
      : place === 'notebook' ? L('Tiroir entrouvert de l’établi', 'Open workbench drawer')
      : place === 'pocket' ? L('Poche du bleu de travail', 'Coverall pocket') : L('Flanc de la servante', 'Side of the tool chest');
    const button = el('button', { class: 'garage-key-spot', data: { place }, onClick: () => place === 'drawer' ? pull?.() : inspect(place) });
    if (place === 'pocket' || place === 'cart') button.append(garageRingAfar(seed, place, held));
    button.setAttribute('aria-label', label);
    return button;
  });
  return el('div', { class: 'garage-finds' }, buttons);
}

export function garageView(plate: string | null | undefined, seed: number,
  /** The room as it stands: the first frames of a lean-in must not show an open drawer over a shut one. */
  drawerShut = false) {
  const scene = el('div', { class: 'garage-key-scene' }, [drawerShut ? closedGarageDrawer() : null, mopedProp(seed)]);
  if (plate) scene.style.backgroundImage = 'url("' + plate + '")';
  return scene;
}

export function searchGarageKeys(app: App, place: GarageFind, plate: string | undefined, canUnlock: boolean, refresh: () => void) {
  const state = app.state!;
  const seed = state.seed;
  const model = garageModel(seed);
  const held = epicFlag(state, 'garageHeldKey');
  const heading = place === 'model' ? L('La mob de Gérard', 'Gérard’s moped')
    : place === 'notebook' ? L('Le carnet de Gérard', 'Gérard’s notebook')
    : place === 'pocket' ? L('La poche du bleu de travail', 'The coverall pocket') : L('Le flanc de la servante', 'The side of the tool chest');
  const status = el('p', { class: 'garage-key-status' });
  status.setAttribute('role', 'status');
  const detail = el('div', { class: 'garage-key-detail', data: { view: place } });
  // This view only supplies the first frames of the lean-in. The playable garage stays underneath the dialog.
  const approach = garageView(plate, seed, !garageDrawerOpen(state));
  approach.setAttribute('aria-hidden', 'true');
  const frame = el('div', { class: 'garage-key-frame' }, [approach, detail]);
  const back = el('button', { class: 'btn', text: L('Reprendre la fouille', 'Keep searching'), onClick: () => closeSoftly(dialog) });
  const gallery = el('div', { class: 'garage-gallery' }, [el('div', { class: 'garage-photo' }, [frame])]);
  const inspection = el('div', { class: 'garage-inspection' }, [gallery]);
  const actions = el('div', { class: 'garage-key-actions' }, [back]);
  const title = el('h2', { text: heading });
  const dialog = el('dialog', { class: 'garage-key-dialog garage-workshop' }, [title, inspection, status, actions]);
  if (place === 'model' || epicFlag(state, 'garageModelRead')) {
    title.append(el('small', { text: L('Réservoir · ', 'Tank · ') + garageModels[model] }));
  }
  dialog.setAttribute('aria-label', heading);

  function remember(flag: string, value: number) {
    app.state = markEpic(app.state!, flag, value);
    app.save();
  }

  if (place === 'notebook') {
    const pages = el('div', { class: 'garage-key-pages' });
    garageModels.forEach((number, index) => {
      const key = keys[keyForGarageModel(seed, index)]!;
      const copy = el('button', { class: 'garage-key-sheet', onClick: () => {
        app.state = takeGarageTracing(app.state!, index);
        app.save();
        closeSoftly(dialog);
        app.toast(L('Calque emporté · ', 'Tracing taken · ') + number);
      } }, [notebookPage(seed, index)]);
      copy.setAttribute('aria-label', L('Prendre le calque du modèle ', 'Take the tracing for model ') + number + ' · ' + L(key.fr, key.en));
      pages.append(copy);
    });
    status.textContent = L('Choisis une empreinte à décalquer dans ton carnet.', 'Choose a rubbing to trace into your notebook.');
    detail.append(el('div', { class: 'garage-notebook-spread' }, [
      el('h3', { text: L('Doubles d’antivol', 'Spare steering keys') }), pages,
    ]));
  } else if (place === 'pocket' || place === 'cart') {
    discover(app, place === 'pocket' ? 'pocket' : 'hook');
    const comparison = compareKeys(app);
    inspection.append(comparison.paper);
    const tray = el('div', { class: 'garage-key-tray' });
    const ring = garageRing(seed, place, held, select);
    const slots = garageRingSlots(seed, place, held);
    let selected = slots[0]!.index;
    function select(index: number) {
      selected = index;
      comparison.show(index);
      for (const { slot, index: blade } of slots) {
        for (const button of gallery.querySelectorAll(`[data-slot="${slot}"]`)) {
          button.setAttribute('aria-pressed', String(blade === index));
        }
      }
    }
    for (const { slot, index } of slots) {
      const key = keys[index]!;
      const enlarged = el('button', { data: { slot: String(slot) }, onClick: () => select(index) }, [keyDrawing(key)]);
      const rejected = !!(epicFlag(state, 'garageRejectedKeys') & (1 << index));
      if (rejected) enlarged.classList.add('rejected');
      enlarged.setAttribute('aria-label', L(key.fr, key.en) + (rejected ? L(' · déjà essayée', ' · tried before') : ''));
      tray.append(enlarged);
    }
    detail.append(ring);
    gallery.append(tray);
    select(selected);
    const takeLabel = held ? L('Échanger les clés', 'Swap keys') : L('Prendre cette clé', 'Take this key');
    actions.append(el('button', { class: 'btn btn-primary garage-take-key', text: takeLabel, onClick: () => {
      closeOnAnswer(dialog, () => {
        remember('garageHeldKey', selected + 1);
        audio.play('chain', .28);
        refresh();
        app.toast(L('Tu décroches la clé.', 'You slip the key off the ring.'));
      }, () => app.ui.querySelector<HTMLButtonElement>(`[data-place="${place}"]`)?.focus());
    } }));
    status.textContent = held
      ? L('L’ancienne clé reprendra sa place sur son anneau.', 'Your previous key will go back on its ring.')
      : L('Choisis une clé pour examiner ses crans.', 'Select a key to inspect its cuts.');
  } else {
    if (!epicFlag(state, 'garageModelRead')) remember('garageModelRead', 1);
    const portrait = el('div', { class: 'garage-model-portrait' }, [modelBadge(seed)]);
    portrait.setAttribute('role', 'img');
    portrait.setAttribute('aria-label', L('Modèle ', 'Model ') + garageModels[model]);
    detail.append(portrait);
    status.textContent = L('Les lettres chromées du réservoir brillent encore sous la poussière.', 'The chrome lettering on the tank still shines through the dust.');
    if (epicFlag(state, 'garageStarterBroken')) {
      status.textContent = L('Le démarreur est cassé. La mob restera au garage.', 'The starter is broken. The moped is staying here.');
    } else if (keys[held - 1] && canUnlock) {
      const comparison = compareKeys(app);
      inspection.append(comparison.paper);
      comparison.show(held - 1);
      const lock = garageLock(keys[held - 1]!);
      detail.append(lock.view);

      function showIgnition(result: IgnitionResult, afterClose?: () => void) {
        lock.show(result);
        if (!afterClose) return;
        // The outcome is already saved. Leaving during the insert still gets the same follow-up.
        dialog.addEventListener('close', afterClose, { once: true });
        const turned = calmMotion() ? [] : lock.view.getAnimations({ subtree: true }).map(animation => animation.finished);
        void Promise.allSettled([...turned, new Promise(done => setTimeout(done, OUTCOME_READ))]).then(() => {
          if (dialog.open) closeSoftly(dialog);
        });
      }

      const retry = epicFlag(state, 'garageRejectedKeys') & (1 << (held - 1));
      const verb = retry ? L('Réessayer', 'Retry') : L('Essayer', 'Try');
      const attempt = el('button', { class: 'btn btn-primary garage-try-key', disabled: !hasTimeForGarageKey(state),
        text: verb + ' · ' + GARAGE_KEY_HOURS * 60 + ' min', onClick: () => {
        const trial = tryGarageKey(app.state!);
        if (trial.result === 'unavailable') return;
        app.state = trial.state;
        app.save();
        refresh();
        attempt.remove();
        if (trial.result !== 'started') {
          comparison.show(held - 1);
          audio.play('radio_knob', .4);
          showIgnition(trial.result);
          if (trial.result === 'resists') {
            status.textContent = L('La clé coince. Si tu forces, tu perds la mob.', 'The key sticks. Force it and you lose the moped.');
            const force = el('button', { class: 'btn btn-danger garage-force-key', disabled: true,
              text: L('Forcer et casser le démarreur', 'Force and break starter'), onClick: () => {
              app.state = forceGarageKey(app.state!);
              app.save();
              refresh();
              force.remove();
              audio.play('chain_snap', .28);
              status.textContent = L('Le démarreur est cassé. La mob restera au garage.', 'The starter is broken. The moped is staying here.');
              back.focus();
              showIgnition('broken', () => app.toast(L('Démarreur cassé. La mob restera ici.', 'Starter broken. The moped stays here.'), 'error'));
            } });
            // The same spot just held Try. Don't turn a double tap into a broken starter,
            // even with the ignition animation disabled by reduced motion.
            actions.append(force);
            const unlock = window.setTimeout(() => { force.disabled = false; }, 600);
            dialog.addEventListener('close', () => clearTimeout(unlock), { once: true });
            back.textContent = L('Retirer la clé', 'Withdraw key');
          } else {
            status.textContent = L('La clé bute. Tu la retires. Une demi-heure de perdue.', 'It catches. You pull it out. Half an hour gone.');
          }
          back.focus();
          return;
        }
        audio.play('radio_knob', .62);
        status.textContent = L('L’antivol cède. Le guidon est libre.', 'The lock gives. The handlebars are free.');
        back.focus();
        showIgnition('started', () => {
          app.ui.querySelector<HTMLButtonElement>('.garage-load-button')?.focus({ preventScroll: true });
        });
      } });
      actions.append(attempt);
      if (attempt.disabled) {
        status.textContent = L('Trop tard pour essayer la clé et rentrer avant la nuit.', 'Too late to try the key and get home before dark.');
      } else {
        const arrival = state.hoursLeft - GARAGE_KEY_HOURS - LOCATIONS.garage.travelHours;
        const goal = state.outing?.yardMinutes;
        status.textContent = L('Retour après l’essai à ', 'Home after test at ') + clockLabel(arrival);
        if (goal !== undefined) {
          status.append(L(' · objectif ', ' · target ') + clockLabel(goal / 60));
          if (arrival * 60 < goal) status.append(L(' (retard)', ' (late)'));
        }
      }
    }
  }
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  app.ui.append(dialog);
  dialog.showModal();
}
