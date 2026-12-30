import { wagonPlan } from '../core/driveway';
import { clockLabel } from '../core/game';
import { healthAt, repairEstimate, repairPlan, repairStep, type RepairKey, type RepairSite } from '../core/repairs';
import { RESOURCE_IDS, SECTOR_IDS, type Cost, type GameState } from '../core/types';
import { missingFor } from '../core/yard';
import { yardForecast } from '../core/yard-forecast';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, fmt, healthLabel, line as L, S } from '../engine/i18n';
import { closeOnAnswer, closeSoftly, type Under } from '../engine/shade';
import { PhotoCamera } from '../render/photo-camera';
import { paintRepair } from '../render/repairs';
import { costLine, resourceChip } from './common';
import { drivewayNote } from './driveway';
import './repairs.css';

export function repairName(site: RepairSite) {
  const s = S();
  if (site.key === 'house') return s.day.house;
  const sector = s.sector[site.sector!];
  return site.type ? s.device[site.type].name + ' · ' + sector : fmt(s.day.door, { sector });
}

const timesCost = (cost: Cost, times: number): Cost =>
  Object.fromEntries(Object.entries(cost).map(([resource, n]) => [resource, n * times]));

/** Only an accepted list of actions leaves this screen. The morning report can
 * use tomorrow's actual opening stock without advancing the campaign on cancel. */
export function openRepairs(start: GameState, sites: RepairSite[], dawn: boolean, initial: RepairKey | undefined,
  scene: Under<readonly RepairKey[]>) {
  const title = L('Tour des dégâts', 'Damage survey');
  const root = el('dialog', { class: 'repairs' });
  root.setAttribute('aria-label', title);
  const canvas = el('canvas');
  let selected = sites.find(site => site.key === initial) ?? sites[0]!;
  let preview = start;
  const steps: RepairKey[] = [];
  const original = yardForecast(start.yard.devices);
  const departure = wagonPlan(start);
  const time = el('strong');
  const supplies = el('div', { class: 'repair-supplies' });
  const caption = el('div', { class: 'repair-caption' });
  const note = el('div', { class: 'repair-note' });
  note.setAttribute('aria-live', 'polite');
  const status = el('div', { class: 'repair-status' }, [time, supplies]);
  status.setAttribute('aria-live', 'polite');
  const list = el('div', { class: 'repair-list' });
  const cancel = el('button', { text: L('Annuler', 'Cancel'), class: 'repair-cancel', onClick: () => close() });
  const accept = el('button', { class: 'repair-accept', onClick: () => close(steps) });
  const add = el('button', { class: 'repair-add', onClick: () => change(selected, 1) });
  const remaining = el('div', { class: 'repair-remaining' });
  const fill = el('button', { class: 'repair-fill', onClick: () => {
    const rest = repairEstimate(preview.yard);
    const all = repairPlan(preview, rest.actions);
    if (!all.ok || rest.blocked) return;
    steps.push(...rest.actions);
    preview = all.value;
    audio.play('click');
    refresh();
  } });
  const reset = el('button', { class: 'repair-reset', text: L('Effacer le devis', 'Clear plan'), onClick: () => {
    steps.length = 0;
    preview = start;
    audio.play('click');
    refresh();
  } });
  const photo = el('div', { class: 'repair-photo' }, [canvas, caption, add]);
  const camera = new PhotoCamera(canvas, seen => { if (root.open) paintRepair(canvas, preview, selected.key, seen); });
  const observer = new ResizeObserver(() => camera.show());
  const rows = sites.map(site => {
    const name = repairName(site);
    const hp = el('span');
    const less = el('button', { class: 'repair-less', text: '−', onClick: () => change(site, -1) });
    const more = el('button', { class: 'repair-more', text: '+', onClick: () => change(site, 1) });
    less.setAttribute('aria-label', L('Retirer une réparation · ', 'Remove one repair · ') + name);
    more.setAttribute('aria-label', L('Ajouter une réparation · ', 'Add one repair · ') + name);
    const meter = el('i'), bill = el('small');
    const view = el('button', { class: 'repair-site', onClick: () => select(site) }, [
      el('b', { text: name }), hp, el('span', { class: 'repair-track' }, [meter]), bill,
    ]);
    const row = el('div', { class: 'repair-row', data: { site: String(site.key) } }, [less, view, more]);
    list.append(row);
    return { row, site, less, more, view, hp, meter, bill };
  });
  const count = el('span');
  list.append(el('div', { class: 'repair-rest' }, [remaining, fill, reset]));
  root.append(
    el('header', {}, [el('h2', { text: title }), count, cancel]),
    el('section', {}, [photo, note]),
    el('aside', {}, [list, status, accept]),
  );
  function dispose() {
    observer.disconnect();
    camera.stop();
    root.close();
    root.remove();
  }
  function close(result?: readonly RepairKey[]) {
    const gone = () => {
      dispose();
      scene.gone();
    };
    if (result) closeOnAnswer(root, () => scene.decided(result), gone);
    else closeSoftly(root, gone);
  }
  function select(site: RepairSite) {
    if (site !== selected) audio.play('camera');
    selected = site;
    refresh();
  }
  function change(site: RepairSite, delta: number) {
    selected = site;
    if (delta < 0) {
      const i = steps.lastIndexOf(site.key);
      if (i < 0) return;
      steps.splice(i, 1);
      const back = repairPlan(start, steps);
      if (!back.ok) throw new Error('Removing work invalidated the remaining repairs');
      preview = back.value;
    } else {
      const next = repairStep(preview, site.key);
      if (!next.ok) {
        audio.play('deny');
        refresh();
        return;
      }
      preview = next.value;
      steps.push(site.key);
    }
    audio.play('click');
    refresh();
  }
  function refresh() {
    let full = 0;
    for (const { site, view, row, less, more, hp, meter, bill } of rows) {
      const now = healthAt(preview.yard, site.key);
      const done = now >= site.max;
      if (done) full++;
      view.setAttribute('aria-pressed', String(site === selected));
      row.classList.toggle('chosen', now > site.hp);
      row.classList.toggle('open-breach', now === 0);
      less.disabled = !steps.includes(site.key);
      more.disabled = done;
      hp.textContent = (now > site.hp ? healthLabel(site.hp) + ' → ' : '') + healthLabel(now) + ' / ' + site.max;
      meter.style.setProperty('--before', 100 * site.hp / site.max + '%');
      meter.style.setProperty('--after', 100 * now / site.max + '%');
      // What is planned for it, or what one go at it would take.
      const times = Math.max(1, steps.filter(step => step === site.key).length);
      bill.replaceChildren(costLine(timesCost(site.cost, times)), durationLabel(site.hours * times));
    }
    const rest = repairEstimate(preview.yard);
    const missing = missingFor(preview.inventory, rest.cost);
    const short = Object.keys(missing).length > 0;
    const late = rest.hours > preview.hoursLeft + 1e-9;
    const finished = full === sites.length;
    remaining.replaceChildren();
    if (finished) {
      remaining.textContent = L('Tout est prévu.', 'All work included.');
    } else {
      remaining.append(el('span', { text: L('Reste à prévoir · ', 'Still to plan · ') + durationLabel(rest.hours) }), costLine(rest.cost));
      if (short) remaining.append(el('span', { class: 'risk' }, [L('Il manque ', 'Short by '), costLine(missing)]));
      if (late) remaining.append(el('span', { class: 'risk', text: L('Temps manquant · ', 'Time short · ') +
        durationLabel(rest.hours - preview.hoursLeft) }));
      if (rest.blocked) remaining.append(el('span', { class: 'risk', text: L('Garder un passage dans la palissade.', 'Leave a gap in the fence.') }));
    }
    reset.hidden = !steps.length;
    fill.hidden = short || late || !!rest.blocked || finished;
    fill.textContent = steps.length ? L('Prévoir le reste', 'Include the rest') : L('Tout prévoir', 'Plan all repairs');
    count.textContent = '✓ ' + full + ' / ' + sites.length;
    count.title = L('Entièrement réparés', 'Fully repaired');
    count.setAttribute('aria-label', count.title + ' ' + full + ' / ' + sites.length);
    const { key, max, sector } = selected;
    const now = healthAt(preview.yard, key);
    const next = repairStep(preview, key);
    caption.textContent = repairName(selected) + ' · ' + healthLabel(now) + ' / ' + max;
    add.disabled = !next.ok;
    add.textContent = next.ok ? '+' + healthLabel(healthAt(next.value.yard, key) - now) + L(' PV', ' HP')
      : now >= max ? L('✓ En état', '✓ Restored') : L('Indisponible', 'Unavailable');
    // A refused next step does not undo the risks of work already on the bill.
    note.replaceChildren();
    if (!next.ok && now < max) {
      const error = next.error;
      const reason = el('div', { class: 'risk' });
      if (error.code === 'cannot_afford') reason.append(L('Pour cette réparation, il manque ', 'Short for this repair · '), costLine(error.missing));
      else reason.textContent = error.code === 'seals_routes'
        ? L('Cette palissade fermerait le dernier passage.', 'This fence would block the last way in.')
        : L('Temps insuffisant · ', 'Not enough time · ') + durationLabel(selected.hours);
      note.append(reason);
    }
    const forecast = yardForecast(preview.yard.devices, original);
    const changed = SECTOR_IDS.filter(s => forecast.cover[s] !== original.cover[s]);
    const car = drivewayNote(departure, wagonPlan(preview));
    if (car?.danger) note.append(el('div', { class: 'risk', text: car.text }));
    const lanes = changed.length ? changed : sector ? [sector] : [];
    if (changed.length || !note.childElementCount) {
      const loss = changed.some(s => forecast.cover[s] < original.cover[s]);
      const text = lanes.length ? L('Pièges à portée · ', 'Traps in range · ')
        + lanes.map(s => S().sector[s] + ' ' + original.cover[s] +
          (forecast.cover[s] === original.cover[s] ? '' : ' → ' + forecast.cover[s])).join(' · ')
        : L('Portes à réparer · ', 'Doors to repair · ') + sites.filter(site => site.sector && !site.type &&
          healthAt(preview.yard, site.key) < site.max).length;
      note.append(el('div', { class: loss ? 'risk' : '', text }));
    }
    time.textContent = clockLabel(start.hoursLeft) + ' → ' + clockLabel(preview.hoursLeft) +
      ' · ' + durationLabel(start.hoursLeft - preview.hoursLeft);
    supplies.replaceChildren(...RESOURCE_IDS.map(id => {
      const before = start.inventory[id], after = preview.inventory[id];
      return resourceChip(id, before === after ? after : before + '→' + after, before === after ? '' : 'spent');
    }));
    accept.disabled = !steps.length;
    accept.textContent = dawn
      ? fmt(L('Commencer le jour {n} et réparer', 'Start day {n} and repair'), { n: start.day })
      : L('Valider les réparations', 'Confirm repairs');
    camera.show();
  }
  function reveal() {
    const current = rows[sites.indexOf(selected)]!;
    current.view.focus({ preventScroll: true });
    current.row.scrollIntoView({ block: 'nearest' });
  }
  root.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      select(sites[(sites.indexOf(selected) + (e.key === 'ArrowUp' ? -1 : 1) + sites.length) % sites.length]!);
      reveal();
    } else if (!e.repeat && ['+', '=', '-'].includes(e.key)) {
      e.preventDefault();
      change(selected, e.key === '-' ? -1 : 1);
    }
  });
  root.addEventListener('cancel', e => { e.preventDefault(); close(); });
  document.body.append(root);
  root.showModal();
  refresh();
  reveal();
  observer.observe(canvas);
  return { dispose };
}
