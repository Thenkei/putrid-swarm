import type { DrivewayImpact } from '../core/driveway';
import { line, S } from '../engine/i18n';

/** Group identical outcomes in contact order. A trapped horn can break while another moves. */
export function drivewayReport(impacts: readonly DrivewayImpact[]): string {
  if (!impacts.length) return '';
  const counts = new Map<string, number>();
  for (const { after: { type, broken } } of impacts) {
    const outcome = broken
      ? line(type === 'fence' || type === 'barrier' ? 'cassée' : 'cassé', 'broken')
      : line('déplacé', 'moved');
    const label = S().device[type].name + ' ' + outcome;
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const parts = [...counts].map(([label, count]) => count === 1 ? label : `${label} ×${count}`);
  return [line('Break', 'Wagon'), ...parts].join(' · ');
}
