import type { MoonCamera } from '../render/moon-yard';
import { PORCH_BURST_SECONDS, PORCH_RESIDUE_SECONDS, porchContact, porchFlame, type PorchBurst } from '../render/porch-flame';
import { calmMotion, drawRetune, MONITOR_RETUNE_SECONDS } from '../render/lighting';
import { THRESHOLDS, VISIBLE_DOORS } from '../house-layout';
import { windAt } from '../render/wind';
import { lightRoomWindow, paintedRoom, type Detail } from './painted-room';
import { stoveReturn } from './stove-return';
import { kitchenBolts, watchKitchenDoor } from './kitchen-bolts';
import darkroomPlate from '../assets/darkroom-paper.webp';
import kitchenPlate from '../assets/epic-kitchen.webp';
import kitchenStovePlate from '../assets/epic-kitchen-night-stove-door.webp';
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
import { carryStoveOut, fireStove, reserveStove, STOVE_BURSTS, stoveReserved } from '../core/stove';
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
const KITCHEN_NIGHT: Readonly<Record<NightKitchenPicture, string>> = { night: kitchenPlate, nightStoveAtDoor: kitchenStovePlate };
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
    private tuneCamera: (sector: SectorId) => void, private pause: () => void, private readonly moonCamera: MoonCamera) {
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
   * When tonight's own sequence opens. Night 2's is the front door under attack: it opens on the first bodies at the
   * gate, or at the latest as the last wave comes in. Those of nights 3 and 4 open in the quiet at dusk, before the
   * first wave sets out; the relay crackles late on the last night.
   */
  private opensNow(day: number): boolean {
    // A page waits for the line being said to end, so its words are not read over another's (the pursuit does not wait).
    if (day !== MOON_NIGHT && audio.speaking) return false;
    if (day === LAST_NIGHT) return this.sim.progress() >= LAST_WATCH.opensAt;
    if (day === 2) return this.sim.threat('portail').atDoor > 0 || this.sim.waveIndex >= this.sim.waveCount;
    return day === 4 || this.sim.time >= NIGHT_LEAD_IN - 3;
  }

  private close = () => {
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
    const plate = KITCHEN_NIGHT[nightKitchenPicture(reserved)];
    const outside = () => {
      this.app.state = carryStoveOut(this.app.state!);
      this.app.save();
      say('vo_epic_stove', { interrupt: true });
      let fuel = STOVE_BURSTS, facing: SectorId = 'portail', flameUntil = 0;
      const startWave = this.sim.waveIndex;
      const yard = el('canvas');
      yard.width = 896;
      yard.height = 420;
      yard.tabIndex = 0;
      let aim = 448, hitCount = 0;
      const recent: (Omit<PorchBurst, 'age'> & { readonly at: number; readonly sector: SectorId })[] = [];
      const fire = () => {
        if (fuel <= 0 || this.elapsed < flameUntil) return;
        const seen = this.paintYard(yard, facing) ?? [];
        const contacts = seen.filter(p => porchContact(aim, p));
        hitCount = this.sim.epicStrike(facing, 'flame', new Set(contacts.map(p => p.id)));
        audio.play('epic_flare');
        const sill = THRESHOLDS[facing];
        const wind = windAt(this.sim.time, sill.gx, sill.gy, .56, VISIBLE_DOORS[0].includes(facing) ? 0 : 1);
        recent.push({ at: this.elapsed, sector: facing, aim, contacts, wind });
        flameUntil = this.elapsed + PORCH_BURST_SECONDS;
        if (fuel === STOVE_BURSTS) {
          // The first burst is the one he writes down: the flame slows them the way the floodlight does.
          this.app.state = fireStove(this.app.state!);
          this.app.save();
          discover(this.app, 'stoveOut');
        }
        fuel--;
      };
      const burners = SECTOR_IDS.map(s => button(S().sector[s], () => { facing = s; yard.focus(); }));
      const hints = L('Vise et clique dans la cour. Au clavier, ← → puis Espace. 1–4 change de secteur.', 'Aim and click in the yard. Keyboard: ← → then Space. 1–4 changes sector.');
      const headBack = () => this.keys(fuel < STOVE_BURSTS);
      this.page(L('Ce soir, on mange froid', 'Cold dinner tonight'), hints, ...burners, button(L('Rentrer', 'Head back'), headBack));
      this.field.append(yard);
      yard.setAttribute('aria-label', hints);
      yard.style.cursor = 'crosshair';
      const point = (e: PointerEvent) => {
        const rect = yard.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width * yard.width;
        const y = (e.clientY - rect.top) / rect.height * yard.height;
        aim = Math.max(-150, Math.min(1046, 448 + (x - 448) * 290 / Math.max(76, 420 - y)));
      };
      yard.style.objectFit = 'fill';
      yard.onpointermove = point;
      yard.style.touchAction = 'none';
      yard.onpointerdown = e => { if (e.button !== 0 || !e.isPrimary) return; e.preventDefault(); yard.focus(); point(e); fire(); };
      yard.onkeydown = e => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') aim = Math.max(-150, Math.min(1046, aim + (e.key === 'ArrowLeft' ? -55 : 55)));
        else if (e.code === 'Space' || e.key === 'Enter') fire();
        else if (/^(Digit|Numpad)[1-4]$/.test(e.code)) facing = SECTOR_IDS[Number(e.code.slice(-1)) - 1]!;
        else return;
        e.preventDefault();
      };
      yard.focus();
      this.outside = true;
      this.clock = () => {
        if ((fuel === 0 || this.elapsed >= 18 || this.sim.waveIndex > startWave) && this.elapsed >= flameUntil) { headBack(); return; }
        while (recent.length && this.elapsed - recent[0]!.at >= PORCH_RESIDUE_SECONDS) recent.shift();
        const bursts = recent.filter(burst => burst.sector === facing).map(({ at, aim, contacts, wind }) => ({ age: this.elapsed - at, aim, contacts, wind }));
        this.paintYard(yard, facing, bursts);
        const ctx = yard.getContext('2d');
        if (ctx) porchFlame(ctx, aim, bursts, recent.length ? this.elapsed - recent.at(-1)!.at : Infinity);
        this.note.textContent = hints + ' · ' + S().sector[facing] + ' · ' + L('Bouteille : ', 'Bottle: ') + fuel + '/' + STOVE_BURSTS + ' · ' + hitCount + L(' touchés', ' hit');
        burners.forEach((b, i) => {
          const s = SECTOR_IDS[i]!;
          const label = sector(i) + ' · ' + this.sim.threat(s).count;
          if (b.textContent !== label) b.textContent = label;
          b.setAttribute('aria-pressed', String(s === facing));
        });
      };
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
      // The close-up of the door is cut from the same night: the stove is in it if it was pulled across.
      this.field.querySelector('.kitchen-door-detail')?.classList.toggle('stove-at-door', reserved);
    };
    this.page(title, L('Les corps masquent la caméra de la porte d’entrée. La poignée tourne.', 'Bodies block the front-door feed. The handle turns.'),
      ...(reserved ? [button(L('Sortir sur le perron avec la lance 🔥', 'Step onto the porch with the lance 🔥'), outside)] : []),
      button(L('Tirer les verrous', 'Slide the bolts'), bolt), button(L('Reprendre la veille', 'Back to the desk'), this.close));
    // Pulled across by day, the stove stands under the pane with its lance on the lid; otherwise it never left its wall.
    const kitchen = this.inspectPainting(plate, 1280 / 540, [
      { finding: 'latch', x: 89.5, y: 47, label: L('Observer la porte', 'Watch the door'), read: L('La poignée baisse par à-coups. Entre deux coups, le bois revient en place.', 'The handle dips in jerks. Between knocks the wood settles back against the frame.') },
      reserved
        ? { x: 80, y: 62, label: L('Regarder la gazinière', 'Look at the stove'), read: L('Elle est contre la porte, la lance posée sur le couvercle. Un fond de bouteille : huit flambées, pas neuf.', 'It stands against the door, the lance lying on its lid. The dregs of a bottle: eight bursts, not nine.') }
        : { finding: 'hob', x: 14, y: 53, label: L('Regarder la gazinière', 'Look at the stove'), read: L('La vieille reste à sa place. Le couvercle tressaute à chaque coup.', 'The old stove is staying put. Its lid jumps at every knock.') }
    ]);
    this.clock = watchKitchenDoor(kitchen, reserved);
  }

  private keys(blackened: boolean) {
    const hit = () => {
      const door = this.sim.barricades.portail;
      door.hp = Math.max(0, door.hp - 2);
    };
    const tap = el('button', { class: 'btn', text: L('Attraper la clé', 'Catch the key') });
    const windowExit = button(L('Passer par la fenêtre (−2 porte)', 'Climb through the window (−2 door)'), () => {
      hit();
      this.close();
    });
    this.page(L('La porte a claqué', 'Locked out'), L('La clé se balance devant la serrure. À chaque geste manqué, ton épaule cognera la porte (−2).', 'The key swings in front of the lock. Each missed grab will knock your shoulder against the door (−2).'), tap, windowExit);
    this.clock = stoveReturn(this.field, this.note, tap, windowExit, blackened, hit, () => {
      this.mark('sootyLock');
      this.app.save();
    }, this.close);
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
