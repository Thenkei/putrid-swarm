import { canLeave } from '../core/escape';
import type { duskChoices } from '../core/dusk';
import { clockLabel, daylightMinutes } from '../core/game';
import { LAMP_HOURS } from '../core/lamp';
import { RATTLE_COST, RATTLE_HOURS } from '../core/rattle';
import { SIREN_COST } from '../core/siren';
import { TAPE_FREE_HOURS } from '../core/tape';
import { SECTOR_IDS, type Cost, type GameState } from '../core/types';
import { rigHours, rigs } from '../core/watch';
import { el } from '../engine/dom';
import { durationLabel, fmt, healthLabel, line as L, S } from '../engine/i18n';
import { closeOnAnswer, closeSoftly, closeThenAnswer } from '../engine/shade';
import { costLine } from './common';
import { repairName } from './repairs';
import { incidentTitle } from './week';
import './dusk.css';

type Task = 'incident' | 'repair' | 'watch' | 'tins' | 'siren' | 'lamp' | 'tape' | 'kitchen' | 'drill';
type Choice = Task | 'stay' | 'wait';
type Work = NonNullable<ReturnType<typeof duskChoices>>;

/** Every row just opens the existing tool. Only the player can commit a repair,
 * choose an answer, arm the defence or spend the rest of the day. */
function tasks(work: Work, leave: (choice: Choice) => void, { day, hoursLeft }: GameState) {
  const { incident, repair, watch, tins, siren, lamp, tape, kitchen } = work;
  const s = S();
  const task = (action: Task, title: string, detail: string, price?: Cost, refund = false) => el('button', {
    class: 'dusk-task', data: { task: action }, onClick: () => leave(action),
  }, [
    el('span', {}, [el('b', { text: title }), el('small', { text: detail.replace(/ (min|h)\b/g, '\u00a0$1') })]),
    price ? costLine(price, undefined, refund ? '+' : '') : null, el('i', { text: '›' }),
  ]);
  return [
    day <= 2 && task('drill', L('Tester les pièges', 'Test traps'), L('Temps et stock intacts', 'No time or supplies spent')),
    repair && task('repair', repairName(repair.site) + ' · ' + healthLabel(repair.site.hp) + ' → ' + healthLabel(repair.hp),
      L('Réparer · ', 'Repair · ') + durationLabel(repair.site.hours) + ' → ' + clockLabel(hoursLeft - repair.site.hours), repair.site.cost),
    incident && task('incident', '✦ ' + incidentTitle(incident), hoursLeft > 1
      ? L('Laisser sans réponse en passant la nuit', 'Skipping to night leaves this unanswered')
      : L('Dernière occasion de répondre', 'Last chance to answer')),
    tape && task('tape', L('Coin télé · cassette coincée', 'TV corner · jammed tape'),
      L('Pour enregistrer cette nuit · ', 'To record tonight · ') + durationLabel(TAPE_FREE_HOURS)),
    lamp && task('lamp', L('Fenêtre du bureau', 'Study window'),
      L('Comparer le tirage · un essai prend ', 'Compare the print · each try takes ') + durationLabel(LAMP_HOURS)),
    kitchen && task('kitchen', L('Cuisine · gazinière', 'Kitchen · stove'),
      kitchen.porch ? L('Prête à sortir sur le perron · sans délai', 'Ready to push onto the porch · no time cost')
        : kitchen.canFinish ? L('Pour finir · ', 'To finish · ') + durationLabel(kitchen.left) + ' minimum'
        : L('Avancer de ', 'Work for ') + durationLabel(kitchen.cost) + L(' · à finir plus tard', ' · finish later')),
    watch?.recover && task('watch', s.night.rig[watch.kind] + ' · ' + s.sector[watch.recover],
      L('Hors du passage · récupérer ', 'Off the route · reclaim ') + durationLabel(rigHours), rigs[watch.kind].cost, true),
    watch && !watch.recover ? task('watch', s.night.rig[watch.kind],
      L('Choisir une haie · ', 'Choose a hedge · ') + durationLabel(rigHours), rigs[watch.kind].cost) : null,
    tins ? task('tins', s.rattle.title, L('Tendre le fil · ', 'String the wire · ') + durationLabel(RATTLE_HOURS)
      + ' → ' + clockLabel(hoursLeft - RATTLE_HOURS), RATTLE_COST) : null,
    siren ? task('siren', s.spot.townhall.siren, L('La batterie peut encore être branchée', 'Still time to connect the battery'), SIREN_COST) : null,
  ];
}

export function openDusk(state: GameState, work: Work, done: (choice: Choice) => void) {
  const s = S();
  const dialog = el('dialog', { class: 'modal dusk-check dusk-compact' });
  const leave = (choice: Choice) => {
    if (!dialog.open) return;
    const answer = () => {
      dialog.remove();
      done(choice);
    };
    // The night comes down on the window, which dissolves in it: the yard is not lit again before it.
    if (choice === 'wait') closeOnAnswer(dialog, () => done(choice), () => dialog.remove());
    else if (choice !== 'stay') closeThenAnswer(dialog, answer);
    else closeSoftly(dialog, answer);
  };
  const breaches = SECTOR_IDS.filter(sector => state.yard.barricades[sector].hp <= 0);
  const choices = el('div', { class: 'dusk-tasks' }, [
    canLeave(state) && el('button', { class: 'dusk-task convoy-warning', onClick: () => leave('stay') }, [
      el('span', {}, [el('b', { text: L('Le convoi partira sans vous', 'The convoy will leave without you') }),
        el('small', { text: L('Revenir à la cour · départ jusqu’à 10 h', 'Back to the yard · leave by 10 am') })]),
    ]),
    breaches.length > 0 && el('div', { class: 'breach', text: L('Brèche · ', 'Breach · ') + breaches.map(id => s.sector[id]).join(', ') }),
    ...tasks(work, leave, state),
  ]);
  const minutes = daylightMinutes(state.hoursLeft);
  const stay = el('button', { class: 'btn', text: s.day.waitNo, onClick: () => leave('stay') });
  const wait = el('button', { class: 'btn btn-primary', text: minutes ? s.day.waitYes : L('Commencer la nuit', 'Start the night'), onClick: () => leave('wait') });
  const question = el('h2', { text: minutes
    ? fmt(s.day.waitNightConfirm, { duration: durationLabel(minutes / 60) })
    : L('La nuit tombe. Tout est prêt ?', 'Night is falling. Ready?') });
  question.id = 'wait-night-question';
  dialog.setAttribute('aria-labelledby', question.id);
  dialog.append(el('header', {}, [el('time', { text: clockLabel(state.hoursLeft) }), question]),
    choices, el('footer', {}, [stay, wait]));
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('cancel', event => { event.preventDefault(); leave('stay'); });
  document.body.append(dialog);
  stay.autofocus = true;
  dialog.showModal();
  return () => leave('stay');
}
