import { ENEMIES } from '../core/data/enemies';
import { ENTRIES } from '../core/map';
import type { SectorCount } from '../core/shed';
import type { Cell, EnemyTypeId, GameState, SectorId } from '../core/types';
import { charges, rigs, watchFor } from '../core/watch';
import { approachFrom, type Trail } from '../core/yard-forecast';
import { el } from '../engine/dom';
import { fmt, line as L, S } from '../engine/i18n';
import { closeSoftly } from '../engine/shade';
import { drawMobStride } from '../render/infected';
import { project, type View } from '../render/projection';
import { watchPoint } from '../render/watch';
import { pickUp } from './held-thing';
import './approach-report.css';

type Picture = { canvas: HTMLCanvasElement; view: View };
type Forecast = ReturnType<typeof approachFrom>;

export function markPaths(picture: Picture, trace: HTMLCanvasElement, forecast: Forecast) {
  const { view } = picture;
  const ctx = trace.getContext('2d');
  if (!ctx) return;
  const pin = (cell: Cell) => project(view, cell.x + .5, cell.y + .5);
  ctx.clearRect(0, 0, view.w, view.h);
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.beginPath();
  for (const route of forecast.routes) {
    route.forEach((cell, i) => {
      const p = pin(cell);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
  }
  ctx.strokeStyle = '#211506db';
  ctx.lineWidth = 12;
  ctx.stroke();
  ctx.strokeStyle = '#ffdb72';
  ctx.lineWidth = 6;
  ctx.setLineDash([12, 12]);
  ctx.stroke();
  ctx.setLineDash([]);
  for (const door of forecast.doors) {
    const p = pin(ENTRIES[door]);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 15, 0, Math.PI * 2);
    ctx.fillStyle = '#782b14';
    ctx.fill();
    ctx.strokeStyle = '#fff2bf';
    ctx.stroke();
  }
}

function figure(type: EnemyTypeId) {
  const print = el('canvas');
  print.width = 120;
  print.height = 96;
  const ctx = print.getContext('2d');
  if (!ctx) return null;
  ctx.translate(60, 92);
  return drawMobStride(ctx, type, .22, ENEMIES[type].size < 1 ? 64 : 86) ? print : null;
}

function trackNote(state: GameState, trail: Trail, count: number) {
  const { type, sector } = trail;
  const rig = watchFor(state, state.day);
  if (rig?.sector === sector && rigs[rig.kind].stops === type) {
    return S().night.rig[rig.kind] + ' · ' + fmt(L("jusqu’à {n} {n:arrêt|arrêts}", "up to {n} {n:stop|stops}"), { n: Math.min(charges, count) });
  }
  const def = ENEMIES[type];
  if (def.flanks) return L('Les rôdeurs visent les portes les moins défendues.', 'Prowlers pick the least defended doors.');
  if (def.breaksFences) return L('Les béliers peuvent briser les palissades.', 'Rams can break through fences.');
  if (def.jumps) return L('Les sauteurs peuvent franchir une palissade.', 'Jumpers can vault a fence.');
  if (def.crawlsUnderLogs) return L('Les cyclistes peuvent ramper sous un rondin.', 'Cyclists can crawl under a log.');
  if (def.tramples) return L('Le Boucher piétine les pièges.', 'The Butcher tramples traps.');
  return L('Un klaxon peut les détourner en chemin.', 'A horn can pull them off course.');
}

export function trailTarget(trail: Trail, forecast: Forecast) {
  const s = S();
  const doors = forecast.doors.map(door => s.sector[door]).join(' / ');
  return s.enemy[trail.type] + ' → ' + (doors || L('Passage bloqué', 'Path blocked'));
}

export function trailCaption(trail: Trail, forecast: Forecast) {
  return trailTarget(trail, forecast) + ' · '
    + fmt(L('{n} {n:piège|pièges} à portée', '{n} {n:trap|traps} in range'), { n: forecast.cover });
}

/** Only put reported entrances and the kinds actually heard there on Hugo's photo.
 * Refresh the exposure each time the folded sheet is opened, including after a turn. */
export function approachReport(source: 'radio' | 'baker', rows: readonly SectorCount[], missed: number,
  state: GameState, expose: () => Picture, follow: (trail: Trail) => void, previous: Trail | null, desktop = false) {
  const s = S();
  const title = source === 'radio' ? L('Relevé du radioamateur', 'Radio operator’s report') : L('La tournée du boulanger', 'The baker’s round');
  const map = el('div', { class: 'approach-map' });
  const list = el('div', { class: 'approach-kinds' });
  const boss = el('div', { class: 'approach-boss' });
  const prediction = el('strong');
  const hint = el('span');
  const notes = el('div', { class: 'approach-notes' }, [prediction, hint]);
  notes.setAttribute('role', 'status');
  const action = el('button', { class: 'approach-go', text: (desktop ? L('Voir la porte', 'View door') : L('Suivre dans la cour', 'Follow in the yard')) + ' →' });
  const report = pickUp(el('details', { class: 'evening-report approach-report held-read', data: { lying: source } }, [
    el('summary', { text: title }),
    el('div', { class: 'approach-layout' }, [
      map, el('div', { class: 'approach-register' }, [list, boss]),
      el('div', { class: 'approach-legend', text: missed ? fmt(s.day.briefLookoutMissed, { n: missed })
        : source === 'radio' ? s.day.briefLookout : s.day.briefTonight }),
    ]),
    notes, action,
  ]));
  const sheet = report.querySelector('dialog')!;
  let selected = previous;
  let committed = false;
  action.addEventListener('click', () => {
    committed = true;
    // The yard takes this sheet away as it turns to the path: it is only asked to once the sheet has dissolved.
    closeSoftly(sheet);
  });
  sheet.addEventListener('close', () => {
    if (committed && selected && report.isConnected) follow(selected);
    committed = false;
    map.replaceChildren();
  });
  report.addEventListener('toggle', () => {
    if (!report.open || !sheet.open) return;
    const picture = expose();
    const { canvas, view } = picture;
    map.replaceChildren(canvas);
    const trace = desktop ? null : el('canvas', { class: 'approach-trace' });
    if (trace) {
      trace.width = canvas.width;
      trace.height = canvas.height;
      map.append(trace);
    }

    function choose(row: SectorCount) {
      const { sector } = row;
      for (const pin of pins) pin.setAttribute('aria-pressed', String(pin.dataset.sector === sector));
      const buttons = row.kinds.map(({ type, count }) => el('button', {
        class: 'approach-kind', data: { type }, onClick: () => plot(type, count),
      }, [figure(type), el('span', { text: s.enemy[type] }), el('b', { text: '×' + count })]));
      list.replaceChildren(...buttons);
      boss.textContent = row.boss ? fmt(s.day.briefBoss, { name: s.enemy[row.boss.type], w: row.boss.wave }) : '';
      function plot(type: EnemyTypeId, count: number) {
        for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.type === type));
        selected = { sector, type };
        if (trace) {
          const path = approachFrom(state.yard, selected);
          markPaths(picture, trace, path);
          prediction.textContent = trailCaption(selected, path);
        } else prediction.textContent = s.sector[sector] + ' · ' + s.enemy[type];
        hint.textContent = trackNote(state, selected, count);
        action.setAttribute('aria-description', s.sector[sector] + ' · ' + s.enemy[type]);
      }
      const initial = row.kinds.find(k => selected?.sector === sector && selected.type === k.type) ?? row.kinds[0]!;
      plot(initial.type, initial.count);
    }

    const pins = rows.map(row => {
      const spot = watchPoint(row.sector);
      const { x, y } = project(view, spot.x, spot.y);
      const button = el('button', {
        class: 'brief-row', data: { sector: row.sector, edge: y < view.h / 2 ? 'top' : 'bottom' },
        style: { left: x / view.w * 100 + '%', top: y / view.h * 100 + '%' }, onClick: () => choose(row),
      }, [el('span', { text: s.sector[row.sector] }), el('b', { text: String(row.total) })]);
      button.setAttribute('aria-label', fmt(s.day.briefSector, { sector: s.sector[row.sector], n: row.total }));
      return button;
    });
    map.append(...pins);
    const initial = rows.find(row => row.sector === selected?.sector) ?? rows[0]!;
    choose(initial);
    pins[rows.indexOf(initial)]!.focus({ preventScroll: true });
  });
  return report;
}
