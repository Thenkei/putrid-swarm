import { MIGRATION_NIGHT } from '../core/data/waves';
import { dayPeriod, streetLight } from '../core/day-rhythm';
import { canAskDance, canPostDance } from '../core/last-dance';
import { confirmConvoy } from './day-choices';
import { passingSound } from './day-signs';
import { bandPhoto } from './band-memories';
import { hallDoor } from './dance-hall';
import { danceReplySpot } from './dance-reply';
import { danceLetterbox } from './dance-letterbox';
import { drawSpare, spareSpot } from './migration';
import { drawFlowers, flowerSpot, warmFlowers } from './flowers';
import { notebookButton } from './field-notebook';
import { tapeLead } from '../core/tape';
import { snackLead, windowLead } from './find-notes';
import { drawEpicFind, epicFind, findsAt, FIND_OUTLINES, type FindView } from './epic-finds';
// A searchable interior. Each hotspot costs daylight and is emptied for good; what is found
// rides in the boot until the refuge. Someone else may already be standing at the best lot.

import { epicObject } from './epic-day';
import { fitPlace, placeThings, type PlaceThings } from './place-things';
import { arrangeLocation, confirmStash, desktopPlace, placeIcon, searchQuote } from './location-hud';
import { loadedGarageBoot } from './garage-boot';
import { garageEmptyPlace } from './garage-empty-place';
import { closedGarageDrawer, type GarageFind, garageFinds, parkedGarageMoped, pullGarageDrawer, searchGarageKeys } from './garage-keys';
import { canOpenGarageDrawer, garageDrawerOpen } from '../core/garage-drawer';
import { MOPED_UNLOCK_DAY } from '../core/garage-ignition';
import { epicFlag, markEpic, mopedGain } from '../core/epics';
import { familyAtGrocery } from '../core/moon-family';
import { PlaceDepth } from './place-depth';
import { ShopLife } from './shop-life';
import { streetWindow } from './place-light';
import { MechanicVisit } from './mechanic-visit';
import { ChiefStation } from './chief-station';
import { CONCEAL_HOURS, DAY_HOURS, HARDWARE_SPRING_BIN, LOCATIONS, SEARCH_HOURS, SPRING_RECEIPT_OFFER } from '../core/data/locations';
import { distractAfterMiss, reducedHaul, searchReview } from '../core/search-review';
import { repairNeed } from '../core/repair-supplies';
import { searchFind } from '../core/search-find';
import { findLine, findPortrait } from './search-stories';
import { haulMarks } from './search-review';
import { showSupplies, supplyButton } from './repair-supplies';
import { BARRICADE } from '../core/data/devices';
import { barricadeMaxHp } from '../core/yard';
import { gradeFinish, hasSlipped, type Finish } from '../core/finish';
import { clockLabel, concealableSpots, concealSpot, leaveLocation, loseDaylight, neighborStatus, noticeChiefEscort, prepareSearch, returnMargin, searchAttemptKey, searchStop, takeSpringReceipt, type NeighborMeeting, type SearchOutcome, type SearchStop } from '../core/game';
import { hasViceLeftovers } from '../core/garage-vice';
import { mechanicAtBench, mechanicOnRoad } from '../core/mechanic-hours';
import { mechanicInvoice, mechanicShellsBilled, mopedAnswersLeft, recordMopedAnswer } from '../core/mechanic-invoice';
import { chiefGreeting, mailDayNote, mowerGoneNote, mowerReturnLine, neighborDay, type NeighborNote } from '../core/neighbor-day';
import { spotRng, type Puzzle } from '../core/scavenge';
import { searchOrigin, type SearchMove } from '../core/search-progress';
import { puzzleLevel } from '../core/difficulty';
import { locationPlate } from '../core/pictures';
import { spotRevealed } from '../core/planque';
import { divertedAt, makeNoise, NOISE_PER_LOST_SEARCH, searchesLostToNoise, streetNoise } from '../core/street-noise';
import type { Cost, Dispute, GameState, LocationId, NeighborId, SectorId } from '../core/types';
import { RESOURCE_IDS, SECTOR_IDS } from '../core/types';
import { STAGE_H, STAGE_W, type App, type Scene } from '../engine/app';
import { assetUrl, pictureFor, sprite, warmArt, warmPictures } from '../engine/assets';
import { artOf } from '../render/art-sets';
import { audio } from '../engine/audio';
import { rememberEnding } from '../engine/progress';
import { bringBack, el, putAway } from '../engine/dom';
import { dayKey, digitShortcut } from '../engine/bindings';
import { S, fmt, durationLabel, line } from '../engine/i18n';
import { hush, say } from '../engine/voice';
import { applyDayGrade, calmMotion } from '../render/lighting';
import { smoothstep } from '../render/noise';
import { heroArt, costLine, describeCost, drawPlate, inventoryBar, lootSfx, oneArmed, platePoint, returnCargoBar, shellChip } from './common';
import { shellsOf } from '../core/shells';
import { EncounterPanel, nameOf, roadPlate } from './encounter';
import { goAmbush, goEnd, goHomeStretch, goTitle, goTravel } from './flow';
import { ScavengePanel } from './scavenge';
import { warmProps } from './search-props';
import { warmSearched } from './searched';
import { warmView } from './search-views';
import { caseOpened, hasCrossbow } from '../core/crossbow';
import { caseAnswersLeft, crossbowChip, rackPlace, recordCaseAnswer, recordSealMissed, sealNumber } from '../core/crossbow-search';
import { comesTooLate, hasDetector, isDetectorSpot } from '../core/dead-channel';
import { hasSiren, mayorHeardCall, recordMayorHeard } from '../core/siren';
import { openSirenFind, soundNoonTest } from './siren-box';
import { openRack, openRegister, policeProps, rackOutline, revealCase } from './seal-rack';
import { bookRead, markGaugeStrayed, readBook, strayGauge } from '../core/shell-trail';
import { cashBookLying, cashBookSpot, openCashBook } from './shell-trail';
import { gaugeReveal } from './till-drawer';
import doorstepUrl from '../assets/grocery-doorstep.webp';
import './met.css';

const SEARCH_DUST_SECONDS = 0.78;

const LOOTING_GRUMBLES = ['vo_looted_again', 'vo_looted_again_2', 'vo_looted_again_3'] as const;

/** The note under a neighbour's first line: the usual one, or the one of the day of his night. */
function neighborNote(id: NeighborId, note: NeighborNote, day?: number): string {
  const lines = S().neighbor[id];
  if (note === 'lastDay') return lines.lastDayNote;
  // The mail carrier has a line of her own on each day before her last.
  const own = id === 'mail' && day !== undefined ? mailDayNote(day) : null;
  return own ? S().neighbor.mail.dayNote[own] : lines.firstNote;
}

/** A picture of the street that covers the whole stage, in the light of the hour. */
function streetIn(url: string, dusk: number): HTMLCanvasElement {
  const street = el('canvas', { class: 'street' });
  const picture = pictureFor(url);
  const paint = (): void => {
    const frame = { x: 0, y: 0, w: street.width = picture.naturalWidth, h: street.height = picture.naturalHeight };
    const ctx = street.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(picture, 0, 0);
    applyDayGrade(ctx, frame, dusk);
  };
  if (picture.naturalWidth) paint();
  else picture.addEventListener('load', paint, { once: true });
  return street;
}

/** Once on the first return of the day. Keep first greetings, gifts and
 * last-day clues intact. A lot emptied by somebody else earns no remark. */
function noticedOnReturn(state: GameState, meeting: NeighborMeeting) {
  if (meeting.visit !== 2 || !state.outing) return;
  const { to } = state.outing;
  const { searched, looted } = state.locations[to];
  const took = (name: string) => searched.some(i => !looted.includes(i) && LOCATIONS[to].spots[i]?.key === name);
  switch (meeting.neighbor) {
    case 'mower':
      if (took('planks')) return line('« Vous avez pris les planches. Maintenant je fais comment pour tracer mes lignes ? »',
        '“You took the boards. How am I supposed to mark my lines now?”');
      if (took('drawers')) return line('« Le tiroir des graines. Fermez-le en partant, cette fois. »',
        '“The seed drawer. Close it on your way out this time.”');
      break;
    case 'mechanic':
      if (took('shelves')) return line('Il passe un doigt sur la poussière de l’étagère et ressort son crayon.',
        'He runs a finger over the dusty shelf and takes his pencil out again.');
      break;
    case 'mail':
      if (took('parcels')) return line('« Ah, le colis ouvert sur le chariot ! Je coche quoi, moi ? »',
        '“Oh, that open parcel on the trolley! Which box am I meant to tick?”');
      break;
    case 'chief':
      if (took('radios')) return line('« Les batteries des radios, c’était vous ? Je vous entends mieux en personne. »',
        '“Was that you with the radio batteries? I hear you better in person.”');
      break;
    case 'mayor':
      if (took('leaflets')) return line('« Vous avez distribué mes tracts ? Dans tout le canton, j’espère ! »',
        '“Did you hand out my leaflets? All over the district, I hope!”');
      break;
  }
}

export class LocationScene implements Scene {
  private hud!: HTMLElement;
  private readonly frame = el('div', { class: 'place-window' });
  private stopFitting?: () => void;
  private previousStock: GameState | undefined;
  /** The things of the place in their own shape, built again with the hud. */
  private things: PlaceThings | null = null;
  private readonly nearThings = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') return;
    this.things?.warm(event.clientX, event.clientY);
  };
  private overlay!: HTMLElement;
  private panel!: EncounterPanel;
  private puzzle: ScavengePanel | null = null;
  private finds: ReturnType<typeof epicFind>[] = [];
  private mechanicVisit: MechanicVisit | null = null;
  /** Gérard was at his bench the last time this visit looked. */
  private mechanicIn = false;
  /** Hugo is still in the street, and the street over the whole stage: the shop is not drawn behind it. */
  private outside = false;
  /** The tow truck left during this visit: the place says so until Hugo drives off. */
  private towTruckLeft = false;
  private chiefStation: ChiefStation | null = null;
  private concealing = false;
  private tracking = false;
  private readonly roomLife: ShopLife;
  private stashOpen = false;
  private lastPeriod?: ReturnType<typeof dayPeriod>;
  private streetTime = 0;
  private readonly depth: PlaceDepth;
  private readouts!: HTMLElement;
  private arrange!: () => void;
  private readonly reflow = () => {
    this.arrange();
    this.drawNoiseGauge();
  };
  private readonly sound = el('button', { class: 'place-noise' }, [placeIcon('noise')]);
  private readonly gauge = el('span', { class: 'street-noise' });
  private readonly lootAnnouncement = el('span', { class: 'location-live' });
  private searchDust: { readonly x: number; readonly y: number; age: number } | null = null;
  /** Whether this visit's searching is over, and why. */
  private get stop(): SearchStop | null {
    return searchStop(this.state, LOCATIONS[this.id]);
  }

  private get stopLine(): string {
    return this.stop === 'noise' ? S().streetNoise.tooLoud : S().loc.escorted;
  }

  constructor(
    private readonly app: App,
    private readonly id: LocationId,
    private meeting: NeighborMeeting | null,
  ) {
    this.roomLife = new ShopLife(id);
    this.depth = new PlaceDepth(id);
    LOCATIONS[id].spots.forEach((_, i) => {
      if (hasSlipped(this.state, id, i)) this.depth.disturb(i);
    });
  }

  private get state(): GameState {
    if (!this.app.state) throw new Error('LocationScene needs a running game');
    return this.app.state;
  }

  private returnClock(hoursLeft: number): string {
    return clockLabel(Math.max(0, hoursLeft - LOCATIONS[this.id].travelHours));
  }

  /** The last paid search may spend the quarter-hour a damaged door needs. */
  private repairWarning(afterSearch: number, hoursBefore = this.state.hoursLeft): string {
    const travel = LOCATIONS[this.id].travelHours;
    if (hoursBefore - travel + 1e-9 < BARRICADE.repairHours ||
        afterSearch - travel + 1e-9 >= BARRICADE.repairHours) return '';
    const doors = this.state.yard.barricades;
    const health = (sector: SectorId) => doors[sector].hp / barricadeMaxHp(doors[sector].level);
    const weakest = SECTOR_IDS.reduce((a, b) => health(a) <= health(b) ? a : b);
    return health(weakest) < 1 ? fmt(S().loc.repairWindowLost, { sector: S().sector[weakest] }) : '';
  }

  private returnWarning(hoursLeft: number, hoursBefore = this.state.hoursLeft): string {
    const margin = returnMargin(this.state, hoursLeft);
    const late = margin !== null && margin < 0 ? line('Retard de ', 'Late by ') + durationLabel(-margin / 60) : '';
    return [late, this.repairWarning(hoursLeft, hoursBefore)].filter(Boolean).join(' · ');
  }

  private searchForecast(hoursLeft: number, hoursBefore = this.state.hoursLeft): string {
    return [line('Retour ', 'Home ') + this.returnClock(hoursLeft), this.returnWarning(hoursLeft, hoursBefore)].filter(Boolean).join(' · ');
  }

  /** Whoever claims a lot here, while that is not settled. */
  private get dispute(): Dispute | null {
    const encounter = this.state.encounter;
    return encounter?.kind === 'dispute' && encounter.location === this.id ? encounter : null;
  }

  async prepare(): Promise<void> {
    await Promise.all([warmArt([locationPlate(this.id, this.state.day), ...artOf(this.id)]), warmFlowers(this.state), warmSearched(this.id),
      familyAtGrocery(this.state, this.id) && warmPictures([doorstepUrl])]);
  }

  enter(): void {
    audio.setAmbience(this.state.day === MIGRATION_NIGHT ? 'none' : 'day');
    audio.setMusic(this.state.day === MIGRATION_NIGHT ? 'none' : 'day');
    this.hud = el('div', { class: 'place-hud' });
    this.hud.tabIndex = -1;
    this.hud.setAttribute('role', 'group');
    this.hud.setAttribute('aria-label', S().location[this.id].name);
    this.sound.setAttribute('aria-expanded', 'false');
    this.sound.addEventListener('click', () => {
      this.sound.setAttribute('aria-expanded', String(this.sound.getAttribute('aria-expanded') !== 'true'));
    });
    this.sound.addEventListener('blur', () => this.sound.setAttribute('aria-expanded', 'false'));
    this.hud.addEventListener('contextmenu', event => event.preventDefault());
    this.hud.addEventListener('pointerdown', event => {
      if (event.target instanceof Element && !event.target.closest('.stash')) this.closeStocks();
    });
    this.overlay = el('div');
    this.lootAnnouncement.setAttribute('role', 'status');
    this.app.ui.append(this.hud, this.overlay, this.lootAnnouncement);
    this.stopFitting = fitPlace(this.app, this.frame);
    warmProps();
    window.addEventListener('pointermove', this.nearThings);
    this.app.canvas.addEventListener('pointerdown', this.closeStocks);
    desktopPlace?.addEventListener('change', this.reflow);
    const returnToRoom = () => {
      this.refresh();
      this.focusSearch();
    };
    this.panel = new EncounterPanel(this.app, this.overlay, this.hud, {
      changed: () => this.refresh(),
      closed: returnToRoom,
      // Before anything is engaged, the rest of the place can be searched first.
      later: returnToRoom,
    });
    this.mechanicIn = this.id === 'garage' && mechanicAtBench(this.state);
    this.refresh();
    const saved = this.state.paidSearch;
    if (saved) {
      const location = LOCATIONS[this.id];
      const spot = location.spots[saved.spot];
      const puzzles: Readonly<Record<string, Puzzle>> = S().scavenge.spots[this.id];
      const kind = saved.move.kind;
      if (spot) {
        // A spot can have been given another board since the save: its half hour is paid, only the moves mean nothing.
        if (kind !== 'start' && kind !== 'reveal' && kind !== puzzles[spot.key]?.kind) {
          this.app.state = { ...this.state, paidSearch: { ...saved, move: { kind: 'start' } } };
        }
        this.search(saved.spot, platePoint(location.plate, spot.x, spot.y));
        if (this.puzzle) return;
      }
      this.discardSearch();
    }
    const lootNotice = this.state.outing?.lootNotice;
    if (lootNotice) void this.reactToLooting(lootNotice);
    const settle = (): void => {
      if (this.dispute) this.panel.show();
      else this.checkEscort();
    };
    if (this.meeting) this.showMeeting(this.meeting);
    else if (familyAtGrocery(this.state, this.id)) this.showFamily(settle);
    else settle();
  }

  /**
   * Back in the room, the keyboard starts on the place's name, the things of the room next in order: no thing is
   * lit by a focus the scene placed itself. With nothing left to search, on the way home.
   */
  private focusSearch(): void {
    const left = this.hud.querySelector('.spot:not(.done,.blocked,.claimed):enabled, .has-receipt');
    const target = left ? this.hud : this.hud.querySelector<HTMLButtonElement>('.loc-leave button');
    target?.focus({ preventScroll: true });
  }

  /** Three people crossed on the grocery's doorstep, once: a card, no word from them, no daylight lost. */
  private showFamily(then: () => void): void {
    this.app.state = markEpic(this.state, 'familySeen', this.state.day);
    this.app.save();
    this.outside = true;
    const title = line('Devant l’épicerie', 'Outside the grocery');
    this.showGreeting(streetIn(doorstepUrl, 1 - this.state.hoursLeft / DAY_HOURS), title, [
      el('p', { text: line('Un couple sort de l’épicerie, un petit entre eux. Lui porte un cageot de conserves, elle un filet de pommes de terre. Le petit a une mèche claire sur le front.',
        'A couple comes out of the grocery, a little boy between them. He carries a crate of tins, she a net of potatoes. The boy has a pale lock on his forehead.') }),
      el('p', { class: 'note', text: line('Ils vous saluent du menton, sans un mot, et repartent à vélo, le petit au milieu.',
        'They nod to you without a word and ride off on their bicycles, the boy in the middle.') }),
    ], () => {
      this.outside = false;
      then();
    });
  }

  /** One reply, with the whole room inert until the visitor has left. */
  private showGreeting(portrait: HTMLElement, title: string, lines: (HTMLElement | null)[], then: () => void): void {
    const close = el('button', { class: 'btn btn-primary', text: 'OK', onClick: () => {
      audio.play('click');
      putAway(modal);
      this.hud.inert = false;
      then();
      if (!this.hud.inert) this.focusSearch();
    } });
    close.setAttribute('aria-label', 'OK');
    close.setAttribute('aria-keyshortcuts', 'Enter Space Escape');
    const card = el('div', { class: 'card dialogue met greeting', data: { motion: 'enter' } }, [
      portrait, el('div', { class: 'body' }, [
        el('h2', { text: title }), ...lines, el('div', { class: 'actions' }, [close]),
      ]),
    ]);
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-label', title);
    card.addEventListener('keydown', event => {
      event.stopPropagation();
      if (event.code === 'Tab' || event.code === 'Escape') event.preventDefault();
      if (event.code === 'Escape' && !event.repeat) close.click();
    });
    const modal = el('div', { class: 'modal met' }, [card]);
    this.hud.inert = true;
    this.overlay.append(modal);
    close.focus();
  }

  private async reactToLooting(notice: number): Promise<void> {
    const line = notice === 1 ? 'vo_looted' : LOOTING_GRUMBLES[(notice - 2) % LOOTING_GRUMBLES.length]!;
    await audio.prepareSample(line);
    const state = this.app.state;
    if (state?.where !== this.id || state.outing?.lootNotice !== notice) return;
    const { lootNotice, ...outing } = state.outing;
    hush();
    say(line);
    this.app.state = { ...state, outing };
    this.app.save();
  }

  /** A search or a cover has just taken the clock past the tow truck's hour: said once, as it happens. */
  private noticeTowTruck(): void {
    if (!this.mechanicIn || mechanicAtBench(this.state)) return;
    this.mechanicIn = false;
    this.towTruckLeft = true;
    // His card holds the clock while it is up. Should that ever change, it does not outstay him.
    this.dismissMechanic();
    this.app.toast(S().neighbor.mechanic.leaves);
  }

  private dismissMechanic(then?: () => void): void {
    if (!this.mechanicVisit) return;
    this.mechanicVisit.close(then);
    this.mechanicVisit = null;
    this.meeting = null;
    this.hud.inert = false;
  }

  private toggleSupplies(): void {
    const button = this.hud.querySelector<HTMLButtonElement>('.supply-toggle');
    if (!button || !this.things || this.hud.inert || this.panel.open || this.meeting || this.puzzle || this.concealing || this.finds.some(find => find.open)) return;
    this.tracking = !this.tracking;
    showSupplies(this.state, this.things, this.readouts, button, this.tracking);
    this.things.list.querySelector('.supply-target')?.scrollIntoView({ block: 'nearest' });
  }

  /** What a spot lights up by (place-shapes.ts), when what stands before it has changed: Hugo's arm on the bench, the rack behind the cell's door. */
  private outlineOf(key: string): string {
    if (key === 'workbench' && oneArmed(this.state)) return 'workbench-one-arm';
    if (key === 'cell' && rackPlace(this.state) !== 'floor') return 'cell-open';
    return key;
  }

  private refresh(): void {
    for (const find of this.finds) find.close();
    this.noticeTowTruck();
    // Day 4, the first picture after noon: the Wednesday test, a sound and a line, nothing on screen.
    soundNoonTest(this.app);
    const s = S();
    const state = this.state;
    const period = dayPeriod(state.hoursLeft);
    if (period !== this.lastPeriod && state.day !== MIGRATION_NIGHT && !state.encounter && !this.meeting) {
      if (period === 'early') audio.play('dawn_swallows', .19);
      if (period === 'noon' && state.day !== 4) audio.play('village_bell', .24);
      if (period === 'evening') audio.play('shutter_close', .26);
    }
    this.lastPeriod = period;
    const location = LOCATIONS[this.id];
    const progress = state.locations[this.id];
    const spotNames = s.spot[this.id] as Readonly<Record<string, string>>;
    const puzzles: Readonly<Record<string, Puzzle>> = s.scavenge.spots[this.id];
    const dispute = this.dispute;
    const coverTargets = concealableSpots(state);

    const placeName = el('span', { class: 'label-strong place-name', text: s.location[this.id].name });
    const supplies = !this.concealing && repairNeed(state).hours ? supplyButton(() => this.toggleSupplies()) : null;
    const topbar = el('div', { class: 'topbar' });
    // What is already safe at home, to judge what this trip still has to bring back.
    const stash = el('details', { class: 'stash' }, [el('summary'), el('div', { class: 'home-stocks' }, [
      el('strong', { text: s.encounter.stash }), inventoryBar(state.inventory, shellsOf(state)),
    ])]);
    stash.open = this.stashOpen;
    stash.addEventListener('toggle', () => { if (stash.isConnected) this.stashOpen = stash.open; });

    const canStillSearch = state.hoursLeft + 1e-9 >= SEARCH_HOURS + location.travelHours;
    const afterSearch = state.hoursLeft - SEARCH_HOURS;
    const afterStash = state.hoursLeft - CONCEAL_HOURS;
    const searchReturn = { arrival: this.returnClock(afterSearch), warning: this.returnWarning(afterSearch) };
    const stashReturn = { arrival: this.returnClock(afterStash), warning: this.returnWarning(afterStash) };
    const freeVice = location.spots.some((_, index) =>
      !progress.searched.includes(index) && hasViceLeftovers(state, this.id, index)) && !this.stop;
    const freeReceipt = this.id === 'hardware' && state.springReceipt === 'left' && progress.looted.includes(HARDWARE_SPRING_BIN);
    const pickup = freeVice ? s.viceLeftovers.found : freeReceipt ? s.springReceipt.found : '';
    // The repair list reuses each object's hover outline.
    const entering = !this.things;
    const listTop = this.things?.list.scrollTop ?? 0;
    const things = this.things = placeThings(locationPlate(this.id, state.day));
    const spots = location.spots.map((spot, index) => {
      if (!spotRevealed(state, spot)) return null;
      const p = platePoint(location.plate, spot.x, spot.y);
      const name = spotNames[spot.key] ?? spot.key;
      if (dispute?.spot === index) {
        const url = assetUrl(`por_rival_${dispute.rival}`);
        const face = el('img', {});
        if (url) face.src = url;
        const claimed = el('button', { class: 'spot claimed', style: { left: `${p.x}px`, top: `${p.y}px` }, title: s.encounter.claimed, disabled: this.concealing, onClick: () => this.panel.show() }, [
          el('span', { class: 'ring' }, [url ? face : '!']),
          el('span', { class: 'tag' }, [name, el('small', { text: nameOf(dispute.rival) })]),
        ]);
        claimed.setAttribute('aria-label', `${name} · ${nameOf(dispute.rival)}`);
        // Somebody stands on this lot: a state of the place, which keeps a little of its outline.
        things.dress(claimed, this.outlineOf(spot.key), true);
        return claimed;
      }
      const done = progress.searched.includes(index);
      const looted = progress.looted.includes(index);
      const covered = progress.covered.includes(index);
      const opened = !done && hasViceLeftovers(state, this.id, index);
      const coverTarget = this.concealing && coverTargets.includes(index);
      const receipt = looted && this.id === 'hardware' && index === HARDWARE_SPRING_BIN && state.springReceipt === 'left';
      const blocked = !done && !receipt && !this.concealing && ((!canStillSearch && !opened) || this.stop !== null);
      const canSearch = !done && !receipt && !opened && !blocked && !this.concealing;
      const canHide = !this.concealing && coverTargets.includes(index);
      const quote = canSearch || canHide ? searchQuote(canSearch ? searchReturn : null, canHide ? stashReturn : null) : null;
      const repeat = !done && !blocked && !this.concealing && hasSlipped(state, this.id, index)
        ? reducedHaul(state, spot, puzzles[spot.key]!.kind) : null;
      const reduced = repeat ? [line('Lot réduit', 'Reduced haul'), repeat.loaded && s.encounter.arrival.withMoped].filter(Boolean).join(' · ') : null;
      const status = coverTarget ? s.stashCover.target
        : receipt ? covered ? s.stashCover.tornReceipt : s.springReceipt.found
        : covered ? looted ? s.stashCover.torn : [s.stashCover.intact, reduced].filter(Boolean).join(' · ')
        : looted ? s.loc.looted
        : done ? s.loc.searched
        : opened ? s.viceLeftovers.found : reduced;
      const hint = repeat ? haulMarks(repeat) : el(
        'span',
        { class: 'cost' },
        [...RESOURCE_IDS.filter((id) => spot.loot[id]).map((id) => {
          const url = assetUrl(`icons_${id}`);
          const img = el('img', { style: { width: '20px', height: '18px', objectFit: 'contain' } });
          if (url) img.src = url;
          img.alt = s.res[id];
          return img;
        }), spot.shells ? shellChip('', 'spot-shells') : null],
      );
      const button = el(
        'button',
        {
          class: `spot ${done ? 'done' : ''} ${looted ? 'looted' : ''} ${blocked ? 'blocked' : ''} ${receipt ? 'has-receipt' : ''} ${covered ? 'covered' : ''} ${coverTarget ? 'cover-target' : ''} ${opened ? 'vice-leftovers' : ''}`,
          style: { left: `${p.x}px`, top: `${p.y}px` },
          title: blocked ? this.stop ? this.stopLine : s.loc.noTime : '',
          disabled: this.concealing && !coverTarget,
          data: { spot: String(index) },
          onClick: () => {
            if (this.concealing) this.hideStash(index, p);
            else if (receipt) this.showSpringReceipt(p);
            else this.search(index, p);
          },
        },
        [
          el('span', { class: 'ring', text: looted ? '×' : done ? '✓' : covered ? '▰' : '?' }),
          el('span', { class: 'tag' }, [name, status ? el('small', { text: status }) : null, done || opened || this.concealing ? null : hint, quote]),
        ],
      );
      button.setAttribute('aria-label', [name, status, button.title, canSearch && fmt(s.loc.search, { duration: durationLabel(SEARCH_HOURS) }),
        canSearch && this.searchForecast(afterSearch), canHide && fmt(s.stashCover.start, { n: CONCEAL_HOURS * 60 }),
        canHide && this.searchForecast(afterStash)].filter(Boolean).join(' · '));
      if (canHide) button.addEventListener('contextmenu', event => {
        event.preventDefault();
        if (!this.roomActive()) return;
        button.focus({ preventScroll: true });
        confirmStash(this.app, name, stashReturn.arrival, stashReturn.warning, () => this.hideStash(index, p));
      });
      if ((done && !receipt) || blocked) button.setAttribute('aria-disabled', 'true');
      if (canSearch) for (const near of ['pointerenter', 'focus']) button.addEventListener(near, () => warmView(location.plate, spot.key), { once: true });
      things.dress(button, this.outlineOf(spot.key));
      return button;
    });

    const neighbor = location.neighbor;
    const gone = neighbor && neighborStatus(neighbor, state.day) === 'gone';
    // Alive but out with the tow truck: found so on arrival, or seen leaving during the visit.
    const away = neighbor === 'mechanic' && mechanicOnRoad(state)
      ? this.towTruckLeft ? s.neighbor.mechanic.leaves : s.neighbor.mechanic.out : null;
    const claimedSpot = dispute ? (spotNames[location.spots[dispute.spot]?.key ?? ''] ?? '') : '';
    const title = el('div', { class: 'panel loc-title' }, [
      el('p', {
        class: this.concealing || dispute || gone || away || this.stop || !canStillSearch ? 'place-notice' : 'place-prompt',
        text: this.concealing ? s.stashCover.choose + ' ' + fmt(s.loc.arrival, { clock: this.returnClock(state.hoursLeft - CONCEAL_HOURS) }) : dispute
          ? fmt(s.encounter.spotted, { spot: claimedSpot })
          : gone && neighbor
            ? neighbor === 'mower' ? s.neighbor.mower[mowerGoneNote(state.day)] : s.neighbor[neighbor].gone
            : away ?? (this.stop
              ? this.stopLine
              : !canStillSearch
                ? pickup ? pickup + line(' · sans délai', ' · no time cost') : s.loc.noTime
                : fmt(s.loc.search, { duration: durationLabel(SEARCH_HOURS) })),
      }),
      !this.concealing && !this.stop && canStillSearch && this.repairWarning(afterSearch) && location.spots.some((spot, i) =>
        spotRevealed(state, spot) && !progress.searched.includes(i) && !hasViceLeftovers(state, this.id, i) && dispute?.spot !== i)
        ? el('strong', { class: 'search-warning', text: this.searchForecast(afterSearch) }) : null,
      coverTargets.length > 0 || this.concealing ? el('button', {
        class: 'btn conceal-button' + (this.concealing ? ' is-cancelling' : ''),
        text: this.concealing ? s.stashCover.cancel : fmt(s.stashCover.start, { n: CONCEAL_HOURS * 60 }),
        onClick: () => this.toggleConceal(),
      }) : null,
    ]);
    // Driving off leaves the lot to whoever is standing on it: said on the button, not after the fact.
    const arrival = fmt(s.loc.arrival, { clock: this.returnClock(state.hoursLeft) });
    const leaveNote = dispute ? `${arrival} · ${fmt(s.encounter.leaveKeeps, { name: nameOf(dispute.rival) })}` : arrival;
    const margin = returnMargin(state);
    const target = state.outing?.yardMinutes;
    const aim = margin === null || target === undefined ? null : el('small', {
      class: 'return-aim' + (margin < 0 ? ' late' : margin < SEARCH_HOURS * 60 ? ' due' : margin > 60 ? ' ahead' : ''),
      text: line('Objectif ', 'Target ') + clockLabel(target / 60) + ' · ' + (margin < 0
        ? line('retard ', 'late by ') + durationLabel(-margin / 60)
        : !margin ? line('à l’heure', 'on time') : line('marge ', 'spare ') + durationLabel(margin / 60)),
    });
    const leaveButton = el('button', { class: 'btn btn-primary', onClick: () => this.leave() }, [
      s.loc.leave, el('small', {}, [
        el('span', { class: 'place-arrival', text: leaveNote }), placeIcon('home'), el('time', { text: this.returnClock(state.hoursLeft) }),
      ]),
    ]);
    leaveButton.setAttribute('aria-label', s.loc.leave + ' · ' + leaveNote);
    const leave = el('div', { class: 'loc-leave' }, [
      aim,
      dispute && el('small', { class: 'place-forfeit', text: fmt(s.encounter.leaveKeeps, { name: nameOf(dispute.rival) }) }),
      leaveButton,
    ]);
    this.readouts = el('div', { class: 'location-readouts' });
    this.arrange = arrangeLocation(this.app, state, this.previousStock, {
      hud: this.hud, topbar, place: placeName, supplies, stash, notebook: notebookButton(this.app), readouts: this.readouts,
      cargo: returnCargoBar(state, this.previousStock), equipment: this.crossbowChip(), sound: this.sound, menu: () => goTitle(this.app),
    });
    this.arrange();
    if (supplies) showSupplies(state, things, this.readouts, supplies, this.tracking);
    const sound = passingSound(state, this.previousStock);
    this.previousStock = state;
    const status = el('div', { class: 'location-status' }, [this.readouts]);

    // The painting, its props and its outlines share one transform. The
    // controls and the overlaid puzzles keep their own screen coordinates.
    const art = el('div', { class: 'place-art' }, [things.layer, ...spots, things.markers]);
    const over = el('div', { class: 'place-over' }, [topbar]);
    const under = el('div', { class: 'place-under' }, [things.list, title, leave]);
    this.frame.replaceChildren();
    const desk = el('div', { class: 'place-desk' }, [over, this.frame, status, under]);
    this.hud.replaceChildren(art, desk, things.line);
    if (sound) this.hud.append(sound);
    this.depth.attach(art);
    this.updateNoiseGauge();
    if (this.id === 'garage' && epicFlag(state, 'loaded')) {
      art.prepend(loadedGarageBoot(this.app));
    }
    if (this.id === 'garage' && epicFlag(state, 'moped') > 0) art.append(garageEmptyPlace(mechanicAtBench(state)));
    // Gérard's drawer is scenery before it is a find: shut until somebody pulls it, whatever became of the moped.
    const drawerShut = this.id === 'garage' && !garageDrawerOpen(state);
    // The canvas veils the room toward dusk (see render): the picture of the shut drawer takes the same veil, or it would glow.
    if (drawerShut) art.prepend(closedGarageDrawer(Math.max(0, 1 - state.hoursLeft / DAY_HOURS - 0.55) * 0.5));
    if (this.id === 'garage' && state.day >= MOPED_UNLOCK_DAY && !epicFlag(state, 'loaded') && !epicFlag(state, 'moped')) {
      // While Gérard is at his bench the moped is only looked at: no close-up, no key, no try.
      const watched = mechanicAtBench(state);
      const searching = !watched && !epicFlag(state, 'garageKey') && !epicFlag(state, 'garageStarterBroken') && !this.stop && !this.concealing;
      const inspect = (place: GarageFind) => searchGarageKeys(this.app, place,
        assetUrl(heroArt(location.plate, oneArmed(state))), searching, () => this.refresh());
      art.append(parkedGarageMoped(this.app, () => inspect('model'), watched));
      const pull = canOpenGarageDrawer(state) ? () => pullGarageDrawer(this.app, () => this.refresh()) : undefined;
      if (searching) art.append(garageFinds(state.seed, epicFlag(state, 'garageHeldKey'), inspect, { shut: drawerShut, pull }));
    }
    if (this.id === 'police' && !this.concealing) {
      const veil = Math.max(0, 1 - state.hoursLeft / DAY_HOURS - 0.55) * 0.5;
      const reopen = (kind: 'register' | 'rack') => () => {
        this.refresh();
        this.hud.querySelector<HTMLButtonElement>(`[data-seal="${kind}"]`)?.focus({ preventScroll: true });
      };
      art.prepend(...policeProps(this.app, {
        register: () => openRegister(this.app, reopen('register')),
        rack: () => openRack(this.app, () => this.refresh(), () => { reopen('rack')(); this.checkEscort(); }),
      }, location.plate, veil));
    }
    if (this.id === 'hardware' && !this.concealing) {
      // The shopkeeper's sales book lies on his counter, free to read like the Chief's register (core/shell-trail.ts).
      const book = cashBookSpot(this.app, location.plate, () => openCashBook(this.app, () => {
        this.refresh();
        this.hud.querySelector<HTMLButtonElement>('[data-seal="book"]')?.focus({ preventScroll: true });
      }));
      if (book) art.prepend(book);
      const lying = cashBookLying(this.app, location.plate, Math.max(0, 1 - state.hoursLeft / DAY_HOURS - 0.55) * 0.5);
      if (lying) art.prepend(lying);
    }
    // What is read or opened here lights up in its own shape too: the book, the register, the rack.
    for (const seal of this.hud.querySelectorAll<HTMLButtonElement>('.seal-spot')) {
      const kind = seal.dataset.seal ?? '';
      seal.setAttribute('aria-label', [...seal.querySelectorAll('.tag, .tag small')].map(node => node.firstChild?.textContent?.trim()).filter(Boolean).join(' · '));
      things.dress(seal, kind === 'rack' ? rackOutline(state) : kind);
    }
    this.finds = this.concealing ? [] : findsAt(this.state).map(kind =>
      epicFind(this.app, kind, !!this.stop, (ctx, view) => this.render(ctx, view)));
    const caption = art.querySelector('.garage-moped-memory');
    if (caption) this.frame.append(caption);
    if (!this.concealing) {
      for (const { spot, kind } of this.finds) {
        const item = things.dress(spot, 'find-' + kind, false, FIND_OUTLINES[kind]);
        if ((kind === 'menu' || kind === 'photo' || kind === 'vhs') && !this.stop) {
          const mark = () => {
            const lead = kind === 'menu' ? snackLead(this.state) : kind === 'photo' ? windowLead(this.state)
              : tapeLead(this.state) && { words: line('La jaquette du vidéoclub', 'The video shop sleeve') };
            for (const target of [spot, item]) {
              target.classList.toggle('snack-lead', !!lead);
              if (lead) target.setAttribute('aria-description', lead.words);
              else target.removeAttribute('aria-description');
            }
          };
          mark();
          spot.addEventListener('change', mark);
        }
        art.append(spot);
      }
      if (this.id === 'townhall') art.append(hallDoor(this.app, things, () => this.refresh(), hours => this.repairWarning(hours)));
      if (!this.stop && (this.id === 'grocery' || (this.id === 'garage' && state.day >= 5))) {
        art.append(bandPhoto(this.app, things));
      }
      const spare = spareSpot(this.app, things, () => this.refresh());
      if (spare) art.append(spare);
      const flowers = flowerSpot(this.app, things, () => this.refresh());
      if (flowers) art.append(flowers);
      if (this.id === 'post') {
        const ticket = danceReplySpot(this.app, things, (portrait, lines) =>
          this.showGreeting(portrait, s.neighbor.mail.name, lines, () => this.refresh()));
        if (ticket) art.append(ticket);
      }
      if (this.id === 'shed') {
        const box = danceLetterbox(this.app, things, () => this.refresh());
        if (box) art.append(box);
      }
    }
    // Keep the terms of loading the moped together with the action.
    const load = !this.concealing && !this.finds.length && !this.stop ? epicObject(this.app, () => this.refresh()) : null;
    if (load) things.list.prepend(load);
    // Small notes and garage props have no searchable outline. Reuse
    // their actions, including the first inspection and Gérard's locks.
    if (!this.concealing) {
      const props = '.pinned-scrap, .garage-boot-inspect, button.garage-parked-moped, .garage-key-spot, .garage-oil-stain';
      for (const prop of art.querySelectorAll<HTMLButtonElement>(props)) {
        const label = prop.getAttribute('aria-label');
        if (label) things.list.append(el('button', {
          class: 'place-list-item place-extra', text: label, disabled: prop.disabled,
          onClick: () => {
            if (prop.hasAttribute('aria-controls')) prop.focus({ preventScroll: true });
            prop.click();
          },
        }));
      }
    }
    if (listTop && !load) things.list.scrollTop = listTop;
    if (entering && !load) {
      const ribbon = things.list.querySelector('[data-ribbon=tied]') ?? things.list.querySelector('[data-ribbon=torn]');
      ribbon?.scrollIntoView({ block: 'nearest' });
    }
  }

  private showSpringReceipt(at: { x: number; y: number }): void {
    this.showStashNote(HARDWARE_SPRING_BIN, S().springReceipt, SPRING_RECEIPT_OFFER, () => {
      const state = this.state;
      const next = takeSpringReceipt(state);
      if (next === state) return;
      this.app.state = next;
      this.app.save();
      this.refresh();
      this.roomLife.disturbed(at);
      audio.play('loot');
    });
  }

  private toggleConceal(): void {
    if (this.meeting || this.panel.open || this.hud.inert) return;
    this.concealing = !this.concealing;
    this.refresh();
    const choice = this.things?.list.querySelector<HTMLButtonElement>('.is-target');
    const target = choice?.offsetWidth ? choice : this.hud.querySelector<HTMLButtonElement>(this.concealing ? '.cover-target' : '.conceal-button');
    target?.focus({ preventScroll: true });
    if (target === choice) choice?.scrollIntoView({ block: 'nearest' });
  }

  private hideStash(index: number, at: { x: number; y: number }, confirmed = false): void {
    const state = this.state;
    const next = concealSpot(state, index);
    if (next !== state && !confirmed && !confirmConvoy(state, next.hoursLeft - LOCATIONS[this.id].travelHours,
      () => this.hideStash(index, at, true))) return;
    this.concealing = false;
    if (next !== state) {
      this.app.state = next;
      this.app.save();
      audio.play('rummage');
      this.roomLife.disturbed(at);
    }
    this.refresh();
    if (next !== state) {
      const label = (S().spot[this.id] as Readonly<Record<string, string>>)[LOCATIONS[this.id].spots[index]!.key];
      this.app.toast(line('Cache notée sur la carte · ', 'Stash marked on the map · ') + label, 'good');
    }
    const item = this.things?.list.querySelector<HTMLButtonElement>('[data-ribbon=tied]');
    const target = item?.offsetWidth ? item : this.hud.querySelector<HTMLButtonElement>(`[data-spot="${index}"]`);
    (target && !target.disabled ? target : this.hud).focus({ preventScroll: true });
    if (target === item) item?.scrollIntoView({ block: 'nearest' });
  }

  private showStashNote(
    index: number,
    copy: { readonly title: string; readonly note: string; readonly reaction?: string; readonly take: string; readonly leave: string },
    loot: Cost,
    collect: () => void,
  ): void {
    if (this.panel.open || this.hud.inert) return;
    const close = (): void => {
      putAway(modal);
      this.hud.inert = false;
      this.hud.querySelector<HTMLButtonElement>(`[data-spot="${index}"]`)?.focus();
    };
    const leave = el('button', { class: 'btn', text: copy.leave, onClick: close });
    const take = el('button', { class: 'btn btn-primary', onClick: () => {
      if (!modal.isConnected) return;
      collect();
      close();
    } }, [copy.take, el('small', {}, [costLine(loot, undefined, '+')])]);
    const card = el('div', { class: 'card stash-note' }, [
      el('h2', { text: copy.title }),
      el('blockquote', { text: copy.note }),
      copy.reaction ? el('p', { class: 'note', text: copy.reaction }) : null,
      el('small', { text: fmt(S().loc.arrival, { clock: this.returnClock(this.state.hoursLeft) }) }),
      el('div', { class: 'actions' }, [leave, take]),
    ]);
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-label', copy.title);
    card.addEventListener('keydown', (event) => {
      if (event.code === 'Escape') close();
      if (event.code === 'Tab') {
        event.preventDefault();
        (document.activeElement === take ? leave : take).focus();
      }
    });
    const modal = el('div', { class: 'modal met' }, [card]);
    this.hud.inert = true;
    bringBack(this.overlay, modal);
    take.focus();
  }

  private showMeeting(meeting: NeighborMeeting): void {
    const remark = noticedOnReturn(this.state, meeting);
    if (meeting.neighbor === 'chief') {
      const chief = S().neighbor.chief;
      this.showChief(remark ?? chief[chiefGreeting(meeting.first, neighborDay('chief', this.state.day).lastDay)]);
      return;
    }
    const today = neighborDay(meeting.neighbor, this.state.day);
    const note = neighborNote(meeting.neighbor, today.note, this.state.day);
    if (meeting.neighbor === 'mechanic') {
      this.hud.inert = true;
      const mechanic = S().neighbor.mechanic;
      // Under the day's note: the moped he misses or where he has asked about it, each said once, then the hour he leaves at.
      const moped = meeting.missesMoped ? (today.lastDay ? mechanic.mopedLast : mechanic.mopedMissed)
        : meeting.askedRound ? mechanic.mopedAskedRound : null;
      const notes = meeting.first ? [note, moped, mechanic.towNote].filter(Boolean).join(' ') : remark ?? '';
      const answers = (left: readonly number[], all: readonly string[]) => left.map(index => all[index]).filter(answer => answer !== undefined);
      // Asking costs no daylight: each answer is only counted, so that he never gives it twice.
      const count = (record: (state: GameState) => GameState) => () => {
        this.app.state = record(this.state);
        this.app.save();
      };
      this.mechanicVisit = new MechanicVisit(this.overlay, meeting, () => {
        this.dismissMechanic(() => this.focusSearch());
      }, () => { this.dismissMechanic(); this.leave(); }, epicFlag(this.state, 'moped') > 0, notes, today.lastDay, [
        {
          label: line('Et le Campeur ?', 'What about the camper?'),
          answers: this.state.flags['road:camper'] && !this.state.flags['road:asked']
            ? [line('“Je lui avais dit avant deux heures. Après, ils se mettent à plusieurs contre le rideau. Lui, il entend que le mot gratuit.”',
              '“I told him before two. After that they pile up against the shutter. All he heard was the word free.”')] : [],
          heard: count(state => ({ ...state, flags: { ...state.flags, 'road:asked': 1 } })),
        },
        { label: line('Demander pour la mob', 'Ask about the moped'), answers: answers(mopedAnswersLeft(this.state), mechanic.mopedAnswers), heard: count(recordMopedAnswer) },
        { label: line('Demander pour la housse', 'Ask about the case'), answers: answers(caseAnswersLeft(this.state), mechanic.caseAnswers), heard: count(recordCaseAnswer) },
      ]);
      return;
    }
    const s = S();
    const lines = s.neighbor[meeting.neighbor];
    const url = assetUrl(`por_${meeting.neighbor}_alive`);
    const portrait = el('img', { class: today.lastDay ? 'portrait pale' : 'portrait' });
    if (url) portrait.src = url;
    const hasGift = Object.keys(meeting.gift).length > 0;
    let firstNote: HTMLElement | null = null;
    let later: string = lines.later;
    if (meeting.neighbor === 'mower') {
      const mower = s.neighbor.mower;
      // His note continues the lead in bold: the time the tour took, or that there was none to give it.
      const minutes = Math.round(meeting.hoursLost * 60);
      const lead = minutes > 0 ? fmt(mower.timeLost, { duration: durationLabel(meeting.hoursLost), minutes }) : mower.noTime;
      if (meeting.first) firstNote = el('p', { class: 'note' }, [el('strong', { text: lead }), ' ', note]);
      later = [mower.later, mower.laterNext][mowerReturnLine(this.state.day, meeting.visit)] ?? mower.later;
    } else if (meeting.first) {
      // The day after the siren's call the Mayor has one thing more to say, once, after her note of the day.
      const heard = meeting.neighbor === 'mayor' && mayorHeardCall(this.state);
      if (heard) {
        this.app.state = recordMayorHeard(this.state);
        this.app.save();
      }
      firstNote = el('p', { class: 'note', text: heard ? `${note} ${s.neighbor.mayor.sirenHeard}` : note });
    }
    let greeting = meeting.first ? lines.first : remark ?? later;
    if (meeting.first && today.lastDay && 'lastGreeting' in lines) greeting = lines.lastGreeting;
    if (meeting.first && meeting.neighbor === 'mail' && this.state.flags['road:mail'] && this.state.day === 3) {
      greeting = epicFlag(this.state, 'menu')
        ? line('« Vous l’avez trouvé, son dessin ? Il dessinait aussi sur mes cornets. Des petits vélos. »',
          '“Did you find his drawing? He used to draw on my cones too. Little bicycles.”')
        : line('« J’ai gardé le dernier cornet du cuistot. Il me dessinait toujours un petit vélo dessus. »',
          '“I kept the last cone the cook gave me. He always drew a little bicycle on mine.”');
    }
    this.showGreeting(portrait, lines.name, [
      el('p', { text: greeting }), firstNote,
      hasGift ? el('p', {}, [costLine(meeting.gift, undefined, '+')]) : null,
    ], () => { this.meeting = null; });
    if (hasGift) audio.play('loot');
  }

  private showChief(greeting: string | null): void {
    this.hud.inert = true;
    const close = (then?: () => void) => {
      this.chiefStation?.close(then);
      this.chiefStation = null;
      this.meeting = null;
      this.hud.inert = false;
    };
    const today = neighborDay('chief', this.state.day);
    let note = neighborNote('chief', today.note);
    // He finds the seal gone at the first visit after it was broken, and says so once.
    const noticed = greeting !== null ? recordSealMissed(this.state) : this.state;
    if (noticed !== this.state) {
      this.app.state = noticed;
      this.app.save();
      note = `${note} ${fmt(S().neighbor.chief.sealMissed, { n: sealNumber(this.state.seed) })}`;
    }
    this.chiefStation = new ChiefStation(this.overlay, greeting, note, today.lastDay, () => {
      close(() => {
        if (greeting) this.focusSearch();
        else this.hud.querySelector<HTMLButtonElement>('.loc-leave button')?.focus({ preventScroll: true });
      });
    }, () => { close(); this.leave(); });
  }

  private checkEscort(): void {
    const next = noticeChiefEscort(this.state);
    if (next === this.state) return;
    this.app.state = next;
    this.app.save();
    this.showChief(null);
  }

  private discardSearch(): void {
    if (!this.state.paidSearch) return;
    const { paidSearch: _, ...rest } = this.state;
    this.app.state = rest;
    this.app.save();
    // A paid puzzle hides the ticket, even if Hugo backs out without making a sound.
    if (canAskDance(rest) || canPostDance(rest)) this.refresh();
  }

  private search(index: number, at: { x: number; y: number }, retry?: { hint: boolean }, confirmed = false): void {
    if (this.puzzle || this.meeting || this.panel.open) return;
    const s = S();
    const saved = this.state.paidSearch;
    const start = saved ? searchOrigin(this.state, saved) : { before: this.state, heard: 0 };
    if (!start) return;
    const beforeSearch = start.before;
    const result = prepareSearch(beforeSearch, index);
    if (!result.ok) {
      const code = result.error.code;
      if (code === 'already_searched') return;
      if (code === 'disputed' || code === 'busy') {
        this.panel.show();
        return;
      }
      audio.play('deny');
      if (code === 'escorted_out') {
        this.refresh();
        this.refuse(this.stopLine);
      } else if (code === 'no_time') this.refuse(s.loc.noTime);
      else this.app.toast(s.err.generic, 'error');
      return;
    }
    if (hasViceLeftovers(this.state, this.id, index)) {
      this.showStashNote(index, s.viceLeftovers, result.value.success.loot, () => {
        const current = prepareSearch(this.state, index);
        if (current.ok) this.collect(index, current.value.success, at);
      });
      return;
    }
    const location = LOCATIONS[this.id];
    // Resuming an already-paid puzzle does not spend the search time a second time.
    if (!saved && !confirmed && !confirmConvoy(this.state, result.value.paid.hoursLeft - location.travelHours,
      () => this.search(index, at, retry, true))) return;
    const spot = location.spots[index]!;
    const puzzles: Readonly<Record<string, Puzzle>> = s.scavenge.spots[this.id];
    const names: Readonly<Record<string, string>> = s.spot[this.id];
    this.depth.settle();
    let handled = !!saved;
    const deal = searchAttemptKey(beforeSearch);
    const progress = (move: SearchMove) => {
      this.app.state = { ...this.state, paidSearch: { spot: index, attempt: deal, hoursBefore: beforeSearch.hoursLeft, move } };
      this.app.save();
    };
    const forecast = (hours: number) => this.searchForecast(hours, beforeSearch.hoursLeft);
    const updateCost = () => this.puzzle?.setForecast(forecast(this.state.hoursLeft), beforeSearch.hoursLeft - this.state.hoursLeft);
    const close = (atOnce = false): void => {
      this.puzzle?.close(atOnce);
      this.puzzle = null;
      this.updateNoiseGauge();
      this.hud.inert = false;
      this.hud.querySelector<HTMLButtonElement>(`[data-spot="${index}"]`)?.focus();
    };
    const attempt = result.value;
    const puzzle = puzzles[spot.key]!;
    // A prepared outcome predates live noise and extra turns. Keep the saved clock
    // exactly, including a partial last minute when only the return drive is left.
    let heard = start.heard;
    let strayed = false;
    const withCosts = (state: GameState): GameState => {
      // The book can be read with the drawer open, after this outcome was prepared.
      const current = bookRead(this.state) ? readBook(state) : state;
      const next = { ...makeNoise(current, heard), hoursLeft: this.state.hoursLeft };
      heard = 0;
      return strayed ? markGaugeStrayed(next) : next;
    };
    const grade = () => gradeFinish(puzzle.kind, { slipped: attempt.slipped, heard });
    const collect = (portion?: 'oneBox') => {
      close();
      const finish = grade();
      const success = attempt.graded(finish, portion, this.state.hoursLeft);
      this.collect(index, { ...success, state: withCosts(success.state) }, at, portion ? 'plain' : finish);
      this.noticeLostSearch(attempt.paid);
      this.checkEscort();
    };
    this.puzzle = new ScavengePanel(
      puzzle, names[spot.key]!, spot, heroArt(locationPlate(this.id, this.state.day), oneArmed(this.state)), spotRng(this.state.seed, this.id, spot.key, deal), puzzleLevel(this.state),
      () => collect(),
      () => {
        this.discardSearch();
        if (heard > 0 || strayed || bookRead(this.state) !== bookRead(beforeSearch) || (handled && this.state.hoursLeft !== attempt.paid.hoursLeft)) this.refresh();
        if (heard > 0) this.noticeLostSearch(attempt.paid);
        if (handled) {
          this.roomLife.disturbed(at);
          this.depth.disturb(index);
          if (!calmMotion()) this.searchDust = { ...at, age: 0 };
        }
        close();
        this.checkEscort();
      },
      () => {
        handled = true;
        this.app.state = attempt.paid;
        // A hold can be cancelled before the first move. Save the half-hour when it is paid.
        progress({ kind: 'start' });
        this.refresh();
      },
      (message, present = show => show()) => {
        if (attempt.failure.fate === 'lift') {
          this.app.state = attempt.failure;
          this.app.save();
          this.puzzle!.root.inert = true;
          goEnd(this.app, { firstTime: rememberEnding('town.lift'), playLiftCollapse: true });
          return;
        }
        this.depth.disturb(index);
        this.app.state = withCosts(attempt.failure);
        this.app.save();
        this.refresh();
        present(() => {
          const report = searchReview(beforeSearch, this.state, index, puzzle.kind);
          if (!report || !this.puzzle) return;
          const exits = {
            confirm: (home: number, proceed: () => void) => confirmConvoy(this.state, home, proceed),
            cover: () => {
              close();
              this.hideStash(index, at, true);
              this.checkEscort();
            },
            leave: () => { close(); this.leave(); },
          };
          this.puzzle.showFailure(message, again => {
            this.roomLife.disturbed(at);
            close(true);
            this.search(index, at, again, true);
          }, {
            report,
            ...exits,
            ...(report.lure && { lure: () => {
              const next = distractAfterMiss(beforeSearch, this.state, index);
              if (!next) return null;
              this.app.state = next;
              this.app.save();
              this.refresh();
              return { report: searchReview(beforeSearch, next, index, puzzle.kind)!, ...exits };
            } }),
          });
        });
      },
      amount => {
        if (amount <= 0) return;
        heard += amount;
        this.app.state = makeNoise(this.state, amount);
        this.updateNoiseGauge();
      },
      { forecast: forecast(saved ? this.state.hoursLeft : attempt.paid.hoursLeft), progress,
        initialNoise: streetNoise(this.state),
        divertedAt: divertedAt(this.state),
        light: streetLight(beforeSearch.hoursLeft),
        ...(saved && { resume: saved.move, extraMinutes: (attempt.paid.hoursLeft - this.state.hoursLeft) * 60 }),
        mowerPresent: this.id === 'shed' && neighborStatus('mower', this.state.day) === 'alive',
        takeBox: () => collect('oneBox'),
        boxContents: () => {
          // Use the roll from this attempt. Packing the moped rounds the whole load.
          const box = attempt.graded(grade(), 'oneBox', this.state.hoursLeft);
          const kept = epicFlag(this.state, 'loaded') && this.state.outing && box.state.outing
            ? mopedGain(this.state.outing.trunk, box.state.outing.trunk) : box.loot;
          return haulMarks({ kept, shells: box.shells ?? 0 });
        },
        // The Chief's detector, its board mended: the amber screen counts to ten and goes off, then it is his to take.
        // From day 3 on the one night it could serve is over, and the same place says so.
        ...(isDetectorSpot(this.id, spot.key) && { reveal: {
          lines: [s.scavenge.detector.lit, ...(comesTooLate(this.state.day) ? [s.scavenge.detector.late] : [])],
          take: s.scavenge.detector.take, sound: 'tracker_ping' as const,
        } }),
        // The till's drawer open for the second time: two boxes, and the number is what counts (core/shell-trail.ts).
        ...(this.id === 'hardware' && spot.key === 'counter' && { reveal: gaugeReveal(this.app, () => {
          // Saved as it is lost, like a fumble: it stands however the attempt ends.
          this.app.state = strayGauge(this.state);
          this.app.save();
          strayed = true;
          updateCost();
        }, () => attempt.graded(grade()).shells ?? 0) }),
        onFumble: minutes => {
          // Saved as it is lost, so it stands however the attempt ends, backing out included.
          const before = this.state.hoursLeft;
          this.app.state = loseDaylight(this.state, minutes);
          const lost = (before - this.state.hoursLeft) * 60;
          if (lost > 0) updateCost();
          return lost;
        } },
    );
    this.hud.inert = true;
    // One sheet at a time: opened again before the last one is off the room, it is that sheet, laid back.
    const leaving = this.overlay.querySelector('.scavenge.put-away');
    leaving?.remove();
    if (leaving) this.puzzle.root.classList.add('again');
    // Another try comes after the report of the last one, which has just left the room.
    else if (retry) this.puzzle.root.classList.add('turned');
    this.overlay.append(this.puzzle.root);
    this.updateNoiseGauge();
    if (retry) this.puzzle.start();
    this.puzzle.focus(retry?.hint);
  }

  /** The line at the foot of the room may already say why: it is that line which answers then, and the words are not said twice at once. */
  private refuse(words: string): void {
    const notice = this.hud.querySelector<HTMLElement>('.place-notice');
    if (!notice?.offsetParent || notice.textContent !== words) {
      this.app.toast(words, 'error');
      return;
    }
    const lit = { color: '#ff9a7c' };
    notice.animate(calmMotion() ? [lit, lit, {}]
      : [{ ...lit, translate: '0 0' }, { ...lit, translate: '-6px 0' }, { ...lit, translate: '5px 0' }, { ...lit, translate: '-2px 0' }, { translate: '0 0' }],
    { duration: calmMotion() ? 700 : 420, easing: 'ease-out' });
  }

  /** Says so when the noise since `before` has just cost this visit a search. */
  private noticeLostSearch(before: GameState): void {
    if (searchesLostToNoise(this.state, this.id) > searchesLostToNoise(before, this.id)) this.app.toast(S().streetNoise.heard, 'error');
  }

  /** The street-noise gauge: one dot per noise towards the next lost search, and the searches already lost. */
  private updateNoiseGauge(): void {
    if (this.puzzle) this.puzzle.hearStreet(streetNoise(this.state), () => this.drawNoiseGauge());
    else this.drawNoiseGauge();
  }

  private drawNoiseGauge(): void {
    const s = S().streetNoise;
    const state = this.state;
    const lost = searchesLostToNoise(state, this.id);
    const filled = streetNoise(state) % NOISE_PER_LOST_SEARCH;
    const lostLine = lost > 0 ? fmt(s.lost, { n: lost }) : null;
    const warning = filled === NOISE_PER_LOST_SEARCH - 1 && !this.stop ? s.nextLoss : '';
    const room = !this.puzzle && desktopPlace?.matches;
    this.gauge.title = room ? '' : s.hint;
    this.sound.dataset.hint = s.hint;
    this.gauge.replaceChildren(s.label,
      el('b', { text: '●'.repeat(filled) + '○'.repeat(NOISE_PER_LOST_SEARCH - filled) }),
    );
    if (lostLine) this.gauge.append(el('small', { text: lostLine }));
    if (warning) this.gauge.append(el('small', { class: 'noise-warning', text: warning }));
    this.gauge.setAttribute('role', 'status');
    this.gauge.setAttribute('aria-label', [`${s.label} ${filled}/${NOISE_PER_LOST_SEARCH}`, lostLine, warning].filter(Boolean).join(' · '));
    const host = this.puzzle?.root.querySelector('.salvage-photo, .vachette-cost') ?? (desktopPlace?.matches ? this.sound : this.readouts);
    if (this.gauge.parentNode !== host) host.prepend(this.gauge);
  }

  private collect(index: number, result: SearchOutcome, at: { x: number; y: number }, finish: Finish = 'plain'): void {
    const carried = epicFlag(result.state, 'loaded') && this.state.outing && result.state.outing
      ? mopedGain(this.state.outing.trunk, result.state.outing.trunk) : null;
    const foundCrossbow = !caseOpened(this.state) && caseOpened(result.state);
    const foundDetector = !hasDetector(this.state) && hasDetector(result.state);
    const foundSiren = !hasSiren(this.state) && hasSiren(result.state);
    // Gérard was still at his bench when this lot was taken, and has counted it.
    const pencilled = mechanicInvoice(result.state).supplies > mechanicInvoice(this.state).supplies;
    // The shells of his locker he counts one by one before the stroke: they will be named on his slip.
    const counted = mechanicShellsBilled(result.state) > mechanicShellsBilled(this.state);
    this.roomLife.disturbed(at);
    audio.play('rummage');
    const find = searchFind(this.state, result.state, carried ?? result.loot, result.shells ?? 0);
    const found = find?.item === 'shells' ? 'loot' : lootSfx(find ? { [find.item]: 1 } : result.loot);
    if (found) this.app.playSceneCue(found, 380);
    this.app.state = result.state;
    this.app.save();
    this.refresh();
    this.hud.querySelector<HTMLButtonElement>(`[data-spot="${index}"]`)?.focus({ preventScroll: true });
    if (!calmMotion()) {
      this.searchDust = { ...at, age: 0 };
      this.depth.collect(index);
    }
    const pencil = () => this.app.toast(counted ? S().shellTrail.garage.count : line('Un trait de crayon de plus sur le carbone.', 'One more pencil stroke through the carbon copy.'));
    // Over the reveal card it would cover the title: Gérard's pencil is heard once the card is put away.
    if (pencilled && !foundCrossbow) pencil();
    if (foundDetector) {
      // No word on what it is for: the tag said whose it is, and Hugo opens the account himself.
      void audio.prepareSample('vo_detector_promise').then(() => {
        if (this.hud.isConnected && this.app.state?.where === this.id) say('vo_detector_promise', { interrupt: true });
      });
      return;
    }
    if (foundSiren) {
      // No line telling what to do with it: the box, the notice under its lid, and what Hugo makes of it.
      openSirenFind(this.app, () => this.hud.querySelector<HTMLButtonElement>('.loc-leave button')?.focus({ preventScroll: true }));
      return;
    }
    if (foundCrossbow) {
      revealCase(this.app, assetUrl('plate_crossbow'), () => {
        if (pencilled) pencil();
        this.hud.querySelector<HTMLButtonElement>('.loc-leave button')?.focus({ preventScroll: true });
      });
      return;
    }
    // A clean finish says so, so the top of the range reads as earned rather than lucky.
    const clean = finish === 'clean' ? el('small', { class: 'loot-clean', text: S().scavenge.cleanJob }) : null;
    if (found) {
      const supplies = describeCost(result.loot);
      const shells = result.shells ? `${result.shells} ${S().shells.name.toLowerCase()}` : '';
      const packed = carried && supplies ? describeCost(carried) || '0' : '';
      const kept = packed ? S().encounter.arrival.withMoped + ' · ' + packed : '';
      const thought = findLine(find);
      this.lootAnnouncement.textContent = [line('Trouvé', 'Found'), supplies, kept, shells, clean?.textContent, thought].filter(Boolean).join(' · ');
      const details = el('div', { class: 'find-details' }, [
        packed ? line('Trouvé ', 'Found ') : null,
        supplies ? costLine(result.loot, undefined, '+') : null,
        result.shells ? shellChip(`+${result.shells}`) : null,
        carried && packed ? el('div', { class: 'loot-packed' }, [
          S().encounter.arrival.withMoped + ' ', packed === '0' ? ' +0' : costLine(carried, undefined, '+'),
        ]) : null, clean,
        thought ? el('span', { class: 'find-thought', text: thought }) : null,
      ]);
      const pop = el('div', { class: 'loot-pop' }, [
        find ? findPortrait(find.item) : null, details,
      ]);
      if (!calmMotion()) pop.style.animationDuration = thought ? '3s' : '2s';
      this.frame.querySelector('.loot-pop')?.remove();
      this.frame.append(pop);
      window.setTimeout(() => pop.remove(), thought ? 3600 : 2600);
    }
  }

  /** The bolts alone once the case is opened; the crossbow and what is left of them once it is out of its seal; none yet without the case. */
  private crossbowChip(): HTMLElement | null {
    const chip = crossbowChip(this.state);
    if (!chip) return null;
    const text = chip.kind === 'bolts'
      ? fmt(line('{n} {n:carreau|carreaux} · pas d’arbalète', '{n} {n:bolt|bolts} · no crossbow'), { n: chip.bolts })
      : chip.kind === 'crossbowOnly' ? line('Arbalète · pas de carreaux', 'Crossbow · no bolts')
      : chip.bolts > 0 ? fmt(line('Arbalète · {n} {n:carreau|carreaux}', 'Crossbow · {n} {n:bolt|bolts}'), { n: chip.bolts })
      : line('Arbalète · plus de carreaux', 'Crossbow · no bolts left');
    return el('span', { class: 'equipment-chip', text, title: S().scavenge.crossbow.name });
  }

  private leave(): void {
    const result = leaveLocation(this.state);
    if (!result.ok) return;
    const { state } = result.value;
    audio.play('car_door');
    const ignitionAt = this.app.time + 0.35;
    const s = S();
    this.app.state = state;
    this.app.save();
    if (state.encounter) {
      // Seen from the wheel before anything is said: there is time to take it in.
      goTravel(this.app, { plate: roadPlate(state), approach: 'ambush', title: s.encounter.road.title, sub: s.encounter.road.ahead, ignitionAt, next: () => goAmbush(this.app) });
    } else goHomeStretch(this.app, { ignitionAt });
  }

  update(dt: number): void {
    const open = this.finds.find(find => find.open);
    if (open) {
      open.update(dt);
      return;
    }
    this.chiefStation?.update(dt);
    this.mechanicVisit?.update(dt);
    if (!this.puzzle && !this.meeting && !this.chiefStation && !this.panel.open && !this.hud.inert && !this.depth.reading) {
      const still = calmMotion();
      if (!still) this.streetTime += dt;
      this.roomLife.update(dt, this.app.pointer, still);
      this.depth.update(dt, still);
    } else this.depth.settle();
    this.puzzle?.update(dt);
    this.panel.update(dt);
    if (this.searchDust) {
      this.searchDust.age += dt;
      if (this.searchDust.age >= SEARCH_DUST_SECONDS) this.searchDust = null;
    }
  }

  onHelpOpen(): void {
    // A puzzle can retain pointer capture after the modal takes focus.
    // Cancel its gesture before a release can lift a piece or take a shot.
    this.puzzle?.releaseGesture();
  }

  onBlur(): void {
    this.hud.classList.remove('show-keys');
    this.chiefStation?.pause();
    this.mechanicVisit?.pause();
    this.panel.onBlur();
    this.puzzle?.pauseCourse();
  }

  exit(): void {
    this.stopFitting?.();
    this.depth.close();
    window.removeEventListener('pointermove', this.nearThings);
    this.app.canvas.removeEventListener('pointerdown', this.closeStocks);
    desktopPlace?.removeEventListener('change', this.reflow);
    this.puzzle?.close(true);
    for (const find of this.finds) find.close();
    this.chiefStation?.close();
    this.mechanicVisit?.close();
    this.panel.hide();
  }

  /** The place as it is, or as the close view of one of its finds draws it again. */
  render(ctx: CanvasRenderingContext2D, close?: FindView): void {
    if (this.outside) return;
    drawPlate(ctx, locationPlate(this.id, this.state.day), { oneArmed: oneArmed(this.app.state) });
    streetWindow(ctx, this.id, this.state, calmMotion() ? 0 : this.streetTime);
    this.depth.surfaces(ctx, this.state.day, this.state.locations[this.id]);
    for (const kind of findsAt(this.state)) drawEpicFind(ctx, this.state, kind, close?.kind === kind ? close : undefined);
    this.depth.fixtures(ctx);
    this.roomLife.draw(ctx, calmMotion());
    // Painted to be seen across the room: leaning over the tracks beside them would show the brush.
    if (!close) drawFlowers(ctx, this.state);
    drawSpare(ctx, this.state);
    const dusk = 1 - this.state.hoursLeft / DAY_HOURS;
    ctx.fillStyle = `rgba(40, 30, 90, ${Math.max(0, dusk - 0.55) * 0.5})`;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    this.drawSearchDust(ctx);
    if (!close) this.depth.foreground(ctx, dusk, calmMotion());
  }

  private drawSearchDust(ctx: CanvasRenderingContext2D): void {
    const dust = this.searchDust;
    if (!dust || calmMotion()) return;
    const art = sprite('fx_dust');
    if (!art) return;
    ctx.save();
    for (const [index, direction] of [-1, 1, -0.33].entries()) {
      const progress = (dust.age - index * 0.09) / 0.6;
      if (progress <= 0 || progress >= 1) continue;
      const w = 27 + 53 * progress;
      const h = w * art.h / art.w;
      const x = dust.x + direction * (18 + 29 * progress);
      const y = dust.y + 6 - (5 + 21 * progress);
      ctx.globalAlpha = smoothstep(0, 0.17, progress) * (1 - progress) ** 1.45 * 0.72;
      ctx.drawImage(art.img, x - w / 2, y - h / 2, w, h);
    }
    ctx.restore();
  }

  private roomActive(): boolean {
    return !this.hud.inert && !this.meeting && !this.puzzle && !this.panel.open && !this.depth.reading
      && !this.finds.some(find => find.open) && !document.querySelector('dialog[open]');
  }

  private readonly closeStocks = (): boolean => {
    const stash = this.hud.querySelector<HTMLDetailsElement>('.stash[open]');
    if (!stash) return false;
    stash.open = false;
    this.stashOpen = false;
    return true;
  };

  onKeyUp(code: string): void {
    if (code === 'AltLeft' || code === 'AltRight') this.hud.classList.remove('show-keys');
  }

  onKeyDown(code: string, event: KeyboardEvent): void {
    if (this.state.phase === 'lost' || this.depth.reading) return;
    if (this.puzzle) {
      this.puzzle.onKeyDown(event);
      return;
    }
    if (this.panel.onKeyDown(code, event) || !this.roomActive() || event.defaultPrevented || event.repeat ||
      event.ctrlKey || event.metaKey || event.isComposing) return;
    if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.matches('input,textarea,select'))) return;
    if (code === 'Escape') {
      if (this.sound.getAttribute('aria-expanded') === 'true') this.sound.setAttribute('aria-expanded', 'false');
      else if (this.concealing) this.toggleConceal();
      else if (this.closeStocks()) event.preventDefault();
      return;
    }
    if (event.key.toUpperCase() === dayKey('supplies') && !event.altKey) return this.toggleSupplies();
    if (!desktopPlace?.matches) return;
    if (code === 'AltLeft' || code === 'AltRight') {
      event.preventDefault();
      this.closeStocks();
      this.hud.classList.add('show-keys');
      return;
    }
    if (event.key.toUpperCase() === dayKey('boot') && !event.altKey) {
      event.preventDefault();
      this.hud.querySelector<HTMLElement>('.stash summary')?.click();
      return;
    }
    const digit = digitShortcut(event);
    if (!digit || event.altKey && code.startsWith('Numpad')) return;
    const i = (Number(digit) + 9) % 10;
    const button = this.hud.querySelector<HTMLButtonElement>(`.place-point[data-line="${i}"]:enabled`);
    if (!button || button.getAttribute('aria-disabled') === 'true') return;
    event.preventDefault();
    this.closeStocks();
    this.hud.classList.remove('show-keys');
    button.focus({ preventScroll: true });
    button.click();
  }
}
