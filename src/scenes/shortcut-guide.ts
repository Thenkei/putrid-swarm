import { buildRow, cameraRow, dayKey } from '../engine/bindings';
import { el } from '../engine/dom';
import { line as L, S } from '../engine/i18n';
import { alertLabel } from '../engine/keys';
import './shortcut-guide.css';

// Read the current controls once on press. Overlays take precedence over the
// scene beneath them, including the notebook inside the night pause menu.
type Row = [string, string] | false;
type Guide = [string, ...Row[]];

// Only the current puzzle's gestures belong on the sheet. A solved board
// or a post-search review no longer accepts those inputs.
function puzzleKeys(board: Element | null): Row[] {
  if (!board?.querySelector('button:enabled,input:enabled')) return [];
  const space = S().night.space;
  const move: Row = ['← ↑ ↓ →', L('Se déplacer', 'Move')];
  if (board.matches('.board-stack')) return [
    [space, L('Maintenir une pièce', 'Hold a piece')], ['↑ ↓', L('Parcourir la pile', 'Follow the stack')]];
  if (board.matches('.board-pins')) return [
    ['← →', L('Choisir une goupille', 'Select a pin')], [space, L('Maintenir', 'Hold')], ['↓ / ↑', L('Caler ou lever', 'Brace or lift')]];
  if (board.matches('.board-rings')) return [
    ['← →', L('Choisir une bague', 'Select a ring')], ['↑ ↓', L('Tourner', 'Turn')], ['R', L('Frotter', 'Rub')]];
  if (board.matches('.board-circuit')) return [move, ['Home / End', L('Aller aux extrémités', 'Jump to either end')],
    !!board.querySelector('[aria-keyshortcuts~="Backspace"]') && ['⌫', L('Retirer un segment', 'Remove last segment')]];
  if (board.matches('.board-haul')) {
    const strokes = board.querySelector('[aria-keyshortcuts~="T"]')?.getAttribute('aria-keyshortcuts') ?? '';
    return [['T', L('Tirer par à-coups', 'Tug')], [space, L('Relâcher', 'Rest')],
      !!strokes && [strokes.includes('Left') ? '←' : strokes.includes('Down') ? '↑ ↓' : '↑', L('Manœuvrer', 'Work the grip')]];
  }
  if (board.matches('.board-reach')) return [[space, L('Maintenir pour écouter', 'Hold to listen')], ['←', L('Glisser la main', 'Reach in')]];
  if (board.matches('.board-howl')) return [[space, L('Couvrir le micro', 'Cover the mic')], move];
  if (board.matches('.board-timing')) return [[L('Clic droit', 'Right click'), L('Maintenir pour viser', 'Hold to aim')]];
  if (board.querySelector('.vachette-brake:enabled')) return [[space, L('Maintenir pour freiner', 'Hold to brake')]];
  if (board.matches('.board-directory') && board.querySelector('.post-undo')) return [
    move, ['1 – 9', L('Choisir un arrêt', 'Select a stop')], ['⌫', L('Annuler le dernier arrêt', 'Undo last stop')]];
  if (board.matches('.board-rummage')) return [move];
  if (board.matches('.board-scale') || board.querySelector('.record-tray')) return [['← →', L('Choisir', 'Select')]];
  if (board.querySelector('input[type=range]')) return [['← →', L('Ajuster', 'Adjust')]];
  return [];
}

function currentGuide(): Guide {
  const visible = (node: Element): boolean => {
    if (node.closest('[inert], [hidden]')) return false;
    const style = getComputedStyle(node);
    if (style.display === 'contents') return [...node.children].some(visible);
    return style.visibility === 'visible' && !!node.getClientRects().length;
  };
  const has = (selector: string) => [...document.querySelectorAll(selector)].some(visible);
  const shortcut = (selector: string, label: string): Row => {
    const button = document.querySelector(selector);
    const key = button?.getAttribute('aria-keyshortcuts');
    return button && key && visible(button) && !button.matches(':disabled,[aria-disabled=true]') ? [key, label] : false;
  };
  const enter = L('Entrée', 'Enter'), esc = L('Échap', 'Esc'), space = S().night.space;
  const choose: Row = [enter, L('Valider', 'Confirm')];
  const navigate: Row = ['Tab', L('Parcourir les commandes', 'Move between controls')];
  const back: Row = [esc, L('Retour', 'Back')];
  const arrows: Row = ['↑ ↓', L('Choisir', 'Select')];
  const pause: Row = [esc, 'Pause'];
  const book: Row = [dayKey('notebook'), L('Carnet', 'Notebook')];
  const dialog = document.activeElement?.closest('dialog[open]') ?? [...document.querySelectorAll('dialog[open]')].at(-1);
  if (dialog?.matches('.field-notebook')) return [
    L('Carnet', 'Notebook'), ['Ctrl + F', L('Chercher dans le carnet', 'Search notebook')],
    ['← →', L('Changer de jour', 'Change day')], navigate, choose,
    [esc, L('Fermer la recherche ou le carnet', 'Close search or notebook')],
  ];
  if (dialog?.matches('.band-room')) {
    if (has('.tape-player')) return [L('Répondeur', 'Messages'),
      has('.tape-controls [aria-keyshortcuts=ArrowLeft]:enabled') && ['←', L('Extrait précédent', 'Previous excerpt')],
      ['→', L('Suite', 'Continue')], shortcut('.tape-controls [aria-keyshortcuts=R]', L('Réécouter', 'Replay')), back];
    if (has('.tape-tabs')) return [L('Répondeur', 'Messages'),
      ['← →', L('Messages ou souvenirs', 'Messages or keepsakes')], arrows, choose, back];
  }
  if (dialog?.matches('.repairs')) return [L('Réparations', 'Repairs'),
    ['↑ ↓', L('Choisir un chantier', 'Select a repair')], ['+ / −', L('Ajuster les travaux', 'Adjust repairs')], navigate, choose, back];
  if (dialog?.matches('.rewind')) return [L('Reprendre à…', 'Rewind'), arrows, ['Home / End', L('Premier ou dernier moment', 'First or last checkpoint')], choose, back];
  if (dialog?.matches('.pc-settings')) return [L('Écran et touches', 'Display & keys'),
    ['← →', L('Changer de page ou de valeur', 'Change page or value')], arrows, choose, back];
  if (dialog?.matches('.device-survey')) return [L('Défenses', 'Defenses'),
    dialog.matches('[data-mode=move]') ? ['← ↑ ↓ →', L('Déplacer', 'Move')] : ['← →', L('Changer de défense', 'Select defense')],
    [dayKey('flip'), S().day.flip], [dayKey('rotate'), L('Tourner', 'Rotate')], navigate, choose, back];
  if ((!dialog || dialog.querySelector('.vhs-track')) && has('.vhs-track') && !has('.pause')) return ['VHS',
    ['← →', L('Changer de voie', 'Change lane')], [space, L('Tirer', 'Fire')], pause];
  const drill = !!dialog?.matches('.yard-drill');
  if (dialog && !drill) return [dialog.getAttribute('aria-label') || L('Commandes', 'Controls'), navigate, choose, back];
  if (has('.pause')) return ['Pause', navigate, choose, has('.notebook-open') && book, back];
  if (has('.greeting')) return [L('Rencontre', 'Encounter'), choose, back];
  if (has('.meeting')) {
    const n = document.querySelectorAll('.meeting .choice').length;
    return [L('Rencontre', 'Encounter'), n > 0 && ['1 – ' + n, L('Choisir une réponse', 'Choose a response')],
      n > 0 && arrows, navigate, choose, has('.meeting-later, .pay') && back];
  }
  if (has('.scavenge')) return [L('Fouille', 'Search'),
    ...puzzleKeys(document.querySelector('.scavenge:not([inert]) .salvage-board:not(.solved)')),
    has('.salvage-hint, .review-inspect') && ['H', L('Voir l’indice', 'Show hint')],
    has('.salvage-retry[aria-keyshortcuts]') && ['R', L('Réessayer', 'Retry')], navigate, choose, back];
  if (has('.night-beat')) return [L('Veille', 'Night watch'), [space, L('Continuer', 'Continue')], pause];
  if (has('.dawn-report')) return [L('Aube', 'Dawn'), [enter, L('Voir le bilan', 'View report')]];
  if (has('.epic-night')) return [L('Intervention', 'Intervention'), navigate, choose, pause];
  if (has('.crossbow-actions')) return [L('Arbalète', 'Crossbow'),
    ['← →', L('Choisir une cible', 'Cycle targets')], [space, L('Tirer', 'Fire')], back];
  // Lessons accept only the highlighted action. Reuse its live key legend,
  // including the alternate alert key offered during camera training.
  const lesson = document.querySelector('.night-desk .coach.on.hold');
  const lessonKey = lesson?.querySelector('kbd')?.textContent;
  const lessonAction = lesson?.querySelector('.coach-action')?.textContent;
  if (lesson && lessonKey && lessonAction && visible(lesson)) return [L('Défense de nuit', 'Night defense'),
    [lessonKey, lessonAction], pause];
  if (drill || has('.night-desk')) {
    const trapLabels = [...document.querySelectorAll(drill ? '.yard-drill button[data-trap]:enabled kbd' : '.trap-bar .trap .key b')]
      .filter(visible).map(node => node.textContent).join(' ');
    return [drill ? L('Exercice', 'Practice') : L('Défense de nuit', 'Night defense'),
      (!drill || has('.drill-sectors button:enabled')) && [cameraRow(), L('Changer de caméra', 'Switch camera')],
      !drill && ['Tab', L('Caméra suivante', 'Next camera')],
      !!trapLabels && [trapLabels, L('Déclencher un piège', 'Fire a trap')],
      has('.trap-tabs') && ['PgUp / PgDn', L('Changer de rangée', 'Switch trap page')],
      !drill && has('.night-alert:enabled') && [alertLabel(), L('Suivre l’alerte', 'Follow alert')],
      !drill && has('.epic-crossbow:enabled') && ['C', L('Viser à l’arbalète', 'Aim crossbow')],
      !drill && has('.dead-channel button:enabled') && ['G', L('Détecteur', 'Detector')],
      !drill && has('.hand-undo:enabled') && ['⌫', L('Annuler le dernier ordre', 'Undo last order')],
      drill ? back : pause];
  }
  if (has('.travel-map')) return [S().map.title,
    has('.map-labels') && ['Alt', L('Repérer les lieux', 'Show destinations')],
    ['1 – 7', L('Sélectionner un lieu', 'Select destination')],
    has('.map-searches') && ['+ / −', L('Ajuster les fouilles', 'Adjust searches')],
    navigate, choose, back];
  if (has('.place-desktop')) {
    const digits = [...document.querySelectorAll('.place-art .place-point[aria-keyshortcuts]')]
      .map(node => node.getAttribute('aria-keyshortcuts')).join(' ');
    // Quotes are stored inside the painted targets even before hover.
    const offers = (action: string) => !!document.querySelector(`.place-art .place-point [data-action="${action}"]`);
    const hiding = has('.place-art .cover-target');
    return [L('Sur place', 'On site'),
      ['Alt', L('Repérer les objets', 'Show objects')], !!digits && [digits, L('Interagir', 'Interact')],
      offers('search') && [L('Clic gauche', 'Left click'), L('Fouiller', 'Search')],
      (hiding || offers('stash')) && [hiding ? L('Clic gauche', 'Left click') : L('Clic droit', 'Right click'), L('Cacher une réserve', 'Hide a stash')],
      [dayKey('boot'), L('Coffre et réserves', 'Boot and supplies')],
      has('.supply-toggle') && [dayKey('supplies'), L('Travaux', 'Repairs')], book,
      (hiding || has('.stash[open]')) && back];
  }
  if (has('.morning-layout')) return [L('Bilan du matin', 'Morning report'),
    has('.morning-browse') && ['← →', L('Défense précédente ou suivante', 'Browse defenses')], navigate, choose,
    has('.morning-inspect-caption') && back];
  if (has('.crossing-back')) return [L('Traversée', 'Crossing'),
    has('.crossing-card') ? ['↑ / ←', L('Attendre ou contourner', 'Wait or detour')] : [space, L('Voir les chemins', 'Show routes')], back];
  if (has('.crossing-watch')) return [L('Traversée', 'Crossing'), [space, L('Continuer', 'Continue')]];
  if (has('.travel-hud')) {
    const parked = has('.travel-hud .reading');
    const proceed = document.querySelector('.travel-skip')?.textContent || S().map.skipTravel;
    return [parked ? L('Retour au refuge', 'Back home') : L('En route', 'On the road'),
      !parked && has('.fm-deck') && ['← →', L('Changer de station', 'Change station')],
      !parked && shortcut('.fm-power', 'Radio'),
      !parked && shortcut('.fm-listen', document.querySelector('.fm-listen')?.textContent ?? ''),
      shortcut('.travel-inspect', L('Coffre', 'Boot')),
      parked && shortcut('.travel-repairs button', L('Décharger et voir les travaux', 'Unload and review repairs')),
      [space, proceed]];
  }
  if (has('.river-trip')) return [L('Le convoi', 'The convoy'), [space, L('Passer', 'Skip')]];
  if (has('.escape')) return [L('Le convoi', 'The convoy'),
    has('.escape-strip') ? [space, L('Passer', 'Skip')] : navigate, !has('.escape-strip') && choose, pause];
  if (has('.yard-guide-overlay, .modal, .notice, .rewind-sheet')) return [L('Commandes', 'Controls'), navigate, choose];
  if (has('.yard-desk .topbar')) return [L('La cour', 'Yard'),
    [buildRow(), L('Choisir une défense', 'Choose defense')],
    [L('Clic droit', 'Right click'), L('Roue des défenses', 'Build wheel')],
    [dayKey('rotate'), L('Tourner une défense', 'Rotate defense')],
    [L('Maj + clic', 'Shift + click'), L('Réparer', 'Repair')],
    ['Ctrl + Z / Y', L('Annuler ou rétablir', 'Undo or redo')],
    [dayKey('flip'), S().day.flip], ['0', L('Recentrer', 'Recentre')], book,
    has('.take-car:enabled') && [dayKey('map'), S().map.title], back];
  if (has('.title-desk')) return [L('Menu', 'Menu'), arrows, choose,
    has('.menu.options') && ['← →', L('Régler', 'Adjust')], !has('.menu.options') && [L('Options', 'Options'), L('Écran et touches', 'Display & keys')],
    has('.menu.options,.crt-confirm') && back];
  if (has('.intro')) return [L('Introduction','Introduction'), [space, L('Continuer','Continue')], navigate, choose];
  if (has('.credits')) return [S().credits.menu, back];
  if (has('.finale')) {
    const keys = [...document.querySelectorAll('.jam-keys button:enabled')].map(button => button.textContent).join(' ');
    if (keys) return ['Concert', [keys, L('Accords', 'Chords')], [space, L('Jouer', 'Strum')],
      has('.jam-swap') && ['Tab', L('Changer de mode', 'Switch mode')],
      has('.jam-out:enabled') && [enter, S().finale.out], pause];
    if (has('.jam-modes')) return ['Concert', ['← →', L('Choisir le mode', 'Select mode')], [space, L('Commencer', 'Start')]];
    return ['Concert', [space, L('Continuer', 'Continue')], has('.finale-letter') && pause];
  }
  if (has('.orchard')) return [L('Commandes','Controls'), ['← ↑ ↓ →', L('Suivre les flèches', 'Follow the arrows')], [space, L('Agir', 'Interact')], pause];
  return [L('Commandes', 'Controls'), navigate, choose];
}

export function shortcutGuide() {
  const [title, ...items] = currentGuide();
  const panel = el('dialog', { class:'key-guide' }, [
    el('header', {}, [el('h2', { text:title }), el('kbd', { text:'F1' })]),
    el('dl', {}, items.flatMap(row => row ? [el('dt', { text: row[1] }), el('dd', {}, [el('kbd', { text:row[0] })])] : [])),
    el('footer', { text:L('Relâcher F1 pour revenir au jeu', 'Release F1 to return') }),
  ]);
  panel.setAttribute('aria-label', title);
  return panel;
}
