import { sectorOf } from '../core/map';
import { mopedTally, trackCell, type CorridorEntry, type NightTrack, type TraceMark } from '../core/night-tracks';
import { SECTOR_IDS, type Cell, type GameState, type SectorId } from '../core/types';
import { el } from '../engine/dom';
import { fmt, line as L, S } from '../engine/i18n';
import { closeSoftly } from '../engine/shade';
import { sectorRotation } from '../render/projection';
import { impactLabel, mopedResult } from './moped-result';
import { drawMobStride } from '../render/infected';
import { printTrack, printView, printYard } from '../render/night-tracks';
import './night-traces.css';

export interface TraceSpot {
  spot: Cell;
  sector: SectorId;
  label: string;
  detail: string;
  trace: TraceMark;
}

interface Visit {
  label: string;
  inspect: (target: TraceSpot, dialog: HTMLDialogElement, launch: HTMLButtonElement) => void;
}

function resultOf(track: NightTrack, entry?: CorridorEntry) {
  if (entry) {
    const shot = entry.result === 'shot' ? L('1 cartouche', '1 shell')
      : entry.result === 'dry' ? L('Fusil vide', 'Shotgun empty') : L('Aucun tir', 'No shot');
    return shot + ' · ' + (entry.damage ? L('Maison −', 'House −') + Math.round(entry.damage) : L('Sans dégâts', 'No damage'));
  }
  switch (track.finish) {
    case 'inside': return L('Dans la maison', 'Entered the house');
    case 'left': return L('Retour au bois', 'Returned to the woods');
    case 'yard': return L('Encore dans la cour', 'Still in the yard');
    case 'pack': return L('À terre · Meute', 'Down · Pack');
    case 'moped': return L('À terre · Mobylette', 'Down · Moped');
    case 'flame': return L('À terre · Flammes', 'Down · Fire');
    case 'bolt': return L('À terre · Arbalète', 'Down · Crossbow');
    default: return L('À terre · ', 'Down · ') + S().device[track.finish].name;
  }
}

/** No substitute for an unrecorded night, including a chapter ending with an older report. */
export function nightTraces(root: HTMLElement, state: GameState, visit?: Visit) {
  const report = state.lastNight;
  if (!report?.tracks?.length || report.night !== state.day || state.fate) return null;
  const tracks = report.tracks;
  const pass = report.moped;
  const entries = new Map((report.corridor ?? []).map(entry => [tracks[entry.index]!, entry]));
  const visitors = Array.from(entries.keys());
  const entryDoor = (track: NightTrack) => track.doors.at(-1)!;
  let inHouse = false;
  const first = tracks.find(t => t.finish === 'inside') ?? tracks.find(t => t.doors.length) ?? tracks[0]!;
  let sector = first.sector;
  let filter = '';
  let impact = -1;
  let selected = first;
  let step = first.cells.length - 1;
  let view = printView(0);
  const title = L('Traces de la nuit', 'Tracks in the yard');
  const launch = el('button', { class: 'traces-open', text: title + ' →', onClick: open });
  launch.setAttribute('aria-haspopup', 'dialog');
  return launch;

  function open() {
    const s = S();
    const close = el('button', { class: 'traces-close', text: L('Reposer', 'Put back'), onClick: () => closeSoftly(dialog) });
    const turn = el('button', { class: 'traces-turn', text: s.day.flip, onClick: flip });
    const canvas = el('canvas');
    const ink = el('canvas');
    for (const layer of [canvas, ink]) {
      layer.width = view.w;
      layer.height = view.h;
    }
    const image = el('div', { class: 'traces-yard' }, [canvas, ink]);
    const house = entries.size ? el('button', { class: 'traces-house',
      text: L('Intrus', 'Intruders') + ' · ' + entries.size,
      onClick: () => {
        if (inHouse) return;
        inHouse = true;
        filter = '';
        selected = visitors[0]!;
        step = selected.cells.length - 1;
        showSector();
      },
    }) : null;
    const arrival = L('Haie de départ', 'Starting hedge');
    const ride = pass && el('button', { class: 'traces-moped', disabled: !pass.hits.length, onClick: () => {
      if (impact >= 0) return;
      const rot = sectorRotation(pass.sector);
      if (rot !== view.rot) flip();
      showImpact(0);
    } }, [L('Mob', 'Moped'), el('b', { text: String(mopedTally(pass).touched) })]);
    if (ride && pass) ride.setAttribute('aria-label', [L('Mob', 'Moped'), s.sector[pass.sector], mopedResult(pass)].join(' · '));
    const reset = el('button', { class: 'traces-impact', onClick: () => showImpact(impact) });
    const tabs = SECTOR_IDS.map(id => {
      const n = tracks.filter(t => t.sector === id).length;
      const button = el('button', { data: { sector: id }, disabled: n === 0, onClick: () => {
        if (id === sector && impact < 0 && !inHouse) return;
        inHouse = false;
        sector = id;
        filter = '';
        showSector();
      } }, [s.sector[id], el('b', { text: String(n) })]);
      button.setAttribute('aria-label', [arrival, s.sector[id], n].join(' · '));
      return button;
    });
    const kind = el('select', { class: 'traces-kind' });
    kind.addEventListener('change', () => { filter = kind.value; showGroup(); });
    const totals = el('div', { class: 'traces-totals' });
    const figure = el('canvas');
    figure.width = 336;
    figure.height = 224;
    const name = el('strong');
    const door = el('div', { class: 'traces-doors' });
    const finish = el('div', { class: 'traces-result' });
    const label = el('div', { class: 'traces-caption' }, [figure, name, door, finish]);
    label.setAttribute('role', 'status');
    const previous = el('button', { class: 'traces-prev', text: '‹', onClick: () => move(-1) });
    const next = el('button', { class: 'traces-next', text: '›', onClick: () => move(1) });
    const number = el('b');
    const seek = el('input', { class: 'traces-seek' });
    seek.type = 'range';
    seek.min = '0';
    seek.setAttribute('aria-label', L('Position sur la trace', 'Position on the trail'));
    seek.addEventListener('input', () => { stop(); draw(seek.valueAsNumber); });
    const play = el('button', { class: 'traces-play', onClick: replay });
    const inspect = visit && el('button', { class: 'traces-visit', text: visit.label + ' →', onClick: () => {
      stop();
      const i = Math.round(step);
      const { x, y } = trackCell(selected.cells[i]!);
      const atEnd = i === selected.cells.length - 1;
      const side = atEnd && selected.finish === 'inside' ? selected.doors.at(-1)! : sectorOf(x, y);
      const hit = pass?.hits[impact];
      const detail = hit?.step === i ? impactLabel(hit) : atEnd ? resultOf(selected, entries.get(selected)) : L('Sur la trace', 'Along the trail');
      visit.inspect({
        spot: { x: x + .5, y: y + .5 }, sector: side, label: s.enemy[selected.type] + ' · ' + s.sector[side],
        detail, trace: { track: selected, step: i },
      }, dialog, launch);
    } });
    const dialog = el('dialog', { class: 'night-traces' }, [
      el('header', {}, [el('h3', { text: title }), house, turn, close]),
      el('div', { class: 'traces-hedges' }, [ride ? null : el('span', { text: arrival }), ...tabs, ride]),
      image,
      el('div', { class: 'traces-list' }, [kind, totals, label,
        el('div', { class: 'traces-nav' }, [previous, number, next]),
      ]),
      el('div', { class: 'traces-player' }, [play, seek]),
      inspect,
    ]);
    dialog.setAttribute('aria-label', title);
    let frame = 0;
    let group: readonly NightTrack[] = [];
    dialog.addEventListener('close', () => { stop(); dialog.remove(); });
    dialog.addEventListener('click', event => { if (event.target === dialog) closeSoftly(dialog); });
    dialog.addEventListener('keydown', event => {
      event.stopPropagation();
      if (event.target === kind || event.target === seek) return;
      if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
        event.preventDefault();
        move(event.code === 'ArrowLeft' ? -1 : 1);
      } else if (event.code === 'KeyR' && !event.ctrlKey && !event.metaKey) flip();
    });
    root.append(dialog);
    dialog.showModal();
    printYard(canvas.getContext('2d')!, view, state);
    if (impact >= 0) showImpact(impact);
    else showSector();
    (impact >= 0 ? ride! : inHouse ? house! : tabs[SECTOR_IDS.indexOf(sector)]!).focus({ preventScroll: true });

    function flip() {
      view = printView(view.rot === 1 ? 0 : 1);
      printYard(canvas.getContext('2d')!, view, state);
      draw(step);
    }

    function showImpact(index: number) {
      if (!pass?.hits.length) return;
      inHouse = false;
      house?.setAttribute('aria-pressed', 'false');
      impact = (index + pass.hits.length) % pass.hits.length;
      const hit = pass.hits[impact]!;
      selected = tracks[hit.index]!;
      step = hit.step;
      for (const tab of tabs) tab.setAttribute('aria-pressed', 'false');
      ride!.setAttribute('aria-pressed', 'true');
      kind.replaceWith(reset);
      reset.textContent = '↺ ' + impactLabel(hit);
      reset.title = L('Revenir au contact', 'Return to contact');
      totals.textContent = mopedResult(pass);
      showTrack();
    }

    function showSector() {
      impact = -1;
      ride?.setAttribute('aria-pressed', 'false');
      reset.replaceWith(kind);
      house?.setAttribute('aria-pressed', String(inHouse));
      for (const tab of tabs) tab.setAttribute('aria-pressed', String(!inHouse && tab.dataset.sector === sector));
      const rows = inHouse ? visitors : tracks.filter(t => t.sector === sector);
      const key = (t: NightTrack) => inHouse ? entryDoor(t) : t.type;
      const options = new Map(rows.map(t => [key(t), inHouse ? s.sector[entryDoor(t)] : s.enemy[t.type]]));
      kind.setAttribute('aria-label', inHouse ? L('Filtrer par porte', 'Filter by door') : L('Filtrer par silhouette', 'Filter by figure'));
      const option = (id: string, text: string) => {
        const node = el('option', { text });
        node.value = id;
        return node;
      };
      const all = inHouse ? L('Toutes les portes', 'All doors') : L('Toutes les silhouettes', 'All figures');
      kind.replaceChildren(option('', all + ' · ' + rows.length),
        ...Array.from(options, ([id, text]) => option(id, text + ' × ' + rows.filter(t => key(t) === id).length)));
      kind.value = filter;
      showGroup();
    }

    function showGroup() {
      group = inHouse ? visitors.filter(t => !filter || entryDoor(t) === filter)
        : tracks.filter(t => t.sector === sector && (!filter || t.type === filter));
      totals.textContent = inHouse ? fmt(L('{n} {n:entrée|entrées} · {i} {i:tir|tirs}', '{n} {n:entry|entries} · {i} {i:shot|shots}'), {
        n: group.length, i: group.filter(t => entries.get(t)?.result === 'shot').length,
      }) : fmt(L('{n} au seuil, dont {i} {i:entré|entrés}', '{n} at the door, {i} got in'), {
        n: group.filter(t => t.doors.length > 0).length,
        i: group.filter(t => t.finish === 'inside').length,
      });
      if (!group.includes(selected)) {
        selected = group.find(t => t.finish === 'inside') ?? group[0]!;
        step = selected.cells.length - 1;
      }
      showTrack();
    }

    function move(delta: number) {
      if (impact >= 0) return showImpact(impact + delta);
      selected = group[(group.indexOf(selected) + delta + group.length) % group.length]!;
      step = selected.cells.length - 1;
      showTrack();
    }

    function showTrack() {
      stop();
      const n = impact >= 0 ? pass!.hits.length : group.length;
      number.textContent = ((impact >= 0 ? impact : group.indexOf(selected)) + 1) + ' / ' + n;
      previous.disabled = next.disabled = n < 2;
      previous.setAttribute('aria-label', impact >= 0 ? L('Impact précédent', 'Previous hit') : L('Trace précédente', 'Previous trail'));
      next.setAttribute('aria-label', impact >= 0 ? L('Impact suivant', 'Next hit') : L('Trace suivante', 'Next trail'));
      const ctx = figure.getContext('2d')!;
      ctx.clearRect(0, 0, figure.width, figure.height);
      ctx.save();
      ctx.translate(168, 210);
      figure.hidden = !drawMobStride(ctx, selected.type, .22, selected.type === 'dog' ? 138 : 192);
      ctx.restore();
      name.textContent = s.enemy[selected.type] + ' · ' + L('Vague ', 'Wave ') + selected.wave;
      const visited = selected.doors.map(id => s.sector[id]);
      if (inHouse) {
        const via = selected.sector === entryDoor(selected) ? '' : s.sector[selected.sector] + ' → ';
        door.textContent = via + L('Porte · ', 'Door · ') + s.sector[entryDoor(selected)];
      } else {
        door.textContent = visited.length ? L('Au seuil · ', 'Reached · ') + visited.join(' → ') : L('Aucune porte atteinte', 'No door reached');
      }
      finish.textContent = resultOf(selected, entries.get(selected));
      finish.dataset.finish = selected.finish;
      seek.max = String(Math.max(1, selected.cells.length - 1));
      seek.disabled = play.disabled = selected.cells.length < 2;
      if (inHouse && view.rot !== sectorRotation(entryDoor(selected))) flip();
      else draw(step);
    }

    function draw(position: number) {
      step = position;
      seek.valueAsNumber = Math.round(step);
      printTrack(ink.getContext('2d')!, view, selected, step, impact >= 0 ? pass?.sector : undefined);
    }

    function stop() {
      cancelAnimationFrame(frame);
      frame = 0;
      play.textContent = '▶';
      play.setAttribute('aria-label', L('Suivre les pas', 'Follow the steps'));
    }

    function replay() {
      if (frame) { stop(); return; }
      const last = selected.cells.length - 1;
      const start = step >= last ? 0 : step;
      const began = performance.now();
      play.textContent = 'Ⅱ';
      play.setAttribute('aria-label', L('Pause', 'Pause'));
      function tick(now: number) {
        if (!dialog.open || !dialog.isConnected) { stop(); return; }
        draw(Math.min(last, start + Math.max(0, now - began) / 210));
        if (step === last) stop();
        else frame = requestAnimationFrame(tick);
      }
      frame = requestAnimationFrame(tick);
    }
  }
}
