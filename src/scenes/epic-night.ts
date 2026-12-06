import type { MoonCamera } from '../render/moon-yard';
import { PORCH_AHEAD, PORCH_BURST_SECONDS, PORCH_REACH, PORCH_RESIDUE_SECONDS, porchContact, porchFlame, porchPose, toPose, type PorchBurst, type PorchPose } from '../render/porch-flame';
import { calmMotion, drawRetune, MONITOR_RETUNE_SECONDS } from '../render/lighting';
import { THRESHOLDS, VISIBLE_DOORS } from '../house-layout';
import { porchStoveAt } from '../render/porch-stove';
import { ENTRIES } from '../core/map';
import { windAt } from '../render/wind';
import { lightRoomWindow, paintedRoom, type Detail } from './painted-room';
import { stoveReturn } from './stove-return';
import { kitchenBolts, watchKitchenDoor } from './kitchen-bolts';
import darkroomPlate from '../assets/darkroom-paper.webp';
import kitchenPlate from '../assets/epic-kitchen.webp';
import kitchenEmptyPlate from '../assets/epic-kitchen-night-empty.webp';
import kitchenDoorPlate from '../assets/epic-kitchen-night-stove-door.webp';
import kitchenBottlePlate from '../assets/epic-kitchen-night-rig-bottle.webp';
import kitchenLancePlate from '../assets/epic-kitchen-night-rig-lance.webp';
import porchHeroArt from '../assets/porch-hero.webp';
import porchFleeArt from '../assets/porch-hero-flee.webp';
import mopedReadyPlate from '../assets/epic-moped-ready.webp';
import { garageView } from './garage-keys';
import neighbourPlate from '../assets/epic-neighbour.webp';
import vhsSleeve from '../assets/epic-vhs-signed.webp';
import vhsTape from '../assets/epic-vhs-tape.webp';
import { sleeveKept, sleeveSeen } from '../core/tape';
import { discover, type FindingId } from './scene-evidence';
import { notebookButton } from './field-notebook';
import { BARRICADE } from '../core/data/devices';
import { escortFeed } from './garden-escort';
import { gardenAftermath, gardenShutter, warmGardenArt } from '../render/garden-scenery';
import { beatSteps, textAt, withBeatSeen } from '../core/beats';
import { playVhs } from './vhs-arcade';
import { ejectVhs, warmVhsRoom } from './vhs-ejection';
import { rememberEnding } from '../engine/progress';
import { goEnd } from './flow';
import { moonWatch } from './moon-pack';
import { developGaragePrint } from './garage-print';
import { epicFlag, GARDEN_NIGHT, markEpic, MOON_NIGHT, moonResolvedNight } from '../core/epics';
import { carryStoveOut, fireStove, keyDeadline, kitchenStage, reserveStove, rigDone, STOVE_BURSTS, stoveReserved } from '../core/stove';
import { nightKitchenPicture, type NightKitchenPicture } from '../core/pictures';
import { mechanicKnocks } from '../core/mechanic-invoice';
import { LAST_NIGHT, NIGHT_LEAD_IN } from '../core/data/waves';
import { lastWatchDesk } from './last-watch';
import { LAST_WATCH, relayAnswers, relayExplained, relayWatch, whistleInPocket, withRelayExplained } from '../core/last-watch';
import type { NightSim } from '../core/night';
import { SECTOR_IDS, type SectorId } from '../core/types';
import type { App } from '../engine/app';
import { assetUrl } from '../engine/assets';
import { audio } from '../engine/audio';
import { hush, say } from '../engine/voice';
import { el } from '../engine/dom';
import { line as L, S } from '../engine/i18n';
import { heroArt, oneArmed } from './common';

const button = (text: string, onClick: () => void) => el('button', { class: 'btn', text, onClick });
const KITCHEN_NIGHT: Readonly<Record<NightKitchenPicture, string>> = {
  night: kitchenPlate, nightStoveAtDoor: kitchenDoorPlate, nightBottleOnStove: kitchenBottlePlate, nightLanceOnStove: kitchenLancePlate, nightStoveGone: kitchenEmptyPlate,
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
/** Caught: the beat between the hand on his shoulder and the night's end. */
const PORCH_CAUGHT_SECONDS = 1.1;
/** From this many cells of the doorstep, the porch says they are coming up the steps. */
/** Night 2's page opens on this many bodies against the front door, or on any once the door is down to this share. */
const DOOR_PRESS = 4, DOOR_GIVING = .45;
const PORCH_TOO_CLOSE_CELLS = 3.4;
/** Where a doorstep is in a picture of the yard, the ground a step out of it, and the picture's scale. */
export interface Doorstep { readonly x: number; readonly y: number; readonly out: { readonly x: number; readonly y: number }; readonly zoom: number }
const pictureOf = (url: string) => { const image = new Image(); image.src = url; return image; };
const MISSES = ['vo_stove_miss_1', 'vo_stove_miss_2', 'vo_stove_miss_3'] as const;
const sector = (n: number) => S().sector[SECTOR_IDS[n]!];

/** Owns one playable interruption. Its clock advances with the scene, including pause. */
export class EpicNight {
  private shown = false;
  private gardenShown = false;
  private panel: HTMLElement | null = null;
  private readonly title = el('h2');
  private readonly note = el('p');
  private readonly field = el('div', { class: 'epic-field' });
  private readonly actions = el('div', { class: 'epic-actions' });
  private elapsed = 0;
  private clock: ((dt: number) => void) | null = null;
  private readonly lane: number;

  private outside = false;
  private reading = false;
  private launchButton: HTMLButtonElement | null = null;
  private launchHint: HTMLElement | null = null;
  private nextMopedCheck = 0;
  mopedGroup = false;
  private previousFocus: HTMLElement | null = null;

  get mopedSector(): SectorId | undefined {
    return this.launchHint ? SECTOR_IDS[this.lane] : undefined;
  }

  constructor(private app: App, private sim: NightSim, private desk: HTMLElement,
    private paintYard: (canvas: HTMLCanvasElement, sector: SectorId, bursts?: readonly PorchBurst[]) => { id: number; x: number; y: number }[] | undefined,
    private tuneCamera: (sector: SectorId) => void, private pause: () => void, private readonly moonCamera: MoonCamera,
    private doorstep: (canvas: HTMLCanvasElement, sector: SectorId) => Doorstep) {
    this.lane = this.flag('lane') % 4;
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
        launch.classList.add('epic-launched');
      });
      launch.classList.add('epic-launch');
      const art = assetUrl('epic_moped_art');
      if (art) {
        launch.style.setProperty('--moped-art', 'url("' + art + '")');
        launch.classList.add('moped-illustrated');
      }
      launch.title = L('Un seul départ. Regarde la zone pointillée sur la caméra. La mob y arrive en deux secondes et demie.', 'One ride. Watch the dashed area on the feed. The moped reaches it in two and a half seconds.');
      this.launchButton = launch;
      this.launchHint = el('small');
      launch.append(this.launchHint);
      launch.setAttribute('aria-live', 'polite');
      this.desk.append(launch);
    }
    if (whistleInPocket(this.app.state!)) {
      const hint = el('small', { text: L('Un seul coup', 'One blast') });
      const blow = button(L('Souffler dans le sifflet', 'Blow the whistle'), () => {
        if (this.active || this.sim.outcome !== 'ongoing' || this.desk.inert || this.sim.awayFromDesk || this.sim.whistledAt !== null) return;
        const stopped = this.sim.blowWhistle();
        // Hugo's own single breath, the one of the morning at the hedge.
        audio.play('chief_dawn_whistle', .9);
        blow.disabled = true;
        hint.textContent = stopped
          ? L('Ils attendent le deuxième coup.', 'They wait for the second blast.')
          : L('Personne dans le jardin pour l’entendre.', 'Nobody in the yard to hear it.');
      });
      blow.classList.add('epic-launch', 'epic-whistle');
      blow.title = L('Le sifflet du Chef. Un seul coup cette nuit.', 'The Chief’s whistle. One blast tonight.');
      blow.append(hint);
      blow.setAttribute('aria-live', 'polite');
      void audio.prepareSample('chief_dawn_whistle');
      this.desk.append(blow);
    }
  }

  private flag(key: string) { return epicFlag(this.app.state!, key); }
  private mark(key: string, value = 1) { this.app.state = markEpic(this.app.state!, key, value); }
  get active() { return this.panel !== null; }
  get holdsDesk() { return this.active && !this.outside; }

  finishMoped(kills: number): void {
    if (!this.launchButton) return;
    this.launchButton.textContent = L('Mob détruite', 'Moped wrecked');
    const blades = this.sim.mopedRide?.bladeKills ?? 0;
    this.launchButton.append(el('small', { text: L('Lames ', 'Blades ') + blades + L(' · Souffle ', ' · Blast ') + kills }));
    this.launchButton.dataset.stage = 'spent';
    this.launchButton = null;
  }

  syncMoped(): void {
    const sector = this.mopedSector;
    if (!sector || !this.launchHint || !this.launchButton || this.sim.time < this.nextMopedCheck) return;
    this.nextMopedCheck = this.sim.time + 0.15;
    const blind = this.sim.cameraLost === sector;
    const targets = blind ? 0 : this.sim.mopedTargets(sector);
    this.mopedGroup = targets >= 3;
    const cue = blind ? L('Caméra coupée · Tir à l’aveugle', 'No signal · Blind release')
      : this.mopedGroup ? L('Groupe en approche · Lâche !', 'Group incoming · Release!')
      : targets ? L('Peu de monde · Attends le groupe', 'Few targets · Wait for more')
      : L('Haie dégagée · Attends', 'Hedge clear · Wait');
    if (this.launchHint.textContent !== cue) {
      this.launchHint.textContent = cue;
      this.launchButton.dataset.stage = this.mopedGroup ? 'crowd' : 'armed';
    }
  }

  update(dt: number): boolean {
    if (this.active) {
      if (document.hidden || this.reading) return true;
      this.elapsed += dt;
      this.clock?.(dt);
      return !this.outside;
    }
    if (this.launchButton && this.launchHint) this.launchButton.disabled = this.sim.awayFromDesk;
    if (this.sim.awayFromDesk) return false;
    const day = this.sim.night;
    if (day === 5 || day < 2 || day > LAST_NIGHT) return false;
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
    this.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.desk.inert = true;
    const pause = el('button', { class: 'btn epic-pause', text: 'Ⅱ', title: S().night.paused, onClick: this.pause });
    pause.setAttribute('aria-label', S().night.paused);
    const page = garden ? 'photo' : ({ 2: 'menu', 3: 'garage', 4: 'vhs', 7: 'relay' } as Record<number, string | undefined>)[day];
    const heading = page ? el('div', { class: 'epic-heading' }, [
      this.title, notebookButton(this.app, page, open => { this.reading = open; }),
    ]) : this.title;
    this.panel = el('section', { class: 'epic-night' }, [heading, this.field, this.note, this.actions, pause]);
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-modal', 'true');
    this.panel.addEventListener('keydown', event => {
      if (event.key !== 'Tab') return;
      const stops = Array.from(this.panel!.querySelectorAll<HTMLElement>('button:enabled, input:enabled, [tabindex="0"]'))
        .filter(node => node.getClientRects().length > 0);
      const first = stops[0], last = stops.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    });
    this.app.ui.append(this.panel);
    const plates = ['plate_village', 'plate_loc_garage', 'plate_town', 'plate_orchard_fence', 'plate_village', 'plate_control_room'];
    const url = assetUrl(heroArt(plates[day - 2]!, oneArmed(this.app.state)));
    if (url) this.field.style.backgroundImage = 'linear-gradient(0deg,#12131177,#13121c22),url("' + url + '")';
    if (day === 2) this.kitchen();
    if (day === GARDEN_NIGHT) {
      if (garden) this.windows();
      else this.garage();
    }
    if (day === 4) this.arcadeIntro();
    if (day === MOON_NIGHT) this.moon();
    if (day === 7) this.lastWatch();
    if (!this.panel.contains(document.activeElement)) this.actions.querySelector('button')?.focus();
    return true;
  }

  /**
   * When tonight's own sequence opens. Night 2's is the front door under the crowd of the last wave: it opens once
   * several of them are pressed against it, or the door is giving way. Those of nights 3 and 4 open in the quiet at dusk, before the
   * first wave sets out; the relay crackles late on the last night.
   */
  private opensNow(day: number): boolean {
    // A page waits for the line being said to end, so its words are not read over another's (the pursuit does not wait).
    if (day !== MOON_NIGHT && audio.speaking) return false;
    if (day === LAST_NIGHT) return this.sim.progress() >= LAST_WATCH.opensAt;
    if (day === 2) {
      // The crowd of the last wave, once it is packed against the front door: a few bodies at it do not open the page.
      if (this.sim.waveIndex < this.sim.waveCount - 1) return false;
      const { atDoor } = this.sim.threat('portail');
      const gate = this.sim.barricades.portail;
      return atDoor >= DOOR_PRESS || (atDoor > 0 && gate.hp < BARRICADE.maxHp[gate.level] * DOOR_GIVING);
    }
    return day === 4 || this.sim.time >= NIGHT_LEAD_IN - 3;
  }

  private close = () => {
    this.sim.standOnDoorstep(null);
    this.panel?.remove();
    this.panel = null;
    this.desk.inert = false;
    this.clock = null;
    const back = this.previousFocus;
    (back && back !== document.body && back.isConnected ? back : this.desk.querySelector<HTMLButtonElement>('button:enabled'))?.focus();
    this.previousFocus = null;
  };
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

  private inspectPainting(url: string, ratio: number, points: (Detail & { finding?: FindingId })[]) {
    const original = this.note.textContent ?? '';
    const room = paintedRoom(url, ratio, original, points, index => {
      const finding = index === null ? undefined : points[index]!.finding;
      if (finding) discover(this.app, finding);
      this.note.textContent = index === null ? original : points[index]!.read;
    });
    this.field.append(room.host);
    this.actions.prepend(room.back);
    return room.image;
  }

  private garage() {
    const title = L('La mob de Gérard', 'Gérard’s moped');
    if (this.flag('moped')) {
      const spent = this.flag('spent');
      this.page(title, spent
        ? L('La caméra se rallume. Une roue tourne encore près de la haie. Gérard va demander où est passée sa mob.', 'The feed comes back. A wheel is still spinning by the hedge. Gérard is going to ask about his moped.')
        : L('Les pointillés sur la caméra marquent la haie où la mob va exploser. Lâche-la quand le groupe approche, le temps qu’elle traverse le jardin. Gérard peut rentrer à pied.', 'The dashed ring on the feed marks where the moped will blow. Release it as a group approaches so it has time to cross the yard. Gérard can walk home.'));
      if (spent) {
        const feed = el('canvas', { class: 'garden-feed' });
        feed.width = 960;
        feed.height = 420;
        this.field.append(feed);
        this.paintYard(feed, SECTOR_IDS[this.lane]!);
      } else {
        this.field.style.backgroundImage = 'url("' + mopedReadyPlate + '")';
      }
      return;
    }
    if (this.flag('garageKey') || this.flag('garageStarterBroken')) {
      this.page(title, this.flag('garageStarterBroken') ? L('La caméra du garage montre la mob à sa place. Avec son démarreur cassé, elle va y rester.',
        'The garage feed shows the moped where you left it. With its broken starter, it is staying there.') : L('Tu as la clé. La mob est restée chez Gérard, l’antivol ouvert. Tu peux revenir la chercher avec le break.',
        'You have the key. The moped is still at Gérard’s with its steering unlocked. You can go back for it with the wagon.'));
      this.field.style.backgroundImage = 'none';
      this.field.append(garageView(assetUrl(heroArt('plate_loc_garage', oneArmed(this.app.state))), this.app.state!.seed));
      return;
    }
    const develop = () => {
      this.page(title, '');
      this.clock = developGaragePrint(this.field, this.note, this.actions, this.app.state!.seed, () => discover(this.app, 'pocket'), outcome => {
        if (outcome === 'sharp') this.mark('garagePrint');
        this.page(title, outcome === 'sharp'
          ? L('Sur le tirage, un reflet de laiton au bord d’une poche. Tu reconnais le bleu de travail de Gérard.', 'In the print, brass glints at the edge of a pocket. You recognise Gérard’s coveralls.')
          : outcome === 'spoiled'
            ? L('Le tirage a noirci. Tu as quand même vu l’anneau dépasser du bleu de Gérard.', 'The print went dark. You still saw the ring sticking out of Gérard’s coveralls.')
            : L('Retiré trop tôt. La poche est encore blanche. Tu pourras regarder au garage en plein jour.', 'Lifted too soon. The pocket is still blank. You can look in the garage by daylight.'));
      });
    };
    this.page(title, L('La caméra a gardé une image de l’atelier de Gérard. Il reste une feuille pour la tirer. La veille est en pause.', 'The camera saved a frame of Gérard’s workshop. There’s one sheet left to print it. The watch is paused.'),
      button(L('Développer le cliché', 'Develop the print'), develop), button(L('Reprendre la veille', 'Back to the desk'), this.close));
    this.inspectPainting(darkroomPlate, 16 / 9, [
      { finding: 'tongs', x: 17, y: 68, label: L('Examiner la pince', 'Inspect the tongs'), read: L('Les mors sont encore humides. Juste assez larges pour prendre un coin.', 'The tips are still wet. Just wide enough to grip one corner.') },
      { finding: 'paper', x: 73, y: 64, label: L('Regarder le papier', 'Look at the paper'), read: L('Le coin se soulève. Le reste de la feuille baigne déjà dans le rouge.', 'One corner curls upwards. The rest of the sheet is already bathed in red.') }
    ]);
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
        ...(watch.back ? [L('Sa lampe reste sur ta porte arrière jusqu’à l’aube.', 'His lamp stays on your back door until dawn.')] : []),
        ...(watch.gate ? [L('Le petit et ses parents passent sur la route. Dans le jardin, toutes les têtes se tournent vers le portail.', 'The little one and his parents pass on the road. In the yard, every head turns to the gate.')] : []),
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

  private kitchen() {
    const reserved = stoveReserved(this.app.state!);
    // A stove reserved before its trip was recorded is by the door all the same.
    if (reserved) this.app.state = reserveStove(this.app.state!);
    // The page is named for what is happening. The cold dinner is only said once he is out on the porch.
    const title = L('On pousse à la porte', 'They are pushing at the door');
    // A day that ran out left the work where it was: the stove is in front of the door, as far along as it got.
    const stage = kitchenStage(this.app.state!);
    const plate = KITCHEN_NIGHT[nightKitchenPicture(stage)];
    // He fires from the front door's own porch: the picture is the yard on that side, with him and the stove in it.
    const facing: SectorId = 'portail';
    const hero = pictureOf(porchHeroArt), runner = pictureOf(porchFleeArt);
    const outside = () => {
      this.app.state = carryStoveOut(this.app.state!);
      this.app.save();
      // The door shuts behind him: until he is back in, nobody gets into the house by it.
      this.sim.standOnDoorstep(facing);
      say('vo_epic_stove', { interrupt: true });
      for (const id of ['vo_stove_empty', 'vo_stove_close', 'vo_stove_key', 'vo_stove_in', ...MISSES]) void audio.prepareSample(id);
      let fuel = STOVE_BURSTS, flameUntil = 0, hitCount = 0;
      const startWave = this.sim.waveIndex;
      const yard = el('canvas', { class: 'porch-yard' });
      yard.width = 896;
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
      const hints = L('Clique dans la cour pour cracher. Au clavier : ← → pour viser, Espace pour cracher.', 'Click in the yard to spit fire. Keyboard: ← → to aim, Space to spit.');
      const headBack = (why: 'empty' | 'reached' | 'back' = fuel === 0 ? 'empty' : 'back') => {
        // The word that follows is said on the porch: the page keeps the yard as he last saw it, not the kitchen he left.
        let seen: string | undefined;
        try { seen = yard.toDataURL('image/jpeg', .86); } catch { /* A picture that cannot be read back leaves the page its plate. */ }
        this.keys(why, seen);
      };
      const back = button(L('Couper le gaz et rentrer', 'Shut the gas and go back in'), () => headBack());
      this.page(L('Ce soir, on mange froid', 'Cold dinner tonight'), hints, back);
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
      yard.onpointerdown = e => { if (e.button !== 0 || !e.isPrimary) return; e.preventDefault(); yard.focus(); point(e); fire(); };
      yard.onkeydown = e => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') aim = inFront(aim + (e.key === 'ArrowLeft' ? .14 : -.14));
        else if (e.code === 'Space' || e.key === 'Enter') fire();
        else return;
        e.preventDefault();
      };
      yard.focus();
      this.outside = true;
      // At the cook's notch the stove spits by itself as the gas opens: whoever was pushing at the door burns on the steps,
      // the rest give ground. The bottle is not counted down for it, and it is the flame he writes down.
      const word = el('div', { class: 'stove-behind' });
      word.setAttribute('aria-live', 'polite');
      this.field.append(word);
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
          if (close) word.textContent = L('Ils arrivent aux marches.', 'They are reaching the steps.');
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
        this.note.textContent = hints + ' · ' + L('Bouteille : ', 'Bottle: ') + fuel + '/' + STOVE_BURSTS + ' · ' + hitCount + L(' touchés', ' hit')
          + ' · ' + L('Au portail : ', 'At the gate: ') + this.sim.threat(facing).count;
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
      this.page(L('Sur le perron', 'On the porch'),
        L('Tu ouvres d’un coup. Ceux qui poussaient reculent d’un pas. La gazinière est là, contre le mur, la bouteille sanglée dessus. La lance dans une main, le bouton du four dans l’autre. Au cran du cuistot, elle crache toute seule : de quoi dégager les marches. Ensuite, huit flambées, pas neuf. Si la bouteille se vide ou si l’un d’eux arrive jusqu’à toi, il faudra rentrer vite : cette porte se referme toute seule, et s’ils te rattrapent devant, la nuit s’arrête là.', 'You throw the door open. The ones who were pushing fall back a step. The stove is there against the wall, the bottle strapped on top. The lance in one hand, the oven dial in the other. At the cook’s notch she spits by herself: enough to clear the steps. After that, eight bursts, not nine. If the bottle runs dry or one of them gets to you, you will have to get back in fast: that door shuts by itself, and if they catch you in front of it, the night ends there.'),
        button(L('Ouvrir le gaz 🔥', 'Open the gas 🔥'), outside), button(L('Refermer la porte', 'Shut the door again'), () => this.kitchen()));
    };
    this.field.style.backgroundImage = 'url("' + plate + '")';
    const bolt = () => {
      const control = el('button', { class: 'btn' });
      this.page(title, '', control, button(L('Reprendre la veille', 'Back to the desk'), this.close));
      this.clock = kitchenBolts(this.field, this.note, control, () => {
        const gate = this.sim.barricades.portail;
        const before = gate.hp;
        gate.hp = Math.min(BARRICADE.maxHp[gate.level], before + 4);
        this.mark('bolts');
        this.app.save();
        this.page(title, L('Les deux verrous tiennent. Les coups glissent le long du montant.', 'Both bolts hold. The blows glance off the doorframe.') +
          (gate.hp > before ? ' · +' + Math.round(gate.hp - before) + ' ' + S().sector.portail : ''));
      });
    };
    this.page(title, L('Les corps masquent la caméra de la porte d’entrée. La poignée tourne.', 'Bodies block the front-door feed. The handle turns.'),
      ...(reserved ? [button(L('Sortir sur le perron avec la lance 🔥', 'Step onto the porch with the lance 🔥'), stepOut)] : []),
      button(L('Tirer les verrous', 'Slide the bolts'), bolt), button(L('Reprendre la veille', 'Back to the desk'), this.close));
    // Pushed out by day, the stove waits on the porch and the kitchen keeps its pale rectangle; otherwise it never left its wall.
    const kitchen = this.inspectPainting(plate, 1280 / 540, [
      { finding: 'latch', x: 89.5, y: 47, label: L('Observer la porte', 'Watch the door'), read: L('La poignée baisse par à-coups. Entre deux coups, le bois revient en place.', 'The handle dips in jerks. Between knocks the wood settles back against the frame.') },
      reserved
        ? { x: 12, y: 52, label: L('Regarder la place de la gazinière', 'Look at where the stove stood'), read: L('Un rectangle clair au mur. Elle est dehors, sur le perron, de l’autre côté de cette porte, la lance posée dessus. Un fond de bouteille : huit flambées, pas neuf.', 'A pale rectangle on the wall. It is outside on the porch, on the other side of that door, with the lance lying on it. The dregs of a bottle: eight bursts, not nine.') }
        : stage === 'untouched'
          ? { finding: 'hob', x: 14, y: 53, label: L('Regarder la gazinière', 'Look at the stove'), read: L('La vieille reste à sa place. Le couvercle tressaute à chaque coup. Entre 0 et 1, elle crache. Ce soir, ça ne sert à rien de le savoir.', 'The old stove is staying put. Its lid jumps at every knock. Between 0 and 1 it spits. Tonight that is no use to anyone.') }
          // Left unfinished, it says how far it got; finished and never pushed out, that it is on the wrong side of this door.
          : { x: 77, y: 66, label: L('Regarder la gazinière', 'Look at the stove'), read: stage === 'pulled'
            ? L('Elle est restée en plan devant la porte, sans réservoir ni lance. À chaque coup, la porte cogne dedans. Il te manquait une heure ou deux de jour.', 'It was left standing in front of the door, with no tank and no lance. At every knock the door bangs into it. You were an hour or two of daylight short.')
            : stage === 'bottle'
              ? L('Elle est restée en plan devant la porte, la bouteille sanglée dessus. Sans lance, c’est un meuble. À chaque coup, la porte cogne dedans.', 'It was left standing in front of the door with the bottle strapped on top. Without a lance it is a piece of furniture. At every knock the door bangs into it.')
              : rigDone(this.app.state!, 'dial')
                ? L('Montée, réglée, et toujours dans ta cuisine, du mauvais côté de la porte. Ce n’est pas maintenant que tu vas l’ouvrir pour la sortir.', 'Built, set, and still in your kitchen, on the wrong side of the door. This is no time to open it and push the thing out.')
                : L('La lance est en travers du couvercle, le bouton pas réglé. Tu ne vas pas craquer des allumettes maintenant pour trouver le bon cran. À chaque coup, la porte cogne dedans.', 'The lance lies across the lid, the dial not set. You are not going to strike matches now to find the right notch. At every knock the door bangs into it.') },
    ]);
    this.clock = watchKitchenDoor(kitchen, stage === 'pulled' ? 'stove' : stage === 'bottle' || stage === 'lance' ? 'bottle' : undefined);
  }

  /**
   * Back at the door, which has shut behind him. First a paused word that says so; then the key, with the night
   * running again behind his back: every second at the lock is one they spend walking up to the porch.
   */
  private keys(why: 'empty' | 'reached' | 'back', seen?: string) {
    const hit = () => {
      const door = this.sim.barricades.portail;
      door.hp = Math.max(0, door.hp - 2);
    };
    const lock = () => {
      // Run for the door with one of them on his sleeve, he has no window to climb through and no time to read.
      const pressed = why === 'reached';
      let misses = 0;
      const tap = el('button', { class: 'btn btn-primary', text: L('Enfoncer la clé (Espace)', 'Drive the key in (Space)') });
      const windowExit = button(L('Passer par la fenêtre (−2 porte)', 'Climb through the window (−2 door)'), () => {
        hit();
        this.close();
      });
      const rule = pressed
        ? L('Il est sur toi. Ta main tremble : appuie quand la clé est devant la serrure, avant que la barre rouge soit vide.', 'He is on you. Your hand is shaking: press when the key is in front of the lock, before the red bar runs out.')
        : L('Ta main tremble. Appuie quand la clé est devant la serrure. Raté : elle ripe et ton poing cogne la porte (−2). S’ils arrivent au perron avant toi, il ne te restera que quelques secondes.', 'Your hand is shaking. Press when the key is in front of the lock. A miss: it skids and your fist knocks the door (−2). If they reach the porch before you are in, you will only have a few seconds left.');
      this.page(L('La porte a claqué', 'Locked out'), rule, tap, ...(pressed ? [] : [windowExit]));
      const behind = el('p', { class: 'stove-behind' });
      behind.setAttribute('aria-live', 'off');
      const left = el('i');
      const grip = el('div', { class: 'stove-grip' }, [left]);
      grip.setAttribute('aria-hidden', 'true');
      grip.hidden = true;
      const allowed = keyDeadline(calmMotion());
      // Once one of them is on the porch the key has to be in the lock before `time` runs out; `taken` counts the beat after it has.
      let onHim = pressed, time = allowed, taken: number | null = null;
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
      this.field.append(behind, grip);
      // Run in, he is still shouting; walked back, he mutters at his key.
      if (!pressed) say('vo_stove_key', { interrupt: true });
      // Space drives the key in wherever the focus is, as the button says. The listener goes with the button.
      const onSpace = (event: KeyboardEvent) => {
        if (!tap.isConnected) { window.removeEventListener('keydown', onSpace, true); return; }
        if (event.code !== 'Space' || event.repeat || event.target instanceof HTMLButtonElement || this.reading) return;
        event.preventDefault();
        event.stopPropagation();
        tap.click();
      };
      window.addEventListener('keydown', onSpace, true);
      this.outside = true;
      this.clock = dt => {
        if (taken !== null) {
          // Caught in front of his own door: the night ends by its usual way out.
          taken += dt;
          if (taken >= PORCH_CAUGHT_SECONDS) {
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
            taken = 0;
            tap.disabled = windowExit.disabled = true;
            grip.hidden = true;
            behind.textContent = L('Trop tard.', 'Too late.');
            this.note.textContent = L('Une main sur ton épaule. Puis les autres.', 'A hand on your shoulder. Then the others.');
            audio.play('door', .5);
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
    this.page(title, word + shut, button(L('La clé, vite', 'The key, quick'), lock));
    if (seen) this.field.style.backgroundImage = 'url("' + seen + '")';
    if (voice) say(voice, { interrupt: true });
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
    this.page(L('NUIT IV · Édition vidéo', 'NIGHT IV · Video edition'), sleeve
      ? L('Cette sacoche jaune… « Il a vraiment tourné ça pendant sa tournée ? »', 'That yellow satchel… “Did he really film this on his round?”')
      : L('Une cassette sans jaquette traîne sur le magnétoscope. Sur l’étiquette : « Rembobiner au portail rouge. »', 'A tape with no sleeve is lying on the VCR. On the label: “Rewind at the red gate.”'),
      button(L('Lecture ▶', 'Play ▶'), () => this.arcade()), button(L('Éjecter', 'Eject'), () => this.ejectUnplayed()));
    const label = (x: number, y: number) => ({ finding: 'rewind' as const, x, y, label: L('Lire l’étiquette de la bande', 'Read the tape label'), read: L('« Rembobiner au portail rouge. » ← → changent de voie, Espace tire. Au doigt ou à la souris, appuie et glisse.', '“Rewind at the red gate.” ← → change lanes, Space fires. Press and drag with touch or mouse.') });
    const dedication = { finding: 'signature' as const, x: 41, y: 74, label: L('Lire la dédicace', 'Read the dedication'), read: L('Même sacoche que sur le colis. Le facteur a signé « cachet double » à côté de son portrait.', 'The same satchel as on the parcel. The postman signed “double fee” beside his portrait.') };
    // The lone tape lies on the recorder in a painting of its own, so its label is measured there.
    this.inspectPainting(plate, 16 / 9, sleeve ? [dedication, label(70, 49)] : [label(60, 43)]);
  }

  /** What the room hears once the tape is out: on his night, the owner of the moped is at the door. */
  private knockAtDoor() {
    return mechanicKnocks(this.app.state!) ? () => discover(this.app, 'knock') : null;
  }

  private ejectUnplayed() {
    const knock = this.knockAtDoor();
    this.page(L('NUIT IV · Édition vidéo', 'NIGHT IV · Video edition'), '');
    this.clock = ejectVhs(this.field, this.note, null, false, false, oneArmed(this.app.state), null, knock,
      knock ? undefined : this.close);
  }

  private arcade() {
    audio.play('vhs_play');
    this.page(L('NUIT IV · Tir en rafale', 'NIGHT IV · Burst fire'), '');
    const rightHandOnly = oneArmed(this.app.state);
    this.clock = playVhs(this.field, this.actions, this.note, sleeveKept(this.app.state!), rightHandOnly, (score, complete, fired, frame) => {
      this.mark('vhsPlayed');
      this.mark('vhsScore', score);
      this.app.save();
      // Hugo can only compare the screen with the sleeve if he has looked at the sleeve.
      if (sleeveSeen(this.app.state!)) discover(this.app, 'stuntDouble');
      let best = score;
      try {
        best = Math.max(score, Number(localStorage.getItem('putrid-swarm.vhs-best')) || 0);
        localStorage.setItem('putrid-swarm.vhs-best', String(best));
      } catch { /* Storage is optional for a tape played in private browsing. */ }
      audio.fadeOut('vhs_play', .04);
      this.page(L('REMBOBINEZ S’IL VOUS PLAÎT', 'BE KIND, REWIND'), '');
      this.clock = ejectVhs(this.field, this.note, frame, complete, fired, rightHandOnly,
        score + ' pts · ' + L('Record ', 'Best ') + best, this.knockAtDoor());
    });
  }

  private moon() {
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
        this.close();
        if (this.app.state?.phase === 'lost') goEnd(this.app, { firstTime });
      }
    });
  }

  /** The man at the wicket: who he is and what is between him and home, a page at a time, then how to guide him. */
  private windows(briefed = false) {
    warmGardenArt();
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
        if (!step) { this.windows(true); return; }
        const words = [index === 0 ? method : '', told(step.text ?? ''), ...(step.more ?? []).map(more => told(more.text))].filter(Boolean).join(' ');
        this.page(title, words, button(S().beat.next, () => turn(index + 1)));
        const view = this.inspectPainting(neighbourPlate, 1280 / 540, []);
        lightRoomWindow(view, lamp);
        // The first page is his: the painting is held on the white jacket at the wicket.
        if (index === 0) Object.assign(view.parentElement!.style, { transformOrigin: '53% 66%', transform: 'scale(1.7)' });
      };
      turn(0);
      return;
    }
    const play = () => {
      const signal = el('button', { class: 'btn' });
      this.page(title, '', signal);
      this.clock = escortFeed(this.field, this.note, signal, lamp, this.app.state!.seed, id => discover(this.app, id), (home, canvas) => {
        if (home) {
          this.mark('neighbor');
          say('vo_epic_neighbor', { interrupt: true });
        }
        this.mark('gardenNight', GARDEN_NIGHT);
        this.mark('gardenWalk', home ? 1 : 2);
        this.app.save();
        this.page(title, home
          ? L('La cuisine d’en face s’allume. Derrière la vitre, le voisin lève sa lampe pour te répondre.', 'The kitchen across the street lights up. Your neighbour raises his lamp to answer you.')
          : L('Ils l’ont entendu une deuxième fois. Il rebrousse chemin jusqu’à l’abri. Sa fenêtre reste noire.', 'They heard him a second time. He doubles back to shelter. His window stays dark.'));
        this.field.append(canvas);
        this.clock = gardenAftermath(canvas, home, true);
      });
    };
    const shutter = () => this.page(title, L('Sa main reste sur le loquet. Si tu fermes, il n’aura plus personne pour le guider ce soir.', 'His hand is still on the latch. Close up and he will have no one to guide him tonight.'),
      button(L('Laisser le volet ouvert', 'Leave the shutter open'), () => this.windows(true)),
      button(L('Fermer pour la nuit', 'Shut it for the night'), () => {
        // The refusal is kept with its night so the next dawn can show what he left behind.
        this.mark('gardenNight', GARDEN_NIGHT);
        this.mark('gardenShut');
        this.app.save();
        audio.play('shutter_close', .7);
        // Refusing has its own last picture: his shutter coming to on the man at the wicket.
        this.page(title, L('Tu tires le volet. Par la fente, la veste blanche reste un moment au portillon.', 'You pull the shutter to. Through the gap, the white jacket stays a while at the wicket.'));
        const view = el('canvas', { class: 'garden-feed' });
        view.width = 900;
        view.height = 390;
        this.field.append(view);
        this.clock = gardenShutter(view);
      }));
    this.page(title, told(lamp ? 'beat.garden.lamp' : 'beat.garden.curtain') + ' ' + told('beat.garden.cost'),
      button(L('Lui faire signe', 'Signal him'), play), button(L('Fermer le volet', 'Close the shutter'), shutter));
    const window = this.inspectPainting(neighbourPlate, 1280 / 540, [
      { finding: 'coat', x: 53, y: 63, label:L('Observer la veste blanche', 'Watch the white jacket'), read:L('Il attend qu’on lui fasse signe. Quand une silhouette passe devant lui, il baisse la tête derrière la haie.', 'He waits for a sign. When a figure crosses ahead of him he ducks behind the hedge.') },
      { finding: lamp ? 'litSignal' : 'curtain', x: 9, y: 51, label:L('Regarder le reflet', 'Inspect the reflection'), read:lamp ? L('L’ampoule se reflète sur le loquet. Il voit ta main dès qu’elle passe devant la lampe. Tu la tiens basse, derrière le rideau : un éclat pour lui, rien pour la rue.', 'The bulb shines on the latch. He sees your hand as soon as it crosses the lamp. You hold it low, behind the curtain: a glint for him, nothing for the street.') : L('Le rideau fait une ombre jusque sur le sentier. Il lui faut un instant pour lever les yeux.', 'The curtain casts a shadow all the way to the path. It takes him a moment to look up.') }
    ]);
    lightRoomWindow(window, lamp);
  }
}
