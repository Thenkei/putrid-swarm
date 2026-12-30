import { hasDaylight } from '../core/calendar';
import { confirmConvoy } from './day-choices';
import { RESOURCE_IDS, SECTOR_IDS, type GameState } from '../core/types';
import { approachCounts, charges, prepareWatch, removeWatch, rigHours, rigs, watchEnabled, watchFor, type Rig } from '../core/watch';
import { missingFor } from '../core/yard';
import type { App } from '../engine/app';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, S, line as L } from '../engine/i18n';
import { closeOnAnswer, closeSoftly } from '../engine/shade';
import { drawRig } from '../render/watch';
import { costLine } from './common';
import type { WireYard } from './wire-scene';
import './watch.css';

export function watchButton(app: App, refresh: () => void, still: WireYard['still']) {
  const state = app.state;
  if (!state || !watchEnabled(state.day, state)) return null;
  const built = watchFor(state, state.day);
  const sectorName = S().sector;
  const name = S().night.rig;
  const button = el('button', { class: 'btn week-button', data: { watch: built?.kind ?? 'open' },
    // When it takes two lines, the rig has the first one whole.
    text: built ? (name[built.kind] + ' ·').replaceAll(' ','\u00a0') + ' ' + sectorName[built.sector] : L('Piéger la lisière','Rig the hedges'),
    onClick: open,
  });
  button.setAttribute('aria-haspopup','dialog');
  return button;

  function open() {
    const current = app.state;
    if (!current) return;
    const count = approachCounts(current);
    const picture = still();
    const title = L('Traces dans la haie','Hedge tracks');
    const dialog = el('dialog', { class: 'week-paper watch-paper' });
    dialog.setAttribute('aria-label', title);
    const heading = el('header', {}, [
      el('b', { text: title }),
      el('button', { class: 'week-close', text: L('Fermer','Close'), onClick: () => closeSoftly(dialog) }),
    ]);
    const map = el('div', { class: 'watch-map', style: {
      backgroundImage: 'url("' + picture.url + '")', aspectRatio: String(picture.ratio),
    } });
    const choices = el('div', { class: 'watch-rigs' });
    const note = el('div', { class: 'watch-note' });
    note.setAttribute('role','status');
    const fee = durationLabel(rigHours);
    const types = (['wire','chimes'] as const).filter(kind =>
      built ? built.kind === kind : SECTOR_IDS.some(sector => count(sector,kind) > 0));
    const prey = { wire: L('Coureurs','Runners'), chimes: L('Chiens','Dogs') };
    const tools = types.map(kind => {
      const recipe = el(built ? 'div' : 'button', { class: 'watch-tool', data: { tool:kind },
        ...(!built && { onClick: () => select(kind) }) }, [
        el('b', { text: name[kind] }), el('span', { text: prey[kind] }),
        built ? el('strong',{text: sectorName[built.sector]}) : costLine(rigs[kind].cost, current.inventory, '−'),
      ]);
      const sample = el('canvas');
      sample.width = 224;
      sample.height = 112;
      const ctx = sample.getContext('2d');
      if (ctx) {
        ctx.translate(48,kind === 'wire' ? 77 : 91);
        ctx.scale(2,2);
        drawRig(ctx,kind,charges,3);
        recipe.prepend(sample);
      }
      choices.append(recipe);
      return recipe;
    });

    function commit(next: GameState | null, confirmed = false) {
      if (!next || !current || app.state !== current) return;
      if (!confirmed && !confirmConvoy(current, next.hoursLeft, () => commit(next, true))) return;
      closeOnAnswer(dialog, () => {
        app.state = next;
        app.save();
        audio.play(built ? 'rummage' : 'build');
        refresh();
      });
    }

    // Only the pinned entrances spend resources. Changing tools just reads
    // the tracks again. Names move with the actual projection of the yard.
    const select = (kind: Rig) => {
      if (!built) tools.forEach((tool,i) => tool.setAttribute('aria-pressed',String(types[i] === kind)));
      const shortage = missingFor(current.inventory, rigs[kind].cost);
      const short = RESOURCE_IDS.filter(id=>shortage[id]).map(id=>S().res[id]).join(', ');
      const reason = !hasDaylight(current, rigHours) ? L('Il ne reste plus assez de jour.','Not enough daylight left.')
        : short ? L('Il manque du matériel','Missing parts') + ' · ' + short : '';
      const lost = built && !count(built.sector, kind);
      note.classList.toggle('watch-warning', built ? !!lost : !!reason);
      note.textContent = built
        ? lost ? L('Les traces ont changé de direction. Le piège est hors du passage.', 'The tracks have changed direction. The rig is off their route.')
          : L('En place pour cette nuit.', 'Set for tonight.')
        : reason || L('Choisissez la haie où poser le piège', 'Choose a hedge to set the rig') + ' · ' + fee;
      map.replaceChildren();
      for (const sector of SECTOR_IDS) {
        const n = count(sector, kind);
        const here = built?.sector === sector;
        if (!n && !here) continue;
        const { x, y } = picture.hedges[sector];
        const pin = el('button', {
          class: 'watch-pin' + (here ? ' placed' : ''),
          data: { rig:kind, sector, side:y < 50 ? 'top' : 'bottom' },
          style: { left:x+'%', top:y+'%' },
          disabled: !!built || !!reason,
          onClick: () => commit(prepareWatch(current,kind,sector)),
        }, [el('span',{text:sectorName[sector]}), el('strong',{text:'×'+n})]);
        pin.setAttribute('aria-label', [name[kind],sectorName[sector],prey[kind]+' × '+n].join(' · '));
        map.append(pin);
      }
    };
    if (built) {
      choices.append(el('button', { class: 'watch-undo', onClick: () => commit(removeWatch(current)) }, [
        el('b', { text: L('Décrocher','Take down') + ' · +' + fee }),
        costLine(rigs[built.kind].cost,undefined,'+'),
      ]));
    }
    const first = types.find(kind => !Object.keys(missingFor(current.inventory,rigs[kind].cost)).length) ?? types[0];
    if (first) select(first);
    dialog.append(heading, el('div', { class:'watch-layout' }, [choices,map]), note,
      el('p', {text: L('Les nombres indiquent les passages prévus. Les trois premiers perdent leur élan et restent bloqués 3 s. Deux traits jaunes à la caméra ? Éclairez-les avant le départ.',
        'Numbers show how many will arrive. The first three lose their burst and stop for 3 s. Two yellow marks on the monitor? Shine a light before they take off.')}));
    dialog.addEventListener('keydown', e => e.stopPropagation());
    dialog.addEventListener('close', () => {
      dialog.remove();
      if (app.state === current) button.focus();
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
  }
}
