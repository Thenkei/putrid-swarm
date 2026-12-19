import { mopedTally, type MopedHit, type MopedPass } from '../core/night-tracks';
import { fmt, line as L } from '../engine/i18n';

export function mopedResult(pass: MopedPass) {
  const { touched, down } = mopedTally(pass);
  return touched ? fmt(L('{n} {n:touché|touchés} · {d} à terre', '{n} hit · {d} down'), { n: touched, d: down })
    : L('Aucune cible touchée', 'No targets hit');
}

export function impactLabel(hit: MopedHit) {
  const by = hit.by === 'blades' ? L('Lames', 'Blades') : L('Souffle', 'Blast');
  return by + (hit.fatal ? L(' · à terre', ' · down') : L(' · blessé', ' · wounded'));
}
