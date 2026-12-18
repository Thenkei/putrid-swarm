import { refugeRoom, stoveWaiting } from './refuge-room';
import './epic.css';
import { showGarageBoot } from './garage-boot';
import { garagePrint } from './garage-print';
import { discover } from './scene-evidence';
import { stoveMorning } from './stove-return';
import { hullSheet } from './shell-trail';
import { atDoor, atHedge, lyingPaper, lyingThing, onGround, onHouse, type Lying } from './yard-things';
import { epicFlag, GARDEN_NIGHT, markEpic } from '../core/epics';
import { hullPocketed } from '../core/shell-trail';
import { kitchenView } from '../core/stove';
import { tvCorner } from '../core/tape';
import { sirenInGrass, sirenOnDesk, sirenStage } from '../core/siren';
import { canLoadMoped, loadMoped } from '../core/garage-ignition';
import { SECTOR_IDS, type SectorId } from '../core/types';
import type { App } from '../engine/app';
import { audio } from '../engine/audio';
import { say } from '../engine/voice';
import { el } from '../engine/dom';
import { fmt, line, S } from '../engine/i18n';
import { mopedParkingSpot } from '../render/parked-moped';

/**
 * The moped with its steering lock open, at the garage while Gérard is out: what loading it costs and the gesture,
 * told at the foot of the place as its things are. Nothing is tied to the moped on the painting.
 */
export function epicObject(app: App, refresh: () => void): HTMLElement | null {
  const state = app.state;
  // The moped only goes into the boot while Gérard is out: the rule is the core's.
  if (!state || state.where !== 'garage' || !canLoadMoped(state)) return null;
  void audio.prepareSample('vo_moped_load');
  void audio.prepareSample('crate_1');
  const note = el('p', {}, [
    el('b', { text: line('Antivol ouvert.', 'Steering unlocked.') }), ' ',
    line('Avec la mob, tu ramènes un objet par paire de même type. Les objets seuls restent ici.', 'With the moped aboard, you keep one item per matching pair. Single items stay here.'),
  ]);
  const load = el('button', { class: 'garage-load-button', text: line('Charger dans le break', 'Load into the wagon'), onClick: () => {
    app.state = loadMoped(app.state!);
    app.save();
    refresh();
    const cargo = app.ui.querySelector<HTMLButtonElement>('.garage-boot-inspect');
    cargo?.focus({ preventScroll: true });
    const dialog = showGarageBoot(app, true);
    void Promise.all([audio.prepareSample('crate_1'), audio.prepareSample('vo_moped_load')]).then(() => {
      if (!cargo?.isConnected) return;
      audio.play('crate', .42);
      say('vo_moped_load', { interrupt: true, subtitle: !dialog.open });
    });
  } });
  return el('div', { class: 'garage-load' }, [note, load]);
}

/** What the refuge holds by day: the rooms of the house, and what lies in the yard or waits indoors. */
export interface RefugeThings {
  /** Each has its pane lit on the house, which is pressed to step into it (scenes/house-room.ts). */
  readonly rooms: HTMLButtonElement[];
  /** Each at its place: in the grass, on the moped, or pinned to the wall of the house for what is indoors. */
  readonly things: Lying[];
}

export function refugeThings(app: App, refresh: () => void, aimMoped?: (sector: SectorId, previous?: SectorId) => void): RefugeThings {
  const state = app.state;
  const rooms: HTMLButtonElement[] = [], things: Lying[] = [];
  if (!state || state.where !== 'home') return { rooms, things };
  const flag = (key: string) => epicFlag(state, key);
  /** Something only read: its name on the tag, its words on the sheet. */
  const paper = (name: string, description: string) =>
    lyingPaper(el('details', {}, [el('summary', { text: name }), el('p', { text: description })]));
  const { day } = state;
  const kitchen = kitchenView(state);
  if (kitchen === 'usual' || kitchen === 'reserved') rooms.push(refugeRoom(app, 'stove', refresh));
  // The window is a room from the morning of its day: the cold ashtray on its sill is what sends Hugo after the print.
  if (day === GARDEN_NIGHT) rooms.push(refugeRoom(app, 'lamp', refresh));
  // The television corner: on day 4 for its reminder from the video shop, later only while the film is stuck in the recorder.
  if (tvCorner(state)) rooms.push(refugeRoom(app, 'tape', refresh));
  // The morning after the stove: the kitchen is a room again, with nothing left to do in it.
  if (kitchen === 'cold') {
    const soot = !!flag('sootyLock');
    rooms.push(stoveMorning(soot, () => {
      discover(app, 'coldTin');
      if (soot) discover(app, 'sootMark');
    }));
  }
  if (kitchen === 'waiting') rooms.push(stoveWaiting());

  // The town hall siren's box, from the day it comes home until the night it calls: a thing of the desk, opened like a
  // room, its pin on the wall of the study.
  if (sirenOnDesk(state)) {
    const box = refugeRoom(app, 'siren', refresh);
    box.classList.add('yard-mark');
    const words = el('span', { class: 'yard-tag' });
    // Its name, then what state it is in, on one tag.
    words.append(...[...box.childNodes].flatMap((part, index) => (index ? [' ', part] : [part])));
    box.append(words);
    const node = el('div', { class: 'yard-thing' }, [box]);
    // Its battery in, nothing is left to do with it before dark.
    node.classList.toggle('held-read', sirenStage(state) === 'armed');
    things.push({ key: 'sirenBox', node, at: onHouse(-58, -8) });
  }
  // Once it has called it lies where they gathered, for the rest of the week.
  const trampled = sirenInGrass(state);
  if (trampled) things.push({ key: 'sirenGrass', node: paper(fmt(S().siren.yard.label, { sector: S().sector[trampled] }), S().siren.yard.text), at: atHedge(trampled, 3.4, 1.4) });
  // The print from the darkroom, on the desk until the key ring it shows has been found.
  if (flag('garagePrint') && !flag('moped') && !flag('garageKey') && !flag('garageStarterBroken')) {
    things.push({
      key: 'garagePrint', at: onHouse(-58, 30),
      node: lyingPaper(el('details', {}, [
        el('summary', { text: line('Tirage du garage', 'Garage print') }),
        garagePrint(state.seed, flag('garagePrintHeld'), 'sharp'),
        el('p', { text: line('Un petit anneau dépasse de la poche du bleu de travail.', 'A small ring peeks out of the coverall pocket.') }),
      ])),
    });
  }
  // Gérard's moped is turned where it stands, the yard in sight: each press points it down the next lane, which the
  // yard then shows. Nothing is written beside it: what it is and where it points is told on the yard's bottom line.
  if (flag('moped') && !flag('spent')) {
    const lane = flag('lane') % 4;
    const current = SECTOR_IDS[lane]!;
    const next = (lane + 1) % SECTOR_IDS.length;
    const moped = lyingThing(line('Mob à lames de Gérard', 'Gérard’s bladed moped'), () => {
      app.state = markEpic(app.state!, 'lane', next);
      app.save();
      refresh();
      aimMoped?.(SECTOR_IDS[next]!, current);
    });
    const mark = moped.querySelector<HTMLElement>('.yard-mark')!;
    mark.removeAttribute('aria-haspopup');
    const aim = line('Départ vers ', 'Pointed toward ') + S().sector[current];
    mark.querySelector('.yard-tag')!.replaceChildren(el('strong', { text: line('Mob à lames de Gérard', 'Gérard’s bladed moped') }), el('small', { text: aim }));
    moped.dataset.said = aim + line('. Les lames ouvrent le passage. La mob et sa charge explosent au fond du jardin. Un seul départ.', '. The blades cut a path. The charge blows the moped apart at the far end of the yard. One ride.');
    moped.dataset.how = line('Cliquer pour la tourner vers ', 'Click to turn it toward ') + S().sector[SECTOR_IDS[next]!];
    const spot = mopedParkingSpot(current);
    things.push({ key: 'moped', node: moped, at: onGround(spot.x, spot.y, 30) });
  }
  // The hulls in the corridor wait behind the front door until one is pocketed, for whoever passed the dawn report by.
  const hulls = hullSheet(app, 'hull-sheet');
  if (hulls) {
    const node = lyingPaper(hulls);
    node.classList.toggle('held-read', hullPocketed(state));
    things.push({ key: 'hulls', node, at: atDoor('portail') });
  }
  return { rooms, things };
}
