import type { MoonCamera } from '../render/moon-yard';
import { PORCH_AHEAD, PORCH_BURST_SECONDS, PORCH_REACH, PORCH_RESIDUE_SECONDS, porchContact, porchFlame, porchPose, toPose, type PorchBurst, type PorchPose } from '../render/porch-flame';
import { calmMotion, drawRetune, MONITOR_RETUNE_SECONDS } from '../render/lighting';
import { THRESHOLDS, VISIBLE_DOORS } from '../house-layout';
import { cookCall } from './band-memories';
import { porchStoveAt } from '../render/porch-stove';
import { ENTRIES } from '../core/map';
import { windAt } from '../render/wind';
import { giveWay, leaveRoom, lightRoomWindow, paintedRoom, showRoom, stillOf, type Detail, type LeftRoom, type Outline } from './painted-room';
import { leaveScene, livedScene, type Lived } from './lived-scene';
import { AT_DOOR, AT_WALL, HOB, HOB_UNDER_ROD } from './refuge-room';
import { stoveReturn } from './stove-return';
import { caughtAtLock, prepareHands } from './caught-at-lock';
import { kitchenBolts, watchKitchenDoor, type KitchenDoor, type StovePlace } from './kitchen-bolts';
import darkroomPlate from '../assets/darkroom-paper.webp';
import kitchenPlate from '../assets/epic-kitchen.webp';
import kitchenEmptyPlate from '../assets/epic-kitchen-night-empty.webp';
import kitchenDoorPlate from '../assets/epic-kitchen-night-stove-door.webp';
import kitchenBottlePlate from '../assets/epic-kitchen-night-rig-bottle.webp';
import kitchenRodPlate from '../assets/epic-kitchen-night-rig-rod.webp';
import kitchenLancePlate from '../assets/epic-kitchen-night-rig-lance.webp';
import porchHeroArt from '../assets/porch-hero.webp';
import porchFleeArt from '../assets/porch-hero-flee.webp';
import mopedReadyPlate from '../assets/epic-moped-ready.webp';
import { garageView } from './garage-keys';
import neighbourPlate from '../assets/epic-neighbour.webp';
import vhsSleeve from '../assets/epic-vhs-signed.webp';
import vhsTape from '../assets/epic-vhs-tape.webp';
import { settleTape, sleeveKept, sleeveSeen, type TapeOutcome } from '../core/tape';
import { discover, type FindingId } from './scene-evidence';
import { notebookButton } from './field-notebook';
import { BARRICADE } from '../core/data/devices';
import { escortFeed } from './garden-escort';
import { warmGardenFeed } from '../render/garden-feed';
import { gardenAftermath, gardenShutter } from '../render/garden-scenery';
import { manAtWicket } from '../render/wicket-man';
import { beatSteps, textAt, withBeatSeen } from '../core/beats';
import { playVhs } from './vhs-arcade';
import { sleeveButton } from './vhs-sleeve';
import { ejectVhs, warmVhsRoom } from './vhs-ejection';
import { holdVhsGate } from './vhs-gate';
import { rememberEnding } from '../engine/progress';
import { goEnd } from './flow';
import { moonWatch } from './moon-pack';
import { developGaragePrint, showGaragePrint } from './garage-print';
import { epicFlag, GARDEN_NIGHT, markEpic, MOON_NIGHT, moonResolvedNight } from '../core/epics';
import { carryStoveOut, fireStove, keyDeadline, kitchenStage, reserveStove, rigDone, STOVE_BURSTS, stoveReady, stoveReserved } from '../core/stove';
import { nightKitchenPicture, type NightKitchenPicture } from '../core/pictures';
import { lampLeftUnset } from '../core/lamp';
import { mechanicKnocks } from '../core/mechanic-invoice';
import { LAST_NIGHT, MIGRATION_NIGHT, NIGHT_LEAD_IN } from '../core/data/waves';
import { lastWatchDesk } from './last-watch';
import { LAST_WATCH, relayAnswers, relayExplained, relayWatch, whistleInPocket, withRelayExplained } from '../core/last-watch';
import type { NightSim } from '../core/night';
import { SECTOR_IDS, type SectorId } from '../core/types';
import type { App } from '../engine/app';
import { assetUrl, warmArt } from '../engine/assets';
import { moonArt } from '../render/art-sets';
import { audio } from '../engine/audio';
import { hush, say } from '../engine/voice';
import { el, giveKeys, keepTab, putAway } from '../engine/dom';
import { mopedTally } from '../core/night-tracks';
import { fmt, line as L, S } from '../engine/i18n';
import { unasked } from '../engine/unasked';
import { heroArt, oneArmed } from './common';

const button = (text: string, onClick: () => void) => el('button', { class: 'btn', text, onClick });
/** Something to do about a thing of the picture, offered on that thing. */
const choice = (text: string, onClick: () => void) => el('button', { class: 'btn btn-primary', text, onClick });
/** The nights whose pages are painted are lived in, full screen (scenes/lived-scene.ts). The moon's feed and the relay keep the desk's own card. */
const LIVED_NIGHTS: readonly number[] = [GARDEN_NIGHT, 4, MIGRATION_NIGHT];
/** Seconds a page takes to hide what was on the screen (styles.css, `window-opens`), and a picture or two more. */
const PAGE_COMES = 0.25;
/** The shape of the kitchen's paintings, and of a picture that is not a painting when its page does not say. */
const KITCHEN_RATIO = 1280 / 540;
// Where things are on the pictures of the lived nights (percent): the front door in the kitchen, the two bolts and
// the keyhole on their close views, the man at the wicket under the window, the sill the signal is given from.
const KITCHEN_DOOR = { x: 89.5, y: 47 } as const;
const BOLTS = [{ x: 62, y: 19.8 }, { x: 62, y: 49.6 }] as const;
const KEYHOLE = { x: 51, y: 36 } as const;
const WICKET = { x: 53, y: 66 } as const;
const SHUTTER = { x: 4, y: 40 } as const;
// The outline of each thing pressed on the kitchen's paintings, as it is painted (corner after corner, in percent of
// the painting): it is what lights up under the hand. The door is whole while nothing stands before it; with the
// stove pulled up to it, its outline is what shows above the stove, and round the bottle once one is strapped on.
// The stove before the door is outlined as its body alone, so that its box and the door's stay a thumb apart.
const DOOR_WHOLE: Outline = [[73.8, 0.8], [82.4, 0.4], [90.9, 0], [90.9, 42], [90.9, 83], [82.4, 81.2], [73.8, 79.4], [73.8, 40]];
const DOOR_OVER_STOVE: Outline = [[73.8, 0.8], [82.4, 0.4], [90.9, 0], [90.9, 22], [90.9, 44.6], [82.4, 44.6], [73.8, 44.6], [73.8, 22]];
const DOOR_ROUND_BOTTLE: Outline = [[73.8, 0.8], [82.4, 0.4], [90.9, 0], [90.9, 44.6], [88.5, 44.6], [88.2, 43.5], [87.9, 41.5], [87.7, 39], [87.8, 36.5], [88, 33.5], [88.1, 30.5], [88, 28], [87.7, 25.9], [87.1, 24.2], [86.3, 23], [85.4, 22.5], [85.2, 20.6], [85.5, 19.7], [84.9, 18.8], [83, 18.4], [81, 18.7], [80.3, 19.7], [80.6, 20.8], [80.7, 25.6], [80, 26.7], [79.5, 28.4], [79.2, 31], [79.1, 35.1], [79, 39.4], [79.2, 40.1], [79.2, 44.6], [73.8, 44.6]];
const DOOR_SHAPE: Readonly<Record<NightKitchenPicture, Outline>> = {
  night: DOOR_WHOLE, nightStoveGone: DOOR_WHOLE, nightStoveAtDoor: DOOR_OVER_STOVE, nightBottleOnStove: DOOR_ROUND_BOTTLE, nightRodOnStove: DOOR_ROUND_BOTTLE, nightLanceOnStove: DOOR_ROUND_BOTTLE,
};
/** The pale plaster where the stove stood, up to the pan left on the counter, with the oven rack and the tray under it. */
const STOVE_PLACE: Outline = [[5.1, 28.3], [4.7, 29.2], [5.1, 31.2], [5.8, 34.6], [5.8, 40], [5.5, 44], [5.9, 47], [5.8, 52], [5.8, 68.8], [5.2, 69.3], [4.7, 71.4], [5.2, 73.4], [5.9, 73.9], [6.1, 77.2], [6, 79], [7.6, 97.2], [8, 97.6], [11, 95.8], [12, 96.9], [16.3, 94.1], [16.5, 92.6], [15.5, 78.1], [14.9, 77.2], [14.8, 60], [14.7, 55.2], [14.2, 54.2], [14.2, 52], [15, 51.2], [14.8, 48.4], [14.9, 47.4], [15.8, 46.5], [17.2, 46.1], [17.3, 43], [17.1, 36], [16.9, 28.4]];
/** The stove itself, by the day's own outlines: round the pan, then round what is tied and laid on it. */
const STOVE_SHAPE: Readonly<Record<NightKitchenPicture, Outline>> = {
  night: AT_WALL.shape, nightStoveGone: STOVE_PLACE, nightStoveAtDoor: AT_DOOR.shape, nightBottleOnStove: HOB.shape, nightRodOnStove: HOB_UNDER_ROD.shape, nightLanceOnStove: HOB_UNDER_ROD.shape,
};
/** The film's own shape, and the yard's as the porch sees it. */
const TAPE_RATIO = 960 / 412, YARD_RATIO = 996 / 420, GARDEN_RATIO = 900 / 390;
type Spot = Detail & { finding?: FindingId };
/** What a painted page offers: the buttons, the place they are tied to (percent of the painting), and the point of it that place is, if it is one. */
interface Offer { at: { x: number; y: number }; choices: HTMLButtonElement[]; point?: number }
const KITCHEN_NIGHT: Readonly<Record<NightKitchenPicture, string>> = {
  night: kitchenPlate, nightStoveAtDoor: kitchenDoorPlate, nightBottleOnStove: kitchenBottlePlate, nightRodOnStove: kitchenRodPlate, nightLanceOnStove: kitchenLancePlate, nightStoveGone: kitchenEmptyPlate,
};
/** Where the stove is on each of them. */
const STOVE_STANDS: Readonly<Record<NightKitchenPicture, StovePlace>> = {
  night: 'wall', nightStoveAtDoor: 'door', nightBottleOnStove: 'bottled', nightRodOnStove: 'bottled', nightLanceOnStove: 'bottled', nightStoveGone: 'gone',
};

/** Hugo on the porch, drawn facing left with the lance: its size in the yard, and where its feet, the lance's tip and the hose's end are. */
const PORCH_HERO = { w: 256, h: 200, tall: 62, feet: [121, 196], tip: [4, 110], hose: [253, 112] } as const;
/** How far the flame carries from the lance, in the yard's picture at a zoom of one. */
const PORCH_CARRY = 215;
/** The same man bolting for his door, hands empty: where the ground is under him. */
const PORCH_FLEE = { w: 132, h: 200, tall: 62, feet: [49, 198] } as const;
/** From the hand on his sleeve to the door: no time to read anything. */
const PORCH_FLEE_SECONDS = .55;
/** He fires in front of his house, not through it: a quarter turn each side of the way out of the door. */
const PORCH_AIM_HALF = Math.PI / 2;
/** Night 5's page opens on this many bodies against the front door, or on any once the door is down to this share. */
const DOOR_PRESS = 4, DOOR_GIVING = .45;
/** From this many cells of the doorstep, the porch says they are coming up the steps. */
const PORCH_TOO_CLOSE_CELLS = 3.4;
/** Where a doorstep is in a picture of the yard, the ground a step out of it, and the picture's scale. */
export interface Doorstep { readonly x: number; readonly y: number; readonly out: { readonly x: number; readonly y: number }; readonly zoom: number }
const pictureOf = (url: string) => { const image = new Image(); image.src = url; return image; };
const MISSES = ['vo_stove_miss_1', 'vo_stove_miss_2', 'vo_stove_miss_3'] as const;
const sector = (n: number) => S().sector[SECTOR_IDS[n]!];

/** Owns one playable interruption. Its clock advances with the scene, including pause. */
export class EpicNight {
  private shown = false;
  private porchButton: HTMLButtonElement | null = null;
  private gardenShown = false;
  /** The page on screen: the lived scene's own dialog, or the card of the nights that have no painting. */
  private panel: HTMLElement | null = null;
  private scene: Lived | null = null;
  private title = el('h2');
  private note = el('p');
  private readonly field = el('div', { class: 'epic-field' });
  /** In a lived scene, the picture of a page that is not a painting (a feed, a mechanism): what the page offers is tied to this board. */
  private readonly board = el('div', { class: 'room-board epic-board' }, [this.field]);
  private readonly mat = el('div', { class: 'room-mat' }, [this.board]);
  private readonly actions = el('div', { class: 'epic-actions' });
  /** The painting of the page on screen, and whether Hugo stands at one of its things. */
  private room: ReturnType<typeof paintedRoom> | null = null;
  private near = false;
  /** What the page before showed: the next picture comes in over it. */
  private left: { readonly room: LeftRoom | null; readonly still: HTMLCanvasElement | null } | null = null;
  /** The ways out of the page other than back to the watch. */
  private ways: HTMLElement[] = [];
  /** What is written over the corner of a picture while it is played: what comes up behind him, the time he has left. */
  private words: HTMLElement[] = [];
  /** The stage's subtitles, borrowed while a page covers the stage. */
  private subtitle: { node: HTMLElement; parent: Node; next: Node | null } | null = null;
  private elapsed = 0;
  /** Seconds since the page on screen was opened. */
  private here = 0;
  private clock: ((dt: number) => void) | null = null;
  private readonly lane: number;

  private outside = false;
  private reading = false;
  private launchButton: HTMLButtonElement | null = null;
  private launchHint: HTMLElement | null = null;
  private whistleClock: Text | null = null;
  private nextMopedCheck = 0;
  private projection: ReturnType<NightSim['previewMoped']> | null = null;
  private lostFeed: SectorId | null = null;
  mopedGroup = false;
  mopedMarks: readonly number[] = [];
  private previousFocus: HTMLElement | null = null;

  get mopedSector(): SectorId | undefined {
    return this.launchHint ? SECTOR_IDS[this.lane] : undefined;
  }

  constructor(private app: App, private sim: NightSim, private desk: HTMLElement,
    private paintYard: (canvas: HTMLCanvasElement, sector: SectorId, bursts?: readonly PorchBurst[]) => { id: number; x: number; y: number }[] | undefined,
    private tuneCamera: (sector: SectorId) => void, private pause: () => void, private readonly moonCamera: MoonCamera,
    private doorstep: (canvas: HTMLCanvasElement, sector: SectorId) => Doorstep) {
    this.lane = this.flag('lane') % 4;
    if (stoveReady(this.app.state!)) {
      void audio.prepareSample('vo_fifth_back');
      const porch = button(L('Gazinière · perron', 'Stove · porch'), () => {
        if (this.active || this.desk.inert || porch.disabled || this.sim.outcome !== 'ongoing') return;
        // A voluntary outing never consumes the night's story beat.
        this.openPage(this.sim.night, false, true);
      });
      porch.classList.add('porch-call');
      porch.disabled = true;
      this.porchButton = porch;
      this.desk.append(porch);
    }
    if (this.flag('moped') && !this.flag('spent')) {
      const launch = button(L('Lâcher la mob → ', 'Release moped → ') + sector(this.lane), () => {
        if (this.active || this.sim.outcome !== 'ongoing' || this.desk.inert) return;
        if (!this.sim.launchMoped(SECTOR_IDS[this.lane]!)) return;
        this.tuneCamera(SECTOR_IDS[this.lane]!);
        this.mark('spent');
        this.app.save();
        if (this.sim.barricades[SECTOR_IDS[this.lane]!].hp > 0) audio.play('moped_door');
        launch.disabled = true;
        launch.dataset.stage = 'run';
        launch.textContent = L('Mob lancée…', 'Moped away…');
        this.launchHint = null;
        this.projection = null;
        this.mopedMarks = [];
        launch.classList.add('epic-launched');
      });
      launch.classList.add('epic-launch');
      const art = assetUrl('epic_moped_art');
      if (art) {
        launch.style.setProperty('--moped-art', 'url("' + art + '")');
        launch.classList.add('moped-illustrated');
      }
      launch.title = L('Un seul départ. Les marques au sol indiquent les cibles probables. Les lames passent entre les traits, puis la mob explose dans le cercle après 2,5 s.', 'One ride. Marks at their feet indicate likely hits. Blades sweep between the lines, then the moped explodes in the circle after 2.5s.');
      this.launchButton = launch;
      this.launchHint = el('small');
      launch.append(this.launchHint);
      launch.setAttribute('aria-live', 'polite');
      this.desk.append(launch);
    }
    if (whistleInPocket(this.app.state!)) {
      const hint = el('small', { text: L('Un seul coup', 'One blast') });
      hint.setAttribute('aria-live', 'polite');
      const blow = button(L('Souffler dans le sifflet', 'Blow the whistle'), () => {
        if (this.active || this.sim.outcome !== 'ongoing' || this.desk.inert || this.sim.awayFromDesk || this.sim.whistledAt !== null) return;
        const stopped = this.sim.blowWhistle();
        // Hugo's own single breath, the one of the morning at the hedge.
        audio.play('chief_dawn_whistle', .9);
        blow.disabled = true;
        const label = document.createTextNode(L('Sifflet utilisé', 'Whistle used'));
        blow.replaceChildren(label, hint);
        hint.textContent = stopped === 0 ? L('Personne n’a réagi.', 'Nobody reacted.')
          : fmt(L('{n} {n:infecté arrêté|infectés arrêtés}', '{n} infected stopped'), { n: stopped });
        if (stopped) this.whistleClock = label;
      });
      blow.classList.add('epic-launch', 'epic-whistle');
      blow.title = L('Le sifflet du Chef. Un seul coup cette nuit.', 'The Chief’s whistle. One blast tonight.');
      blow.append(hint);
      void audio.prepareSample('chief_dawn_whistle');
      this.desk.append(blow);
    }
  }

  private flag(key: string) { return epicFlag(this.app.state!, key); }
  private mark(key: string, value = 1) { this.app.state = markEpic(this.app.state!, key, value); }
  get active() { return this.panel !== null; }
  get holdsDesk() { return this.active && !this.outside; }
  /** Nothing is seen of the cameras any more. They are still there while the page comes over them. */
  get covers() { return this.active && this.here >= PAGE_COMES; }
  /** The page that fills the screen, above the stage: what must be seen over it (the pause menu) is shown inside it. */
  get screen(): HTMLElement | null { return this.scene?.dialog ?? null; }
  /** The night is left with a page still open: what was borrowed from the stage goes back to it. */
  dispose(): void { this.returnSubtitle(); }

  finishMoped(kills: number): void {
    const pass = this.sim.mopedPass;
    if (!this.launchButton || !pass) return;
    const { touched } = mopedTally(pass);
    this.launchButton.textContent = L('Mob détruite', 'Moped wrecked') + ' · ' + (touched
      ? fmt(L('{n} {n:touché|touchés}', '{n} hit'), { n: touched }) : L('Raté', 'Miss'));
    const blades = this.sim.mopedRide?.bladeKills ?? 0;
    this.launchButton.append(el('small', { text: L('À terre · Lames ', 'Down · Blades ') + blades + L(' · Souffle ', ' · Blast ') + kills }));
    this.launchButton.dataset.stage = 'spent';
    this.launchButton = null;
  }

  syncEquipment(): void {
    if (this.whistleClock && this.sim.whistledAt !== null) {
      const seconds = Math.ceil(this.sim.whistledAt + LAST_WATCH.whistle.seconds - this.sim.time);
      const label = seconds > 0 ? L(`Sifflet · ${seconds} s`, `Whistle · ${seconds}s`) : L('Sifflet utilisé', 'Whistle used');
      if (this.whistleClock.data !== label) this.whistleClock.data = label;
      if (seconds <= 0) this.whistleClock = null;
    }
    const sector = this.mopedSector;
    if (!sector || !this.launchHint || !this.launchButton) return;
    const blind = this.sim.cameraLost === sector;
    const away = this.sim.awayFromDesk;
    // A feed cutting out must also invalidate an unfinished estimate.
    if (away || blind || this.lostFeed !== this.sim.cameraLost) {
      this.projection = null;
      this.nextMopedCheck = this.sim.time;
      this.lostFeed = this.sim.cameraLost;
    }
    if (!this.projection && this.sim.time < this.nextMopedCheck) return;
    const until = performance.now() + 2;
    if (!this.projection) {
      this.projection = this.sim.previewMoped(sector);
      if (!blind && !away) this.nextMopedCheck = this.sim.time + .15;
    }
    let slice = this.projection.next();
    while (!slice.done && performance.now() < until) slice = this.projection.next();
    if (!slice.done) return;
    this.projection = null;
    const { targets, traps, risksLetter } = slice.value;
    const n = targets.length;
    this.mopedGroup = n >= 3 && !risksLetter;
    this.mopedMarks = risksLetter ? [] : targets;
    const trap = traps.length && traps.every(id => id === traps[0])
      ? S().device[traps[0]!].name : L('Pièges', 'Traps');
    const cue = blind ? L('Départ à l’aveugle', 'Blind release')
      : away ? L('Hugo est descendu', 'Hugo is downstairs')
      : risksLetter ? L('Lettre en danger · Attends', 'Letter at risk · Wait')
      : this.mopedGroup ? L(`≈ ${n} cibles · Lâche !`, `≈ ${n} targets · Release!`)
      : traps.length ? L('Mob', 'Moped') + ' ≈ ' + n + ' · ' + trap + ' ≈ ' + traps.length
      : n ? L(`≈ ${n} · Attends le groupe`, `≈ ${n} · Wait for more`)
      : L('Voie libre · Attends', 'Lane clear · Wait');
    if (this.launchHint.textContent !== cue) {
      this.launchHint.textContent = cue;
      this.launchButton.dataset.stage = risksLetter ? 'letter' : this.mopedGroup ? 'crowd' : 'armed';
    }
  }

  update(dt: number): boolean {
    if (this.active) {
      this.here += dt;
      if (document.hidden || this.reading) return true;
      this.elapsed += dt;
      this.clock?.(dt);
      return !this.outside;
    }
    if (this.launchButton && this.launchHint) this.launchButton.disabled = this.sim.awayFromDesk;
    if (this.porchButton) {
      const ride = this.sim.mopedRide;
      const quiet = !this.sim.threat('portail').count;
      const title = quiet ? L('Personne au portail.', 'Nobody at the gate.') : L('Regarder dehors', 'Look outside');
      if (this.porchButton.title !== title) this.porchButton.title = title;
      this.porchButton.disabled = this.sim.awayFromDesk || quiet
        || !!(ride && (ride.blastAt === null || this.sim.time - ride.blastAt < .85));
    }
    if (this.sim.awayFromDesk) return false;
    const day = this.sim.night;
    if (day <= 2 || day > LAST_NIGHT) return false;
    const garden = day === GARDEN_NIGHT && this.shown && !this.gardenShown && this.sim.waveIndex >= 2;
    if (this.shown && !garden) return false;
    if (!garden && !this.opensNow(day)) return false;
    if (day === MOON_NIGHT) {
      if (this.sim.moonAge === null) return false;
      const resolved = moonResolvedNight(this.app.state!);
      if (resolved) {
        this.shown = true;
        this.sim.settlePack(resolved === day && this.flag('moonPact') === 1 ? 'allied' : 'neutral');
        return false;
      }
    }
    const ride = this.sim.mopedRide;
    if (ride && (ride.blastAt === null || this.sim.time - ride.blastAt < 0.85)) return false;
    this.shown = true;
    if (garden) this.gardenShown = true;
    return this.openPage(day, garden, false);
  }

  private openPage(day: number, garden: boolean, manual: boolean): boolean {
    this.here = 0;
    const kitchen = manual || day === MIGRATION_NIGHT;
    this.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.desk.inert = true;
    const pause = el('button', { class: 'btn epic-pause', text: 'Ⅱ', title: S().night.paused, onClick: this.pause });
    pause.setAttribute('aria-label', S().night.paused);
    const page = kitchen ? 'menu' : garden ? 'photo' : ({ 3: 'garage', 4: 'vhs', 7: 'relay' } as Record<number, string | undefined>)[day];
    const book = page ? notebookButton(this.app, page, open => { this.reading = open; }) : null;
    // A mouse click on the header should leave the current game control as
    // the return target. Tab and Enter still return to the header button.
    for (const control of [book, pause]) {
      control?.addEventListener('mousedown', event => {
        if (event.button === 0 && this.panel?.contains(document.activeElement)) event.preventDefault();
      });
    }
    if (manual || LIVED_NIGHTS.includes(day)) this.openScene([...(book ? [book] : []), pause]);
    else {
      const heading = book ? el('div', { class: 'epic-heading' }, [this.title, book]) : this.title;
      const panel = el('section', { class: 'epic-night' }, [heading, this.field, this.note, this.actions, pause]);
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.addEventListener('keydown', event => keepTab(panel, event));
      this.panel = panel;
      this.app.ui.append(panel);
    }
    const plates = ['plate_village', 'plate_loc_garage', 'plate_town', 'plate_orchard_fence', 'plate_village', 'plate_control_room'];
    const url = assetUrl(heroArt(plates[day - 2]!, oneArmed(this.app.state)));
    if (url) this.field.style.backgroundImage = 'linear-gradient(0deg,#12131177,#13121c22),url("' + url + '")';
    if (kitchen) { this.kitchen(manual); return true; }
    if (day === GARDEN_NIGHT) {
      if (garden) this.windows();
      else this.garage();
    }
    if (day === 4) this.arcadeIntro();
    if (day === MOON_NIGHT) this.moon();
    if (day === 7) this.lastWatch();
    if (!this.panel?.contains(document.activeElement)) this.actions.querySelector('button')?.focus();
    return true;
  }

  /**
   * When tonight's own sequence opens. Night 5's is the front door under the crowd of the last wave: it opens once
   * several of them are pressed against it, or the door is giving way. Those of nights 3 and 4 open in the quiet at dusk, before the
   * first wave sets out; the relay crackles late on the last night.
   */
  private opensNow(day: number): boolean {
    // A page waits for the line being said to end, so its words are not read over another's (the pursuit does not wait).
    if (day !== MOON_NIGHT && audio.speaking) return false;
    if (day === LAST_NIGHT) return this.sim.progress() >= LAST_WATCH.opensAt;
    if (day === MIGRATION_NIGHT) {
      // The crowd of the last wave, once it is packed against the front door: a few bodies at it do not open the page.
      if (this.sim.waveIndex < this.sim.waveCount) return false;
      const { atDoor } = this.sim.threat('portail');
      const gate = this.sim.barricades.portail;
      return atDoor >= DOOR_PRESS || (atDoor > 0 && gate.hp < BARRICADE.maxHp[gate.level] * DOOR_GIVING);
    }
    return day === 4 || this.sim.time >= NIGHT_LEAD_IN - 3;
  }

  private close = () => {
    if (!this.panel) return;
    const scene = this.scene;
    this.sim.standOnDoorstep(null);
    this.returnSubtitle();
    this.scene = null;
    this.room = null;
    this.left = null;
    this.near = false;
    this.ways = [];
    this.words = [];
    this.desk.inert = false;
    const back = this.previousFocus;
    this.previousFocus = null;
    const takeUp = () => (back && back !== document.body && back.isConnected ? back : this.desk.querySelector<HTMLButtonElement>('button:enabled'))?.focus();
    const page = this.panel;
    this.panel = null;
    this.clock = null;
    this.outside = false;
    this.title = el('h2');
    this.note = el('p');
    // The watch is taken up again at once, and seen again as the page gives way to it.
    if (scene?.dialog.open) return leaveScene(scene.dialog, () => { scene.dialog.remove(); takeUp(); });
    if (scene) scene.dialog.remove();
    else putAway(page);
    takeUp();
  };

  private returnSubtitle() {
    if (!this.subtitle) return;
    const { node, parent, next } = this.subtitle;
    parent.insertBefore(node, next?.parentNode === parent ? next : null);
    this.subtitle = null;
  }

  /**
   * A night whose pages are painted is lived in: the picture is the screen, the story is told at its foot, what can be
   * done is offered on the thing it is done to, and the way back to the watch is at the top left. The night stays
   * paused behind it exactly as behind the card.
   */
  private openScene(heading: HTMLElement[]) {
    const scene = livedScene({
      name: 'epic-night', title: '', leave: L('Reprendre la veille', 'Back to the desk'), heading,
      // Escape never leaves a page of the night: it steps back from a thing, or pauses (the keys below).
      onEscape: () => true,
      onLeave: () => this.close(),
    });
    // A previous card may have moved the shared field out of its frame.
    this.board.replaceChildren(this.field);
    this.scene = scene;
    this.panel = scene.dialog;
    scene.leave.setAttribute('aria-label', scene.leave.textContent ?? '');
    this.title = scene.dialog.querySelector('h2')!;
    this.note = scene.note;
    // The night's own keys stop at a page that fills the screen: Escape steps back from a thing, then, like P, pauses the night.
    scene.dialog.addEventListener('keydown', event => {
      keepTab(scene.dialog, event);
      // The window still answers a right arrow after inspecting the feed or closing the notebook.
      if (event.key === 'ArrowRight' && !event.defaultPrevented && !event.altKey && !event.ctrlKey && !event.metaKey
        && !this.reading && !scene.dialog.querySelector('.pause')) {
        const signal = this.actions.querySelector<HTMLButtonElement>('.garden-signal');
        if (signal && !event.repeat) signal.click();
      }
      if (event.code !== 'Escape' && event.code !== 'KeyP') return;
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      event.preventDefault();
      if (event.repeat) return;
      if (event.code === 'Escape' && this.near && !scene.dialog.querySelector('.pause')) this.room?.back.click();
      else this.pause();
    });
    // Closed by its way out, or by the browser's own back gesture: either way the watch is taken up again, and at
    // once by the way out (a dialog only says that it closed a moment later).
    scene.dialog.addEventListener('close', () => { if (this.scene === scene) this.close(); }, { once: true });
    scene.open(this.app.ui);
    // What Hugo says aloud stays subtitled: the page is above the stage, where the subtitles are written.
    const node = document.getElementById('subtitle');
    if (node?.parentNode) {
      this.subtitle = { node, parent: node.parentNode, next: node.nextSibling };
      scene.dialog.append(node);
    }
  }

  /**
   * A page of a lived night: its title, what is told at the foot of its picture, and whether the watch can be gone back
   * to from it. Its picture comes in over the last one, unless it has its own way in (`still` is then null).
   */
  private stage(title: string, text: string, out = true, still = stillOf(this.scene!.frame)) {
    const scene = this.scene!;
    const left = { room: this.room && leaveRoom(this.room), still };
    this.clock = null;
    this.outside = false;
    this.elapsed = 0;
    this.title.textContent = title;
    scene.dialog.setAttribute('aria-label', title);
    scene.leave.hidden = !out;
    for (const way of this.ways.splice(0)) way.remove();
    for (const word of this.words.splice(0)) word.remove();
    this.room?.back.remove();
    this.room = null;
    this.near = false;
    scene.release();
    scene.choices.replaceChildren();
    scene.said.hidden = true;
    this.actions.replaceChildren();
    this.actions.remove();
    this.field.replaceChildren();
    scene.narrate(text);
    this.showField();
    scene.frame.querySelector(':scope > .room-before')?.remove();
    if (left.still) {
      scene.frame.append(left.still);
      giveWay(left.still);
    }
    this.left = left;
    (out ? scene.leave : scene.dialog.querySelector<HTMLElement>('.epic-pause'))?.focus({ preventScroll: true });
  }

  /** The picture of a page that is not a painting: the field, held to the shape of what is drawn in it. */
  private showField(ratio = KITCHEN_RATIO, nearer = 1, toward = .5) {
    const { frame } = this.scene!;
    this.board.style.setProperty('--ratio', String(ratio));
    frame.style.setProperty('--room-ratio', String(ratio));
    // On a phone held upright a picture this wide is small: `nearer` brings it up, its two edges out of view.
    frame.style.setProperty('--nearer', String(nearer));
    frame.style.setProperty('--toward', String(toward));
    frame.classList.add('epic-whole');
    if (this.mat.parentElement !== frame) frame.replaceChildren(this.mat);
  }

  /**
   * A painting as the page's picture. Its points are things Hugo steps up to and reads. What the page offers is tied
   * to the thing it is about from where he stands; it stays in reach when he steps up to that thing, and waits while
   * he is at another. `held` keeps the painting on one part of it for a page that has nothing else to look at.
   */
  private paint(url: string, ratio: number, points: Spot[], offer?: Offer, held?: { x: number; y: number; scale: number }) {
    const scene = this.scene!;
    const told = this.note.textContent ?? '';
    const wide = () => {
      scene.release();
      if (!offer) return;
      scene.choices.replaceChildren(...offer.choices);
      scene.hold(room.board, offer.at);
      // Offered from where he stands: the room is not held on the thing.
      scene.dialog.classList.remove('lived-close');
      scene.lookAt(room.board, offer.at.x);
    };
    const room = paintedRoom(url, ratio, told, points, index => {
      const point = index === null ? undefined : points[index];
      this.near = index !== null;
      if (point?.finding) discover(this.app, point.finding);
      scene.narrate(point?.read ?? told);
      if (index === null) { wide(); return; }
      scene.choices.replaceChildren(...(index === offer?.point ? offer.choices : []));
      scene.hold(room.board, room.anchor(index));
      scene.lookAt(room.board, room.anchor(index).x);
    });
    if (held) Object.assign(room.layer.style, { transformOrigin: `${held.x}% ${held.y}%`, transform: `scale(${held.scale})` });
    // Stepping back is a press anywhere on the picture that is not something to do.
    room.board.addEventListener('click', event => {
      if (this.near && !(event.target as HTMLElement).closest('button')) room.back.click();
    });
    this.room = room;
    scene.leave.after(room.back);
    scene.frame.style.setProperty('--room-ratio', String(room.ratio));
    scene.frame.classList.remove('epic-whole');
    showRoom(scene.frame, room, this.left?.room, this.left?.still);
    this.left = null;
    wide();
    (offer?.choices[0] ?? room.board.querySelector<HTMLElement>('.room-point'))?.focus({ preventScroll: true });
    return room;
  }

  /** Offer something on a thing of a picture that is not a painting, at (x, y) percent of it. */
  private offer(at: { x: number; y: number }, ...choices: HTMLElement[]) {
    const scene = this.scene!;
    // Offered again at another place, the same button keeps the focus it had.
    const focused = choices.find(node => node === document.activeElement);
    scene.choices.replaceChildren(...choices);
    scene.hold(this.board, at);
    scene.dialog.classList.remove('lived-close');
    focused?.focus({ preventScroll: true });
  }

  /** A way out of the page that is not the way back to the watch: at the top left, where that one is. */
  private way(out: HTMLButtonElement) {
    out.className = 'lived-leave';
    // Its name is its words: the arrow drawn before them is not read out.
    out.setAttribute('aria-label', out.textContent ?? '');
    this.scene!.leave.after(out);
    this.ways.push(out);
    return out;
  }

  /** Write something over the picture's corner: it stays in view whatever part of the picture is. */
  private overlay(...words: HTMLElement[]) {
    this.scene!.frame.append(...words);
    this.words.push(...words);
  }

  /** The keys of a mechanism or of a film, which are not things of a picture: they follow the story. */
  private controls() {
    this.scene!.story.append(this.actions);
    return this.actions;
  }

  /** A line said over a paused page: it is heard, and written under the story. */
  private speak(id: Parameters<typeof say>[0]) {
    const { said } = this.scene!;
    said.textContent = L('« ', '“') + S().voice[id] + L(' »', '”');
    said.hidden = false;
    say(id, { interrupt: true, subtitle: false });
  }

  private page(title: string, note: string, ...choices: HTMLButtonElement[]) {
    this.clock = null;
    this.outside = false;
    this.elapsed = 0;
    this.title.textContent = title;
    this.panel?.setAttribute('aria-label', title);
    this.note.textContent = note;
    this.field.replaceChildren();
    this.actions.replaceChildren(...(choices.length ? choices : [button(L('Reprendre la veille', 'Back to the desk'), this.close)]));
    this.actions.querySelector('button')?.focus();
  }

  private garage() {
    const title = L('La mob de Gérard', 'Gérard’s moped');
    if (this.flag('moped')) {
      const spent = this.flag('spent');
      this.stage(title, spent
        ? L('La caméra se rallume. Une roue tourne encore près de la haie. Gérard va demander où est passée sa mob.', 'The feed comes back. A wheel is still spinning by the hedge. Gérard is going to ask about his moped.')
        : L('Les lames passent entre les deux traits. La mob explose dans le cercle en pointillés. Lâche-la quand le groupe approche, le temps qu’elle traverse le jardin. Gérard peut rentrer à pied.', 'The blades sweep between the two lines. The moped explodes in the dashed ring. Release it as a group approaches so it has time to cross the yard. Gérard can walk home.'));
      if (spent) {
        const feed = el('canvas', { class: 'garden-feed' });
        feed.width = 960;
        feed.height = 420;
        this.showField(960 / 420);
        this.field.append(feed);
        this.paintYard(feed, SECTOR_IDS[this.lane]!);
      } else this.paint(mopedReadyPlate, 1440 / 613, []);
      return;
    }
    if (this.flag('garageKey') || this.flag('garageStarterBroken')) {
      this.stage(title, this.flag('garageStarterBroken') ? L('La caméra du garage montre la mob à sa place. Avec son démarreur cassé, elle va y rester.',
        'The garage feed shows the moped where you left it. With its broken starter, it is staying there.') : L('Tu as la clé. La mob est restée chez Gérard, l’antivol ouvert. Tu peux revenir la chercher avec le break.',
        'You have the key. The moped is still at Gérard’s with its steering unlocked. You can go back for it with the wagon.'));
      this.showField(16 / 9);
      this.field.style.backgroundImage = 'none';
      this.field.append(garageView(assetUrl(heroArt('plate_loc_garage', oneArmed(this.app.state))), this.app.state!.seed));
      return;
    }
    const develop = () => {
      this.stage(title, '', false);
      this.showField(16 / 9, 1.65, .71);
      const { seed } = this.app.state!;
      const held = this.flag('garageHeldKey');
      this.clock = developGaragePrint(this.field, this.note, seed, held, () => discover(this.app, 'pocket'), (outcome, from) => {
        if (outcome === 'sharp') {
          this.mark('garagePrint');
          if (held) this.mark('garagePrintHeld', held);
        }
        this.stage(title, outcome === 'sharp'
          ? L('Sur le tirage, un reflet de laiton au bord d’une poche. Tu reconnais le bleu de travail de Gérard.', 'In the print, brass glints at the edge of a pocket. You recognise Gérard’s coveralls.')
          : outcome === 'spoiled'
            ? L('Le tirage a noirci. Tu as quand même vu l’anneau dépasser du bleu de Gérard.', 'The print went dark. You still saw the ring sticking out of Gérard’s coveralls.')
            : L('Retiré trop tôt. La poche est encore blanche. Tu pourras regarder au garage en plein jour.', 'Lifted too soon. The pocket is still blank. You can look in the garage by daylight.'), true, null);
        this.showField(16 / 9);
        showGaragePrint(this.field, seed, held, outcome, from);
      });
    };
    this.stage(title, L('La caméra a gardé une image de l’atelier de Gérard. Il reste une feuille pour la tirer. La veille est en pause.', 'The camera saved a frame of Gérard’s workshop. There’s one sheet left to print it. The watch is paused.'));
    // The print is made from the sheet in the tray: developing is offered on it.
    const sheet = { x: 73, y: 64 };
    // Each thing has its outline as it is painted: the tongs on their cloth, the whole sheet in its tray.
    this.paint(darkroomPlate, 16 / 9, [
      { finding: 'tongs', x: 17, y: 68, shape: [[4.7, 75.6], [6.2, 73.1], [11.5, 69.2], [16, 65], [19.3, 61.3], [23.2, 57.8], [24.1, 58.6], [24.1, 61.3], [21.3, 64.8], [21.7, 66.2], [25.8, 63.7], [26.2, 64.6], [26.1, 66.8], [21.6, 70.2], [15, 72.8], [10, 76.3], [7.2, 80], [5.4, 80.2], [4.6, 78.6]], label: L('Examiner la pince', 'Inspect the tongs'), read: L('Les mors sont encore humides. Juste assez larges pour prendre un coin.', 'The tips are still wet. Just wide enough to grip one corner.') },
      { finding: 'paper', ...sheet, shape: [[41.2, 49.3], [57, 48.5], [73.7, 47.2], [75, 52.5], [77, 59.5], [79.5, 64.8], [76, 67.5], [71.5, 70.2], [65, 72], [56, 72.8], [38.2, 72.9], [39.6, 62]], label: L('Regarder le papier', 'Look at the paper'), read: L('Le coin se soulève. Le reste de la feuille baigne déjà dans le rouge.', 'One corner curls upwards. The rest of the sheet is already bathed in red.') }
    ], { at: sheet, point: 1, choices: [choice(L('Développer le cliché', 'Develop the print'), develop)] });
  }

  private lastWatch() {
    // Leave any bark from the yard behind when we lean in to listen to the receiver.
    hush();
    const watch = relayWatch(this.app.state!);
    let preview: { canvas: HTMLCanvasElement; at: number } | null = null;
    const clue = el('span', { class: 'relay-clue' });
    clue.setAttribute('role', 'status');
    const leave = () => {
      receiver.hush();
      this.close();
    };
    const doors: SectorId[] = [...(watch.back ? [LAST_WATCH.lamp.door] : []), ...(watch.gate ? [LAST_WATCH.passage.door] : [])];
    const target: SectorId = doors[0] ?? SECTOR_IDS.reduce((a, b) => this.sim.threat(a).count >= this.sim.threat(b).count ? a : b);
    // The switch on the set holds: the rules apply at once; who watches is written once the answer is heard.
    const engage = () => {
      discover(this.app, 'aligned');
      // What is won is whoever answers: each takes a door. Alone, the relay only finds its camera again.
      this.sim.keepWatch(watch);
      if (this.sim.cameraLost === target) this.sim.cameraLost = null;
      // Nothing to press while the set comes on; the row keeps its height so that the set does not move.
      for (const held of this.actions.querySelectorAll('button')) { held.disabled = true; held.style.visibility = 'hidden'; }
      return (doors.length ? doors : [target]).map(door => S().sector[door]).join(' · ') + ' · ' + L('Relais connecté', 'Relay connected');
    };
    const answered = () => {
      // The witnesses have said what they had to say: the line under the set now tells who watches.
      clue.textContent = [
        ...(watch.back && this.flag('band.pane') && this.flag('found.flashes') ? [L('Trois éclats de lui. Le quatrième, c’est le déclic de ton micro.', 'Three flashes from him. The click of your mic makes four.')] : []),
        ...(watch.back ? [L('Sa lampe reste sur ta porte arrière jusqu’à l’aube.', 'His lamp stays on your back door until dawn.')] : []),
        ...(watch.gate ? [L('Le petit et ses parents passent. Des têtes se tournent vers le portail.', 'The little one and his parents pass by. Heads turn to the gate.')] : []),
        ...(watch.gate && this.sim.enemies.some(e => e.alive && e.type === 'mayor') ? [L('La Maire garde les yeux sur toi.', 'The Mayor keeps her eyes on you.')] : []),
      ].join(' ') || L('Personne ne répond.', 'Nobody answers.');
      this.note.replaceChildren(clue);
      const resume = button(L('Reprendre la veille', 'Back to the desk'), () => { leave(); this.tuneCamera(target); });
      resume.setAttribute('aria-describedby', receiver.statusId);
      const rack = this.field.firstElementChild!;
      const feed = el('canvas', { class: 'garden-feed' });
      feed.width = 960;
      feed.height = 420;
      const review = button(S().sector[target] + ' · ' + L('Voir la caméra', 'View camera'), () => {
        if (feed.isConnected) {
          preview = null;
          this.field.replaceChildren(rack);
          review.textContent = S().sector[target] + ' · ' + L('Voir la caméra', 'View camera');
        } else {
          this.paintYard(feed, target);
          this.field.replaceChildren(feed);
          if (!calmMotion()) preview = { canvas: feed, at: this.elapsed };
          audio.play('camera', .28);
          review.textContent = L('Revoir le relais', 'Inspect the relay');
        }
      });
      this.actions.replaceChildren(review, resume);
      resume.focus();
    };
    const explain = !relayExplained(this.app.state!);
    this.app.state = withRelayExplained(this.app.state!);
    // The first time, the page says plainly what the set asks; after that, only what it does.
    this.page(L('La dernière veille', 'Last watch'), explain
      ? L('Le relais de la ferme du haut. Cale le trait plein sur les pointillés avec les deux curseurs, puis bascule l’interrupteur du poste sur OK.', 'The hill farm’s relay. Lay the solid trace on the dotted one with the two sliders, then flip the set’s switch up to OK.')
      : L('Le poste grésille. Deux signaux courent sur le même verre. Leurs crêtes se séparent.', 'The set crackles. Two signals cross the same glass. Their crests drift apart.'),
      button(L('Reprendre la veille', 'Back to the desk'), leave));
    this.note.prepend(clue, document.createTextNode(' '));
    const receiver = lastWatchDesk(this.field, clue, {
      seed: this.app.state!.seed, neighbour: watch.back, child: watch.gate, explain, answers: relayAnswers(watch),
      observe: id => discover(this.app, id), engage, answered,
    });
    this.clock = dt => {
      receiver.tick(dt);
      if (!preview?.canvas.isConnected) return;
      const { canvas, at } = preview;
      const age = this.elapsed - at;
      this.paintYard(canvas, target);
      const ctx = canvas.getContext('2d');
      if (ctx) drawRetune(ctx, { x: 0, y: 0, w: canvas.width, h: canvas.height }, age);
      if (age >= MONITOR_RETUNE_SECONDS) preview = null;
    };
  }

  /** `since` is how long they have been at the door, when he only takes a step back from it. */
  private kitchen(manual = false, since?: number) {
    const ready = stoveReady(this.app.state!);
    const reserved = stoveReserved(this.app.state!);
    // A stove reserved before its trip was recorded is by the door all the same.
    if (reserved) this.app.state = reserveStove(this.app.state!);
    // The page is named for what is happening. The cold dinner is only said once he is out on the porch.
    const title = L('On pousse à la porte', 'They are pushing at the door');
    // A day that ran out left the work where it was: the stove is in front of the door, as far along as it got.
    const stage = kitchenStage(this.app.state!);
    const picture = nightKitchenPicture(stage), plate = KITCHEN_NIGHT[picture];
    let door: KitchenDoor | undefined;
    /** The door of the room as it has just been painted. They do not stop pushing at it while he moves about the room. */
    const watchDoor = (image: HTMLImageElement) => { this.clock = (door = watchKitchenDoor(image, STOVE_STANDS[picture], door?.time ?? since)).update; };
    // He fires from the front door's own porch: the picture is the yard on that side, with him and the stove in it.
    const facing: SectorId = 'portail';
    const hero = pictureOf(porchHeroArt), runner = pictureOf(porchFleeArt);
    const outside = () => {
      if (!stoveReady(this.app.state!)) return;
      this.porchButton?.remove();
      this.porchButton = null;
      this.app.state = carryStoveOut(this.app.state!);
      // The door shuts behind him: until he is back in, nobody gets into the house by it.
      this.sim.standOnDoorstep(facing);
      say('vo_epic_stove', { interrupt: true });
      for (const id of ['vo_stove_empty', 'vo_stove_close', 'vo_stove_key', 'vo_stove_in', ...MISSES]) void audio.prepareSample(id);
      let fuel = STOVE_BURSTS, flameUntil = 0, hitCount = 0;
      const startWave = this.sim.waveIndex;
      const yard = el('canvas', { class: 'porch-yard' });
      // As wide as the door's painting he comes from: the picture keeps its size when he steps out.
      yard.width = 996;
      yard.height = 420;
      yard.tabIndex = 0;
      // Where he aims, as a direction from the lance: it starts toward the gate, down the path.
      let lastFire = -Infinity;
      /** The same direction, brought back in front of the house if it points through it. */
      const inFront = (angle: number) => {
        const door = this.doorstep(yard, facing);
        const out = Math.atan2((door.out.y - door.y) / .62, door.out.x - door.x);
        const off = Math.atan2(Math.sin(angle - out), Math.cos(angle - out));
        return out + Math.max(-PORCH_AIM_HALF, Math.min(PORCH_AIM_HALF, off));
      };
      let aim = inFront(Math.PI * .82);
      /** When he let go of the lance, once one of them was on him. */
      let fledAt: number | null = null;
      const recent: (Omit<PorchBurst, 'age'> & { readonly at: number })[] = [];
      /** Where he stands in the picture now, which way he faces, and the flame he would throw. */
      const stance = () => {
        const door = this.doorstep(yard, facing);
        const k = PORCH_HERO.tall * door.zoom / PORCH_HERO.h;
        const feet = { x: door.x + (door.out.x - door.x) * .8, y: door.y + (door.out.y - door.y) * .8 };
        const left = Math.cos(aim) <= 0;
        const side = left ? 1 : -1;
        const at = ([x, y]: readonly [number, number]) => ({ x: feet.x + side * (x - PORCH_HERO.feet[0]) * k, y: feet.y + (y - PORCH_HERO.feet[1]) * k });
        const tip = at(PORCH_HERO.tip);
        const carry = PORCH_CARRY * door.zoom;
        const toward = { x: tip.x + Math.cos(aim) * carry, y: tip.y + Math.sin(aim) * carry * .62 };
        const pose: PorchPose = porchPose(tip, toward, Math.hypot(toward.x - tip.x, toward.y - tip.y) / PORCH_REACH);
        return { door, k, feet, left, tip, toward, pose, hose: at(PORCH_HERO.hose) };
      };
      const fire = () => {
        if (fuel <= 0 || fledAt !== null || this.elapsed < flameUntil) return;
        const seen = this.paintYard(yard, facing) ?? [];
        const { pose } = stance();
        const contacts = seen.map(p => ({ id: p.id, ...toPose(pose, p.x, p.y) })).filter(p => porchContact(PORCH_AHEAD, p));
        hitCount += this.sim.epicStrike(facing, 'flame', new Set(contacts.map(p => p.id)));
        audio.play('epic_flare');
        const sill = THRESHOLDS[facing];
        const wind = windAt(this.sim.time, sill.gx, sill.gy, .56, VISIBLE_DOORS[0].includes(facing) ? 0 : 1);
        recent.push({ at: this.elapsed, aim: PORCH_AHEAD, contacts, wind, pose });
        flameUntil = this.elapsed + PORCH_BURST_SECONDS;
        lastFire = this.elapsed;
        fuel--;
      };
      const hints = L('Cliquez dans la cour pour cracher. Au clavier : ← → pour viser, Espace pour cracher.', 'Click in the yard to spit fire. Keyboard: ← → to aim, Space to spit.');
      const headBack = (why: 'empty' | 'reached' | 'back' = fuel === 0 ? 'empty' : 'back') => {
        // The word that follows is said on the porch: the page keeps the yard as he last saw it, not the kitchen he left.
        let seen: string | undefined;
        try { seen = yard.toDataURL('image/jpeg', .86); } catch { /* A picture that cannot be read back leaves the page its plate. */ }
        const door = this.doorstep(yard, facing);
        this.keys(why, seen && { url: seen, door: { x: door.x / yard.width * 100, y: door.y / yard.height * 100 } });
      };
      this.stage(L('Ce soir, on mange froid', 'Cold dinner tonight'), hints, false);
      // Going back in is the way out of the porch.
      const back = this.way(button(L('Couper le gaz et rentrer', 'Shut the gas and go back in'), () => headBack()));
      // The lane from the gate to the porch, and him on it.
      this.showField(YARD_RATIO, 1.612, .677);
      this.field.append(yard);
      yard.setAttribute('aria-label', hints);
      yard.style.cursor = 'crosshair';
      const point = (e: PointerEvent) => {
        const rect = yard.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width * yard.width;
        const y = (e.clientY - rect.top) / rect.height * yard.height;
        const { tip } = stance();
        // The ground is seen from above: a step up the picture is a longer way on the ground than a step across it.
        aim = inFront(Math.atan2((y - tip.y) / .62, x - tip.x));
      };
      yard.style.objectFit = 'fill';
      yard.onpointermove = point;
      yard.style.touchAction = 'none';
      yard.onpointerdown = e => { if (e.button !== 0 || !e.isPrimary) return; e.preventDefault(); giveKeys(yard); point(e); fire(); };
      yard.onkeydown = e => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') aim = inFront(aim + (e.key === 'ArrowLeft' ? .14 : -.14));
        else if (e.code === 'Space' || e.key === 'Enter') fire();
        else return;
        e.preventDefault();
      };
      giveKeys(yard);
      this.outside = true;
      // At the cook's notch the stove spits by itself as the gas opens: whoever was pushing at the door burns on the steps,
      // the rest give ground. The bottle is not counted down for it, and it is the flame he writes down.
      const word = el('div', { class: 'stove-behind' });
      word.setAttribute('aria-live', 'polite');
      this.overlay(word);
      const openedAt = this.elapsed;
      {
        const seen = this.paintYard(yard, facing) ?? [];
        const { pose } = stance();
        const contacts = seen.map(p => ({ id: p.id, ...toPose(pose, p.x, p.y) })).filter(p => porchContact(PORCH_AHEAD, p));
        const cleared = this.sim.clearDoorstep(facing);
        hitCount += cleared.fell;
        audio.play('epic_flare');
        const sill = THRESHOLDS[facing];
        recent.push({ at: this.elapsed, aim: PORCH_AHEAD, contacts, wind: windAt(this.sim.time, sill.gx, sill.gy, .56, VISIBLE_DOORS[0].includes(facing) ? 0 : 1), pose });
        flameUntil = this.elapsed + PORCH_BURST_SECONDS;
        lastFire = this.elapsed;
        this.app.state = fireStove(this.app.state!);
        this.app.save();
        discover(this.app, 'stoveOut');
        word.textContent = L('Au cran du cuistot, elle crache toute seule. Les marches sont à toi.', 'At the cook’s notch she spits by herself. The steps are yours.');
      }
      /** How many cells the nearest of them is from the doorstep he stands on. */
      const nearest = () => {
        const door = ENTRIES[facing];
        let cells = Infinity;
        for (const e of this.sim.enemies) if (e.alive && e.target === facing) cells = Math.min(cells, Math.hypot(e.x - door.x - .5, e.y - door.y - .5));
        return cells;
      };
      /** A sprite as the night leaves it: dark until his own flame lights it. */
      const lit = (ctx: CanvasRenderingContext2D, art: HTMLImageElement, x: number, y: number, w: number, h: number, glow: number, mirrored = false) => {
        if (!art.naturalWidth) return;
        ctx.save();
        ctx.translate(x, y);
        if (mirrored) ctx.scale(-1, 1);
        ctx.filter = `brightness(${(.78 + .37 * glow).toFixed(2)}) saturate(${(.85 + .25 * glow).toFixed(2)})`;
        ctx.drawImage(art, mirrored ? -w : 0, 0, w, h);
        ctx.restore();
      };
      this.clock = () => {
        const sinceOpen = this.elapsed - openedAt;
        const ran = fledAt === null ? 0 : Math.min(1, (this.elapsed - fledAt) / PORCH_FLEE_SECONDS);
        if (fledAt !== null && ran === 1) { headBack('reached'); return; }
        if (fledAt === null && (fuel === 0 || sinceOpen >= 40 || this.sim.waveIndex > startWave) && this.elapsed >= flameUntil + (fuel === 0 ? .35 : 0)) { headBack(); return; }
        if (fledAt === null) {
          const close = nearest() < PORCH_TOO_CLOSE_CELLS;
          if (close && sinceOpen > 1.25) word.textContent = L('Ils arrivent aux marches.', 'They are reaching the steps.');
          else if (sinceOpen > 4.5) word.textContent = '';
          word.dataset.close = String(close);
        }
        while (recent.length && this.elapsed - recent[0]!.at >= PORCH_RESIDUE_SECONDS) recent.shift();
        const bursts = recent.map(({ at, ...burst }) => ({ ...burst, age: this.elapsed - at }));
        this.paintYard(yard, facing, bursts);
        const ctx = yard.getContext('2d');
        if (ctx) {
          const { door, k, feet, left, tip, toward, hose } = stance();
          const heat = this.elapsed - lastFire;
          const glow = heat < PORCH_BURST_SECONDS ? 1 : Math.max(0, 1 - (heat - PORCH_BURST_SECONDS) / .5);
          // Let go, the lance drops where he stood and lies along the step, its hose still on it.
          const drop = fledAt === null ? 0 : Math.min(1, ran * 2.4);
          const ground = feet.y - 2 * door.zoom;
          const lance = { tip: { x: tip.x, y: tip.y + (ground - tip.y) * drop }, hose: { x: hose.x, y: hose.y + (ground - hose.y) * drop } };
          // The stove is part of the yard, beside the door; the hose runs from its bottle to the lance.
          const { hose: valve } = porchStoveAt(door, door.zoom);
          ctx.save();
          ctx.strokeStyle = '#17130f';
          ctx.lineWidth = 1.6 * door.zoom;
          ctx.beginPath();
          ctx.moveTo(valve.x, valve.y);
          ctx.quadraticCurveTo((valve.x + lance.hose.x) / 2, Math.max(valve.y, lance.hose.y) + 12 * door.zoom, lance.hose.x, lance.hose.y);
          ctx.stroke();
          ctx.restore();
          porchFlame(ctx, PORCH_AHEAD, bursts, Infinity, false);
          if (fledAt !== null) {
            ctx.save();
            ctx.lineCap = 'round';
            ctx.strokeStyle = '#15110d';
            ctx.lineWidth = 2.6 * door.zoom;
            ctx.beginPath(); ctx.moveTo(lance.tip.x, lance.tip.y); ctx.lineTo(lance.hose.x, lance.hose.y); ctx.stroke();
            ctx.strokeStyle = '#6f6253';
            ctx.lineWidth = 1.1 * door.zoom;
            ctx.beginPath(); ctx.moveTo(lance.tip.x, lance.tip.y - .6 * door.zoom); ctx.lineTo(lance.hose.x, lance.hose.y - .6 * door.zoom); ctx.stroke();
            ctx.restore();
            // He runs for the door, which is up the steps behind him, looking back over his shoulder.
            const r = PORCH_FLEE.tall * door.zoom / PORCH_FLEE.h;
            const at = { x: feet.x + (door.x - feet.x) * ran, y: feet.y + (door.y - feet.y) * ran };
            const uphill = door.x >= feet.x;
            lit(ctx, runner, at.x - (uphill ? PORCH_FLEE.feet[0] : PORCH_FLEE.w - PORCH_FLEE.feet[0]) * r, at.y - PORCH_FLEE.feet[1] * r, PORCH_FLEE.w * r, PORCH_FLEE.h * r, .6, !uphill);
          } else {
            const w = PORCH_HERO.w * k, h = PORCH_HERO.h * k;
            const recoil = glow === 1 && !calmMotion() ? (left ? 1 : -1) * 1.5 * door.zoom : 0;
            lit(ctx, hero, feet.x + recoil - (left ? PORCH_HERO.feet[0] : PORCH_HERO.w - PORCH_HERO.feet[0]) * k, feet.y - PORCH_HERO.feet[1] * k, w, h, glow, !left);
          }
          if (fledAt === null && fuel > 0 && this.elapsed >= flameUntil) {
            // His sight: where the next burst would go.
            ctx.save();
            ctx.strokeStyle = '#ffdb9cc7';
            ctx.lineWidth = 1.4;
            ctx.setLineDash([4, 8]);
            ctx.beginPath(); ctx.moveTo(tip.x, tip.y); ctx.lineTo(toward.x, toward.y); ctx.stroke();
            ctx.setLineDash([]);
            ctx.strokeStyle = '#ffeac2';
            ctx.beginPath(); ctx.arc(toward.x, toward.y, 9, 0, 2 * Math.PI); ctx.stroke();
            ctx.restore();
          }
        }
        if (fledAt !== null) return;
        const count = hints + ' · ' + L('Bouteille : ', 'Bottle: ') + fuel + '/' + STOVE_BURSTS + ' · ' + hitCount + L(' touchés', ' hit')
          + ' · ' + L('Au portail : ', 'At the gate: ') + this.sim.threat(facing).count;
        // Written only when it changes: the story is read aloud as it is told.
        if (this.note.textContent !== count) this.note.textContent = count;
        // One of them on the doorstep ends the outing, gas or no gas, and nothing stops for it: he lets go of the lance and runs.
        if (sinceOpen > 1.2 && this.sim.threat(facing).atDoor > 0) {
          fledAt = this.elapsed;
          back.disabled = true;
          word.textContent = L('Trop près !', 'Too close!');
          word.dataset.close = 'true';
          say('vo_stove_close', { interrupt: true });
        }
      };
    };
    /** A paused word before he steps out: what he holds, what it does, and what happens when it runs dry. */
    const stepOut = () => {
      this.stage(L('Sur le perron', 'On the porch'),
        L('La jauge tremble déjà. Une seule sortie par bouteille, même si tu rentres tout de suite. Huit flambées au mieux. Dans ton dos, la porte va claquer. Si tu rates la serrure, ils te rattraperont sur le perron.',
          'The gauge is already shaking. One outing per bottle, even if you come straight back. Eight bursts at best. The door will slam behind you. Miss the lock and they’ll catch you on the porch.'), false);
      // He is in the doorway: both things he can do are at the door, and the painting is held on it.
      watchDoor(this.paint(plate, KITCHEN_RATIO, [], {
        at: KITCHEN_DOOR, choices: [choice(L('Ouvrir le gaz', 'Open the gas'), outside), choice(L('Refermer la porte', 'Shut the door again'), manual ? this.close : () => this.kitchen(false, door?.time))],
      }, { ...KITCHEN_DOOR, scale: 1.5 }).image);
    };
    if (manual) { stepOut(); return; }
    this.field.style.backgroundImage = 'url("' + plate + '")';
    const bolt = () => {
      const control = choice('', () => {});
      this.stage(title, '');
      const push = kitchenBolts(this.field, this.note, control, () => {
        const gate = this.sim.barricades.portail;
        const before = gate.hp;
        gate.hp = Math.min(BARRICADE.maxHp[gate.level], before + 4);
        this.mark('bolts', this.sim.night);
        this.app.save();
        this.stage(title, L('Les deux verrous tiennent. Les coups glissent le long du montant.', 'Both bolts hold. The blows glance off the doorframe.') +
          (gate.hp > before ? ' · +' + Math.round(gate.hp - before) + ' ' + S().sector.portail : ''));
        // The bolt goes home by itself, under the key that was about to let go of it.
        unasked(this.scene!.dialog);
      });
      // The hand that pushes is on the bolt being pushed: the upper one, then the lower.
      let lower = false;
      this.clock = dt => {
        push(dt);
        if (lower || this.field.querySelector('.kitchen-bolt:last-child')?.getAttribute('data-active') !== 'true') return;
        lower = true;
        this.offer(BOLTS[1], control);
      };
      this.offer(BOLTS[0], control);
      control.focus({ preventScroll: true });
    };
    this.stage(title, L('Les corps masquent la caméra de la porte d’entrée. La poignée tourne.', 'Bodies block the front-door feed. The handle turns.'));
    // Going out and bolting are both done at the door: they are offered on it.
    const atDoor = [
      ...(ready ? [choice(L('Sortir sur le perron avec la lance', 'Step onto the porch with the lance'), stepOut)] : []),
      choice(L('Tirer les verrous', 'Slide the bolts'), bolt),
    ];
    // Pushed out by day, the stove waits on the porch and the kitchen keeps its pale rectangle; otherwise it never left its wall.
    watchDoor(this.paint(plate, KITCHEN_RATIO, [
      { finding: 'latch', ...KITCHEN_DOOR, shape: DOOR_SHAPE[picture], label: L('Observer la porte', 'Watch the door'), read: L('La poignée baisse par à-coups. Entre deux coups, le bois revient en place.', 'The handle dips in jerks. Between knocks the wood settles back against the frame.') },
      reserved
        ? { x: 12, y: 52, shape: STOVE_SHAPE[picture], label: L('Regarder la place de la gazinière', 'Look at where the stove stood'),
          read: !ready ? L('La bouteille vide tinte sur le perron. La poignée de la porte, elle, ne tient plus en place.', 'An empty bottle rattles on the porch. The door handle won’t stop moving.') : L('Un rectangle clair au mur. Elle est dehors, sur le perron, de l’autre côté de cette porte, la lance posée dessus. Un fond de bouteille : huit flambées, pas neuf.', 'A pale rectangle on the wall. It is outside on the porch, on the other side of that door, with the lance lying on it. The dregs of a bottle: eight bursts, not nine.') }
        : stage === 'untouched'
          ? { finding: 'hob', x: 14, y: 53, shape: STOVE_SHAPE[picture], label: L('Regarder la gazinière', 'Look at the stove'), read: L('La vieille reste à sa place. Le couvercle tressaute à chaque coup. Entre 0 et 1, elle crache. Ce soir, ça ne sert à rien de le savoir.', 'The old stove is staying put. Its lid jumps at every knock. Between 0 and 1 it spits. Tonight that is no use to anyone.') }
          // Left unfinished, it says how far it got; finished and never pushed out, that it is on the wrong side of this door.
          : { x: 77, y: 66, shape: STOVE_SHAPE[picture], label: L('Regarder la gazinière', 'Look at the stove'), read: stage === 'pulled'
            ? L('Elle est restée en plan devant la porte, sans réservoir ni lance. À chaque coup, la porte cogne dedans. Il te manquait une heure ou deux de jour.', 'It was left standing in front of the door, with no tank and no lance. At every knock the door bangs into it. You were an hour or two of daylight short.')
            : stage === 'bottle' || stage === 'rod'
              ? L('Elle est restée en plan devant la porte, la bouteille sanglée dessus. Sans lance, c’est un meuble. À chaque coup, la porte cogne dedans.', 'It was left standing in front of the door with the bottle strapped on top. Without a lance it is a piece of furniture. At every knock the door bangs into it.')
              : rigDone(this.app.state!, 'dial')
                ? L('Montée, réglée, et toujours dans ta cuisine, du mauvais côté de la porte. Ce n’est pas maintenant que tu vas l’ouvrir pour la sortir.', 'Built, set, and still in your kitchen, on the wrong side of the door. This is no time to open it and push the thing out.')
                : L('La lance est en travers du couvercle, le bouton pas réglé. Tu ne vas pas craquer des allumettes maintenant pour trouver le bon cran. À chaque coup, la porte cogne dedans.', 'The lance lies across the lid, the dial not set. You are not going to strike matches now to find the right notch. At every knock the door bangs into it.') },
    ], { at: KITCHEN_DOOR, point: 0, choices: atDoor }).image);
  }

  /**
   * Back at the door, which has shut behind him. First a paused word that says so; then the key, with the night
   * running again behind his back: every second at the lock is one they spend walking up to the porch.
   */
  private keys(why: 'empty' | 'reached' | 'back', seen?: { url: string; door: { x: number; y: number } } | '') {
    const hit = () => {
      const door = this.sim.barricades.portail;
      door.hp = Math.max(0, door.hp - 2);
    };
    const lock = () => {
      // Run for the door with one of them on his sleeve, he has no window to climb through and no time to read.
      const pressed = why === 'reached';
      let misses = 0;
      const tap = choice(L('Enfoncer la clé (Espace)', 'Drive the key in (Space)'), () => {});
      const windowExit = button(L('Passer par la fenêtre (−2 porte)', 'Climb through the window (−2 door)'), () => {
        hit();
        this.overTheSill();
      });
      const rule = pressed
        ? L('Il est sur toi. Ta main tremble : appuie quand la clé est devant la serrure, avant que la barre rouge soit vide.', 'He is on you. Your hand is shaking: press when the key is in front of the lock, before the red bar runs out.')
        : L('Ta main tremble. Appuie quand la clé est devant la serrure. Raté : elle ripe et ton poing cogne la porte (−2). S’ils arrivent au perron avant toi, il ne te restera que quelques secondes.', 'Your hand is shaking. Press when the key is in front of the lock. A miss: it skids and your fist knocks the door (−2). If they reach the porch before you are in, you will only have a few seconds left.');
      this.stage(L('La porte a claqué', 'Locked out'), rule, false);
      this.showField(KITCHEN_RATIO, 1.6);
      const behind = el('p', { class: 'stove-behind' });
      behind.setAttribute('aria-live', 'off');
      const left = el('i');
      const grip = el('div', { class: 'stove-grip' }, [left]);
      grip.setAttribute('aria-hidden', 'true');
      grip.hidden = true;
      const allowed = keyDeadline(calmMotion());
      // Once one of them is on the porch the key has to be in the lock before `time` runs out; `taken` is what is seen once it has.
      let onHim = pressed, time = allowed, taken: ReturnType<typeof caughtAtLock> | null = null;
      void prepareHands(this.sim.night);
      const swing = stoveReturn(this.field, this.note, tap, windowExit, true, () => {
        hit();
        say(MISSES[misses++ % MISSES.length]!, { interrupt: true });
      }, () => {
        this.mark('sootyLock');
        this.app.save();
      }, () => {
        say('vo_stove_in', { interrupt: true });
        this.close();
      }, () => onHim);
      this.overlay(behind, grip);
      // The key goes in at the lock; the window is the other way in.
      this.offer(KEYHOLE, tap);
      if (!pressed) this.way(windowExit);
      tap.focus({ preventScroll: true });
      // Run in, he is still shouting; walked back, he mutters at his key.
      if (!pressed) say('vo_stove_key', { interrupt: true });
      // Space drives the key in wherever the focus is, as the button says. The listener goes with the button.
      const onSpace = (event: KeyboardEvent) => {
        if (!tap.isConnected) { window.removeEventListener('keydown', onSpace, true); return; }
        if (event.code !== 'Space' || event.repeat || event.target instanceof HTMLButtonElement || this.reading || tap.closest('[inert]')) return;
        event.preventDefault();
        event.stopPropagation();
        tap.click();
      };
      window.addEventListener('keydown', onSpace, true);
      this.outside = true;
      this.clock = dt => {
        if (taken) {
          // Caught in front of his own door: the night is lost there, and the screens stay on with nobody at the desk.
          swing(dt);
          if (taken(dt)) {
            this.sim.catchOnPorch();
            this.close();
          }
          return;
        }
        swing(dt);
        const coming = this.sim.threat('portail');
        if (!onHim && coming.atDoor > 0) {
          onHim = true;
          windowExit.disabled = true;
        }
        if (onHim && !swing.caught()) {
          time -= dt;
          if (time <= 0) {
            swing.taken();
            taken = caughtAtLock(this.field, this.sim.night);
            tap.disabled = windowExit.disabled = true;
            grip.hidden = true;
            behind.textContent = L('Trop tard.', 'Too late.');
            this.note.textContent = L('Une main sur ton épaule. Puis les autres.', 'A hand on your shoulder. Then the others.');
            return;
          }
        }
        grip.hidden = !onHim || swing.caught();
        left.style.width = Math.max(0, time / allowed * 100) + '%';
        behind.textContent = onHim
          ? pressed ? L('Il est sur toi.', 'He is on you.') : L('Ils sont sur le perron.', 'They are on the porch.')
          : coming.count > 0 ? L('Derrière toi, dans l’allée : ', 'Behind you, on the path: ') + coming.count : '';
        behind.dataset.close = String(onHim);
      };
    };
    // One of them on him: no page, no pause. He is already at the door.
    if (why === 'reached') { lock(); return; }
    const shut = L(' Derrière toi, la porte s’est refermée : le pêne a claqué. La clé est au fond de ta poche, et ta main ne t’obéit plus très bien.', ' Behind you the door has swung shut: the latch has caught. The key is at the bottom of your pocket, and your hand is not doing as it is told.');
    const pages = {
      empty: { title: L('La bouteille est vide', 'The bottle is empty'), voice: 'vo_stove_empty',
        word: L('La lance tousse, siffle, et ne crache plus. Ceux que tu n’as pas brûlés reprennent l’allée.', 'The lance coughs, hisses, and spits no more. The ones you did not burn are back on the path.') },
      back: { title: L('Demi-tour', 'Turning back'), voice: null, word: L('Tu coupes le gaz.', 'You shut the gas.') },
    } as const;
    const { title, voice, word } = pages[why];
    this.stage(title, word + shut, false);
    // The key is for the door he came out of: it is offered there, on the yard as he last saw it.
    const key = [choice(L('La clé, vite', 'The key, quick'), lock)];
    if (why === 'empty') {
      this.note.textContent += L(' Le métal est rouge. Un coin du menu noircit dans ta poche.', 'The metal glows red. A corner of the menu blackens in your pocket.');
      key.push(choice(L('Insister quand même', 'Push your luck'), () => {
        const firstTime = rememberEnding('town.charred');
        this.app.state = { ...this.app.state!, phase: 'lost', fate: 'charred' };
        this.app.save();
        this.close();
        goEnd(this.app, { firstTime });
      }));
    }
    if (seen) this.paint(seen.url, YARD_RATIO, [], { at: seen.door, choices: key });
    else this.paint(KITCHEN_NIGHT[nightKitchenPicture(kitchenStage(this.app.state!))], KITCHEN_RATIO, [], { at: KITCHEN_DOOR, choices: key });
    if (voice) this.speak(voice);
  }

  /**
   * In by the window: the sill takes his weight, he blows, and the kitchen is round him again. The night waits for him
   * there; he is still talking when the watch is taken up again.
   */
  private overTheSill() {
    this.stage(L('Cuisine', 'Kitchen'), '', false);
    const picture = nightKitchenPicture(kitchenStage(this.app.state!));
    // They are still at the door, between two blows: he gets his breath back first.
    const door = watchKitchenDoor(this.paint(KITCHEN_NIGHT[picture], KITCHEN_RATIO, []).image, STOVE_STANDS[picture], .7);
    audio.play('rail_creak', .95, .86);
    const beats: Array<readonly [at: number, then: () => void]> = [
      [.36, () => audio.play('effort_breath', .6)],
      [.85, () => say('vo_stove_in', { interrupt: true })],
      [2.6, this.close],
    ];
    this.clock = dt => {
      door.update(dt);
      while (beats.length > 0 && this.elapsed >= beats[0]![0]) beats.shift()![1]();
    };
  }

  private arcadeIntro() {
    warmVhsRoom();
    void audio.prepareSample('vhs_play');
    void audio.prepareSample('vhs_eject');
    void audio.prepareSample('door');
    // The sleeve is on the desk only if it left the post office in Hugo's pocket.
    const sleeve = sleeveKept(this.app.state!);
    const plate = sleeve ? vhsSleeve : vhsTape;
    this.field.style.backgroundImage = 'url("' + plate + '")';
    this.field.style.backgroundPosition = 'center 22%';
    // One recorder for two tapes: whoever saw neither the television corner nor the post office learns it here.
    const swap = L('Tu sors Mamie du magnétoscope. Les caméras n’enregistreront rien avant la fin du film. ', 'You take Gran out of the VCR. The cameras will record nothing until the film is over. ');
    this.stage(L('NUIT IV · Édition vidéo', 'NIGHT IV · Video edition'), swap + (sleeve
      ? L('La jaquette est posée à côté. Cette sacoche jaune… « Il a vraiment tourné ça pendant sa tournée ? »', 'The sleeve lies beside it. That yellow satchel… “Did he really film this on his round?”')
      : L('À la place, la cassette du vidéoclub, sans jaquette. Sur l’étiquette : « Rembobiner au portail rouge. »', 'In her place, the tape from the video shop, with no sleeve. On the label: “Rewind at the red gate.”')), false);
    const label = (x: number, y: number, shape: Outline) => ({ finding: 'rewind' as const, x, y, shape, label: L('Lire l’étiquette de la bande', 'Read the tape label'), read: L('« Rembobiner au portail rouge. » ← → changent de voie, Espace tire. À la souris, maintenez le clic et glissez.', '“Rewind at the red gate.” ← → change lanes, Space fires. Click and drag with the mouse.') });
    // The outlines: the words written on the satchel, and the paper label of the tape as each painting has it.
    const dedication = { finding: 'signature' as const, x: 41, y: 74, shape: [[35.8, 76], [36.6, 73.2], [42.2, 70.8], [46.7, 70.2], [47.2, 72], [46.6, 77.2], [43.9, 80.8], [41.5, 82.1], [38.1, 82.7], [37.8, 80], [36.1, 78.5]] as const, label: L('Lire la dédicace', 'Read the dedication'), read: L('Même sacoche que sur le colis. Le facteur a signé « cachet double » à côté de son portrait.', 'The same satchel as on the parcel. The postman signed “double fee” beside his portrait.') };
    // The lone tape lies on the recorder in a painting of its own, so its label is measured there.
    // Playing it and taking it out are both done to the tape: they are offered on it.
    const tape = sleeve
      ? { x: 70, y: 49, shape: [[64.1, 37.3], [66.4, 35.4], [70, 36.2], [74, 35.2], [75.2, 36.5], [75.6, 44.5], [76.2, 52], [76.7, 57.5], [76.5, 60.5], [75.5, 61.3], [73, 62.1], [70.5, 63], [68.3, 63.7], [66.4, 62.4], [65.3, 61], [64.9, 52], [64.4, 44]] as const }
      : { x: 60, y: 43, shape: [[52.2, 36.6], [55.8, 35.3], [60.9, 34.2], [63, 33.6], [64, 34.3], [64.7, 37], [65.7, 42], [66.9, 46], [67.6, 48.8], [67.5, 50.2], [65, 51], [61, 51.7], [58, 52.5], [56.4, 52.7], [55.5, 51.4], [54.6, 48.1], [53.7, 43.9], [52.7, 39.7]] as const };
    const room = this.paint(plate, 16 / 9, sleeve ? [dedication, label(tape.x, tape.y, tape.shape)] : [label(tape.x, tape.y, tape.shape)], {
      at: tape, point: sleeve ? 1 : 0, choices: [choice(L('Lecture ▶', 'Play ▶'), () => this.arcade()), choice(L('Éjecter', 'Eject'), () => this.ejectUnplayed())],
    });
    // The label and the satchel can be on opposite edges of a phone's
    // sliding painting. These shortcuts inspect the original points.
    const { dialog } = this.scene!;
    const bar = el('div', { class: 'vhs-objects' });
    const tags = sleeve ? [L('Dédicace', 'Dedication'), L('Étiquette', 'Label')] : [L('Étiquette', 'Label')];
    const points = room.board.querySelectorAll<HTMLButtonElement>('.room-point');
    const buttons = tags.map((text, i) => el('button', { class: 'vhs-object', text,
      onClick: () => (buttons[i]!.getAttribute('aria-pressed') === 'true' ? room.back : points[i]!).click(),
    }));
    const select = (index: number) => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
    points.forEach((point, i) => point.addEventListener('click', () => select(i)));
    room.back.addEventListener('click', () => select(-1));
    select(-1);
    bar.append(...buttons);
    if (sleeve) bar.append(sleeveButton(dialog));
    dialog.append(bar);
    this.words.push(bar);
  }

  /** What the room hears once the tape is out: on his night, the owner of the moped is at the door. */
  private knockAtDoor() {
    return mechanicKnocks(this.app.state!) ? () => discover(this.app, 'knock') : null;
  }

  /**
   * The tape has stopped. How it left the recorder is kept with the run (core/tape.ts), then the room is shown:
   * the cassette out and Mamie back in, or the film held half-way by its ribbon. On his night Gérard is at the door.
   */
  private eject(outcome: TapeOutcome, frame: HTMLCanvasElement | null, result: string | null) {
    this.app.state = settleTape(this.app.state!, outcome);
    this.app.save();
    // A tape that was never played has no sheet at dawn: its line is written as it comes out.
    if (outcome === 'unplayed') discover(this.app, 'tapeUnplayed');
    // The title asked for it all along. It is the punchline for whoever ejected at the gate, and no hint before that.
    this.stage(outcome === 'jammed' ? L('REMBOBINEZ S’IL VOUS PLAÎT', 'BE KIND, REWIND') : L('NUIT IV · Édition vidéo', 'NIGHT IV · Video edition'), '');
    this.showField(TAPE_RATIO);
    const says = outcome === 'jammed' ? 'vo_tape_jam' as const : outcome === 'rewound' ? 'vo_tape_rewound' as const : null;
    this.clock = ejectVhs(this.field, this.note, {
      frame, outcome, result, rightHand: oneArmed(this.app.state), hearKnock: this.knockAtDoor(), ...(says && { says }),
    });
  }

  private ejectUnplayed() {
    this.eject('unplayed', null, null);
  }

  private arcade() {
    audio.play('vhs_play');
    this.stage(L('NUIT IV · Tir en rafale', 'NIGHT IV · Burst fire'), '', false);
    this.showField(TAPE_RATIO);
    void audio.prepareSample('vo_tape_jam');
    void audio.prepareSample('vo_tape_rewound');
    void audio.prepareSample('signal_lost');
    const rightHandOnly = oneArmed(this.app.state);
    this.clock = playVhs(this.field, this.controls(), this.note, sleeveKept(this.app.state!), rightHandOnly, playback => {
      const { score, complete, fired, frame, sawPostman, reel } = playback;
      this.mark('vhsPlayed');
      this.mark('vhsScore', score);
      this.app.save();
      // An early eject may be before the cyclist even enters the film.
      if (sawPostman && sleeveSeen(this.app.state!)) discover(this.app, 'stuntDouble');
      let best = score;
      try {
        best = Math.max(score, Number(localStorage.getItem('putrid-swarm.vhs-best')) || 0);
        localStorage.setItem('putrid-swarm.vhs-best', String(best));
      } catch { /* Storage is optional for a tape played in private browsing. */ }
      audio.fadeOut('vhs_play', .04);
      const result = score + ' pts · ' + L('Record ', 'Best ') + best;
      // Ejected before its last picture, the tape never reached the place where it snags.
      if (!complete) { this.eject('early', frame, result); return; }
      // It ran to the end: the page holds on the red gate, and the hand on the recorder decides.
      this.stage(L('Le portail rouge', 'The red gate'), '', false);
      this.showField(TAPE_RATIO);
      this.clock = holdVhsGate(this.field, this.note, this.controls(), {
        frame, result, fired, reel, knocking: mechanicKnocks(this.app.state!),
        sleeve: sleeveKept(this.app.state!), readLabel: () => discover(this.app, 'rewind'),
        decide: (outcome, screen) => this.eject(outcome, screen, result),
      });
    });
  }

  private moon() {
    void warmArt(moonArt(this.sim.night));
    this.tuneCamera('grange');
    this.page(L('Pleine lune', 'Full moon'), '');
    this.outside = true; // Keep the actual second wave moving during the surveillance shot.
    let firstTime = false;
    this.clock = moonWatch(this.field, this.note, this.actions, this.app, this.moonCamera, {
      age: () => this.sim.moonAge ?? 0,
      cub: () => this.sim.moonCub,
      cubAt: age => this.sim.sampleMoonCub(age),
      setLive: live => { this.outside = live; },
      caughtAtDoor: () => {
        firstTime = rememberEnding('moon.outside');
        this.app.state = { ...this.app.state!, phase: 'lost', fate: 'outside' };
        this.app.save();
      },
      decide: result => {
        this.sim.settlePack(result);
        this.mark('moonResolvedNight', MOON_NIGHT);
        this.mark('moonPact', result === 'allied' ? 1 : result === 'neutral' ? 2 : 3);
        if (result === 'allied') this.mark('cub');
        if (result === 'hostile') {
          firstTime = rememberEnding('moon.parents');
          this.app.state = { ...this.app.state!, phase: 'lost', fate: 'werewolves' };
        }
        this.app.save();
      },
      leave: () => {
        this.outside = false;
        // The last picture of a lost night goes dark with the screen, and leaves with the night: closed here, it would show the desk.
        if (this.app.state?.phase === 'lost') goEnd(this.app, { firstTime });
        else this.close();
      }
    });
  }

  /** The man at the wicket: who he is and what is between him and home, a page at a time, then how to guide him. */
  private windows(briefed = false, neighbour = manAtWicket()) {
    this.scene!.dialog.classList.add('garden-window');
    void warmGardenFeed();
    const title = L('Quelqu’un fait tourner', 'Pass it around');
    this.field.style.backgroundImage = 'url("' + neighbourPlate + '")';
    const lamp = Boolean(this.flag('lamp'));
    const method = lamp
      ? L('La veste blanche lève le nez vers ta lampe. Il attend au portillon.', 'The white jacket looks up at your lamp and waits by the wicket.')
      : L('Le rideau bouge. En bas, un homme en veste blanche s’arrête, la main sur le loquet.', 'The curtain stirs. Below, a man in a white jacket stops with his hand on the latch.');
    const told = (path: string) => textAt(S(), path) ?? '';
    // A night played again, or the shutter left open after all, goes straight to the choice.
    const steps = briefed ? [] : beatSteps(this.app.state!, 'garden');
    if (steps.length) {
      this.app.state = withBeatSeen(this.app.state!, 'garden');
      const turn = (index: number) => {
        const step = steps[index];
        if (!step) { this.windows(true, neighbour); return; }
        const signal = index === 0 && this.flag('band.pane')
          ? L('Tes doigts se lèvent pour le quatrième coup. Tu les replies. Qui lui a répondu ce matin ?',
            'You lift your fingers for the fourth knock. Curl them back in. Who answered him this morning?') : '';
        const words = [index === 0 ? method : '', signal, told(step.text ?? ''), ...(step.more ?? []).map(more => told(more.text))].filter(Boolean).join(' ');
        this.stage(title, words, false);
        // What is told is the man at the wicket: the story goes on from him. The first page is his alone, the painting held on the white jacket.
        const view = this.paint(neighbourPlate, KITCHEN_RATIO, [], { at: WICKET, choices: [choice(S().beat.next, () => turn(index + 1))] },
          index === 0 ? { ...WICKET, scale: 1.7 } : undefined);
        lightRoomWindow(view.image, lamp);
        neighbour.stand(view.image, index ? 'hears them' : lamp ? 'sees the lamp' : 'sees the curtain');
      };
      turn(0);
      return;
    }
    const play = () => {
      this.stage(title, '', false);
      this.showField(GARDEN_RATIO);
      const signal = el('button', { class: 'btn' });
      this.controls().append(signal);
      this.clock = escortFeed(this.field, this.note, signal, lamp, this.app.state!.seed, id => discover(this.app, id), (home, canvas) => {
        if (home) this.mark('neighbor');
        this.mark('gardenNight', GARDEN_NIGHT);
        this.mark('gardenWalk', home ? 1 : 2);
        this.app.save();
        this.stage(title, home
          ? L('La cuisine d’en face s’allume. Derrière la vitre, le voisin lève sa lampe pour te répondre.', 'The kitchen across the street lights up. Your neighbour raises his lamp to answer you.')
          : L('Ils l’ont entendu une deuxième fois. Il rebrousse chemin jusqu’à l’abri. Sa fenêtre reste noire.', 'They heard him a second time. He doubles back to shelter. His window stays dark.'));
        this.showField(GARDEN_RATIO);
        this.field.append(canvas);
        this.clock = gardenAftermath(canvas, home, true);
        if (home) {
          this.speak('vo_epic_neighbor');
          this.way(button(L('Décrocher', 'Pick up'), () => cookCall(this.app)));
        }
        // The last signal is still in the hand: it does not take him back to his desk before he has seen the answer.
        unasked(this.scene!.dialog);
      });
      signal.focus({ preventScroll: true });
    };
    const shutter = () => {
      this.stage(title, L('Sa main reste sur le loquet. Si tu fermes, il n’aura plus personne pour le guider ce soir.', 'His hand is still on the latch. Close up and he will have no one to guide him tonight.'), false);
      // The shutter is his own, at the edge of the window he looks through.
      const view = this.paint(neighbourPlate, KITCHEN_RATIO, [], { at: SHUTTER, choices: [
        choice(L('Laisser le volet ouvert', 'Leave the shutter open'), () => this.windows(true, neighbour)),
        choice(L('Fermer pour la nuit', 'Shut it for the night'), refuse),
      ] });
      lightRoomWindow(view.image, lamp);
      neighbour.stand(view.image, 'holds the latch');
    };
    const refuse = () => {
        // The refusal is kept with its night so the next dawn can show what he left behind.
        this.mark('gardenNight', GARDEN_NIGHT);
        this.mark('gardenShut');
        this.app.save();
        audio.play('shutter_close', .7);
        // Refusing has its own last picture: his shutter coming to on the man at the wicket.
        // Whoever set the sign by day and then refuses sees it in the sentence.
        this.stage(title, lamp
          ? L('Tu tires le volet sur la lampe allumée. Par la fente, la veste blanche reste un moment au portillon.', 'You pull the shutter to over the lit lamp. Through the gap, the white jacket stays a while at the wicket.')
          : L('Tu tires le volet. Par la fente, la veste blanche reste un moment au portillon.', 'You pull the shutter to. Through the gap, the white jacket stays a while at the wicket.'));
        // The window he looked through all along stays on screen, and the leaves come in behind its frame.
        const view = this.paint(neighbourPlate, KITCHEN_RATIO, []);
        lightRoomWindow(view.image, lamp);
        neighbour.stand(view.image, 'is left');
        this.scene!.lookAt(view.board, WICKET.x);
        const leaves = el('canvas', { class: 'room-overlay' });
        leaves.setAttribute('aria-hidden', 'true');
        view.layer.append(leaves);
        this.clock = gardenShutter(leaves, lamp);
    };
    this.stage(title, told(lamp ? 'beat.garden.lamp' : 'beat.garden.curtain') + ' ' + told('beat.garden.cost'), false);
    // Guiding him or shutting him out is decided about the man at the wicket: both are offered on him.
    const coat = { x: 53, y: 63 };
    // The outlines: the man himself, whom the page knows by his jacket, and the head of the lamp the glint comes from.
    const view = this.paint(neighbourPlate, KITCHEN_RATIO, [
      { finding: 'coat', ...coat, shape: [[54.9, 49.6], [55, 48.4], [55.4, 47.3], [56, 46.9], [56.5, 47.7], [56.8, 49.2], [56.8, 51], [56.5, 52.4], [56, 53.2], [55.4, 53.9], [55.3, 55.2], [55.5, 57.2], [55.9, 58.2], [56.4, 57.8], [56.7, 57], [56.5, 55.4], [56.5, 54.6], [56.8, 55], [57.2, 53.5], [57.7, 53.5], [58, 54.2], [57.8, 55.7], [57.4, 57.3], [57, 58.7], [56.7, 60.8], [56.3, 61.8], [55.7, 61.9], [54.9, 60.7], [54.4, 63.1], [53.9, 64.6], [54.3, 65.3], [55.1, 65], [55.6, 65.5], [55.9, 66.6], [55.7, 67.7], [55.2, 67.2], [54.9, 66.7], [54.1, 67], [53.3, 66.5], [52.9, 66.8], [52.6, 70.5], [52.7, 74.5], [52.6, 77], [52.4, 78], [51.8, 81.3], [52.4, 83.8], [52.7, 84.9], [52.5, 85.8], [51.2, 85.8], [50.2, 85], [49.6, 84.4], [49.1, 84], [49.2, 81], [49.5, 76], [49.9, 71], [50.2, 66], [50.4, 63.7], [50.2, 62.6], [50.7, 60], [51.2, 57], [51.8, 54.8], [52.6, 53], [53.7, 51.8], [54.4, 50.9], [54.8, 51.2]], label:L('Observer la veste blanche', 'Watch the white jacket'), read:L('Il attend qu’on lui fasse signe. Quand une silhouette passe devant lui, il baisse la tête derrière la haie.', 'He waits for a sign. When a figure crosses ahead of him he ducks behind the hedge.') },
      { finding: lamp ? 'litSignal' : 'curtain', x: 9, y: 51, shape: [[6.5, 30.6], [7.3, 29], [8.4, 28.2], [9.4, 28.7], [10.1, 30.6], [11.2, 36.2], [13.6, 38.4], [15.2, 42], [16.2, 46.2], [16.5, 48.4], [14.6, 51.2], [12, 53.7], [9, 55.6], [6.6, 56.5], [5.6, 55.8], [5.5, 47], [6.3, 40.5], [6, 34]], label:L('Regarder le reflet', 'Inspect the reflection'), read:lamp ? L('L’ampoule se reflète sur le loquet. Il voit ta main dès qu’elle passe devant la lampe. Tu la tiens basse, derrière le rideau : un éclat pour lui, rien pour la rue.', 'The bulb shines on the latch. He sees your hand as soon as it crosses the lamp. You hold it low, behind the curtain: a glint for him, nothing for the street.')
        // The print brought home and the lamp never set: the work left undone is said once, where it is missed.
        : lampLeftUnset(this.app.state!) ? L('Le tirage est resté sur le bureau, la lampe éteinte à côté. Il reste le rideau : son ombre va jusqu’au sentier, et il lui faut un instant pour lever les yeux.', 'The print stayed on the desk, the lamp unlit beside it. That leaves the curtain: its shadow reaches the path, and it takes him a moment to look up.')
        : L('Le rideau fait une ombre jusque sur le sentier. Il lui faut un instant pour lever les yeux.', 'The curtain casts a shadow all the way to the path. It takes him a moment to look up.') }
    ], { at: coat, point: 0, choices: [choice(L('Lui faire signe', 'Signal him'), play), choice(L('Fermer le volet', 'Close the shutter'), shutter)] });
    lightRoomWindow(view.image, lamp);
    neighbour.stand(view.image, 'waits');
  }
}
