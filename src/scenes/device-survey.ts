import { DEVICES, isTrap, turned } from '../core/data/devices';
import { clockLabel } from '../core/game';
import { GRID_H, GRID_W, sectorOf } from '../core/map';
import { RESOURCE_IDS, SECTOR_IDS, type Cell, type DeviceInstance, type GameState, type TrapTally } from '../core/types';
import { deviceLoss, deviceTrace, dismantle, isFresh, moveDevice, repairDevice, tallyOf, turnDevice, type YardError } from '../core/yard';
import { coversRoute, routeCoverage, yardForecast, type YardForecast } from '../core/yard-forecast';
import type { Work } from '../core/yard-history';
import { dayInput, dayKey } from '../engine/bindings';
import { el } from '../engine/dom';
import { durationLabel, fmt, healthLabel, line as L, S } from '../engine/i18n';
import { closeOnAnswer, closeSoftly, type Under } from '../engine/shade';
import { paintDevice } from '../render/device-survey';
import { PhotoCamera } from '../render/photo-camera';
import { sectorRotation } from '../render/projection';
import { trapEffect } from './trap-result';
import { resourceChip } from './common';
import './device-survey.css';

export function deviceCoverage(device: Pick<DeviceInstance, 'type' | 'x' | 'y'>, routes: YardForecast) {
  const s = S();
  const doors = SECTOR_IDS.filter(sector => coversRoute(device, routes.byDoor[sector]));
  const blocked = !doors.length && routeCoverage(device, routes) === 'blocked';
  const text = doors.length ? [s.day.onRoute, ...doors.map(d => s.sector[d])].join(' · ')
    : blocked
      ? L('Klaxon inaccessible · ouvrez un passage.', 'Horn blocked · clear a path.')
      : s.day.offRoute;
  return { covered: doors.length > 0, blocked, text };
}

export function deviceLossText(state: GameState, device: DeviceInstance): string {
  const loss = deviceLoss(state, device);
  if (!loss) return '';
  const cause = {
    attack: L('coups', 'blows'),
    trample: L('piétinement', 'trampling'),
    gnaw: L('morsures', 'biting'),
    charge: L('charge', 'charge'),
  }[loss.cause];
  return L('Casse · ', 'Destroyed · ') + S().enemy[loss.enemy] + ' (' + cause + ')';
}

export function deviceRecord(device: DeviceInstance, tally: TrapTally): string {
  const { fired, hits, kills, sighting, contacts } = tally;
  const s = S().day;
  if (fired && contacts !== undefined) {
    const uses = fmt(L('Cette nuit · {fired} {fired:déclenchement|déclenchements}', 'Last night · {fired} {fired:use|uses}'), { fired });
    return uses + ' · ' + trapEffect(device.type, contacts, kills, true);
  }
  if (fired) return device.type === 'barrier' ? fmt(s.tallyBarrier, { fired, hits })
    : fmt(kills > 0 ? s.tallyKills : s.tally, { fired, hits, kills });
  if (!sighting) return s.tallySilent;
  const why = {
    manual: L('pas de déclenchement manuel', 'no manual trigger'),
    away: L('poste inoccupé', 'desk unattended'),
    power: L('batterie insuffisante', 'not enough power'),
    signature: L('signature en attente', 'waiting for a signature'),
    threshold: L('groupe trop petit', 'group too small'),
  }[sighting.reason];
  return fmt(L('Cette nuit · {n} {n:cible|cibles} à portée · ', 'Last night · {n} {n:target|targets} in reach · '),
    { n: sighting.targets }) + why;
}

/** Only the opened inspection shows the group seen after the last release. */
export function deviceReview(device: DeviceInstance, tally: TrapTally): string {
  const record = deviceRecord(device, tally);
  if (!tally.fired || !tally.sighting) return record;
  return record + '\n' + fmt(L('Plus tard · {n} {n:cible|cibles} à portée, sans déclenchement.',
    'Later · {n} {n:target|targets} in reach, no trigger.'), { n: tally.sighting.targets });
}

/** Inside the lot. The arrows cross the house and the wagon on their way to a free tile. */
const inLot = ({ x, y }: Cell): boolean => x >= 2 && y >= 2 && x <= GRID_W - 3 && y <= GRID_H - 3;

type Action = 'move' | 'turn' | 'repair' | 'dismantle';
type Change = { state: GameState; work: Work };

/** No changes leave the workbench until confirmed. The pointer and the arrow
 * keys move a tile cursor, never a live device or the underlying day camera. */
export function openDeviceSurvey(start: GameState, id: number | undefined, errorText: (error: YardError) => string,
  yard: Under<Change>, remove = false, desktop = false) {
  const s = S();
  const devices = start.yard.devices;
  const before = desktop ? undefined : yardForecast(devices);
  let origin = devices.find(d => d.id === id) ?? devices.find(d => tallyOf(start, d)?.sighting) ?? devices[0]!;
  let mode: Action | null = null;
  let cursor: Cell = origin;
  let facing = origin.facing;
  let rot = sectorRotation(sectorOf(origin.x, origin.y));
  let close = true;
  let history = !desktop;
  let pending: Change | undefined;
  let pick: ReturnType<typeof paintDevice>;
  let pointed: { cell: Cell; id: number | undefined } | undefined;
  const root = el('dialog', { class: 'device-survey' });
  root.setAttribute('aria-label', L('Examiner les défenses', 'Inspect defenses'));
  const name = el('strong');
  const index = el('span');
  const prev = el('button', { text: '‹', onClick: () => select(-1) });
  const next = el('button', { text: '›', onClick: () => select(1) });
  prev.setAttribute('aria-label', L('Défense précédente', 'Previous defense'));
  next.setAttribute('aria-label', L('Défense suivante', 'Next defense'));
  prev.disabled = next.disabled = devices.length < 2;
  const quit = el('button', { text: '×', onClick: () => finish() });
  quit.setAttribute('aria-label', L('Fermer', 'Close'));
  const canvas = el('canvas');
  const legend = el('span', { class: 'device-legend' });
  const zoom = el('button', { class: 'device-zoom', onClick: () => { close = !close; refresh(); } });
  const flip = el('button', { text: L('Autre côté', 'Other side'), onClick: () => { rot = rot ? 0 : 1; refresh(); } });
  flip.setAttribute('aria-keyshortcuts', dayKey('flip'));
  flip.title = `${flip.textContent} (${dayKey('flip')})`;
  const traces = el('button', { class: 'device-trace', onClick: () => { history = !history; refresh(); } });
  // One arrow, turned the way the tile lies on the picture: a tile is twice as wide as it is high.
  const directions = {
    ArrowLeft: [-1, 0, L('En haut à gauche', 'Up and left')], ArrowUp: [0, -1, L('En haut à droite', 'Up and right')],
    ArrowDown: [0, 1, L('En bas à gauche', 'Down and left')], ArrowRight: [1, 0, L('En bas à droite', 'Down and right')],
  } as const;
  const arrows = el('div', { class: 'device-arrows' }, Object.values(directions).map(([dx, dy, label]) => {
    const arrow = el('i', { text: '→' });
    arrow.style.rotate = `${Math.atan2(dx + dy, 2 * (dx - dy))}rad`;
    const button = el('button', { onClick: () => nudge(dx, dy) }, [arrow]);
    button.setAttribute('aria-label', label);
    return button;
  }));
  const actions = { move: L('Déplacer', 'Move'), turn: L('Tourner', 'Turn'), repair: L('Réparer', 'Repair'), dismantle: s.day.dismantle };
  const buttons = (Object.keys(actions) as Action[]).map(action => {
    const button = el('button', { text: actions[action], data: { action }, onClick: () => choose(action) });
    if (action === 'turn') {
      button.setAttribute('aria-keyshortcuts', dayKey('rotate'));
      button.title = `${actions.turn} (${dayKey('rotate')})`;
    }
    return { action, button };
  });
  const detail = el('div', { class: 'device-detail' });
  const note = el('div', { class: 'device-note' });
  const report = el('div', { class: 'device-report' });
  const forecast = desktop ? null : el('div', { class: 'device-forecast' });
  const price = el('div', { class: 'device-price' });
  price.setAttribute('aria-live', 'polite');
  const cancel = el('button', { text: L('Annuler', 'Cancel'), onClick: () => reset() });
  const accept = el('button', { class: 'device-confirm', onClick: () => { if (pending) finish(pending); } });
  const footer = el('footer', {}, [price, cancel, accept]);
  detail.append(el('div', { class: 'device-actions' }, buttons.map(b => b.button)), note, report);
  if (forecast) detail.append(forecast);
  root.append(el('header', {}, [prev, index, next, name, quit]),
    el('div', { class: 'device-picture' }, [canvas, legend]),
    el('div', { class: 'device-tools' }, [zoom, flip, traces, arrows]),
    detail, footer);
  let photo: Parameters<typeof paintDevice>[1];
  const camera = new PhotoCamera(canvas, seen => { pick = paintDevice(canvas, photo, seen); });
  const observer = new ResizeObserver(() => camera.show());
  function dispose() {
    observer.disconnect();
    camera.stop();
    root.close();
    root.remove();
  }
  function finish(change?: Change) {
    const gone = () => {
      dispose();
      yard.gone();
    };
    if (change) closeOnAnswer(root, () => yard.decided(change), gone);
    else closeSoftly(root, gone);
  }
  function select(step: number) {
    origin = devices[(devices.indexOf(origin) + step + devices.length) % devices.length]!;
    rot = sectorRotation(sectorOf(origin.x, origin.y));
    history = !desktop;
    reset();
  }
  function reset() {
    mode = null;
    cursor = origin;
    facing = origin.facing;
    close = true;
    detail.scrollTop = 0;
    refresh();
  }
  function choose(action: Action) {
    if (action === 'turn') {
      facing = turned(origin.type, facing);
      if (mode !== 'move') {
        mode = facing === origin.facing ? null : 'turn';
        close = true;
      }
    } else {
      if (mode === action) return reset();
      mode = action;
      facing = origin.facing;
      close = action !== 'move';
    }
    if (mode !== 'move') cursor = origin;
    detail.scrollTop = 0;
    refresh();
  }
  function nudge(dx: number, dy: number) {
    const sign = rot ? -1 : 1;
    setCell({ x: cursor.x + dx * sign, y: cursor.y + dy * sign });
  }
  function setCell({ x, y }: Cell) {
    if (!inLot({ x, y })) return;
    cursor = { x, y };
    refresh();
  }
  /** What the pointer is over, and what a click would do there: the defence as it would stand, or the other one it opens. */
  function underPointer(): Pick<typeof photo, 'ghost' | 'lit'> {
    const { cell, id } = pointed ?? {};
    const there = (at: Cell) => cell?.x === at.x && cell.y === at.y;
    if (mode === 'move' && cell && inLot(cell) && !there(cursor) && !there(origin)) {
      return { lit: undefined, ghost: { type: origin.type, ...cell, facing, ok: moveDevice(start, origin.id, cell, facing).ok } };
    }
    return { ghost: undefined, lit: mode || id === origin.id ? undefined : id };
  }
  function point(at: typeof pointed) {
    if (at?.cell.x === pointed?.cell.x && at?.cell.y === pointed?.cell.y && at?.id === pointed?.id) return;
    pointed = at;
    const now = underPointer();
    if (!now.ghost && !photo.ghost && now.lit === photo.lit) return;
    photo = { ...photo, ...now };
    canvas.classList.toggle('answers', !!now.ghost || now.lit !== undefined);
    camera.show();
  }
  canvas.addEventListener('pointermove', event => { if (event.pointerType !== 'touch') point(pick?.(event)); });
  canvas.addEventListener('pointerleave', () => point(undefined));
  canvas.addEventListener('click', event => {
    const hit = pick?.(event);
    if (!hit) return;
    if (mode === 'move') setCell(hit.cell);
    else if (!mode && hit.id !== undefined && hit.id !== origin.id) {
      origin = devices.find(d => d.id === hit.id)!;
      select(0);
    }
  });

  function refresh() {
    const { type, id } = origin;
    const def = DEVICES[type];
    const moving = mode === 'move';
    const atStart = cursor.x === origin.x && cursor.y === origin.y;
    const tally = tallyOf(start, origin);
    const trace = deviceTrace(start, origin);
    const footprints = !mode && history ? trace : undefined;
    let subject: DeviceInstance | undefined = origin;
    let error: YardError | undefined;
    pending = undefined;
    if (mode === 'move' && !atStart) {
      const result = moveDevice(start, id, cursor, facing);
      if (result.ok) {
        subject = result.value.target;
        pending = { state: result.value.state, work: { kind: mode, type } };
      } else {
        error = result.error;
        subject = undefined;
      }
    } else if (mode && mode !== 'move') {
      const result = mode === 'turn' ? turnDevice(start, id, facing)
        : mode === 'repair' ? repairDevice(start, id) : dismantle(start, id);
      if (result.ok) {
        subject = result.value.yard.devices.find(d => d.id === id);
        pending = { state: result.value, work: mode === 'repair' ? { kind: mode, target: type } : { kind: mode, type } };
      } else error = result.error;
    }
    // Show a turn at the starting tile without treating it as a valid move.
    let state = pending?.state ?? start;
    if (moving && atStart && facing !== origin.facing) {
      const turn = turnDevice(start, id, facing);
      if (turn.ok) state = turn.value;
    }
    const preview = before && { before, after: pending ? yardForecast(state.yard.devices, before) : before };
    root.dataset.device = String(id);
    root.dataset.mode = mode ?? 'inspect';
    name.textContent = s.device[type].name + ' · ' + healthLabel(origin.hp) +
      (subject && subject.hp !== origin.hp ? ' → ' + healthLabel(subject.hp) : '') + ' / ' + def.maxHp;
    index.textContent = (devices.indexOf(origin) + 1) + ' / ' + devices.length;
    zoom.textContent = close ? L('Vue large', 'Wide view') : L('Agrandir', 'Zoom in');
    traces.hidden = !trace || !!mode;
    traces.textContent = !footprints ? L('Empreintes', 'Footprints')
      : desktop ? L('Cour', 'Yard') : L('Trajets prévus', 'Forecast');
    arrows.hidden = !moving;
    const place = L('Caméra ', 'Camera ') + s.sector[sectorOf(cursor.x, cursor.y)] + ' · ' + cursor.x + ', ' + cursor.y;
    legend.textContent = footprints ? L('Hier · ', 'Last night · ') + s.enemy[footprints.track.type] + ' · ' + s.sector[footprints.track.sector] : place;
    for (const { action, button } of buttons) {
      button.disabled = action === 'repair' && !origin.broken && origin.hp >= def.maxHp;
      button.setAttribute('aria-pressed', String(mode === action));
    }
    note.textContent = moving ? L('Choisissez une case dans la cour ou utilisez les flèches.', 'Pick a tile in the yard or use the arrows.')
      : mode === 'dismantle' ? L('Retirer cette défense de la cour.', 'Remove this defense from the yard.')
      : mode === 'repair' ? L('Remettre cette défense à neuf.', 'Restore this defense to full health.')
      : mode === 'turn' ? L('Tournez encore pour changer le sens.', 'Turn again to change direction.')
      : tally ? deviceReview(origin, tally) : s.device[type].desc;
    const loss = !mode && deviceLossText(start, origin);
    if (loss) note.prepend(origin.broken && tally ? loss : L('Hier · ', 'Last night · ') + loss, el('br'));
    report.replaceChildren();
    if (moving) report.append(isFresh(origin, start.day) ? L('Pose du jour · déplacement gratuit', 'Built today · free move')
      : L('Démontage et reconstruction, récupération déduite.', 'Rebuild cost includes credit for salvage.'));
    // A fenced-in horn still needs a warning and a cutaway in the plain yard view.
    const coverage = subject && !subject.broken && isTrap(type) && (preview || type === 'horn')
      ? deviceCoverage(subject, preview?.after ?? yardForecast(state.yard.devices)) : null;
    if (coverage && (!desktop || coverage.blocked)) {
      report.append(el('div', { class: coverage.covered ? '' : 'risk', text: coverage.text }));
    }
    if (forecast && preview) {
      forecast.replaceChildren(el('div', { text: L('Pièges sur les trajets prévus à pied', 'Traps on predicted walking routes') }),
        ...SECTOR_IDS.map(d => {
          const a = preview.before.cover[d], b = preview.after.cover[d];
          return el('span', { class: a > b ? 'risk' : a < b ? 'gain' : '' }, [
            s.sector[d], el('b', { text: a === b ? String(a) : a + ' → ' + b }),
          ]);
        }));
    }
    footer.hidden = !mode;
    accept.disabled = !pending;
    accept.textContent = L('Confirmer', 'Confirm') + (pending ? ' · ' + clockLabel(state.hoursLeft) : '');
    price.classList.toggle('risk', !!error);
    price.replaceChildren();
    if (error) price.append(errorText(error));
    else if (pending) {
      const hours = start.hoursLeft - state.hoursLeft;
      if (Math.abs(hours) > 1e-8) price.append((hours < 0 ? '+' : '−') + durationLabel(Math.abs(hours)));
      for (const r of RESOURCE_IDS) {
        const change = state.inventory[r] - start.inventory[r];
        if (change) price.append(resourceChip(r, (change > 0 ? '+' : '−') + Math.abs(change)));
      }
      if (!price.childNodes.length) price.append(mode === 'dismantle' ? L('Aucune récupération', 'No salvage') : L('Gratuit', 'Free'));
    } else price.append(L('Choisissez une autre case.', 'Choose another tile.'));
    // A selected control can disappear on the next device (e.g. no footprints)
    // or when cancelling a quote. Keep arrow keys inside the open dialog.
    const focused = document.activeElement;
    // Seen from elsewhere, what was under a still pointer is not there any more: nothing is lit until the mouse moves.
    if (photo?.origin !== origin || photo.rot !== rot || photo.close !== close) pointed = undefined;
    if (root.open && (!root.contains(focused) || focused?.closest('[hidden], :disabled'))) root.focus({ preventScroll: true });
    photo = { state, origin, subject, cursor, rot, close, editing: moving || mode === 'repair', invalid: !!error,
      preview, hornBlocked: coverage?.blocked ?? false, footprints, ...underPointer() };
    canvas.classList.toggle('answers', !!photo.ghost || photo.lit !== undefined);
    camera.show();
  }

  root.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (mode === 'move' && Object.hasOwn(directions, e.key)) {
      e.preventDefault();
      const [x, y] = directions[e.key as keyof typeof directions];
      nudge(x, y);
    } else if (!e.repeat) {
      const input = dayInput(e);
      if (input === dayKey('flip')) flip.click();
      if (input === dayKey('rotate')) choose('turn');
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') select(e.key === 'ArrowLeft' ? -1 : 1);
    }
  });
  root.addEventListener('cancel', e => { e.preventDefault(); finish(); });
  document.body.append(root);
  root.showModal();
  if (remove) choose('dismantle');
  else refresh();
  observer.observe(canvas);
  return { dispose };
}
