import { crossedByWagon, onDriveway, type DrivewayImpact, type WagonPlan } from '../core/driveway';
import { SECTOR_IDS, type Cell, type DeviceTypeId } from '../core/types';
import type { YardForecast } from '../core/yard-forecast';
import { line, S } from '../engine/i18n';

export function exitLabel({ route }: WagonPlan) {
  return route === 'forward' ? line('Marche avant', 'Forward')
    : route === 'carefulReverse' ? line('Marche arrière lente', 'Slow reverse')
    : line('Marche arrière', 'Reverse');
}

export function lostTrapWarning(before: YardForecast['cover'], after: YardForecast['cover']) {
  const lost = SECTOR_IDS.filter(side => before[side] > 0 && !after[side]);
  return lost.length ? line('Sans piège au retour', 'No traps on return') + ' · ' +
    lost.map(side => S().sector[side]).join(', ') : '';
}

export function impactCount(impacts: readonly DrivewayImpact[]) {
  const broken = impacts.filter(hit => hit.after.broken).length;
  const moved = impacts.length - broken;
  return [
    broken && line(`${broken} casse${broken > 1 ? 's' : ''}`, `${broken} broken`),
    moved && line(`${moved} déplacement${moved > 1 ? 's' : ''}`, `${moved} moved`),
  ].filter(Boolean).join(' · ');
}

export function impactNames(impacts: readonly DrivewayImpact[]) {
  const types = new Map<DeviceTypeId, number>();
  let pushed = 0;
  for (const { after } of impacts) {
    if (after.broken) types.set(after.type, (types.get(after.type) ?? 0) + 1);
    else pushed++;
  }
  const names = [...types].map(([type, n]) => {
    const name = type === 'horn' ? line('Klaxon coincé', 'Trapped horn') : S().device[type].name;
    return n === 1 ? name : `${name} ×${n}`;
  });
  return [
    names.length && line('Casse prévue', 'Breaks') + ' · ' + names.join(', '),
    pushed && line('Déplacement → Klaxon', 'Moves → Horn') + (pushed > 1 ? ` ×${pushed}` : ''),
  ].filter(Boolean).join(' · ');
}

// A safe placement can close the other exit or take the last free shoulder.
// Report the consequences for the whole yard, including pieces already there.
export function drivewayNote(before: WagonPlan, next: WagonPlan, at?: Cell) {
  const wagon = line('Break', 'Wagon');
  const changes = next.impacts.filter(({ after }) => !before.impacts.some(hit =>
    hit.after.id === after.id && hit.after.broken === after.broken && hit.after.x === after.x && hit.after.y === after.y));
  if (changes.length) return { danger: true, text: wagon + ' · ' + impactNames(changes), changes };
  if (before.impacts.length > next.impacts.length) {
    return { danger: false, text: wagon + ' · ' + (impactCount(next.impacts) || line('Passage libre', 'Driveway clear')) };
  }
  if (!at) return null;
  if (crossedByWagon(next.route, at.x, at.y)) return { danger: false, text: S().day.drivewaySpikes };
  if (onDriveway(at.x, at.y) || crossedByWagon(before.route, at.x, at.y)) {
    return { danger: false, text: wagon + ' · ' + exitLabel(next) + line(' pour éviter cette case', ' to avoid this tile') };
  }
  return null;
}
