import { charges } from '../core/watch';
import { drummerHome, remembers } from '../core/band';
import { MIGRATION_NIGHT } from '../core/data/waves';
// The morning after: what the night cost, told by the yard itself.

import type { TraceMark } from '../core/night-tracks';
import { dawnYard } from '../render/night-tracks';
import { nightTraces } from './night-traces';
import { mopedResult } from './moped-result';
import { repairSites, type RepairKey, type RepairSite } from '../core/repairs';
import { openRepairs } from './repairs';
import { epicFlag, markEpic, packTrail } from '../core/epics';
import { familyTyres } from '../core/moon-family';
import { breadSheets, SHED, SHED_RESERVE } from '../core/shed';
import { hoofSheets } from '../core/crossing';
import { rattleDawn } from '../core/rattle';
import { letterAtDawn, letterOpened, openLetter } from '../core/registered-letter';
import { breadBagNote } from './hand-paper';
import { TAPE_FREE_HOURS, tapeJammed, tapeMorning } from '../core/tape';
import { sirenDawn } from '../core/siren';
import { noteWhenOpened } from './scene-evidence';
import { kitchenDoor } from './kitchen-bolts';
import { cassetteOnDesk } from './vhs-ejection';
import { gardenAftermath } from '../render/garden-scenery';
import { gardenDawn } from '../core/garden-escort';
import { BARRICADE, HOUSE_MAX_HP } from '../core/data/devices';
import { weekdayOf } from '../core/calendar';
import { chapterWaiting } from '../core/chapters';
import { morningPicture, yardThings, type Picture } from '../core/pictures';
import { mechanicOwed, pinnedInvoice } from '../core/mechanic-invoice';
import { whistleInGrass } from '../core/chief-whistle';
import { prepareWhistlePaintings } from './chief-whistle';
import { bossOfNight, clockLabel, neighborsStopped, startNextDay, yardBeforeShed } from '../core/game';
import { sectorOf } from '../core/map';
import { brokenAtDawn, deviceTrace, silentTraps, tallyOf } from '../core/yard';
import { deviceLossText, deviceReview } from './device-survey';
import { shellStage, shellsOf } from '../core/shells';
import type { DefenseTake } from '../core/cassette';
import type { Cell, DeviceInstance, GameState, NightHighlight, SectorId } from '../core/types';
import { SECTOR_IDS } from '../core/types';
import { STAGE_H, STAGE_W, type App, type Pointer, type Scene } from '../engine/app';
import { assetUrl, warmArt } from '../engine/assets';
import { yardArt } from '../render/art-sets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { closeOnAnswer } from '../engine/shade';
import { svg } from '../engine/svg';
import { S, durationLabel, fmt, line } from '../engine/i18n';
import { ledByKeys, onPointed, pointedAt } from '../engine/pointing';
import { THRESHOLDS } from '../house-layout';
import { applyDayGrade, calmMotion } from '../render/lighting';
import { MorningGarden } from '../render/morning-garden';
import { GARDEN, MorningWind, windArt } from '../render/morning-wind';
import { smoothstep } from '../render/noise';
import { reframed } from '../render/projection';
import { SUNRISE_LIT_AT, SUNRISE_SECONDS } from '../render/sunrise';
import { SideChange, ViewGlide } from '../render/view-glide';
import { cameraView, drawWorld, prepareWorld, type View, type WorldFrame } from '../render/world';
import { drawPlate, oneArmed, plateArt } from './common';
import { CassettePlayer } from './cassette';
import { invoiceDetail } from './mechanic-invoice';
import { chiefReport } from '../core/chief-report';
import { chiefReportDetail } from './seal-rack';
import { goChapter, goDay } from './flow';
import { hullSheet } from './shell-trail';
import { SETTLES, toldSheet, turnSheet } from './sheet-turn';
import { pickUpAll } from './held-thing';
import { DAWN_FOCUS, DAWN_PLACES, dawnFrame, layMarks, onStage, type Box, type DawnPlace } from './dawn-finds';
import './dawn-finds.css';
import './morning.css';

/** Cells around the highlighted spot that the inspection view rings, so it is found at a glance. */
const SPOT_RADIUS = 1.2;
const INSPECT_IN = 0.64;
const INSPECT_OUT = 0.46;
/** The ring comes out once the picture has reached the spot. */
const RING_OUT = 0.38;
/** The painting is pushed in a little as the morning settles. */
const PUSH_FROM = 1.03;
const PUSH_BY = 0.04;
const PUSH_SECONDS = 12;
const STAGE: Box = { x: 0, y: 0, w: STAGE_W, h: STAGE_H };
/** Room kept between the marks of what the night left and the edge of the stage, the report and the night's caption. */
const MARK_MARGIN = 6;
/** How long the report has to have been there before a key can take the next day (seconds). */
const READABLE = .9;
/** How far from a mark the pointer begins to warm its light, in pixels of the stage. */
const MARK_REACH = 110;
/** The height kept at the foot of the stage for the line that names the mark under the pointer (`.dawn-line`). */
const NAME_LINE = 46;
/** Whether a pointer hovers here: a finger does not. */
const HOVERS = typeof matchMedia === 'function' ? matchMedia('(hover: hover)') : null;

const dawnIcons = {
  dawn: 'M2 17h20M6 21h12M6 17a6 6 0 0 1 12 0M12 3v4M2 7l3 3M22 7l-3 3M1 13h2M23 13h-2',
  house: 'M2 11 12 3l10 8M5 10v11h5v-6h4v6h5V10',
  stopped: 'M9 19v-2C1 16 2 3 12 3s11 13 3 14v4H9zM8 11h1v2H8zM15 11h1v2h-1zM12 19v2',
  shells: 'M4 20V6l3-3 3 3v14zM4 16h6M14 20V6l3-3 3 3v14zM14 16h6',
  find: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6M7 10h6M10 7v6',
};
function dawnIcon(name: keyof typeof dawnIcons) {
  return svg('svg', { class: 'dawn-icon', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, [svg('path', { d: dawnIcons[name] })]);
}

interface YardInspection {
  readonly sector: SectorId;
  readonly spot: Cell;
  readonly label: string;
  readonly detail: string;
  readonly deviceId?: number;
  readonly loss?: string;
  readonly trace?: TraceMark;
}

export class MorningScene implements Scene {
  private time = 0;
  private garden!: MorningGarden;
  /** The garden as the nights played so far have left it. */
  private picture: Picture = morningPicture(1);
  private wind!: MorningWind;
  private cassette: CassettePlayer | null = null;
  private inspecting = false;
  private inspectionProgress = 0;
  private inspection: { view: View; overview: View; frame: WorldFrame; repairKey?: RepairKey } | null = null;
  private devices: { items: readonly DeviceInstance[]; index: number } | null = null;
  private readonly position = el('b');
  private browse!: HTMLElement;
  private quote!: HTMLButtonElement;
  private sites: RepairSite[] = [];
  private canStartDay = false;
  /** From one spot to the next, the picture travels as it does in the yard (render/view-glide.ts). */
  private glide: ViewGlide | null = null;
  private sideChange: SideChange | null = null;
  private ring = 1;
  private inspectControl: HTMLButtonElement | null = null;
  private readonly inspectLabel = el('span', { class: 'morning-inspect-label' });
  private inspectCaption!: HTMLElement;
  /** From the visit of the yard back to the morning. */
  private visitBack!: HTMLButtonElement;
  /** What the night left, as marks on the painting: its place there, and where the corner of each stands from it so that none covers another. */
  private marks: { thing: HTMLDetailsElement; summary: HTMLElement; place: (typeof DAWN_PLACES)[DawnPlace]; dx: number; dy: number }[] = [];
  /** Whether the marks were laid out for a painting that stays still, or null when they are to be laid out again. */
  private marksLaidStill: boolean | null = null;
  private stacked = false;
  private nextButton!: HTMLButtonElement;
  private survey: ReturnType<typeof openRepairs> | null = null;
  private nextLabel = '';
  private readonly layMarksAgain = () => {
    this.marksLaidStill = null;
    // The layout is display:contents alongside the painting, a grid below it in portrait.
    this.stacked = !!this.report?.parentElement?.offsetHeight;
    this.fadeUnread();
    // A turn of the phone changes which part of the picture the report occupies.
    if (this.inspection) {
      const area = this.inspectionArea();
      this.inspection.view = { ...this.inspection.view, ...area };
      this.inspection.overview = { ...this.inspection.overview, ...area };
      this.glide = this.sideChange = null;
      this.ring = 1;
    }
  };
  private readonly fadeUnread = () => {
    const body = this.report?.querySelector('.report-body');
    if (body) body.classList.toggle('scrolls', body.scrollTop + body.clientHeight < body.scrollHeight - 2);
  };
  private report: HTMLElement | null = null;
  private caption: HTMLElement | null = null;

  constructor(private readonly app: App, private readonly dawnAge = SUNRISE_SECONDS) {}

  private get state(): GameState {
    if (!this.app.state) throw new Error('MorningScene needs a running game');
    return this.app.state;
  }

  prepare(): Promise<void> {
    const picture = this.gardenPicture();
    return warmArt([...plateArt(picture), ...windArt(picture), ...yardArt()]);
  }

  /** The garden as last night, and those before it, have left it, with what stands or lies broken in the yard. */
  private gardenPicture(): Picture {
    const state = this.state;
    return morningPicture(state.lastNight?.night ?? state.day, {
      yard: yardThings(state.yard), stopped: neighborsStopped(state), pack: packTrail(state) !== undefined, armless: oneArmed(state),
    });
  }

  enter(): void {
    audio.setAmbience(this.state.day + 1 === MIGRATION_NIGHT ? 'none' : 'day');
    audio.setMusic(this.state.day + 1 === MIGRATION_NIGHT ? 'none' : 'morning');
    const s = S();
    const state = this.state;
    const report = state.lastNight;
    const night = report?.night ?? state.day;
    const trail = packTrail(state);
    this.garden = new MorningGarden(night, Math.max(SUNRISE_LIT_AT, this.dawnAge), trail);
    this.picture = this.gardenPicture();
    // The report of the first night ends on a wind that has dropped.
    this.wind = new MorningWind(this.picture, night === 1);
    const arrow = (step: number, label: string) => {
      const button = el('button', { text: step < 0 ? '‹' : '›', title: label, onClick: () => this.turnDevice(step) });
      button.setAttribute('aria-label', label);
      button.setAttribute('aria-keyshortcuts', step < 0 ? 'ArrowLeft' : 'ArrowRight');
      return button;
    };
    this.browse = el('div', { class: 'morning-browse' }, [
      arrow(-1, line('Défense précédente', 'Previous defense')), this.position, arrow(1, line('Défense suivante', 'Next defense')),
    ]);
    this.quote = el('button', { class: 'morning-quote', text: line('Prévoir la réparation', 'Plan repair'), onClick: () => this.planRepairs() });
    this.visitBack = el('button', { class: 'btn', text: s.morning.back, onClick: () => this.closeInspection(true) });
    this.inspectCaption = el('aside', { class: 'morning-inspect-caption' }, [this.inspectLabel, this.browse, this.quote, this.visitBack]);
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

    const silent = silentTraps(state);
    const broken = brokenAtDawn(state);
    const rearmed = state.yard.devices.filter(device => {
      const tally = tallyOf(state, device);
      return !device.broken && tally?.fired && tally.sighting;
    });
    const row = (label: string, value: string, tone: '' | 'bad' | 'good' | 'warn' = '', icon?: keyof typeof dawnIcons): HTMLElement =>
      el('tr', {}, [el('td', {}, [icon && dawnIcon(icon), label]), el('td', { class: tone, text: value })]);
    const devicesRow = (kind: 'broken' | 'silent' | 'rearmed', items: DeviceInstance[], label: string, count = items.length) => {
      const result = row(label, String(count), kind === 'broken' ? (count ? 'bad' : 'good') : 'warn');
      if (!items.length) return result;
      const button = el('button', { class: 'morning-device-link', text: label, data: { group: kind },
        onClick: () => {
          if (this.inspectControl === button) this.closeInspection(false);
          else this.inspectDevice(button, items, 0);
        } });
      button.setAttribute('aria-controls', this.inspectCaption.id);
      button.setAttribute('aria-expanded', 'false');
      result.firstElementChild!.replaceChildren(button);
      return result;
    };
    const house = row(s.morning.house, `${state.yard.houseHp} / ${HOUSE_MAX_HP}${report && report.houseDamage > 0 ? `  (−${report.houseDamage})` : ''}`, report && report.houseDamage > 0 ? 'bad' : 'good', 'house');
    house.className = 'morning-house';
    // Keep the actual inspection controls in the short report. Rank breached
    // doors first, then the worst loss of the night, without moving the rows.
    const worst = SECTOR_IDS.filter(id => (report?.barricadeDamage[id] ?? 0) > 0)
      .sort((a, b) => Number(state.yard.barricades[b].hp <= 0) - Number(state.yard.barricades[a].hp <= 0)
        || (report?.barricadeDamage[b] ?? 0) - (report?.barricadeDamage[a] ?? 0))[0];
    const losses = devicesRow('broken', broken, s.morning.devices, report?.devicesBroken ?? 0);
    const stopped = row(s.morning.kills, String(kills), 'good', 'stopped');
    const shells = row(s.morning.shells, `${shellsOf(state)}${report?.shellsFired ? `  (−${report.shellsFired})` : ''}`, shellStage(shellsOf(state)) === 'plenty' ? '' : 'warn', 'shells');
    stopped.classList.add('morning-count');
    shells.classList.add('morning-count');
    if (report?.houseDamage) house.classList.add('dawn-key');
    if (report?.devicesBroken) losses.classList.add('dawn-key');
    if (!worst && !report?.devicesBroken && !report?.houseDamage) stopped.classList.add('dawn-key');
    if (report?.shellsFired || (!worst && !report?.devicesBroken)) shells.classList.add('dawn-key');
    const rows = [
      stopped,
      ...(report?.moped ? [row(line('Mob', 'Moped') + ' · ' + s.sector[report.moped.sector], mopedResult(report.moped))] : []),
      ...(report?.indoorKills ? [row(s.morning.indoorKills, String(report.indoorKills))] : []),
      // What is left in the shotgun, and what the night took: the count the next night starts from.
      shells,
      row(s.morning.autoTriggers, String(report?.autoTriggers ?? 0)),
      row(s.morning.triggers, String(report?.triggers ?? 0)),
      ...(report?.watch ? [row(line('Sprints / duos', 'Sprints / pairs'), report.watch.sprints + ' / ' + report.watch.packs)] : []),
      ...(report?.watch?.rig ? [row(s.night.rig[report.watch.rig.kind] +
        ' · ' + s.sector[report.watch.rig.sector], String(report.watch.stopped) + ' / ' + charges, report.watch.stopped ? 'good' : 'warn')] : []),
      row(s.morning.breaches, String(report?.breaches ?? 0), (report?.breaches ?? 0) > 0 ? 'bad' : 'good'),
      losses,
      ...(silent.length ? [devicesRow('silent', silent, s.morning.silent)] : []),
      ...(rearmed.length ? [devicesRow('rearmed', rearmed, line('Pièges avec cibles après réarmement', 'Traps with targets after rearming'))] : []),
      house,
      ...SECTOR_IDS.map((sector) => {
        const barricade = state.yard.barricades[sector];
        const lost = report?.barricadeDamage[sector] ?? 0;
        const max = BARRICADE.maxHp[barricade.level];
        const label = fmt(s.day.door, { sector: s.sector[sector] });
        const detail = `${barricade.hp} / ${max}${lost > 0 ? `  (−${lost})` : ''}`;
        const threshold = THRESHOLDS[sector];
        const button = el('button', { class: 'morning-door-link', data: { sector },
          onClick: () => this.inspect({ sector, spot: { x: threshold.gx, y: threshold.gy }, label, detail }, button) },
          [el('span', { class: 'report-label', text: label }), el('span', { class: 'door-label', text: s.sector[sector] })]);
        button.setAttribute('aria-label', label + ' · ' + detail);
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
        return el('tr', { class: sector === worst ? 'morning-door dawn-key' : 'morning-door' }, [el('th', {}, [button]), el('td', {
          class: barricade.hp <= 0 ? 'bad' : lost > 0 ? 'warn' : '',
        }, [el('span', { class: 'report-label', text: detail }), el('span', { class: 'door-label', text: barricade.hp + ' / ' + max }), track])]);
      }),
    ];

    // The latch can wait while Hugo works in the yard. Keep the direct route
    // on the painting and on the main button, including on an older save.
    const chapter = chapterWaiting(state);
    const yardFirst = chapter === 'shed' && state.day === SHED.night && !this.app.replaying && import.meta.env.MODE !== 'demo';
    this.canStartDay = !chapter && !this.app.replaying && !(import.meta.env.MODE === 'demo' && state.day >= 2);
    this.sites = this.canStartDay ? repairSites(state.yard) : [];
    const dark = chapter !== null ? report?.cameraLost ?? null : null;
    if (dark) rows.push(row(fmt(s.night.cam, { i: String(SECTOR_IDS.indexOf(dark) + 1).padStart(2, '0'), name: s.sector[dark] }), s.morning.signal, 'bad'));
    // What the night left is not marked on the picture: the report only says how much of it is still to be found.
    let shown: MorningScene['marks'][number] | undefined;
    const left = el('button', { class: 'dawn-left', onClick: () => {
      if (this.inspecting) this.closeInspection(false);
      if (this.cassette && !this.cassette.root.hidden) this.cassette.close();
      const waiting = this.marks.filter(({ thing }) => !thing.classList.contains('held-read'));
      // Pressed again, it goes on to the next one. The one shown before may have been read since: it starts over.
      const unread = waiting[(shown ? waiting.indexOf(shown) + 1 : 0) % waiting.length];
      if (!unread) return;
      shown = unread;
      unread.summary.focus();
      unread.summary.classList.add('located');
      unread.summary.addEventListener('blur', () => {
        unread.summary.classList.remove('located');
        name(null);
      }, { once: true });
      name(unread.summary);
    } });
    left.hidden = true;
    this.nextLabel = chapter ? s.chapter[chapter].go : fmt(s.morning.next, { n: state.day + 1 });
    this.nextButton = el('button', { class: 'btn btn-primary', text: this.nextLabel, onClick: () => this.next() });
    const hedge = rattleDawn(state);
    const atHedge = hedge && (hedge.kind === 'unstrung' ? s.rattle.dawn.unstrung
      : fmt(s.rattle.dawn[hedge.kind], { sector: s.sector[hedge.sector], n: 'rings' in hedge ? hedge.rings : 0, seen: 'seen' in hedge ? hedge.seen : 0 }));
    const full = line('Bilan complet', 'Full report');
    const expand = el('button', { class: 'report-toggle', text: full, onClick: () => {
      const told = toldSheet(card, () => []), stood = tools.offsetTop;
      const short = card.classList.toggle('compact');
      expand.setAttribute('aria-expanded', String(!short));
      expand.textContent = short ? full : line('En bref', 'Summary');
      if (body) {
        body.scrollTop = 0;
        if (body.scrollHeight > body.clientHeight) card.classList.add('tight');
      }
      this.layMarksAgain();
      if (!told) return;
      // Its foot takes the buttons along. The same count is laid out another way: all of it comes in again.
      turnSheet(told, card, () => card.querySelectorAll('table, .quiet'));
      tools.animate([{ translate: `0 ${stood - tools.offsetTop}px` }, { translate: '0 0' }], SETTLES);
    } });
    expand.setAttribute('aria-expanded', 'false');
    expand.setAttribute('aria-controls', 'morning-details');
    const day = fmt(s.day.day, { n: state.day + 1, weekday: s.weekday[weekdayOf(state.day + 1)] });
    const tools = el('div', { class: 'report-tools' }, [
      nightTraces(this.app.ui, state, {
        label: line('Voir sur place', 'Inspect spot'),
        inspect: (target, dialog, button) => closeOnAnswer(dialog, () => this.inspect(target, button)),
      }),
      this.sites.length ? el('button', {
        class: 'repairs-open', text: line('Réparations', 'Plan repairs') + ' · ' + this.sites.length,
        onClick: () => this.planRepairs(),
      }) : null,
    ]);
    const card = el('div', { class: `card report compact${chapter ? ' tight' : ''}` }, [
      el('h2', {}, [dawnIcon('dawn'), day, el('small', { text: fmt(s.morning.survived, { n: night }) })]),
      // Rows and notes scroll under the action row, so a long chapter note never pushes its button off the card.
      el('div', { class: 'report-body' }, [
        night === 1 && el('p', { class: 'note alarm', text: line('Sur le loquet de la remise, un sac se gonfle et se dégonfle. Le vent est tombé.', 'A bag on the shed latch swells and falls. The wind has dropped.') }),
        chapter ? el('p', { class: 'note alarm', text: yardFirst
          ? line('À l’aube, tu as enchaîné l’infecté pris dans la remise. Le fer cogne encore. Va le voir avant de prendre le break, au plus tard à ',
            'At dawn you chained up the infected man trapped in the shed. The chain still rattles. Check on him before driving out, no later than ') + clockLabel(SHED_RESERVE) + '.'
          : s.chapter[chapter].note }) : null,
        night === 3 && remembers(state, 'pane') && el('p', { class: 'note alarm', text: drummerHome(state) && remembers(state, 'flour')
          ? line('De la farine, il a dit. Tu en as sur le pouce. Tu viens de toucher le loquet de la remise.',
            'Flour, he said. There’s some on your thumb. You just touched the shed latch.')
          : line('Un sac a glissé sur le loquet de la remise. Le papier cogne contre le bois. Un coup, puis plus rien.',
            'A bag slips on the shed latch. Paper taps against wood. One knock, then nothing.') }),
        atHedge && el('p', { class: 'note dawn-wire', text: atHedge }),
        tapeJammed(state) ? el('p', { class: 'note tape-reminder',
          text: line('Coin télé · ', 'TV corner · ') + durationLabel(TAPE_FREE_HOURS) +
            line(' pour dégager la bande et enregistrer la nuit prochaine.', ' to free the tape and record the next night.'),
        }) : null,
        el('table', {}, rows),
        el('p', { class: boss || invoice || whistle ? 'note' : 'note quiet', text: bossLine }),
      ]),
      // Below what scrolls: a long report never fades these buttons out, nor leaves them out of reach.
      tools,
      el('div', { class: 'report-links' }, [expand, left]),
      yardFirst && el('button', { class: 'dawn-yard', text: line('Passer d’abord par la cour', 'Check the yard first'), onClick: () => {
        const day = yardBeforeShed(this.state);
        if (day === this.state) return;
        this.app.state = day;
        this.app.save();
        goDay(this.app, this.inspecting && this.inspection ? { morningView: this.inspection.view } : {});
      } }),
      el('div', { class: 'actions' }, [this.nextButton]),
    ]);
    const layout = el('div', { class: 'morning-layout' }, [card, this.inspectCaption]);
    if (chapter) {
      const { photo, sound, label } = ({
        orchard: { photo: 'plate_orchard_pole', sound: 'radio_static', label: line('Caméra 04 · Signal perdu', 'Camera 04 · Signal lost') },
        shed: { photo: 'plate_shed_post', sound: 'chain', label: line('La chaîne remue', 'The chain rattles') },
        radio: { photo: 'plate_radio_set', sound: 'radio_squelch', label: line('Un appel sur la CB', 'A voice on the CB') },
      } as const)[chapter];
      const source = assetUrl(photo);
      const clue = el('button', { class: 'dawn-call', data: { chapter }, onClick: () => this.next() }, [
        source ? el('i', { style: { backgroundImage: `url("${source}")` } }) : null,
        el('span', { text: label }),
      ]);
      clue.setAttribute('aria-label', label + ' · ' + this.nextLabel);
      let heard = false;
      const listen = () => {
        if (!heard) audio.play(sound, .35);
        heard = true;
      };
      clue.addEventListener('pointerenter', listen);
      clue.addEventListener('focus', listen);
      layout.append(clue);
    }
    this.app.ui.append(layout);
    // What the night left is found, not listed: each lies in the painting at the place it was found.
    const letters = el('div', { class: 'morning-mail' });
    const found = (place: DawnPlace, thing: HTMLDetailsElement): void => {
      thing.dataset.place = place;
      letters.append(thing);
    };
    // Nailed to the boards of a door of the house.
    if (invoice) found('door', invoiceDetail(invoice).detail);
    // Beside the whistle where he fell, or at the gate he left by: the report on what Hugo holds of his, the crossbow, the detector or both.
    const sealReport = chiefReport(state);
    if (sealReport) found(whistle ? 'grass' : 'gate', chiefReportDetail(sealReport).detail);
    if (epicFlag(state, 'bolts') === night || (night === 2 && epicFlag(state, 'bolts') === 1)) found('door', noteWhenOpened(this.app, el('details', { class: 'morning-letter postal-paper' }, [
      el('summary', { text: line('Montant de la porte d’entrée', 'Front doorframe') }),
      el('div', { class: 'bolts-after' }, [kitchenDoor(true).door]),
      el('p', { text: line('Les deux pênes sont toujours dans leurs gâches.', 'Both bolts are still seated in their keepers.') }),
    ]), 'boltsSeated'));
    // The recorder, for whoever pressed play on the film (core/tape.ts): where the tape is this morning, and, when it
    // is stuck in there, why there is nothing to rewind. A save from before the difference was kept reads as it did.
    const recorder = tapeMorning(state, night);
    if (recorder) {
      const where = {
        sleeved: line('Rembobinée, rangée dans sa jaquette. Sur l’étiquette de retour, la case est toujours cochée.', 'Rewound, put away in its sleeve. On the return label the box is still ticked.'),
        rewound: line('Rembobinée, posée sur le magnétoscope, « RETOUR » vers le mur.', 'Rewound, lying on the VCR, “RETURN” to the wall.'),
        early: line('Éjectée avant le portail. Ni rembobinée, ni abîmée.', 'Ejected before the gate. Neither rewound nor damaged.'),
        jammed: line('La cassette dépasse encore du lecteur, un ruban brillant jusqu’au fond. Mamie a passé la nuit sur le bureau : pas de bande à rembobiner ce matin.', 'The cassette still sticks out of the VCR, a shiny ribbon running to the back of it. Gran spent the night on the desk: no tape to rewind this morning.'),
        legacy: line('La bande dépasse encore du lecteur.', 'The tape still sticks out of the VCR.'),
      }[recorder];
      found('house', noteWhenOpened(this.app, el('details', { class: 'morning-letter postal-paper', data: { tape: recorder } }, [
        el('summary', { text: recorder === 'legacy' ? line('Cassette éjectée', 'Ejected cassette') : line('Le magnétoscope', 'The VCR') }),
        cassetteOnDesk(recorder === 'jammed' ? 'jammed' : recorder === 'legacy' ? 'out' : 'away'),
        el('p', { text: where + line(' Dernière lecture ', ' Last play ') + epicFlag(state, 'vhsScore') + ' pts.' }),
      ]), recorder === 'jammed' ? 'tapeJam' : recorder === 'early' ? 'tapeEarly' : recorder === 'legacy' ? 'spentTape' : 'tapeRewound'));
    }
    // What the baker's round left in the night: one sheet each, so another story's sheet can sit beside them.
    // Her note is the bag she wrote it on, held as a paper (scenes/hand-paper.ts), as it is when taken from the box in the yard.
    for (const sheet of breadSheets(night)) found(sheet === 'note' ? 'mailbox' : 'shed', noteWhenOpened(this.app, el('details', { class: 'morning-letter postal-paper', ...(sheet === 'note' && { data: { held: 'paper' } }) }, [
      el('summary', { text: sheet === 'note' ? s.bakery.mailbox : s.bakery.latch }),
      ...(sheet === 'note' ? breadBagNote(s.bakery.note) : [el('p', { text: s.bakery[sheet] })]),
    ]), sheet === 'bag' ? 'breadBag' : sheet === 'note' ? 'wifeNote' : 'breadBags'));
    // What the herd left in the lane: hooves that pass the gate by on day 2, hooves that turned in once the jumpers have come.
    for (const sheet of hoofSheets(night)) found('lane', noteWhenOpened(this.app, el('details', { class: 'morning-letter postal-paper' }, [
      el('summary', { text: s.herd.lane }),
      el('p', { text: s.herd[sheet] }),
    ]), sheet === 'tracks' ? 'hoofTracks' : 'hoofTurned'));
    // The tins on their wire (core/rattle.ts), the dawn after the camera went: what the wire was worth, one sheet per
    // outcome, read before the orchard. Only the wire that counted writes its two figures in the notebook.
    if (hedge && atHedge) {
      const sheet = el('details', { class: 'morning-letter postal-paper', data: { hedge: hedge.kind } }, [
        el('summary', { text: s.rattle.dawn.title }),
        el('p', { text: atHedge }),
      ]);
      found('hedge', hedge.kind === 'count' ? noteWhenOpened(this.app, sheet, 'rattleCount') : sheet);
    }
    // What the gun left in the corridor, from the first morning after it fired: one more sheet, held back at the dawn of day 2.
    const hulls = hullSheet(this.app, 'morning-letter postal-paper');
    if (hulls) found('house', hulls);
    // The town hall siren (core/siren.ts): trampled at the foot of its post the dawn after its call, which is why it
    // serves once; or, the first morning it hung there with no battery in it, the work left undone.
    const siren = sirenDawn(state);
    if (siren === 'trampled') found('post', noteWhenOpened(this.app, el('details', { class: 'morning-letter postal-paper', data: { siren } }, [
      el('summary', { text: s.siren.morning.foot }),
      el('p', { text: s.siren.morning.trampled }),
    ]), 'sirenTrampled'));
    if (siren === 'idle') found('pole', el('details', { class: 'morning-letter postal-paper', data: { siren } }, [
      el('summary', { text: s.siren.morning.pole }),
      el('p', { text: s.siren.morning.idle }),
    ]));
    // Three bicycles went by in the night's margin: people, days before the full moon.
    if (familyTyres(night)) found('lane', el('details', { class: 'morning-letter postal-paper' }, [
      el('summary', { text: line('Sur le chemin', 'On the lane') }),
      el('p', { text: line('Trois traces de vélo longent la clôture et filent vers le bois. Deux grandes, une petite.', 'Three bicycle tracks run along the fence and off towards the woods. Two large, one small.') }),
    ]));
    if (trail) {
      const account = trail === 'woodland' ? line('Sous les fils vides, deux grandes pistes encadrent celle du petit. Les pas des rôdeurs s’arrêtent à la lisière.', 'Beneath the empty line two large tracks flank the cub’s trail. The stragglers’ tracks stop at the wood.')
        : line('Le drap a été rentré. La petite piste se perd sous les feuilles.', 'The sheet is in. The cub’s trail vanishes under the leaves.');
      found('path', noteWhenOpened(this.app, el('details', { class: 'morning-letter postal-paper' }, [
        el('summary', { text: line('Traces dans la boue', 'Tracks in the mud') }),
        el('p', { text: account }),
      ]), trail));
    }
    const acrossTheStreet = gardenDawn(state, night);
    if (acrossTheStreet) {
      const windowView = el('canvas');
      windowView.width = 900; windowView.height = 390;
      gardenAftermath(windowView, acrossTheStreet === 'home');
      found('house', noteWhenOpened(this.app, el('details', { class: 'morning-letter postal-paper' }, [
        el('summary', { text: line('La fenêtre d’en face', 'Across the street') }),
        windowView,
        el('p', { text: acrossTheStreet === 'home' ? line('Un cendrier sur le rebord. « Bien reçu, ducon. »', 'An ashtray on the sill. “Got it, asshole.”')
          : acrossTheStreet === 'fled' ? line('Le volet est resté fermé. Il a dû passer la nuit à l’abri.', 'The shutter stayed closed. He must have spent the night in shelter.')
          : line('Son portillon est resté ouvert. Personne n’est passé le fermer.', 'His wicket stayed open. Nobody came by to close it.') }),
      ]), acrossTheStreet === 'home' ? 'sill' : acrossTheStreet === 'fled' ? 'shutter' : 'openWicket'));
    }
    // The registered letter (core/registered-letter.ts): to open the morning after her night, still there on a later
    // morning for as long as it is shut, or, refused, what is left of it at the foot of the door.
    const letter = letterAtDawn(state);
    if (letter === 'refused') found('door', noteWhenOpened(this.app, el('details', { class: 'morning-letter postal-paper refused-letter' }, [
      el('summary', { text: s.registeredLetter.mudTitle }),
      el('p', { text: s.registeredLetter.mud }),
    ]), 'refusedLetter'));
    if (letter === 'delivered' || letter === 'shut') {
      const clock = line('7 h 12', '7:12');
      const [before, after] = s.registeredLetter.complaint.split(clock);
      const complaint = el('details', { class: 'morning-letter postal-paper registered-complaint' }, [
        el('summary', { text: letter === 'shut' ? s.registeredLetter.stillShut : s.registeredLetter.open }),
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
        if (letterOpened(this.state)) return;
        this.app.state = openLetter(this.state);
        this.app.save();
      });
      found('door', complaint);
    }
    // Lying there, each is the spot itself, with nothing written on the picture: a light that grows as the pointer
    // comes near, and its name on a line at the foot of the painting while the pointer or the focus is on it. What
    // it holds is read once it is picked up (scenes/held-thing.ts).
    pickUpAll(letters);
    const named = el('p', { class: 'panel dawn-line' });
    named.hidden = true;
    named.setAttribute('aria-hidden', 'true');
    const name = (summary: HTMLElement | null) => {
      named.hidden = !summary;
      if (summary) named.replaceChildren(el('b', { text: summary.textContent ?? '' }), line('Cliquer pour lire', 'Click to read'));
    };
    this.marks = [...letters.querySelectorAll<HTMLDetailsElement>(':scope > details')].flatMap((thing) => {
      const summary = thing.querySelector<HTMLElement>(':scope > summary');
      if (!summary) return [];
      summary.replaceChildren(el('span', { class: 'dawn-tag', text: summary.textContent ?? '' }));
      return [{ thing, summary, place: DAWN_PLACES[thing.dataset.place as DawnPlace], dx: 0, dy: 0 }];
    });
    for (const { summary } of this.marks) onPointed(summary, () => {
      const lit = this.marks.find(mark => pointedAt(mark.summary)) ?? this.marks.find(mark => mark.summary.matches('.located'));
      name(lit?.summary ?? null);
    });
    const tellLeft = () => {
      const all = this.marks.length, n = this.marks.filter(({ thing }) => !thing.classList.contains('held-read')).length;
      left.hidden = n === 0;
      left.replaceChildren(dawnIcon('find'), line('Indices', 'Finds') + ' · ' + (all - n) + ' / ' + all);
      left.setAttribute('aria-label', line('Repérer le prochain indice', 'Locate next find') + ' · ' + (all - n) + ' / ' + all);
    };
    for (const { thing } of this.marks) thing.addEventListener('toggle', () => {
      tellLeft();
      this.fadeUnread();
    });
    tellLeft();
    this.marksLaidStill = null;
    this.report = card;
    window.addEventListener('resize', this.layMarksAgain);
    if (letters.childElementCount) layout.append(letters, named);
    // Reinforced doors badly hit make figures long enough to fold the labels beside them: set tighter, it all fits.
    const body = card.querySelector<HTMLElement>('.report-body');
    if (body) body.id = 'morning-details';
    if (body && body.scrollHeight > body.clientHeight) card.classList.add('tight');
    // Still too long once tightened: fade the last line until it is scrolled into view.
    body?.addEventListener('scroll', this.fadeUnread, { passive: true });
    // On the scene, not in the report: a chapter morning already fills the card to its last line.
    const highlight = state.morningTape?.defense ?? report?.highlight;
    const headline = highlight ? this.headline(highlight) : null;
    if (headline) layout.append(headline);
    this.caption = headline;
    this.layMarksAgain();
  }

  /** Where the examined spot is brought: the middle of what the report leaves free. The yard itself fills the stage behind it. */
  private inspectionArea(): Box {
    if (this.stacked) return { x: 0, y: 0, w: STAGE_W, h: STAGE_H };
    const right = this.report?.offsetLeft || 812;
    return { x: 20, y: 28, w: right - 46, h: STAGE_H - 56 };
  }

  /** The part of the stage the marks may stand on: left of the report, above the night's caption. */
  private markRoom(): Box {
    const right = (this.report?.offsetLeft ?? STAGE_W) - MARK_MARGIN;
    const bottom = Math.min(this.caption?.offsetTop ?? STAGE_H, STAGE_H - NAME_LINE) - MARK_MARGIN;
    const top = chapterWaiting(this.state) ? 126 : MARK_MARGIN;
    return { x: MARK_MARGIN, y: top, w: right - MARK_MARGIN, h: bottom - top };
  }

  /**
   * The marks follow the painting as it is pushed in. They are laid out once, for where it comes to rest, so that
   * none jumps over another on the way; a window that changes size lays them out again.
   */
  private followPainting(frame: Box, still: boolean): void {
    if (!this.marks.length || this.stacked) return;
    if (this.marksLaidStill !== still) {
      const rest = dawnFrame({ w: STAGE_W, h: STAGE_H }, PUSH_FROM + (still ? 0 : PUSH_BY), frame.w / frame.h);
      const places = this.marks.map(({ place }) => onStage(rest, place));
      const laid = layMarks(this.marks.map(({ summary, place }, i) => ({
        at: places[i]!, w: summary.offsetWidth, h: summary.offsetHeight, side: place.side, lead: summary.offsetWidth / 2,
      })), this.markRoom());
      this.marks.forEach((mark, i) => {
        mark.dx = laid[i]!.x - places[i]!.x;
        mark.dy = laid[i]!.y - places[i]!.y;
        mark.thing.dataset.side = laid[i]!.side;
      });
      this.marksLaidStill = still;
    }
    const pointer = this.app.pointer;
    const warm = HOVERS?.matches === true && !ledByKeys();
    for (const mark of this.marks) {
      const at = onStage(frame, mark.place);
      const moved = `${(at.x + mark.dx).toFixed(1)}px ${(at.y + mark.dy).toFixed(1)}px`;
      if (mark.thing.style.translate !== moved) mark.thing.style.translate = moved;
      // Its light grows as the pointer comes near, as in the yard by day; a finger leaves no pointer to come near with.
      const half = mark.summary.offsetWidth / 2;
      const away = warm ? Math.hypot(pointer.x - (at.x + mark.dx + half), pointer.y - (at.y + mark.dy + half)) - half : Infinity;
      const heat = (away <= 0 ? 1 : .9 * Math.max(0, 1 - away / MARK_REACH) || 0).toFixed(2);
      if (mark.thing.style.getPropertyValue('--heat') !== heat) mark.thing.style.setProperty('--heat', heat);
    }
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
    const trace = device && highlight.kind === 'broken' && deviceTrace(this.state, device);
    const target: YardInspection = { sector, spot, label, detail, ...(device && { deviceId: device.id }),
      ...(device && highlight.kind === 'broken' && { loss: deviceLossText(this.state, device) }), ...(trace && { trace }) };
    const button = el('button', { class: 'btn', text: s.morning.inspect, onClick: () => this.inspect(target, button) });
    button.setAttribute('aria-controls', 'morning-inspection');
    button.setAttribute('aria-expanded', 'false');
    if (this.state.morningTape) {
      this.cassette = new CassettePlayer(this.state.morningTape, highlight.kind === 'defense' ? highlight.feed : sector, !this.state.flags['birthdayTapeSeen'], () => {
        this.app.state = { ...this.state, flags: { ...this.state.flags, birthdayTapeSeen: 1 } };
        this.app.save();
      }, () => {
        if (this.inspectControl !== button) this.inspect(target, button);
        button.focus({ preventScroll: true });
      });
      this.app.ui.append(this.cassette.root);
    }
    // One recorder for two tapes: with the film stuck in it the night was not recorded, and the place of the tape says so.
    const taken = !this.cassette && tapeJammed(this.state) ? el('span', { class: 'tape-launch tape-taken' }, [
      el('span', { class: 'tape-mini', text: 'VHS' }), el('span', { text: line('Magnétoscope pris', 'VCR taken') }),
    ]) : null;
    return el('div', { class: 'card morning-headline' }, [el('div', {}, [el('strong', { text: label }), el('div', { text: detail })]), this.cassette?.launch ?? taken, button]);
  }

  private planRepairs(): void {
    if (this.survey || !this.sites.length) return;
    const key = this.inspecting ? this.inspection?.repairKey : undefined;
    this.survey = openRepairs(startNextDay(this.state), this.sites, true, key, {
      decided: steps => this.next(steps),
      gone: () => { this.survey = null; },
    });
  }

  private turnDevice(step: number): void {
    if (!this.devices || !this.inspectControl || this.devices.items.length < 2) return;
    const { items, index } = this.devices;
    this.inspectDevice(this.inspectControl, items, (index + step + items.length) % items.length);
  }

  private inspectDevice(button: HTMLButtonElement, items: readonly DeviceInstance[], index: number): void {
    const device = items[index]!;
    const sector = sectorOf(device.x, device.y);
    const s = S();
    const tally = tallyOf(this.state, device);
    const trace = deviceTrace(this.state, device);
    const label = [s.device[device.type].name, s.sector[sector], device.x + ', ' + device.y].join(' · ');
    const detail = tally ? deviceReview(device, tally) : s.morning.broken;
    this.inspect({ sector, label, detail, loss: deviceLossText(this.state, device), deviceId: device.id, spot: { x: device.x + .5, y: device.y + .5 },
      ...(trace && { trace }) }, button, { items, index });
  }

  private inspect(target: YardInspection, button: HTMLButtonElement, devices: MorningScene['devices'] = null): void {
    if (this.cassette && !this.cassette.root.hidden) this.cassette.close();
    if (button === this.inspectControl && (!target.trace || target.deviceId !== undefined) && !devices) {
      this.closeInspection(false);
      return;
    }
    const still = calmMotion();
    const from = this.inspection && this.inspectionProgress > .04 && !still ? this.inspectView() : null;
    this.inspectControl?.setAttribute('aria-expanded', 'false');
    this.inspectControl = button;
    button.setAttribute('aria-expanded', 'true');
    this.devices = devices;
    const { sector, spot, deviceId, trace } = target;
    const entry = trace && trace.track.finish === 'inside' && trace.step === trace.track.cells.length - 1;
    const key = deviceId ?? (!trace || entry ? sector : undefined);
    const repair = this.sites.find(site => site.key === key);
    this.quote.hidden = !repair;
    this.browse.hidden = !devices || devices.items.length < 2;
    this.position.textContent = devices ? (devices.index + 1) + ' / ' + devices.items.length : '';
    if (deviceId !== undefined) this.inspectCaption.dataset.device = String(deviceId);
    else delete this.inspectCaption.dataset.device;
    const view = cameraView(sector, this.inspectionArea(), 1.2);
    if (from?.rot === view.rot) this.glide = new ViewGlide(from);
    else {
      const before = from && this.app.picture(STAGE);
      this.glide = null;
      this.sideChange = before && new SideChange(before, view.rot);
    }
    this.ring = from ? 0 : 1;
    this.inspection = {
      view: { ...view, cx: spot.x, cy: spot.y },
      overview: view,
      ...(repair && { repairKey: repair.key }),
      frame: {
        ...dawnYard(this.state, deviceId),
        ...(target.trace && { footprints: target.trace }),
        doorHighlight: deviceId === undefined && !target.trace ? sector : null,
        inspectionSpot: spot,
      },
    };
    prepareWorld(reframed(view, STAGE), reframed(this.inspection.view, STAGE));
    this.inspecting = true;
    this.inspectLabel.replaceChildren(el('strong', { text: target.label }));
    if (target.loss) {
      this.inspectLabel.append(el('span', { class: 'morning-loss', text: ' · ' + target.loss }));
      if (target.detail !== S().morning.broken) this.inspectLabel.append(el('br'), target.detail);
    } else this.inspectLabel.append(' · ' + target.detail);
    this.inspectCaption.hidden = false;
    // The line about the night makes room for the visit: what was pressed there hands the keyboard over to the way back.
    if (document.activeElement === button && this.caption?.contains(button)) this.visitBack.focus({ preventScroll: true });
    if (this.canStartDay) this.nextButton.textContent = devices
      ? fmt(line('Jour {n} · Ouvrir la fiche', 'Day {n} · Inspect device'), { n: this.state.day + 1 })
      : `${this.nextLabel} · ${S().sector[sector]}`;
  }

  private closeInspection(restoreFocus: boolean): void {
    const button = this.inspectControl;
    this.inspectControl = null;
    this.devices = null;
    this.inspecting = false;
    this.inspectCaption.hidden = true;
    this.nextButton.textContent = this.nextLabel;
    button?.setAttribute('aria-expanded', 'false');
    if (restoreFocus) button?.focus({ preventScroll: true });
  }

  private inspectView(): View {
    const { view, overview } = this.inspection!;
    const enter = calmMotion() ? 0 : 1 - smoothstep(0, 1, this.inspectionProgress);
    const shot = { ...view,
      cx: view.cx + (overview.cx - view.cx) * .24 * enter,
      cy: view.cy + (overview.cy - view.cy) * .24 * enter,
      zoom: view.zoom - .23 * enter,
    };
    return this.glide?.at(shot) ?? shot;
  }

  /** On to the day — or to the chapter this morning is waiting for. */
  private next(dawnRepairs?: readonly RepairKey[]): void {
    const chapter = chapterWaiting(this.state);
    if (chapter) {
      goChapter(this.app, chapter);
      return;
    }
    this.app.state = startNextDay(this.state);
    this.app.save();
    goDay(this.app, dawnRepairs ? { dawnRepairs } : this.inspecting && this.inspection ? {
      morningView: this.inspection.view,
      ...(this.devices && this.canStartDay && { morningDevice: this.devices.items[this.devices.index]!.id }),
      ...(this.inspection.frame.footprints && { footprints: this.inspection.frame.footprints }),
    } : {});
  }

  update(dt: number): void {
    this.time += dt;
    this.cassette?.update(dt);
    if (this.glide && !this.glide.advance(dt)) this.glide = null;
    if (this.sideChange && !this.sideChange.advance(dt)) this.sideChange = null;
    this.ring = Math.min(1, this.ring + dt / RING_OUT);
    this.inspectionProgress = this.inspecting
      ? Math.min(1, this.inspectionProgress + dt / INSPECT_IN)
      : Math.max(0, this.inspectionProgress - dt / INSPECT_OUT);
  }

  exit(): void {
    this.survey?.dispose();
    this.cassette?.stopSound();
    window.removeEventListener('resize', this.layMarksAgain);
  }

  private painting(ctx: CanvasRenderingContext2D, still: boolean, alpha = 1): void {
    const plate = { zoom: PUSH_FROM + (still ? 0 : PUSH_BY * smoothstep(0, PUSH_SECONDS, this.time)), focusX: DAWN_FOCUS.x, focusY: DAWN_FOCUS.y };
    const frame = dawnFrame({ w: STAGE_W, h: STAGE_H }, plate.zoom, GARDEN.w / GARDEN.h);
    const bounds = this.wind.draw(ctx, frame, this.time, alpha) ? frame : drawPlate(ctx, this.picture, { ...plate, alpha });
    this.followPainting(bounds ?? frame, still);
    if (bounds) {
      ctx.save(); ctx.globalAlpha = alpha;
      this.garden.draw(ctx, bounds, this.time, still);
      ctx.restore();
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    const still = calmMotion();
    const progress = still ? Number(this.inspecting) : this.inspectionProgress;
    const shown = this.inspection ? smoothstep(0.04, 0.39, progress) : 0;
    if (!this.inspection || shown <= 0) {
      this.painting(ctx, still);
      return;
    }
    const ring = still ? 1 : smoothstep(.5, 1, progress) * smoothstep(.42, 1, this.ring);
    const view = reframed(this.inspectView(), STAGE);
    drawWorld(ctx, this.sideChange?.at(view) ?? view, { ...this.inspection.frame, time: this.time, hoverRadius: SPOT_RADIUS * ring });
    applyDayGrade(ctx, STAGE, .46);
    this.sideChange?.draw(ctx, STAGE);
    // The world draws its own alpha layers, so the dissolve belongs over the shot.
    if (shown < 1) this.painting(ctx, still, 1 - shown);
  }

  onPointerMove(pointer: Pointer): void {
    if (pointer.overCanvas && !this.inspecting && this.inspectionProgress === 0 && !calmMotion() && (!this.cassette || this.cassette.root.hidden))
      this.garden.disturb(pointer.x, pointer.y, this.time);
  }

  onPointerDown(pointer: Pointer): void { this.onPointerMove(pointer); }

  onKeyDown(code: string, event: KeyboardEvent): void {
    if (this.survey) return;
    if (this.cassette && !this.cassette.root.hidden) {
      if (code === 'Escape') this.cassette.close();
      return;
    }
    if (this.devices && !event.altKey && !event.ctrlKey && !event.metaKey && (code === 'ArrowLeft' || code === 'ArrowRight')) {
      event.preventDefault();
      this.turnDevice(code === 'ArrowLeft' ? -1 : 1);
      return;
    }
    if (code === 'Escape' && this.inspecting) {
      event.preventDefault();
      this.closeInspection(true);
      return;
    }
    if (event.target instanceof HTMLElement && event.target.closest('button, summary, input')) return;
    // The key that cut the sunrise short does not turn the report as well.
    if (code === 'Enter' && this.time > READABLE) this.next();
  }
}
