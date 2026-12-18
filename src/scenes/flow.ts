// Scene navigation in one place. Scenes call these instead of constructing each other,
// which keeps the phase order (day → night → morning → …) readable and avoids import knots.

import { epicFlag, mopedCargo } from '../core/epics';
import type { ChapterId } from '../core/chapters';
import { LOCATIONS } from '../core/data/locations';
import { LAST_NIGHT } from '../core/data/waves';
import { affordableDevices } from '../core/yard';
import { repairNeed } from '../core/repair-supplies';
import { units } from '../core/encounters';
import { arriveHome, clockLabel, daylightMinutes, type NeighborMeeting } from '../core/game';
import type { GameState, LocationId } from '../core/types';
import type { App, Scene } from '../engine/app';
import type { Replay } from '../engine/replays';
import { el } from '../engine/dom';
import { S, fmt, durationLabel, line as L, describeCost } from '../engine/i18n';
import { tripLine } from './common';
import { DemoEnd } from './demo-end';
import { DayScene, type DayOptions } from './day';
import { EndScene, type EndOptions } from './end';
import { FinaleScene, type FinaleOptions } from './finale';
import { AmbushScene } from './encounter';
import { CrossingScene } from './crossing';
import { LocationScene } from './location';
import { atShutter } from '../core/roadside';
import { departureTarget } from '../core/outbound';
import { RoadsideScene } from './roadside';
import { GarageShutter } from './garage-shutter';
import { MapScene, type MapDraft } from './map';
import { MorningScene } from './morning';
import { NightScene, NightfallScene, type DuskView } from './night';
import { OrchardScene } from './orchard';
import { RadioScene } from './radio';
import { ShedScene } from './shed';
import { TitleScene } from './title';
import { TravelScene, type TravelOptions } from './travel';
import { EscapeScene } from './escape';

export const goEscape = (app: App): void => app.go(() => new EscapeScene(app));

export const goTitle = (app: App): void => app.go(() => { app.leaveReplay(); return new TitleScene(app); });
export function goDay(app: App, options: DayOptions = {}): void {
  if (app.replaying) return goTitle(app);
  if (import.meta.env.MODE === 'demo' && app.state && app.state.day > 2) return app.go(() => new DemoEnd(app));
  app.go(() => new DayScene(app, options));
}
export const goMap = (app: App, lead?: LocationId | MapDraft): void => app.go(() => new MapScene(app, lead));
/** Both the drive and Continue enter the same uncommitted road choice. */
export function goOutbound(app: App, windscreen?: HTMLCanvasElement, seamless = false): void {
  const state = app.state;
  if (!state?.outbound) return goMap(app);
  const { stop, selected, searches, destination } = state.outbound;
  const target = departureTarget(state, selected, searches[selected]);
  if (stop === 'herd') return app.go(() => new CrossingScene(app, destination, target));
  app.go(() => new RoadsideScene(app, state, destination, stop, windscreen, target), seamless ? 'cut' : 'fade');
}
export const goLocation = (app: App, id: LocationId, meeting: NeighborMeeting | null): void =>
  app.go(() => id === 'garage' && app.state && atShutter(app.state)
    ? new GarageShutter(app, app.state) : new LocationScene(app, id, meeting));
export const goAmbush = (app: App): void => app.go(() => new AmbushScene(app));
export const goTravel = (app: App, options: TravelOptions): void => app.go(() => new TravelScene(app, options));
export const goNightfall = (app: App, dusk?: DuskView): void => app.go(() => new NightfallScene(app, dusk));
export const goNight = (app: App): void => app.go(() => new NightScene(app));
export const goMorning = (app: App, dawnAge?: number): void => app.go(() => new MorningScene(app, dawnAge));
export const goEnd = (app: App, options: EndOptions = {}): void =>
  app.replaying ? goTitle(app) : app.go(() => new EndScene(app, options), options.swarmTime === undefined ? 'fade' : 'cut');
export const goOrchard = (app: App): void => app.go(() => new OrchardScene(app));

/** The played chapters: the scene each one is, and the picture a run it ended is remembered by. */
const CHAPTER_SCENES: Readonly<Record<ChapterId, { readonly scene: (app: App) => Scene; readonly endPlate: string }>> = {
  orchard: { scene: (app) => new OrchardScene(app), endPlate: 'plate_orchard_end' },
  shed: { scene: (app) => new ShedScene(app), endPlate: 'plate_shed_end' },
  // Nothing on the radio ends a run: its plate is never shown as an end, it is only the desk it happens at.
  radio: { scene: (app) => new RadioScene(app), endPlate: 'plate_radio' },
};
export const goChapter = (app: App, chapter: ChapterId): void => app.go(() => {
  app.stageChapter(chapter);
  return CHAPTER_SCENES[chapter].scene(app);
});
export const chapterEndPlate = (chapter: ChapterId): string => CHAPTER_SCENES[chapter].endPlate;
/** How a finished run plays out — a house lost, or the seventh dawn — before the end screen. */
export const goFinale = (app: App, options: FinaleOptions = {}): void => app.go(() => new FinaleScene(app, options));

export function replayChapter(app: App, id: Replay, state: GameState) {
  app.beginReplay(state, el('button',{class:'replay-exit',text:L('Quitter la reprise','Exit replay'),onClick:()=>goTitle(app)}));
  if (id==='escape') goEscape(app);
  else if (id==='finale') goFinale(app);
  else goChapter(app,id);
}

/** Pulls into the yard: the load joins the refuge's stock, and the day goes on from there. */
function unload(app: App, surveyOnArrival = false): void {
  const state = app.state;
  const arrival = state ? arriveHome(state) : null;
  if (arrival?.ok) {
    app.state = arrival.value.state;
    app.save();
  }
  goDay(app, arrival?.ok && state ? { beforeUnload: state, surveyOnArrival, deliveredMoped: !!epicFlag(state, 'loaded') } : {});
  if (arrival?.ok && state) tripLine('home', state);
}

/**
 * The last stretch of the road: shows what is still in the boot and what was left on the way,
 * then unloads. Nothing is counted as brought home before this.
 */
export function goHomeStretch(app: App, sub = '', ignitionAt?: number): void {
  const state = app.state;
  const outing = state?.outing;
  if (!state || !outing) {
    goDay(app);
    return;
  }
  const s = S();
  const moped = epicFlag(state, 'loaded') ? mopedCargo(outing.trunk) : undefined;
  const cargo = moped?.kept ?? outing.trunk;
  const drive = sub || (moped ? fmt(s.loc.leaveCost, { duration: durationLabel(LOCATIONS[outing.to].travelHours) }) : '');
  const late = outing.yardMinutes === undefined ? undefined : outing.yardMinutes - daylightMinutes(state.hoursLeft);
  const timing = late === undefined ? '' : late <= 0 ? L('À temps', 'On time') : L('Retard de ', 'Late by ') + durationLabel(late / 60);
  const need = repairNeed(state);
  const shortage = describeCost(need.missing);
  const repairNote = [
    shortage ? L('Il manque ', 'Still need ') + shortage : L('Matériaux réunis', 'All materials packed'),
    L('Travaux ', 'Repairs ') + durationLabel(need.hours),
    ...(need.home + 1e-9 < need.hours ? [L('Trop tard pour tout finir', 'Too late to finish everything')] : []),
  ].join(' · ');
  const buildable = affordableDevices(state.inventory, cargo, state.hoursLeft).map((type) => s.device[type].name);
  goTravel(app, {
    plate: !moped && units(cargo) > 0 ? 'plate_trunk' : 'plate_return',
    title: s.location.home,
    sub: [drive, clockLabel(state.hoursLeft), timing].filter(Boolean).join(' · '),
    ...(ignitionAt !== undefined && { ignitionAt }),
    loot: cargo,
    ...(outing.shells && { shells: outing.shells }),
    lost: outing.parted,
    ...(moped && { mopedDisplaced: moped.displaced }),
    note: buildable.length > 0 ? fmt(s.encounter.arrival.canBuild, { list: buildable.join(', ') }) : s.encounter.arrival.cannotBuild,
    ...(need.hours && { repairs: { hint: repairNote, open: () => unload(app, true) } }),
    next: () => unload(app),
  });
}

/** Puts a loaded save back on the right screen. */
export function resumeGame(app: App, state: GameState): void {
  app.state = state;
  switch (state.phase) {
    case 'escape':
      goEscape(app);
      break;
    case 'day':
      if (state.outbound) goOutbound(app);
      else if (state.where === 'home') goDay(app);
      // Resume unfinished road encounters and show the load before delivering the moped.
      else if (state.where === 'road') {
        if (state.encounter) goAmbush(app);
        else if (epicFlag(state, 'loaded')) goHomeStretch(app);
        else unload(app);
      }
      else goLocation(app, state.where, null);
      break;
    case 'morning':
      goMorning(app);
      break;
    case 'night':
      goNightfall(app);
      break;
    // A run that is over reopens on its end screen, from which the song can still be played again.
    case 'lost':
    case 'held':
      goEnd(app);
      break;
  }
}

export { LAST_NIGHT };
