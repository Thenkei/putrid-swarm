// The morning after: what the night cost, told by the yard itself.

import { stoveOnPorch } from '../core/stove';
import { epicFlag, markEpic, MOON_NIGHT, packTrail, wreckSector } from '../core/epics';
import { familyTyres } from '../core/moon-family';
import { noteWhenOpened } from './scene-evidence';
import { kitchenDoor } from './kitchen-bolts';
import { cassetteOnDesk } from './vhs-ejection';
import { gardenAftermath } from '../render/garden-scenery';
import { gardenDawn } from '../core/garden-escort';
import { BARRICADE, HOUSE_MAX_HP } from '../core/data/devices';
import { weekdayOf } from '../core/calendar';
import { chapterWaiting } from '../core/chapters';
import { morningPicture, type Picture } from '../core/pictures';
import { mechanicOwed, pinnedInvoice } from '../core/mechanic-invoice';
import { whistleInGrass } from '../core/chief-whistle';
import { prepareWhistlePaintings } from './chief-whistle';
import { bossOfNight, neighborsStopped, startNextDay } from '../core/game';
import { sectorOf } from '../core/map';
import { silentTraps } from '../core/yard';
import { shellStage, shellsOf } from '../core/shells';
import type { DefenseTake } from '../core/cassette';
import type { Cell, GameState, NightHighlight, SectorId } from '../core/types';
import { SECTOR_IDS } from '../core/types';
import { STAGE_H, type App, type Pointer, type Scene } from '../engine/app';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { S, fmt, line } from '../engine/i18n';
import { THRESHOLDS } from '../house-layout';
import { applyDayGrade, calmMotion } from '../render/lighting';
import { MorningGarden } from '../render/morning-garden';
import { smoothstep } from '../render/noise';
import { SUNRISE_LIT_AT, SUNRISE_SECONDS } from '../render/sunrise';
import { cameraView, dayDeviceVisual, drawWorld, prepareWorld, type View, type WorldFrame } from '../render/world';
import { drawPlate, oneArmed } from './common';
import { CassettePlayer } from './cassette';
import { invoiceDetail } from './mechanic-invoice';
import { chiefReport } from '../core/chief-report';
import { chiefReportDetail } from './seal-rack';
import { goChapter, goDay } from './flow';

/** Cells around the highlighted spot that the inspection view rings, so it is found at a glance. */
const SPOT_RADIUS = 1.2;
const INSPECT_IN = 0.64;
const INSPECT_OUT = 0.46;
const INSPECT_PAN = 0.38;

interface YardInspection {
  readonly sector: SectorId;
  readonly spot: Cell;
  readonly label: string;
  readonly detail: string;
  readonly deviceId?: number;
}

export class MorningScene implements Scene {
  private time = 0;
  private garden!: MorningGarden;
  /** The garden as the nights played so far have left it. */
  private picture: Picture = morningPicture(1);
  private cassette: CassettePlayer | null = null;
  private inspecting = false;
  private inspectionProgress = 0;
  private inspection: { view: View; overview: View; frame: WorldFrame } | null = null;
  private inspectFrom: View | null = null;
  private inspectCut: HTMLCanvasElement | null = null;
  private inspectPan = 1;
  private inspectControl: HTMLButtonElement | null = null;
  private readonly inspectLabel = el('span', { class: 'morning-inspect-label' });
  private inspectCaption!: HTMLElement;

  constructor(private readonly app: App, private readonly dawnAge = SUNRISE_SECONDS) {}

  private get state(): GameState {
    if (!this.app.state) throw new Error('MorningScene needs a running game');
    return this.app.state;
  }

  enter(): void {
    audio.setAmbience('day');
    audio.setMusic('morning');
    const s = S();
    const state = this.state;
    const report = state.lastNight;
    const night = report?.night ?? state.day;
    const trail = packTrail(state);
    this.garden = new MorningGarden(night, Math.max(SUNRISE_LIT_AT, this.dawnAge), trail);
    this.picture = morningPicture(night, { stopped: neighborsStopped(state), pack: trail !== undefined, armless: oneArmed(state) });
    this.inspectCaption = el('aside', { class: 'morning-inspect-caption' }, [this.inspectLabel,
      el('button', { class: 'btn', text: s.morning.back, onClick: () => this.closeInspection(true) }),
    ]);
    this.inspectCaption.id = 'morning-inspection';
    this.inspectCaption.hidden = true;
    this.inspectLabel.setAttribute('role', 'status');
    const kills = report ? Object.values(report.kills).reduce((sum, n) => sum + (n ?? 0), 0) : 0;

    // The neighbour of the night: beaten, or gone home at first light.
    const boss = bossOfNight(night);
    const invoice = pinnedInvoice(state);
    const whistle = whistleInGrass(state);
    let bossLine = boss ? (report?.bossDefeated === boss ? s.neighbor[boss].defeated : s.neighbor[boss].escaped) : s.morning.quiet;
    if (invoice) {
      bossLine = report?.bossDefeated === 'mechanic'
        ? line('Le palan est à terre. Un feuillet gras tient aux planches par un seul clou.', 'The hoist lies on its side. A single nail holds a greasy slip to the boards.')
        : line('Le Dépanneur est reparti à l’aube. Il a laissé un feuillet sur les planches.', 'The Mechanic left at dawn. He left a slip nailed to the boards.');
    } else if (boss === 'mechanic' && report?.bossDefeated === 'mechanic' && !mechanicOwed(state)) {
      // Nothing was ever billed, so there is no bill on the hoist to speak of.
      bossLine = line('Le palan est à terre. Pas de facture : il n’avait rien à vous compter.', 'The hoist is down. No bill: he had nothing to charge you for.');
    }
    if (whistle) {
      prepareWhistlePaintings();
      const sector = s.sector[sectorOf(Math.floor(whistle.x), Math.floor(whistle.y))];
      bossLine = line(`${sector} · Là où le Chef est tombé, son sifflet accroche la lumière.`,
        `${sector} · The Chief’s whistle catches the light where he fell.`);
    }

    const silent = silentTraps(state).length;
    const row = (label: string, value: string, tone: '' | 'bad' | 'good' | 'warn' = ''): HTMLElement => el('tr', {}, [el('td', { text: label }), el('td', { class: tone, text: value })]);
    const rows = [
      row(s.morning.kills, String(kills), 'good'),
      ...(report?.indoorKills ? [row(s.morning.indoorKills, String(report.indoorKills))] : []),
      // What is left in the shotgun, and what the night took: the count the next night starts from.
      row(s.morning.shells, `${shellsOf(state)}${report?.shellsFired ? `  (−${report.shellsFired})` : ''}`, shellStage(shellsOf(state)) === 'plenty' ? '' : 'warn'),
      row(s.morning.autoTriggers, String(report?.autoTriggers ?? 0)),
      row(s.morning.triggers, String(report?.triggers ?? 0)),
      row(s.morning.breaches, String(report?.breaches ?? 0), (report?.breaches ?? 0) > 0 ? 'bad' : 'good'),
      row(s.morning.devices, String(report?.devicesBroken ?? 0), (report?.devicesBroken ?? 0) > 0 ? 'bad' : 'good'),
      // Working traps nobody walked into: the yard marks which ones, the day after.
      ...(silent > 0 ? [row(s.morning.silent, String(silent), 'warn')] : []),
      row(s.morning.house, `${state.yard.houseHp} / ${HOUSE_MAX_HP}${report && report.houseDamage > 0 ? `  (−${report.houseDamage})` : ''}`, report && report.houseDamage > 0 ? 'bad' : 'good'),
      ...SECTOR_IDS.map((sector) => {
        const barricade = state.yard.barricades[sector];
        const lost = report?.barricadeDamage[sector] ?? 0;
        const max = BARRICADE.maxHp[barricade.level];
        const label = fmt(s.day.door, { sector: s.sector[sector] });
        const detail = `${barricade.hp} / ${max}${lost > 0 ? `  (−${lost})` : ''}`;
        const threshold = THRESHOLDS[sector];
        const button = el('button', { class: 'morning-door-link', text: label, data: { sector },
          onClick: () => this.inspect({ sector, spot: { x: threshold.gx, y: threshold.gy }, label, detail }, button) });
        button.setAttribute('aria-controls', this.inspectCaption.id);
        button.setAttribute('aria-expanded', 'false');
        const before = Math.min(max, barricade.hp + lost);
        const track = el('span', { class: 'morning-door-track' }, [
          el('i', { class: 'previous', style: { width: `${before / max * 100}%` } }),
          el('i', { class: 'remaining', style: { width: `${barricade.hp / max * 100}%` } }),
        ]);
        if (lost > 0) {
          track.classList.add('damaged');
          track.style.setProperty('--door-before', `${before / max * 100}%`);
        }
        track.setAttribute('aria-hidden', 'true');
        return el('tr', {}, [el('th', {}, [button]), el('td', { class: barricade.hp <= 0 ? 'bad' : lost > 0 ? 'warn' : '', text: detail }, [track])]);
      }),
    ];

    // A chapter waiting for this morning comes before anything else: a camera gone dark, someone in the shed.
    const chapter = chapterWaiting(state);
    const dark = chapter !== null ? report?.cameraLost ?? null : null;
    if (dark) rows.push(row(fmt(s.night.cam, { i: String(SECTOR_IDS.indexOf(dark) + 1).padStart(2, '0'), name: s.sector[dark] }), s.morning.signal, 'bad'));
    const card = el('div', { class: `card report${chapter ? ' tight' : ''}` }, [
      el('h2', { text: s.morning.title }),
      // The morning belongs to the day that is about to start: its number and its weekday, then the night behind it.
      el('p', { text: `${fmt(s.day.day, { n: state.day + 1, weekday: s.weekday[weekdayOf(state.day + 1)] })} — ${fmt(s.morning.survived, { n: night })}` }),
      // Rows and notes scroll under the action row, so a long chapter note never pushes its button off the card.
      el('div', { class: 'report-body' }, [
        el('table', {}, rows),
        el('p', { class: 'note', text: bossLine }),
        chapter ? el('p', { class: 'note alarm', text: s.chapter[chapter].note }) : null,
      ]),
      el('div', { class: 'actions' }, [el('button', { class: 'btn btn-primary', text: chapter ? s.chapter[chapter].go : fmt(s.morning.next, { n: state.day + 1 }), onClick: () => this.next() })]),
    ]);
    this.app.ui.append(card, this.inspectCaption);
    const letters = el('div', { class: 'morning-mail' });
    if (invoice) letters.append(invoiceDetail(invoice).detail);
    // Beside the whistle where he fell, or at the gate he left by: the report on the crossbow he came for.
    const sealReport = chiefReport(state);
    if (sealReport) letters.append(chiefReportDetail(sealReport).detail);
    if (night === 2 && epicFlag(state, 'bolts')) letters.append(noteWhenOpened(this.app, el('details', { class: 'morning-letter postal-paper' }, [
      el('summary', { text: line('Montant de la porte d’entrée', 'Front doorframe') }),
      el('div', { class: 'bolts-after' }, [kitchenDoor(true).door]),
      el('p', { text: line('Les deux pênes sont toujours dans leurs gâches.', 'Both bolts are still seated in their keepers.') }),
    ]), 'boltsSeated'));
    if (night === 4 && epicFlag(state, 'vhsPlayed')) letters.append(noteWhenOpened(this.app, el('details', { class: 'morning-letter postal-paper' }, [
      el('summary', { text: line('Cassette éjectée', 'Ejected cassette') }), cassetteOnDesk(),
      el('p', { text: line('La bande dépasse encore du lecteur. Dernière lecture ', 'The tape still sticks out of the VCR. Last play ') + epicFlag(state, 'vhsScore') + ' pts.' }),
    ]), 'spentTape'));
    // Three bicycles went by in the night's margin: people, days before the full moon.
    if (familyTyres(night)) letters.append(el('details', { class: 'morning-letter postal-paper' }, [
      el('summary', { text: line('Sur le chemin', 'On the lane') }),
      el('p', { text: line('Trois traces de vélo longent la clôture et filent vers le bois. Deux grandes, une petite.', 'Three bicycle tracks run along the fence and off towards the woods. Two large, one small.') }),
    ]));
    if (trail) {
      const account = trail === 'woodland' ? line('Sous les fils vides, deux grandes pistes encadrent celle du petit. Les pas des rôdeurs s’arrêtent à la lisière.', 'Beneath the empty line two large tracks flank the cub’s trail. The stragglers’ tracks stop at the wood.')
        : line('Le drap a été rentré. La petite piste se perd sous les feuilles.', 'The sheet is in. The cub’s trail vanishes under the leaves.');
      letters.append(noteWhenOpened(this.app, el('details', { class: 'morning-letter postal-paper' }, [
        el('summary', { text: line('Traces dans la boue', 'Tracks in the mud') }),
        el('p', { text: account }),
      ]), trail));
    }
    const acrossTheStreet = gardenDawn(state, night);
    if (acrossTheStreet) {
      const windowView = el('canvas');
      windowView.width = 900; windowView.height = 390;
      gardenAftermath(windowView, acrossTheStreet === 'home');
      letters.append(noteWhenOpened(this.app, el('details', { class: 'morning-letter postal-paper' }, [
        el('summary', { text: line('La fenêtre d’en face', 'Across the street') }),
        windowView,
        el('p', { text: acrossTheStreet === 'home' ? line('Un cendrier sur le rebord. « Bien reçu, ducon. »', 'An ashtray on the sill. “Got it, asshole.”')
          : acrossTheStreet === 'fled' ? line('Le volet est resté fermé. Il a dû passer la nuit à l’abri.', 'The shutter stayed closed. He must have spent the night in shelter.')
          : line('Son portillon est resté ouvert. Personne n’est passé le fermer.', 'His wicket stayed open. Nobody came by to close it.') }),
      ]), acrossTheStreet === 'home' ? 'sill' : acrossTheStreet === 'fled' ? 'shutter' : 'openWicket'));
    }
    if (report?.letterDelivered === true) {
      const clock = line('7 h 12', '7:12');
      const [before, after] = s.registeredLetter.complaint.split(clock);
      const complaint = el('details', { class: 'morning-letter postal-paper registered-complaint' }, [
        el('summary', { text: s.registeredLetter.open }),
        el('div', { class: 'complaint-sheet' }, [
          el('p', { text: s.registeredLetter.postmark }),
          el('blockquote', {}, after === undefined ? [s.registeredLetter.complaint] : [
            before, el('u', { class: 'complaint-hour', text: clock }), after,
          ]),
        ]),
      ]);
      complaint.addEventListener('toggle', () => {
        if (!complaint.open || !complaint.isConnected) return;
        audio.play('letter_fold', .62);
        if (epicFlag(this.state, 'readComplaint')) return;
        this.app.state = markEpic(this.state, 'readComplaint');
        this.app.save();
      });
      letters.append(complaint);
    }
    if (letters.childElementCount) this.app.ui.append(letters);
    // Reinforced doors badly hit make figures long enough to fold the labels beside them: set tighter, it all fits.
    const body = card.querySelector<HTMLElement>('.report-body');
    if (body && body.scrollHeight > body.clientHeight) card.classList.add('tight');
    // Still too long once tightened: fade the last line until it is scrolled into view.
    const fadeUnread = () => body?.classList.toggle('scrolls', body.scrollTop + body.clientHeight < body.scrollHeight - 2);
    fadeUnread();
    body?.addEventListener('scroll', fadeUnread, { passive: true });
    // On the scene, not in the report: a chapter morning already fills the card to its last line.
    const highlight = state.morningTape?.defense ?? report?.highlight;
    const headline = highlight ? this.headline(highlight) : null;
    if (headline) this.app.ui.append(headline);
  }

  private headline(highlight: NightHighlight | DefenseTake): HTMLElement | null {
    const s = S();
    const yard = this.state.yard;
    const device = 'deviceId' in highlight ? yard.devices.find(d => d.id === highlight.deviceId) : undefined;
    const sector = 'sector' in highlight ? highlight.sector : device && sectorOf(device.x, device.y);
    if (!sector) return null;
    const spot = device ? { x: device.x + .5, y: device.y + .5 } : { x: THRESHOLDS[sector].gx, y: THRESHOLDS[sector].gy };
    const label = device ? `${s.sector[sector]} · ${s.device[device.type].name}` : s.sector[sector];
    const detail = highlight.kind === 'catch' ? fmt(s.morning.caught, { n: highlight.kills }) : s.morning[highlight.kind];
    const target: YardInspection = { sector, spot, label, detail, ...(device && { deviceId: device.id }) };
    const button = el('button', { class: 'btn', text: s.morning.inspect, onClick: () => this.inspect(target, button) });
    button.setAttribute('aria-controls', 'morning-inspection');
    button.setAttribute('aria-expanded', 'false');
    if (this.state.morningTape) {
      this.cassette = new CassettePlayer(this.state.morningTape, highlight.kind === 'defense' ? highlight.feed : sector, !this.state.flags['birthdayTapeSeen'], () => {
        this.app.state = { ...this.state, flags: { ...this.state.flags, birthdayTapeSeen: 1 } };
        this.app.save();
      }, () => {
        if (this.inspectControl !== button) this.inspect(target, button);
        button.focus();
      });
      this.app.ui.append(this.cassette.root);
    }
    return el('div', { class: 'card morning-headline' }, [el('div', {}, [el('strong', { text: label }), el('div', { text: detail })]), this.cassette?.launch, button]);
  }

  private inspect(target: YardInspection, button: HTMLButtonElement): void {
    if (button === this.inspectControl) {
      this.closeInspection(false);
      return;
    }
    const still = calmMotion();
    const from = this.inspection && this.inspectionProgress > .04 && !still ? this.inspectView() : null;
    this.inspectControl?.setAttribute('aria-expanded', 'false');
    this.inspectControl = button;
    button.setAttribute('aria-expanded', 'true');
    const { sector, spot, deviceId } = target;
    const yard = this.state.yard;
    const view = cameraView(sector, { x: 20, y: 28, w: 766, h: STAGE_H - 56 }, 1.2);
    // The two isometric sides are distinct paintings. Retain the actual displayed shot across the turn.
    this.inspectCut = from && (from.rot !== view.rot || this.inspectCut) ? this.captureInspection(view) : null;
    this.inspection = {
      view: { ...view, cx: spot.x, cy: spot.y },
      overview: view,
      frame: {
        time: 0,
        night: false,
        laundrySheet: this.state.day + 1 === MOON_NIGHT,
        mopedWreck: wreckSector(this.state),
        porchStove: stoveOnPorch(this.state),
        pinnedInvoice: pinnedInvoice(this.state)?.sector,
        fallenWhistle: whistleInGrass(this.state),
        packTrail: packTrail(this.state),
        carPresent: true,
        houseHpRatio: yard.houseHp / HOUSE_MAX_HP,
        barricades: yard.barricades,
        decals: yard.decals,
        enemies: [],
        particles: [],
        devices: yard.devices.map(d => dayDeviceVisual(d, d.id === deviceId)),
        doorHighlight: deviceId === undefined ? sector : null,
        inspectionSpot: spot,
      },
    };
    prepareWorld(view, this.inspection.view);
    this.inspectFrom = from?.rot === view.rot && !this.inspectCut ? from : null;
    this.inspectPan = this.inspectFrom || this.inspectCut ? 0 : 1;
    this.inspecting = true;
    this.inspectLabel.textContent = `${target.label} · ${target.detail}`;
    this.inspectCaption.hidden = false;
  }

  private captureInspection({ x, y, w, h }: View): HTMLCanvasElement | null {
    const copy = document.createElement('canvas');
    const ratio = this.app.pixelRatio;
    copy.width = Math.round(w * ratio);
    copy.height = Math.round(h * ratio);
    const ctx = copy.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(this.app.canvas, x * ratio, y * ratio, w * ratio, h * ratio, 0, 0, copy.width, copy.height);
    return copy;
  }

  private closeInspection(restoreFocus: boolean): void {
    const button = this.inspectControl;
    this.inspectControl = null;
    this.inspecting = false;
    this.inspectCaption.hidden = true;
    button?.setAttribute('aria-expanded', 'false');
    if (restoreFocus) button?.focus({ preventScroll: true });
  }

  private inspectView(): View {
    const { view, overview } = this.inspection!;
    const progress = calmMotion() ? 1 : this.inspectionProgress;
    const pan = this.inspectFrom ? 1 - smoothstep(0, 1, this.inspectPan) : 0;
    const enter = (1 - smoothstep(0, 1, progress)) * (1 - pan);
    const from = this.inspectFrom ?? overview;
    return { ...view,
      cx: view.cx + (overview.cx - view.cx) * .24 * enter + (from.cx - view.cx) * pan,
      cy: view.cy + (overview.cy - view.cy) * .24 * enter + (from.cy - view.cy) * pan,
      zoom: view.zoom - .23 * enter + (from.zoom - view.zoom) * pan,
    };
  }

  /** On to the day — or to the chapter this morning is waiting for. */
  private next(): void {
    const chapter = chapterWaiting(this.state);
    if (chapter) {
      goChapter(this.app, chapter);
      return;
    }
    this.app.state = startNextDay(this.state);
    this.app.save();
    goDay(this.app);
  }

  update(dt: number): void {
    this.time += dt;
    this.cassette?.update(dt);
    this.inspectPan = Math.min(1, this.inspectPan + dt / INSPECT_PAN);
    if (this.inspectPan === 1) this.inspectCut = null;
    this.inspectionProgress = this.inspecting
      ? Math.min(1, this.inspectionProgress + dt / INSPECT_IN)
      : Math.max(0, this.inspectionProgress - dt / INSPECT_OUT);
  }

  exit(): void { this.cassette?.stopSound(); }

  private painting(ctx: CanvasRenderingContext2D, still: boolean, alpha = 1): void {
    const plate = { zoom: 1.03 + (still ? 0 : 0.04 * smoothstep(0, 12, this.time)), focusX: 0.1, focusY: 0.5 };
    const bounds = drawPlate(ctx, this.picture, { ...plate, alpha });
    if (bounds) {
      ctx.save(); ctx.globalAlpha = alpha;
      this.garden.draw(ctx, bounds, this.time, still);
      ctx.restore();
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    const still = calmMotion();
    this.painting(ctx, still);
    const progress = still ? Number(this.inspecting) : this.inspectionProgress;
    if (!this.inspection || progress <= 0) return;
    const { view, frame } = this.inspection;
    const visibility = smoothstep(0.04, 0.39, progress);
    if (visibility <= 0) return;
    const marker = still ? 1 : smoothstep(.5, 1, progress) * smoothstep(.42, 1, this.inspectPan);
    drawWorld(ctx, this.inspectView(), { ...frame, time: this.time, hoverRadius: SPOT_RADIUS * marker });
    applyDayGrade(ctx, view, .46);
    if (visibility < 1) {
      // Dissolve from the same painting inside the inspection rectangle. The
      // world draws its own alpha layers, so the dissolve belongs over the shot.
      ctx.save();
      ctx.beginPath();
      ctx.rect(view.x, view.y, view.w, view.h);
      ctx.clip();
      this.painting(ctx, still, 1 - visibility);
      ctx.restore();
    }
    if (!still && this.inspectCut) {
      // Dip the picture at the cut so opposite views of the roof never overlay each other.
      const leaving = this.inspectPan < .5;
      const shade = leaving ? smoothstep(0, .5, this.inspectPan) : 1 - smoothstep(.5, .96, this.inspectPan);
      const opacity = this.inspecting ? 1 : visibility;
      ctx.save();
      if (leaving) {
        ctx.globalAlpha = opacity;
        ctx.drawImage(this.inspectCut, view.x, view.y, view.w, view.h);
      }
      ctx.globalAlpha = shade * opacity;
      ctx.fillStyle = '#21180e';
      ctx.fillRect(view.x, view.y, view.w, view.h);
      ctx.restore();
    }
  }

  onPointerMove(pointer: Pointer): void {
    if (pointer.overCanvas && !this.inspecting && this.inspectionProgress === 0 && !calmMotion() && (!this.cassette || this.cassette.root.hidden))
      this.garden.disturb(pointer.x, pointer.y, this.time);
  }

  onPointerDown(pointer: Pointer): void { this.onPointerMove(pointer); }

  onKeyDown(code: string, event: KeyboardEvent): void {
    if (this.cassette && !this.cassette.root.hidden) {
      if (code === 'Escape') this.cassette.close();
      return;
    }
    if (code === 'Escape' && this.inspecting) {
      event.preventDefault();
      this.closeInspection(true);
      return;
    }
    if (event.target instanceof HTMLElement && event.target.closest('button, summary, input')) return;
    if (code === 'Enter') this.next();
  }
}
