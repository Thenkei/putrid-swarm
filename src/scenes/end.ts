// Where every run stops. There is no screen for a run that was won: the house falls, or the seventh
// dawn comes and they do not leave — or, once, the orchard. After the mower, this is the last picture
// of that scene held still, with what the song was worth written over it. A fallen house is told in
// one sentence: the neighbour's, if it was his night and he was in the yard (core/finale.ts).

import { nightTraces, type TraceSpot } from './night-traces';
import { sectorRotation } from '../render/projection';
import './end.css';
import { drawLastMenu, prepareLastMenu } from '../render/last-menu';
import { MIGRATION_NIGHT } from '../core/data/waves';
import { hush, say } from '../engine/voice';
import { drawWindscreen, WINDSCREEN_ART } from '../render/windscreen';
import { openRewind, rewindLabel } from './rewind';
import { daybreakOf, legacyEvening, lostNight, offersDayAgain, replayState } from './day-retry';
import { stoveReserved } from '../core/stove';
import { shellLeadLeftBehind } from '../core/shell-trail';
import moonPorchUrl from '../assets/moon-outside-barn.webp';
import { chapterOfFate } from '../core/chapters';
import { SHED_TIME } from '../core/shed-time';
import { shedWhen } from './shed-clock';
import { dawnSongOf, fallenHouseOf, finaleOf, wholeSongGiven, type FinaleKind, type JamResult, type RecordOutcome } from '../core/finale';
import { LAST_NIGHT } from '../core/data/waves';
import { clockLabel, neighborsStopped, newCampaign, retryChapter } from '../core/game';
import { fallenGardenPicture, type Picture } from '../core/pictures';
import { hasLeftArm } from '../core/orchard';
import { allyOf, epilogueOf } from '../core/radio';
import type { GameState } from '../core/types';
import { STAGE_H, STAGE_W, type App, type Scene } from '../engine/app';
import { warmArt } from '../engine/assets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { S, fmt, line as L } from '../engine/i18n';
import { unasked } from '../engine/unasked';
import { calmMotion } from '../render/lighting';
import { drawLiftEnding, LIFT_ART, LIFT_FALL, LIFT_IMPACT, LIFT_RECAP } from '../render/lift-ending';
import { smoothstep } from '../render/noise';
import { CreditsScene } from './credits';
import { bandPhotosButton } from './band-credits';
import { endingsTally } from '../engine/progress';
import { closeOnAnswer, closeSoftly } from '../engine/shade';
import { albumButton } from './ending-album';
import { drawPlate, oneArmed, plateArt } from './common';
import { SWARMED } from './finale';
import { chapterEndPlate, goChapter, goDay, goFinale, goNightfall, goTitle } from './flow';

/** What the last scene hands over. Empty when a finished run is merely reloaded. */
export interface EndOptions {
  /** How the song went, and how it stands against the record of its mode. */
  readonly song?: { readonly result: JamResult; readonly record: RecordOutcome };
  /** This ending had never been seen in this browser. */
  readonly firstTime?: boolean;
  readonly previousCount?: number;
  /** The last pull that brought the lift down. An old save has no record of the gesture. */
  readonly liftFailure?: string;
  /** The montage has reached its last frame, which the recap can share without a fade through black. */
  readonly swarmTime?: number;
}

/** What is seen of the house under the moon (moon-outside-barn.webp, 1536 x 719): all of it up to the well, which a stage less wide than the painting would cut in two. */
const MOON_PORCH = { x: 0, y: 4, w: 1254 } as const;

/** The swarm picture fades in from where the last scene left it: this many seconds into it. */
const SWARM_SECONDS = 9;

export class EndScene implements Scene {
  private time = 0;
  private recapAt = 0;
  private skip: HTMLButtonElement | null = null;
  private recordStamped = false;
  private discoveryStamped = false;
  private album: HTMLButtonElement | null = null;
  private collapse = false;
  private recap!: HTMLElement;
  /** Null for an ending with its own scene, such as the orchard or garage. */
  private readonly kind: FinaleKind | null;
  /** The evening before the lost night, so "replay this night" restores exactly what was at stake. */
  private readonly retry: GameState | null = null;
  /** The morning of the lost night's day, on the nights whose answer was in their day. */
  private readonly dayRetry: GameState | null = null;

  constructor(
    private readonly app: App,
    private readonly options: EndOptions = {},
  ) {
    const state = app.state;
    this.kind = state ? finaleOf(state) : null;
    // Nobody replays a night after holding all seven: only a lost house offers it.
    if (state && lostNight(state)) {
      const points = app.history(state).filter(point => point.state.day === state.day);
      const dusk = points.find(point => point.moment === 'night');
      const saved = dusk?.state ?? legacyEvening(state);
      this.retry = saved ? replayState({ moment: 'night', state: saved }, state) : null;
      const morning = offersDayAgain(state) && (points.find(point => point.moment === 'morning')?.state ?? daybreakOf(state));
      this.dayRetry = morning ? replayState({ moment: 'morning', state: morning }, state) : null;
    }
  }

  private readonly moonLane = new Image();

  /** The last picture is there as soon as the black lifts. */
  prepare(): Promise<void> {
    const state = this.app.state, fate = state?.fate ?? null;
    switch (fate) {
      case 'charred': return prepareLastMenu();
      case 'outside': case 'werewolves': return this.loadMoonLane().decode().catch(() => undefined);
      case 'horn': return warmArt(WINDSCREEN_ART);
      case 'lift': return warmArt(LIFT_ART);
      case null:
        if (this.kind === 'desk' || this.kind === null) return warmArt(plateArt(this.fallenGarden()));
        return warmArt(state && dawnSongOf(state) === 'unplayed' ? plateArt('plate_victory') : plateArt(SWARMED.plate, oneArmed(state)));
      default: return warmArt(plateArt(chapterEndPlate(chapterOfFate(fate))));
    }
  }

  private loadMoonLane(): HTMLImageElement {
    if (!this.moonLane.src) this.moonLane.src = moonPorchUrl;
    return this.moonLane;
  }

  /** The garden of the night it fell on: her lectern only once she has come, his mower only if he was stopped. */
  private fallenGarden(): Picture {
    const state = this.app.state;
    return fallenGardenPicture(state?.lastNight?.night ?? state?.day ?? 1, {
      stopped: state ? neighborsStopped(state) : [], arrived: state?.lastNight?.bossArrived ?? null,
    });
  }

  enter(): void {
    const state = this.app.state;
    if (state?.fate === 'outside' || state?.fate === 'werewolves') this.loadMoonLane();
    const fate = state?.fate ?? null;
    const dawn = this.kind === 'dawn';
    audio.setAmbience(dawn || fate ? 'day' : 'night');
    // The quiet theme of the seventh dawn comes back once it is all over: it was never a victory.
    audio.setMusic(dawn ? 'won' : 'none');
    const s = S();
    if (fate === 'charred') {
      hush();
      audio.play('epic_flare', .65, .76);
      void audio.prepareSample('vo_fifth_back').then(() => {
        if (this.recap?.isConnected) say('vo_fifth_back', { interrupt: true, subtitle: false });
      });
    }
    const night = state?.lastNight?.night ?? state?.day ?? 1;
    const totals = state?.totals ?? { kills: 0, triggers: 0, searches: 0 };
    // Nights held: all of them at the seventh dawn; up to the lost one otherwise; the orchard comes the morning after its night.
    const held = dawn ? LAST_NIGHT : (fate === 'charred' || fate === 'horn' || fate === 'lift' || fate === 'outside' || fate === 'werewolves')
      ? Math.max(0, (state?.day ?? 1) - 1) : fate === 'bitten' ? SHED_TIME.night : fate ? (state?.day ?? 0) : Math.max(0, night - 1);

    const counts = { ...totals, held };
    const stats = el('ul', { class: 'end-stats' }, (['held', 'kills', 'triggers', 'searches'] as const).map(key =>
      el('li', {}, [el('b', { text: String(counts[key]) }), ' ', fmt(s.end.stats[key], { n: counts[key] })])));
    if (state && !hasLeftArm(state)) stats.append(el('li', { class: 'end-arm', text: s.end.oneArm }));

    const buttons: HTMLElement[] = [];
    const primary = (label: string, onClick: () => void): HTMLElement => el('button', { class: `btn ${buttons.length === 0 ? 'btn-primary' : ''}`, text: label, onClick });
    // A chapter ended it: the night before was won, so it is that morning that is played again.
    const again = state ? retryChapter(state) : null;
    if (again?.ok) {
      const { state: morning, chapter } = again.value;
      buttons.push(
        primary(s.chapter[chapter].retry, () => {
          this.app.state = morning;
          this.app.save();
          goChapter(this.app, chapter);
        }),
      );
    }
    if (this.retry) {
      const evening = this.retry;
      buttons.push(
        primary(s.end.retryNight, () => {
          this.app.state = evening;
          this.app.save();
          goNightfall(this.app);
        }),
      );
    }
    const morning = this.dayRetry;
    if (morning) buttons.push(primary(s.end.retryDay, () => this.retryDay(morning)));
    // The song again, from the shed: the run stays where it ended, only the record can move.
    // Left before its first note, the song was never played: the same action plays it, not again.
    const encore = state && dawnSongOf(state) === 'unplayed' ? s.end.encoreFirst : s.end.encore;
    if (dawn) buttons.push(primary(encore, () => goFinale(this.app, { encore: true })));
    if (dawn && state && (this.options.song?.result.full || wholeSongGiven(state))) buttons.push(bandPhotosButton(this.app, state));
    if (state && this.app.history(state).length) {
      buttons.push(primary(rewindLabel(), () => openRewind(this.app, state)));
    }
    buttons.push(
      primary(s.end.newGame, () => this.confirm(
        L('Remplacer cette partie ?', 'Replace this run?'),
        L('Vous repartirez au jour 1. Les points de reprise de cette partie seront effacés. Vous garderez vos fins et vos records.',
          'You’ll start on day 1 and lose the checkpoints for this run. Your endings and records will stay.'),
        s.end.newGame, () => {
          this.app.state = newCampaign((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0);
          this.app.save();
          goDay(this.app, { reveal: true });
        },
      )),
      el('button', { class: 'btn', text: s.end.menu, onClick: () => goTitle(this.app) }),
      el('button', { class: 'btn', text: s.credits.menu, onClick: () => this.app.go(() => new CreditsScene(this.app)) }),
    );

    const title = fate ? s.end.fate[fate].title : dawn ? s.end.dawn.title : s.end.lostTitle;
    const text = fate
      ? fmt(s.end.fate[fate].text, {
        n: (state?.day ?? 2) + Number(fate === 'throat' || fate === 'turned' || fate === 'bled'),
        when: state && fate === 'bitten' ? shedWhen(state) : '',
      })
      : dawn
        ? (state && dawnSongOf(state) === 'unplayed' ? s.end.dawn.unplayed : s.end.dawn.text)
        : this.fallenText(state, night);
    const liftFailure = fate === 'lift' ? this.options.liftFailure : undefined;
    this.collapse = !!liftFailure && !calmMotion();
    this.recapAt = this.collapse ? LIFT_RECAP : 0;
    const heading = el('h1', { text: title });
    heading.tabIndex = -1;
    this.album = albumButton('end');
    if (this.album && this.options.firstTime && !calmMotion()) {
      const { seen, total } = endingsTally();
      const n = this.options.previousCount ?? Math.max(0, seen - 1);
      this.album.textContent = fmt(s.end.seen, { n, total });
    }
    const tracks = state && nightTraces(this.app.ui, state, morning ? {
      label: L('Reprendre ici', 'Retry here'),
      inspect: (target, dialog) => {
        const hour = clockLabel(morning.hoursLeft);
        this.confirm(
          L(`Reprendre le jour ${morning.day} à ${hour} ?`, `Retry day ${morning.day} at ${hour}?`),
          target.label + ' · ' + target.detail + '. ' +
            L('Vous retrouverez ces pas en blanc dans le jardin. La suite de cette partie sera remplacée.',
              'You’ll see these steps in white in the yard. Progress after this point will be replaced.'),
          s.end.retryDay, () => closeOnAnswer(dialog, () => this.retryDay(morning, target)),
        );
      },
    } : undefined);
    this.recap = el('div', { class: `center-col end ${fate === 'lift' ? 'lift-ending' : this.kind ?? 'fate'}` }, [
      el('div', { class: 'end-details' }, [
        this.options.firstTime ? el('div', { class: 'end-new', text: s.end.newEnding }) : null,
        heading,
        el('p', { class: 'end-story', text }),
        liftFailure ? el('p', { class: 'lift-cause', text: liftFailure }) : null,
        this.songCard(),
        this.radioLine(state),
        stats,
      ]),
      el('div', { class: 'row end-actions' }, buttons),
      el('div', { class: 'end-links' }, [tracks, this.album]),
    ]);
    this.recap.hidden = this.collapse;
    this.app.ui.append(this.recap);
    if (this.collapse) {
      this.skip = el('button', { class: 'btn ending-skip', text: s.end.recap, onClick: () => this.showRecap() });
      this.app.ui.append(this.skip);
    } else unasked(this.recap);
  }

  /** A marked step is a visual aid only. Both ways back restore the exact same checkpoint. */
  private retryDay(morning: GameState, target?: TraceSpot): void {
    const dawn = this.app.history(morning).find(p => p.moment === 'morning' && p.state.day === morning.day);
    if (dawn) this.app.rewind(dawn, morning);
    else {
      this.app.state = morning;
      this.app.save();
    }
    goDay(this.app, target ? {
      morningView: { rot: sectorRotation(target.sector), zoom: 1.2, cx: target.spot.x, cy: target.spot.y },
      footprints: { ...target.trace, previousAttempt: true },
    } : { reveal: true });
  }

  private confirm(title: string, text: string, label: string, proceed: () => void): void {
    const back = el('button', { class: 'btn', text: S().title.back, onClick: () => closeSoftly(dialog) });
    const accept = el('button', { class: 'btn btn-primary', text: label, onClick: () => closeOnAnswer(dialog, proceed) });
    const dialog = el('dialog', { class: 'end-confirm' }, [
      el('h2', { text: title }), el('p', { text }), el('footer', {}, [back, accept]),
    ]);
    dialog.setAttribute('aria-label', title);
    dialog.addEventListener('close', () => dialog.remove());
    dialog.addEventListener('keydown', event => event.stopPropagation());
    this.app.ui.append(dialog);
    dialog.showModal();
    back.focus({ preventScroll: true });
    // The second tap of a double tap can land on the newly opened dialog.
    accept.disabled = true;
    window.setTimeout(() => { accept.disabled = false; }, 320);
  }

  /** A fallen house: the sentence of that night's neighbour or the plain one, then the tarp nobody has lifted. */
  private fallenText(state: GameState | null, night: number): string {
    const s = S().end;
    const fallen = state ? fallenHouseOf(state) : { night, neighbor: null, tarp: false, dry: false, porch: false };
    if (fallen.porch) return fmt(s.lostPorch, { n: fallen.night });
    const plain = fallen.dry ? s.lostDry : s.lostText;
    const sentence = fmt(fallen.neighbor ? s.lostTo[fallen.neighbor] : plain, { n: fallen.night });
    const dry = fallen.neighbor && fallen.dry ? `${sentence} ${s.lostDryTail}` : sentence;
    // The gun was empty and he held the lead to a box he never went for: the job left undone is said, like the tarp's.
    const box = state ? shellLeadLeftBehind(state) : null;
    const how = box ? `${dry} ${S().shellTrail.end[box]}` : dry;
    // The village arrives after the mail carrier.
    const crowd = state && fallen.night === MIGRATION_NIGHT && !stoveReserved(state) ? `${how} ${s.lostCrowd}` : how;
    return fallen.tarp ? `${crowd} ${s.lostTarp}` : crowd;
  }

  /** One line about the morning on the radio, if it led anywhere. */
  private radioLine(state: GameState | null): HTMLElement | null {
    const epilogue = state ? epilogueOf(state) : null;
    if (!state || !epilogue || !state.radio.call) return null;
    const ally = allyOf(state.radio.call, state.radio.answer);
    const text = fmt(S().end.radio[epilogue], { sector: ally ? S().sector[ally.sector] : '' });
    return el('p', { class: 'end-radio', text });
  }

  /** The song: how many, how well, which way, whether to the end; and the record. */
  private songCard(): HTMLElement | null {
    const song = this.options.song;
    if (!song) return null;
    const s = S().end.jam;
    const { result, record } = song;
    const mode = S().finale.mode[result.mode].name;
    const standing = el('div', { class: 'jam-record' });
    if (!record.record?.score) {
      standing.textContent = s.noScore;
    } else if (record.beaten && record.previous) {
      standing.classList.add('beaten');
      standing.append(el('b', { text: s.newRecord }), el('span', { text: fmt(s.previous, { n: record.previous.score }) }));
    } else if (!record.previous?.score) {
      standing.classList.add('first');
      standing.textContent = fmt(s.firstRecord, { mode });
    } else {
      standing.textContent = fmt(s.record, { mode, n: record.record.score });
    }
    return el('div', { class: 'jam-result' }, [
      el('div', { class: 'jam-total' }, [el('b', { text: String(result.score) }), el('span', { text: S().finale.guitar })]),
      el('div', { class: 'jam-lines' }, [
        el('span', { text: fmt(s.detail, { hits: result.hits, best: result.best, perfect: result.perfect }) }),
        el('span', { text: `${result.mown} ${fmt(s.mown, { n: result.mown })} · ${mode}` }),
        el('span', { class: result.full ? 'full' : 'early', text: result.full ? s.full : s.early }),
      ]),
      standing,
    ]);
  }

  update(dt: number): void {
    const previous = this.time;
    this.time += dt;
    if (this.collapse) {
      if (calmMotion()) this.showRecap();
      else {
        if (previous < LIFT_FALL - .14 && this.time >= LIFT_FALL - .14) audio.play('tin', .46);
        if (previous < LIFT_IMPACT && this.time >= LIFT_IMPACT) audio.play('thud');
        if (this.time >= LIFT_RECAP) this.showRecap();
      }
    }
    if (!this.discoveryStamped && this.options.firstTime && !this.collapse && this.time >= this.recapAt + .5) {
      this.discoveryStamped = true;
      audio.play('stamp');
      this.recap.classList.add('stamped');
      if (this.album) {
        const { seen, total } = endingsTally();
        this.album.textContent = fmt(S().end.seen, { n: seen, total });
      }
    }
    if (!this.recordStamped && this.options.song?.record.beaten && this.time >= this.recapAt + .90) {
      this.recordStamped = true;
      audio.play('blast');
    }
  }

  private showRecap(): void {
    const focused = document.activeElement === this.skip;
    this.skip?.remove();
    this.skip = null;
    this.collapse = false;
    this.recapAt = this.time;
    this.recap.hidden = false;
    unasked(this.recap);
    if (focused) this.recap.querySelector('h1')?.focus({ preventScroll: true });
  }

  onKeyDown(code: string, event: KeyboardEvent): void {
    if (!this.collapse || !['Space', 'Enter', 'Escape'].includes(code)) return;
    event.preventDefault();
    this.showRecap();
  }

  render(ctx: CanvasRenderingContext2D): void {
    const state = this.app.state;
    const still = calmMotion();
    const settle = still ? 0 : smoothstep(0, 1.6, this.time);
    if (state?.fate === 'charred') {
      drawLastMenu(ctx, still ? 3 : this.time);
      return;
    }
    if (state?.fate === 'horn') {
      drawWindscreen(ctx, 1);
      return;
    }
    if (state?.fate === 'lift') {
      drawLiftEnding(ctx, this.time, oneArmed(state), !this.collapse || still);
      return;
    }
    if (state?.fate === 'outside' || state?.fate === 'werewolves') {
      const { x, y, w } = MOON_PORCH;
      if (this.moonLane.complete && this.moonLane.naturalWidth) ctx.drawImage(this.moonLane, x, y, w, w * STAGE_H / STAGE_W, 0, 0, STAGE_W, STAGE_H);
      return;
    }
    if (state?.fate) {
      drawPlate(ctx, chapterEndPlate(chapterOfFate(state.fate)), { zoom: 1.02 + settle * .012, focusY: 0.45 });
      return;
    }
    if (this.kind === 'desk' || this.kind === null) {
      drawPlate(ctx, this.fallenGarden(), { zoom: 1.02 + settle * .012, focusY: 0.45 });
      return;
    }
    // Left before the first note: the garden where they wait, never the picture of a concert he has not seen.
    if (state && dawnSongOf(state) === 'unplayed') drawPlate(ctx, 'plate_victory', { zoom: 1.02 + settle * .012, focusY: 0.45 });
    // The last picture of the mower, where the scene left it: still closing in, very slowly.
    else {
      const last = still ? SWARM_SECONDS : this.options.swarmTime ?? SWARM_SECONDS;
      const coast = still ? 0 : .4 * (1 - Math.exp(-this.time / .4));
      drawPlate(ctx, SWARMED.plate, { zoom: SWARMED.zoom(last + coast), focusY: 0.5, oneArmed: oneArmed(state) });
    }
    ctx.globalAlpha = SWARMED.veil;
    ctx.fillStyle = '#0a0604';
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    ctx.globalAlpha = 1;
  }
}
