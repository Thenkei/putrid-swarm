import { SECTOR_IDS } from '../core/types';
import { approachCounts, prepareWatch, rigs, watchEnabled, watchFor, type Rig } from '../core/watch';
import type { App } from '../engine/app';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { S, line } from '../engine/i18n';
import { costLine } from './common';

export function watchButton(app: App, refresh: () => void) {
  const state = app.state;
  if (!state || !watchEnabled(state.day, state)) return null;
  const built = watchFor(state, state.day);
  const sectorName = S().sector;
  const name = { wire: line('Fil à ressort','Spring wire'), chimes: line('Carillon','Chimes') };
  const button = el('button', { class: 'btn week-button', data: { watch: built?.kind ?? 'open' },
    text: built ? name[built.kind] + ' · ' + sectorName[built.sector] : line('Piéger la lisière','Rig the hedges'),
    onClick: () => {
      const current = app.state;
      if (!current) return;
      const count = approachCounts(current);
      const dialog = el('dialog', { class: 'week-paper' });
      const heading = el('header', {}, [
        el('b', { text: line('TRACES DANS LA HAIE','HEDGE TRACKS') }),
        el('button', { class:'week-close', text:line('Fermer','Close'), onClick: () => dialog.close() }),
      ]);
      dialog.append(heading, el('p', { text: built
        ? line('En place pour ce soir', 'Set for tonight') + ' · ' + name[built.kind] + ' · ' + sectorName[built.sector]
        : line('Une pose de 15 min pour cette nuit. Les trois premiers pris dans la haie perdent leur élan et restent bloqués 3 s.',
          'One 15 min job for tonight. The first three caught at the hedge lose their burst and stop for 3 s.') }),
        el('p', { text: line('Deux traits jaunes à la caméra ? Éclaire-les avant le départ.',
          'Two yellow marks on the monitor? Shine a light before they take off.') }));
      const section = (kind: Rig, title: string) => {
        const choices = el('div', { class: 'week-answers' });
        for (const sector of SECTOR_IDS) {
          const n = count(sector, kind);
          if (!n) continue;
          const next = prepareWatch(current, kind, sector);
          choices.append(el('button', { class: 'btn', data: { rig: kind, sector },
            text: sectorName[sector] + '  × ' + n, disabled: !next,
            onClick: () => {
              if (!next || app.state !== current) return;
              app.state = next;
              app.save();
              audio.play('build');
              dialog.close();
            },
          }));
        }
        if (choices.childElementCount) dialog.append(el('section', {}, [
          el('b', { text: name[kind] + '  ·  ' + title }),
          !built && costLine(rigs[kind].cost, current.inventory, '−'), choices,
        ]));
      };
      section('wire', line('Les coureurs s’arrêtent puis sprintent.', 'Runners pause, then sprint.'));
      section('chimes', line('Les chiens accélèrent en duo.', 'Dogs pick up speed in pairs.'));
      dialog.addEventListener('keydown', e => e.stopPropagation());
      dialog.addEventListener('close', () => {
        dialog.remove();
        if (app.state !== current) refresh();
        else button.focus();
      }, { once: true });
      document.body.append(dialog);
      dialog.showModal();
    },
  });
  return button;
}
