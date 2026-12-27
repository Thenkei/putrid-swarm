import type { ReturnReport } from '../core/return-report';
import { RESOURCE_IDS, type DeviceTypeId } from '../core/types';
import { units } from '../core/encounters';
import { assetUrl } from '../engine/assets';
import { el } from '../engine/dom';
import { describeCost, durationLabel, fmt, line as L, S } from '../engine/i18n';
import { costLine, resourceChip, shellChip } from './common';
import { repairName } from './repairs';

/** This projection changes no stock. The middle number
 * already excludes payments and the space taken by the moped. */
function projectedStock(report: ReturnReport) {
  const title = L('Stock après déchargement', 'Stock after unloading');
  const cells = [...RESOURCE_IDS, 'shells' as const].map(id => {
    const rounds = id === 'shells';
    const total = rounds ? report.shells : report.stock[id];
    const gain = rounds ? report.rounds : report.brought[id];
    const label = rounds ? S().shells.name : S().res[id];
    const chip = rounds ? shellChip('') : resourceChip(id, '');
    chip.setAttribute('aria-hidden', 'true');
    return el('div', { class: 'return-item', data: { item: id } }, [
      el('span', {}, [chip, label]),
      el('div', {}, [
        String(total - gain),
        el('b', { class: gain ? 'gain' : '', text: '+' + gain }),
        '=', el('strong', { text: String(total) }),
      ]),
    ]);
  });
  return el('div', { class: 'return-stock' }, [el('strong', { text: title }), ...cells]);
}

function repairAdvice(repairs: NonNullable<ReturnReport['repairs']>) {
  const missing = [describeCost(repairs.missing), repairs.late > 1e-9 ? durationLabel(repairs.late) : '']
    .filter(Boolean).join(L(' et ', ' and '));
  return [
    repairs.hours ? L('Travaux ', 'Repairs ') + durationLabel(repairs.hours) : '',
    repairs.hours ? (missing ? L('Il manque ', 'Still need ') + missing : L('Matériaux réunis', 'All materials packed')) : '',
    repairs.blocked ? L('Palissade à déplacer', 'Fence needs moving') : '',
  ].filter(Boolean).join(' · ');
}

export function returnLoad(report: ReturnReport, review: () => void): HTMLElement {
  const { displaced, brought, lost, rounds, repairs } = report;
  const s = S();
  const labels = s.encounter.arrival;
  const bikeArt = displaced && assetUrl('epic_moped_art');
  const bike = bikeArt ? el('img') : null;
  if (bike && bikeArt) {
    bike.src = bikeArt;
    bike.alt = '';
  }
  const action = el('button', { class: 'btn', onClick: event => { event.stopPropagation(); review(); } }, [
    el('kbd', { text: 'T' }), L('Décharger et voir les travaux', 'Unload and review repairs'),
  ]);
  action.setAttribute('aria-keyshortcuts', 'T');
  const devices = (types: readonly DeviceTypeId[]) => types.map(type => s.device[type].name).join(', ');
  const after = repairs?.after;
  const plan = after
    ? [L('Après travaux', 'After repairs'), durationLabel(after.hours) + L(' avant la nuit', ' of daylight left'),
      devices(after.buildable) || L('Aucune défense supplémentaire', 'No further defenses')].join(' · ')
    : report.buildable.length ? fmt(labels.canBuild, { list: devices(report.buildable) }) : labels.cannotBuild;
  const cargo = units(brought) || rounds;
  return el('section', { class: 'travel-load' }, [
    projectedStock(report),
    displaced ? el('p', { class: 'moped-delivery' }, [bike, labels.mopedOnBoard]) : null,
    cargo ? el('p', { class: 'travel-cargo' }, [
      s.loc.trunk, units(brought) ? costLine(brought, undefined, '+') : null, rounds ? shellChip('+' + rounds) : null,
    ]) : !displaced ? el('p', { text: labels.empty }) : null,
    displaced && units(displaced) ? el('p', { class: 'lost' }, [labels.mopedLeft, costLine(displaced, undefined, '−')]) : null,
    units(lost) ? el('p', { class: 'lost' }, [labels.lost, costLine(lost, undefined, '−')]) : null,
    repairs ? el('p', { class: 'travel-repairs' }, [
      report.unlocked[0] ? el('strong', { text: L('Réparable · ', 'Can repair · ') + repairName(report.unlocked[0]) }) : null,
      el('span', { class: 'repair-advice', text: repairAdvice(repairs) }), action,
    ]) : null,
    el('p', { class: 'muted', text: plan }),
  ]);
}
