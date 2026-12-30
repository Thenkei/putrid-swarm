import { DEVICES } from '../core/data/devices';
import { canLeave } from '../core/escape';
import { duskChoices, expectedSectors } from '../core/dusk';
import { clockLabel, daylightMinutes } from '../core/game';
import { LAMP_HOURS } from '../core/lamp';
import { RATTLE_COST, RATTLE_HOURS } from '../core/rattle';
import { SIREN_COST } from '../core/siren';
import { TAPE_FREE_HOURS } from '../core/tape';
import type { Cost, DeviceTypeId, GameState, SectorId } from '../core/types';
import { rigHours, rigs } from '../core/watch';
import { approachFrom, type Trail } from '../core/yard-forecast';
import { assetUrl } from '../engine/assets';
import { el } from '../engine/dom';
import { durationLabel, fmt, healthLabel, line as L, S } from '../engine/i18n';
import { closeOnAnswer, closeSoftly, closeThenAnswer } from '../engine/shade';
import { deviceArt } from '../render/defenses';
import type { View } from '../render/projection';
import { markPaths, trailTarget } from './approach-report';
import { costLine, inventoryBar } from './common';
import { repairName } from './repairs';
import { incidentTitle } from './week';
import './dusk.css';

type Task = 'incident' | 'repair' | 'watch' | 'tins' | 'siren' | 'lamp' | 'tape' | 'kitchen';
type Choice = Task | 'stay' | 'wait' | { trail: Trail; build?: DeviceTypeId };
type Work = NonNullable<ReturnType<typeof duskChoices>>;
type Picture = { canvas: HTMLCanvasElement; view: View };

/** A walking route from a known hedge, not a reveal of the night's waves.
 * The selected route is the one the player will see when picking up a piece. */
function approaches(state: GameState, picture: Picture, leave: (choice: Choice) => void) {
  const name = S().sector;
  const paths = expectedSectors(state).map(sector => {
    const trail: Trail = { sector, type: 'shambler' };
    const forecast = approachFrom(state.yard, trail);
    const breach = forecast.doors.find(door => state.yard.barricades[door].hp <= 0);
    return { trail, forecast, breach };
  });
  // A route may end at a different door after a fence redirects the walkers.
  let active = paths.find(p => p.breach && !p.forecast.cover) ?? paths.find(p => p.breach)
    ?? paths.find(p => p.forecast.doors.length && !p.forecast.cover) ?? paths[0]!;
  const trace = el('canvas');
  trace.width = picture.canvas.width;
  trace.height = picture.canvas.height;
  const count = el('strong');
  const route = el('span');
  const label = el('span', { class: 'dusk-caption' }, [route, count]);
  label.setAttribute('aria-live', 'polite');
  const see = el('button', { class: 'dusk-picture', onClick: () => leave({ trail: active.trail }) }, [
    picture.canvas, trace, label, el('span', { class: 'dusk-follow', text: L('Suivre dans la cour', 'Follow in the yard') + ' →' }),
  ]);
  const tabs = paths.map(p => {
    const warning = p.breach ? L('Brèche · ', 'Breach · ') + name[p.breach] : '';
    const button = el('button', {
      data: { hedge: p.trail.sector }, text: name[p.trail.sector], onClick: () => select(p.trail.sector),
    });
    if (warning) {
      button.title = warning;
      button.setAttribute('aria-label', name[p.trail.sector] + ' · ' + warning);
      button.classList.add('breach');
    }
    return button;
  });
  function select(sector: SectorId) {
    active = paths.find(p => p.trail.sector === sector)!;
    tabs.forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.hedge === sector)));
    markPaths(picture, trace, active.forecast);
    route.textContent = active.breach ? L('Brèche · ', 'Breach · ') + name[active.breach] : trailTarget(active.trail, active.forecast);
    const n = active.forecast.cover;
    count.textContent = !active.forecast.doors.length ? '' : n ? fmt(L('{n} {n:piège|pièges} à portée', '{n} {n:trap|traps} in range'), { n })
      : L('Aucun piège à portée', 'No traps in range');
    count.classList.toggle('bare', !n);
  }
  select(active.trail.sector);
  return {
    node: el('div', { class: 'dusk-routes' }, [el('div', { class: 'dusk-hedges' }, tabs), see]),
    pick: (build: DeviceTypeId) => leave({ trail: active.trail, build }),
  };
}

/** Every row just opens the existing tool. Only the player can commit a repair,
 * choose an answer, arm the defence or spend the rest of the day. */
function tasks(work: Work, leave: (choice: Choice) => void, hoursLeft: number) {
  const { incident, repair, watch, tins, siren, lamp, tape, kitchen } = work;
  const s = S();
  const task = (action: Task, title: string, detail: string, price?: Cost, refund = false) => el('button', {
    class: 'dusk-task', data: { task: action }, onClick: () => leave(action),
  }, [
    el('span', {}, [el('b', { text: title }), el('small', { text: detail.replace(/ (min|h)\b/g, '\u00a0$1') })]),
    price ? costLine(price, undefined, refund ? '+' : '') : null, el('i', { text: '›' }),
  ]);
  return [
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

/** Keep the consequences of a breach or an unguarded approach visible on PC,
 * without plotting the walkers' paths or opening a second construction bar. */
function warnings(state: GameState) {
  const breaches = new Set<SectorId>();
  const bare: SectorId[] = [];
  for (const sector of expectedSectors(state)) {
    const { doors, cover } = approachFrom(state.yard, { sector, type: 'shambler' });
    const broken = doors.filter(door => state.yard.barricades[door].hp <= 0);
    for (const door of broken) breaches.add(door);
    if (doors.length && !broken.length && !cover) bare.push(sector);
  }
  const names = (sectors: SectorId[]) => sectors.map(id => S().sector[id]).join(', ');
  return [
    breaches.size > 0 && el('div', { class: 'breach', text: L('Brèche · ', 'Breach · ') + names([...breaches]) }),
    bare.length > 0 && el('div', { class: 'bare', text: L('Aucun piège à portée · ', 'No traps in range · ') + names(bare) }),
  ];
}

export function openDusk(state: GameState, work: Work, getPicture: () => Picture, done: (choice: Choice) => void, desktop = false) {
  const s = S();
  const dialog = el('dialog', { class: 'modal dusk-check' });
  const leave = (choice: Choice) => {
    if (!dialog.open) return;
    const answer = () => {
      dialog.remove();
      done(choice);
    };
    // The night comes down on the window, which dissolves in it: the yard is not lit again before it.
    if (choice === 'wait') closeOnAnswer(dialog, () => done(choice), () => dialog.remove());
    // What it leads to opens over it as it goes: the yard does not flash between the two. Not with the painted yard in it.
    else if (desktop && choice !== 'stay') closeThenAnswer(dialog, answer);
    else closeSoftly(dialog, answer);
  };
  const picture = desktop ? null : getPicture();
  const routes = picture && approaches(state, picture, leave);
  const plans = picture && routes ? work.build.map(type => {
    const art = deviceArt(type, 0, type === 'fence' ? 'resting' : 'armed', picture.view.rot);
    const img = el('img');
    img.alt = '';
    const url = assetUrl(art.key);
    if (url) img.src = url;
    const def = DEVICES[type];
    return el('button', { class: 'dusk-build', data: { build: type }, onClick: () => routes.pick(type) }, [
      img, el('span', {}, [el('b', { text: s.device[type].name }),
        el('small', {}, [durationLabel(def.buildHours), costLine(def.cost)])]),
    ]);
  }) : [];
  const choices = el('div', { class: 'dusk-tasks' }, [
    canLeave(state) && el('button', { class: 'dusk-task convoy-warning', onClick: () => leave('stay') }, [
      el('span', {}, [el('b', { text: L('Le convoi partira sans vous', 'The convoy will leave without you') }),
        el('small', { text: L('Revenir à la cour · départ jusqu’à 10 h', 'Back to the yard · leave by 10 am') })]),
    ]),
    ...(desktop ? warnings(state) : [el('h3', { text: L('Encore possible aujourd’hui', 'Still possible today') })]),
    ...tasks(work, leave, state.hoursLeft),
    plans.length ? el('details', { class: 'dusk-plans' }, [
      el('summary', { text: L('Travaux disponibles', 'Available defenses') + ' · ' + plans.length }),
      el('div', { class: 'dusk-tools' }, plans),
    ]) : null,
  ]);
  if (!desktop && choices.childElementCount === 1) choices.replaceChildren(el('p', { class:'muted',
    text:L('Plus de travaux à temps. Vérifiez une dernière fois les accès.', 'No time for more work. Check the approaches one last time.') }));
  const minutes = daylightMinutes(state.hoursLeft);
  dialog.classList.toggle('dusk-compact', desktop);
  dialog.classList.toggle('dusk-brief', !desktop && !plans.length && choices.childElementCount < 3);
  const stay = el('button', { class: 'btn', text: s.day.waitNo, onClick: () => leave('stay') });
  const wait = el('button', { class: 'btn btn-primary', text: minutes ? s.day.waitYes : L('Commencer la nuit', 'Start the night'), onClick: () => leave('wait') });
  const question = el('h2', { text: minutes
    ? fmt(s.day.waitNightConfirm, { duration: durationLabel(minutes / 60) })
    : L('La nuit tombe. Tout est prêt ?', 'Night is falling. Ready?') });
  question.id = 'wait-night-question';
  dialog.setAttribute('aria-labelledby', question.id);
  const stock = desktop ? null : inventoryBar(state.inventory);
  stock?.setAttribute('aria-label', L('Réserves au refuge', 'Stock at home'));
  dialog.append(el('header', {}, [el('time', { text: clockLabel(state.hoursLeft) }), question, stock]));
  if (routes) dialog.append(routes.node);
  dialog.append(choices, el('footer', {}, [stay, wait]));
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('cancel', event => { event.preventDefault(); leave('stay'); });
  document.body.append(dialog);
  stay.autofocus = true;
  dialog.showModal();
  return () => leave('stay');
}
