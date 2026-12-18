// The opening, as the creator described it: the menu IS the protagonist's computer screen.
// Start → the news breaks in → a long drag, smoke fills the frame → "plus tard".

import { RewindScene, rewindLabel } from './rewind';
import { watched, markWatched } from '../engine/replays';
import { newCampaign } from '../core/game';
import { fallenDeskPicture } from '../core/pictures';
import { shownVersion } from '../core/version';
import { STAGE_H, STAGE_W, type App, type Scene } from '../engine/app';
import { assetUrl, sprite } from '../engine/assets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { S, fmt, getLang, setLang } from '../engine/i18n';
import { albumButton } from './ending-album';
import { hush, say, sayOnce } from '../engine/voice';
import { SAVER_AFTER, SAVER_CORNER_AT, saverAt } from '../engine/saver';
import { drawPlate } from './common';
import { CreditsScene } from './credits';
import { JOINT, MUG, POWER, SPEAKER, VOLUME_STEP_CLICK, VOLUME_STEP_WHEEL, desk, inside } from './desk';
import { goDay, goTitle, resumeGame, replayChapter } from './flow';
import { calmMotion } from '../render/lighting';
import { openingSmoke } from '../render/opening-smoke';

const SAVER_TINTS = ['#d8f2e8', '#f2a531', '#9fd8e3', '#e0725c', '#c8f08a', '#d9a8e6'] as const;
const MIRE_SECONDS = 7;
/** Up, up, down, down, left, right, left, right, B, A — by position, so any layout types it. */
const CODE = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'KeyB', 'KeyA'] as const;

/** The build in the glass's corner. A note, not a control: read by name, never focused or clicked. */
function versionLabel(): HTMLElement {
  const { title } = S();
  const { stage, number } = shownVersion(__APP_VERSION__);
  const prefix = import.meta.env.MODE === 'demo' ? (getLang() === 'fr' ? 'Démo · ' : 'Demo · ') : '';
  const label = prefix + fmt(title.version[stage], { n: number });
  const node = el('div', { class: 'crt-version', text: label });
  node.setAttribute('role', 'note');
  node.setAttribute('aria-label', fmt(title.version.named, { label }));
  return node;
}

export class TitleScene implements Scene {
  /** Scene time of the last sign of life from the player. */
  private lastInput = 0;
  private saver: { readonly node: HTMLElement; readonly logo: HTMLElement; readonly at: number; cornered: boolean } | null = null;
  private mire: { readonly node: HTMLElement; readonly until: number } | null = null;
  private typed = 0;
  private lastPointer = { x: -1, y: -1 };
  private root!: HTMLElement;
  private view: 'main' | 'options' | 'confirm' = 'main';
  private time = 0;
  private alive = true;
  private recentDrags: number[] = [];

  constructor(private readonly app: App, private readonly whenReady: (launch: () => void) => void = launch => launch()) {}

  enter(): void {
    desk.reset();
    audio.setAmbience('room');
    audio.setMusic('title');
    this.root = el('div', { class: 'crt' });
    this.app.ui.append(this.root);
    desk.mount(this.app.ui);
    this.build();
  }

  exit(): void {
    this.alive = false;
    this.app.canvas.style.cursor = '';
    this.app.canvas.style.filter = '';
    // Whatever the hand was doing, the news finds the desk as it was.
    desk.reset();
  }

  // ───────────────────────────── Easter eggs ─────────────────────────────

  private readonly onExhale = (): void => {
    // Scene time slows down in a background tab. The thirty seconds are real time.
    const now = performance.now();
    this.recentDrags = this.recentDrags.filter((at) => now - at < 30_000);
    this.recentDrags.push(now);
    if (this.recentDrags.length === 5) this.whenReady(() => this.app.go(() => new AsleepAtDeskScene(this.app)));
  };

  private togglePower(): void {
    desk.powered = !desk.powered;
    this.root.classList.toggle('off', !desk.powered);
    this.syncMenuAvailability();
    this.root.classList.toggle('waking', desk.powered);
    if (desk.powered) {
      // The class only carries the wake-up animation: left on, every menu redraw would replay it.
      const root = this.root;
      window.setTimeout(() => root.classList.remove('waking'), 750);
      audio.play('crt_on');
      audio.setAmbience('room');
      audio.setMusic('title');
      window.setTimeout(() => this.alive && sayOnce('egg:on', 'vo_egg_on'), 900);
    } else {
      audio.play('crt_off');
      audio.setMusic('none');
      audio.setAmbience('none');
      window.setTimeout(() => this.alive && !desk.powered && sayOnce('egg:off', 'vo_egg_off'), 900);
    }
  }

  private setVolume(volume: number): void {
    audio.setVolume(volume);
    audio.play('knob');
    desk.showVolume(this.time);
    if (this.view === 'options') this.build();
  }

  /** The player moved: the screensaver, if it was on, gives the menu back. */
  private awake(): void {
    this.lastInput = this.time;
    if (!this.saver) return;
    this.saver.node.remove();
    this.saver = null;
    this.syncMenuAvailability();
  }

  private startSaver(): void {
    const logo = el('div', { class: 'saver-logo', html: 'PUTRID<b>SWARM</b>' });
    const node = el('div', { class: 'crt-saver' }, [logo]);
    this.root.append(node);
    this.saver = { node, logo, at: this.time, cornered: false };
    this.syncMenuAvailability();
  }

  private updateSaver(): void {
    if (!this.saver) {
      if (desk.powered && this.view === 'main' && !this.mire && !desk.busy && this.time - this.lastInput > SAVER_AFTER) {
        if (document.querySelector('.ending-album[open]')) this.lastInput = this.time;
        else this.startSaver();
      }
      return;
    }
    if (!desk.powered) {
      this.awake();
      return;
    }
    const t = this.time - this.saver.at;
    const at = saverAt(t);
    this.saver.logo.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
    this.saver.logo.style.color = SAVER_TINTS[at.hits % SAVER_TINTS.length] as string;
    if (!this.saver.cornered && t >= SAVER_CORNER_AT) {
      this.saver.cornered = true;
      this.saver.node.classList.add('cornered');
      audio.play('ready');
      window.setTimeout(() => this.alive && sayOnce('egg:corner', 'vo_egg_corner'), 500);
    }
  }

  /** The code everyone knows: the monitor finds a channel that has not broadcast for a long time. */
  private showMire(): void {
    if (this.mire || !desk.powered) return;
    const node = el('div', { class: 'crt-mire' }, [
      el('div', { class: 'bars' }, Array.from({ length: 8 }, () => el('i'))),
      el('div', { class: 'disc' }, [el('b', { text: 'PUTRID TV' }), el('span', { text: S().title.mire })]),
      el('div', { class: 'greys' }, Array.from({ length: 6 }, () => el('i'))),
    ]);
    this.root.append(node);
    this.mire = { node, until: this.time + MIRE_SECONDS };
    this.syncMenuAvailability();
    audio.play('camera');
    window.setTimeout(() => this.alive && sayOnce('egg:mire', 'vo_egg_mire'), 1200);
  }

  onPointerDown(pointer: { x: number; y: number }): void {
    this.awake();
    if (inside(POWER, pointer.x, pointer.y)) this.togglePower();
    else if (inside(JOINT, pointer.x, pointer.y)) desk.take('joint', this.time);
    else if (inside(MUG, pointer.x, pointer.y)) desk.take('mug', this.time);
    // One click turns it down a notch; past silence it comes back up to full.
    else if (inside(SPEAKER, pointer.x, pointer.y)) this.setVolume(audio.volume < VOLUME_STEP_CLICK / 2 ? 1 : audio.volume - VOLUME_STEP_CLICK);
  }

  onPointerMove(pointer: { x: number; y: number }): void {
    // The pointer is also reported when it has not moved (a scene change): only a real move wakes the screen.
    if (Math.hypot(pointer.x - this.lastPointer.x, pointer.y - this.lastPointer.y) > 2) {
      this.lastPointer = { x: pointer.x, y: pointer.y };
      this.awake();
    }
    desk.pointerAt(pointer.x, pointer.y);
    const hot = [POWER, JOINT, MUG, SPEAKER].some((spot) => inside(spot, pointer.x, pointer.y));
    this.app.canvas.style.cursor = hot ? 'pointer' : '';
    if (inside(SPEAKER, pointer.x, pointer.y)) desk.showVolume(this.time, 0.4);
  }

  onWheel(deltaY: number, pointer: { x: number; y: number }): void {
    this.awake();
    if (!inside(SPEAKER, pointer.x, pointer.y) || deltaY === 0) return;
    this.setVolume(audio.volume + (deltaY < 0 ? VOLUME_STEP_WHEEL : -VOLUME_STEP_WHEEL));
  }

  private syncMenuAvailability(): void {
    const menu = this.root.querySelector<HTMLElement>('.crt-menu');
    if (menu) menu.inert = !desk.powered || !!this.saver || !!this.mire;
  }

  private build(focusItem = (document.activeElement as HTMLElement | null)?.dataset.menuItem): void {
    const s = S();
    const saved = this.app.loadSave();
    const logoUrl = assetUrl('logo');
    const logo = logoUrl ? el('img', { class: 'logo' }) : el('div', { class: 'logo-text', html: 'PUTRID<b>SWARM</b>' });
    if (logoUrl) (logo as HTMLImageElement).src = logoUrl;

    const item = (id: string, label: string, onClick: () => void, disabled = false): HTMLButtonElement =>
      el('button', {
        data: { menuItem: id },
        text: label,
        disabled,
        onClick: () => {
          audio.play('click');
          onClick();
        },
      });

    let menu: HTMLElement;
    if (this.view === 'options') {
      menu = el('div', { class: 'menu options' }, [
        item('language', `${s.title.language} · ${s.lang}`, () => {
          setLang(getLang() === 'fr' ? 'en' : 'fr');
          this.build();
        }),
        item('sound', `${s.title.sound} · ${audio.enabled ? s.title.on : s.title.off}`, () => {
          audio.setEnabled(!audio.enabled);
          this.build();
        }),
        item('music', `${s.title.music} · ${audio.musicEnabled ? s.title.on : s.title.off}`, () => {
          audio.setMusicEnabled(!audio.musicEnabled);
          this.build();
        }),
        item('volume', `${s.title.volume} · ${Math.round(audio.volume * 100)} %`, () => {
          audio.setVolume(audio.volume < VOLUME_STEP_CLICK / 2 ? 1 : audio.volume - VOLUME_STEP_CLICK);
          this.build();
        }),
        item('back', s.title.back, () => {
          this.view = 'main';
          this.build('options');
        }),
      ]);
    } else if (this.view === 'confirm') {
      menu = el('div', { class: 'menu' }, [
        // A second tap at the position of Start must never replace a save.
        item('keep', s.title.no, () => {
          this.view = 'main';
          this.build('start');
        }),
        item('replace', s.title.yes, () => this.begin()),
      ]);
    } else {
      menu = el('div', { class: 'menu' }, [
        item('start', s.title.start, () => {
          if (saved) {
            this.view = 'confirm';
            this.build('keep');
          } else this.begin();
        }),
        item(
          'continue',
          s.title.continue,
          () => {
            if (saved) this.whenReady(() => resumeGame(this.app, saved));
          },
          !saved,
        ),
        saved && this.app.history(saved).length > 0
          ? item('rewind', getLang() === 'fr' ? 'Reprendre à…' : rewindLabel(), () => this.whenReady(() => this.app.go(() => new RewindScene(this.app, saved))))
          : null,
        item('options', s.title.options, () => {
          this.view = 'options';
          this.build('language');
        }),
        item('credits', S().credits.menu, () => this.whenReady(() => this.app.go(() => new CreditsScene(this.app)))),
      ]);
    }

    const newsUrl = assetUrl('plate_news');
    const inset = el('div', { class: 'crt-inset' }, [el('span', { text: s.intro.live })]);
    if (newsUrl) inset.style.backgroundImage = `url(${newsUrl})`;

    const note = this.view === 'confirm' ? s.title.confirmNew : import.meta.env.MODE === 'demo'
      ? (getLang() === 'fr' ? 'Deux nuits et le verger' : 'Two nights and the orchard') : '';
    // Endings seen, in a corner of the screen, once there is at least one: nothing to count before that.
    const seen = this.view === 'confirm' ? null : albumButton('crt',(id,snapshot)=>this.whenReady(()=>replayChapter(this.app,id,snapshot)));
    this.root.replaceChildren(el('div', { class: 'crt-menu' }, [logo, menu, inset, el('div', { class: 'crt-note', text: note }), seen, versionLabel()]));
    // Whatever was over the menu stays over it when the menu is redrawn.
    if (this.mire) this.root.append(this.mire.node);
    if (this.saver) this.root.append(this.saver.node);
    this.syncMenuAvailability();
    if (focusItem) menu.querySelector<HTMLButtonElement>(`[data-menu-item="${CSS.escape(focusItem)}"]`)?.focus();
  }

  private begin(): void {
    this.whenReady(() => {
      if (watched('skip') && watched('intro')) {
        this.app.state = newCampaign((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0);
        this.app.save();
        goDay(this.app, { reveal: true });
      } else this.app.go(() => new IntroScene(this.app));
    });
  }

  update(dt: number): void {
    this.time += dt;
    desk.update(this.time, this.onExhale);
    this.updateSaver();
    if (this.mire && (this.time >= this.mire.until || !desk.powered)) {
      this.mire.node.remove();
      this.mire = null;
      this.syncMenuAvailability();
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    desk.draw(ctx, this.time);
    const grade = desk.grade(this.time);
    if (grade !== this.app.canvas.style.filter) this.app.canvas.style.filter = grade;
  }

  onKeyDown(code: string, event: KeyboardEvent): void {
    const sleeping = this.saver !== null;
    this.awake();
    if (sleeping) {
      event.preventDefault();
      return;
    }
    if (!desk.powered || this.mire) return;
    this.typed = code === CODE[this.typed] ? this.typed + 1 : code === CODE[0] ? 1 : 0;
    if (this.typed === CODE.length) {
      this.typed = 0;
      this.showMire();
      return;
    }
    // The way out of a sub-menu never depends on reaching its last line.
    if (code === 'Escape' && this.view !== 'main') {
      audio.play('click');
      const parent = this.view === 'options' ? 'options' : 'start';
      this.view = 'main';
      this.build(parent);
      return;
    }
    if ((code === 'Enter' || code === 'NumpadEnter') && this.view === 'main' && !(event.target instanceof HTMLButtonElement)) {
      const saved = this.app.loadSave();
      if (saved) this.whenReady(() => resumeGame(this.app, saved));
      else this.begin();
    }
  }
}

/** Five drags in thirty seconds: he falls asleep at the desk, the evening before anything was boarded up. Not an ending that is counted. */
class AsleepAtDeskScene implements Scene {
  constructor(private readonly app: App) {}

  enter(): void {
    hush();
    audio.setMusic('none');
    audio.setAmbience('none');
    audio.play('thud');
    const s = S();
    const back = el('button', { class: 'btn btn-primary', text: s.end.menu, onClick: () => goTitle(this.app) });
    this.app.ui.append(el('div', { class: 'center-col end' }, [
      el('div', { class: 'end-details' }, [
        el('h1', { text: s.title.asleep.title }),
        el('p', { text: s.title.asleep.text }),
      ]),
      el('div', { class: 'row end-actions' }, [back]),
    ]));
    back.focus();
  }

  update(): void {}

  render(ctx: CanvasRenderingContext2D): void {
    // Before the first night nothing is boarded up and every neighbour is alive: the door giving way
    // on people nobody knows, framed right of the surveillance desk that does not exist yet.
    drawPlate(ctx, fallenDeskPicture(0), { zoom: 1.2, focusX: 1, focusY: 0.35 });
  }
}

type IntroPhase = 'news' | 'smoke' | 'later';

interface Puff {
  born: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  grow: number;
  rotation: number;
  spin: number;
}

/** Reading speed of the broadcast caption when there is no recording to follow. */
const CAPTION_CHARS_PER_SECOND = 17;
const ANCHOR_CUE = 1.5;
const NEWS_TAIL_SECONDS = 1.4;
const SMOKE_SECONDS = 5;
const LATER_SECONDS = 5.2;
const LATER_VOICE_CUE = .9;
/** A breath between Hugo's last word and the yard. */
const LATER_VOICE_TAIL = .3;
const SMOKE_CLEAR_SECONDS = .75;

function smokeVeil(elapsed: number): number {
  const t = Math.min(1, Math.max(0, (elapsed / SMOKE_SECONDS - .45) / .55));
  return t * t;
}

export class IntroScene implements Scene {
  private phase: IntroPhase = 'news';
  private phaseTime = 0;
  private time = 0;
  private root!: HTMLElement;
  private caption!: HTMLElement;
  private advanceButton!: HTMLButtonElement;
  private broadcast = '';
  private sentences: RegExpMatchArray[] = [];
  private readonly puffs: Puff[] = [];
  private emitted = 0;
  private cutAt = 0;
  private done = false;
  private voiced = false;
  /** When the card gives way to the yard: never before Hugo has finished his line. */
  private laterEnds = LATER_SECONDS;
  /** How long the anchor speaks: the caption is paced on it. */
  private newsSeconds = 0;

  constructor(private readonly app: App) {}

  enter(): void {
    audio.setAmbience('room');
    audio.setMusic('none');
    audio.play('news');
    void audio.prepareSample('vo_broadcast');
    void audio.prepareSample('vo_later');
    const s = S();
    this.broadcast = s.intro.broadcast;
    this.sentences = [...this.broadcast.matchAll(/\S[^.!?]*[.!?]+|\S[^.!?]*$/g)];
    this.newsSeconds = ANCHOR_CUE + this.broadcast.length / CAPTION_CHARS_PER_SECOND;
    const newsUrl = assetUrl('plate_news');
    const news = el('div', { class: 'news' }, [
      el('div', { class: 'channel', text: s.intro.channel }),
      el('div', { class: 'live-tag', text: s.intro.live }),
      el('div', { class: 'headline', text: s.intro.headline }),
    ]);
    if (newsUrl) news.style.backgroundImage = `url(${newsUrl})`;
    this.caption = el('div', { class: 'caption', text: this.sentences[0]?.[0] ?? '' });
    this.caption.setAttribute('aria-hidden', 'true');
    this.advanceButton = el('button', { class: 'skip', text: s.intro.continue, onClick: event => {
      event.stopPropagation();
      this.next();
    } });
    this.root = el('div', { class: 'intro hit', data: { phase: this.phase }, onClick: () => this.next() }, [
      el('div', { class: 'crt intro-crt' }, [news]),
      el('p', { class: 'intro-transcript', text: this.broadcast }),
      this.caption, this.advanceButton,
    ]);
    desk.mountNote(this.root);
    this.app.ui.append(this.root);
  }

  exit(): void {
    hush();
  }

  private showPhase(phase: IntroPhase, ...content: HTMLElement[]): void {
    const focused = document.activeElement === this.advanceButton;
    this.phase = phase;
    this.phaseTime = 0;
    this.voiced = false;
    this.root.dataset.phase = phase;
    this.advanceButton.textContent = phase === 'later' ? S().intro.enterYard : S().intro.continue;
    this.root.replaceChildren(...content, this.advanceButton);
    if (focused) this.advanceButton.focus({ preventScroll: true });
  }

  private next(): void {
    if (this.done) return;
    if (this.phase === 'news') {
      this.showPhase('smoke');
      hush();
      audio.play('exhale');
    } else if (this.phase === 'smoke') {
      this.cutAt = Math.min(this.phaseTime, SMOKE_SECONDS);
      if (smokeVeil(this.cutAt) === 1) this.puffs.length = 0;
      const s = S();
      this.showPhase('later', el('div', { class: 'later' }, [el('h1', { text: s.intro.later }), el('p', { text: s.intro.laterSub })]));
      audio.setAmbience('none');
      audio.play('engine');
    } else {
      this.done = true;
      markWatched('intro');
      hush();
      this.app.state = newCampaign((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0);
      this.app.save();
      goDay(this.app, { reveal: true });
    }
  }

  update(dt: number): void {
    if (this.done) return;
    this.time += dt;
    this.phaseTime += dt;

    if (this.phase === 'news') {
      if (!this.voiced && this.phaseTime >= ANCHOR_CUE) {
        this.voiced = true;
        const spoken = audio.say('vo_broadcast', true);
        if (spoken > 0) this.newsSeconds = ANCHOR_CUE + spoken;
      }
      const progress = (this.phaseTime - ANCHOR_CUE) / (this.newsSeconds - ANCHOR_CUE);
      let caption = this.sentences[0];
      for (const sentence of this.sentences) {
        if ((sentence.index ?? 0) > progress * this.broadcast.length) break;
        caption = sentence;
      }
      if (caption && this.caption.textContent !== caption[0]) this.caption.textContent = caption[0];
      if (this.phaseTime > this.newsSeconds + NEWS_TAIL_SECONDS) this.next();
    } else if (this.phase === 'smoke') {
      // The drag: smoke rolls in from the right until nothing else is left.
      const t = Math.min(this.phaseTime, SMOKE_SECONDS);
      // Integrate the rate 10 + 14t. Each cloud has the same birth time on every display.
      const count = Math.floor(10 * t + 7 * t * t + 1e-9);
      if (calmMotion()) {
        this.puffs.length = 0;
        this.emitted = count;
      }
      while (this.emitted < count) {
        this.emitted++;
        const born = (Math.sqrt(100 + 28 * this.emitted) - 10) / 14;
        // The narrow breath becomes a rolling cloud. The ember feeds the slower, upright plume.
        const ember = this.emitted % 4 === 0;
        const spread = Math.min(1, born / 2.4);
        this.puffs.push({
          born,
          x: (ember ? .408 : .371) + spread * Math.random() * .28,
          y: (ember ? .449 : .303) + spread * (Math.random() - .56) * .44,
          vx: ember ? 13 + Math.random() * 68 : 82 + Math.random() * 133,
          vy: -(27 + Math.random() * 66),
          size: 25 + Math.random() * 45 + spread * 70,
          grow: 70 + Math.random() * 88,
          rotation: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 0.5,
        });
      }
      if (this.phaseTime > SMOKE_SECONDS) this.next();
    } else {
      if (!this.voiced && this.phaseTime >= LATER_VOICE_CUE) {
        this.voiced = true;
        // The line starts after the engine and runs past the card's own length: the scene change would cut its last words.
        const spoken = say('vo_later', { subtitle: false, interrupt: true });
        this.laterEnds = Math.max(LATER_SECONDS, this.phaseTime + spoken + LATER_VOICE_TAIL);
      }
      if (this.phaseTime >= SMOKE_CLEAR_SECONDS || calmMotion()) this.puffs.length = 0;
      if (this.phaseTime > this.laterEnds) this.next();
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    if (this.phase === 'news') {
      desk.draw(ctx, this.time);
      return;
    }
    const elapsed = this.phase === 'later' ? this.cutAt : this.phaseTime;
    const zoom = calmMotion() ? 1 : 1 + elapsed * .012;
    const art = sprite('plate_smoke');
    const w = Math.max(STAGE_W, STAGE_H * ((art?.w ?? STAGE_W) / (art?.h ?? STAGE_H))) * zoom;
    const h = w * ((art?.h ?? STAGE_H) / (art?.w ?? STAGE_W));
    const x = (STAGE_W - w) * .5;
    const y = (STAGE_H - h) * .35;
    if (this.phase === 'smoke') {
      drawPlate(ctx, 'plate_smoke', { zoom, focusY: .35 });
      if (!calmMotion()) {
        const emberX = x + w * .408;
        const emberY = y + h * .449;
        const glow = ctx.createRadialGradient(emberX, emberY, 1, emberX, emberY, 11 * zoom);
        const drag = Math.max(0, 1 - elapsed / 1.2);
        glow.addColorStop(0, `rgba(255, 161, 68, ${.16 + drag * .36})`);
        glow.addColorStop(1, 'rgba(255, 98, 28, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(emberX - 12 * zoom, emberY - 12 * zoom, 24 * zoom, 24 * zoom);
      }
    } else {
      ctx.fillStyle = '#cfc7b8';
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    }

    const onCard = this.phase === 'later';
    // Skipping early can carry a little haze into the card. A fully veiled cut stays clear.
    const opacity = onCard ? .35 * (1 - smokeVeil(this.cutAt)) * Math.max(0, 1 - this.phaseTime / SMOKE_CLEAR_SECONDS) : 1;
    const smoke = this.puffs.length ? openingSmoke() : undefined;
    for (const puff of this.puffs) {
      if (!smoke) break;
      const age = Math.max(0, elapsed + (onCard ? this.phaseTime : 0) - puff.born);
      const size = (puff.size + puff.grow * age) * zoom;
      ctx.save();
      ctx.translate(x + puff.x * w + puff.vx * age * zoom, y + puff.y * h + puff.vy * age * zoom);
      ctx.rotate(puff.rotation + puff.spin * age);
      ctx.globalAlpha = opacity * Math.min(.19, age * .23);
      ctx.drawImage(smoke, -size / 2, -size / 2, size, size);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    if (this.phase === 'smoke') {
      ctx.fillStyle = `rgba(207, 199, 184, ${smokeVeil(this.phaseTime)})`;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    }
  }

  onKeyDown(code: string, event?: KeyboardEvent): void {
    if (code !== 'Space' && code !== 'Enter' && code !== 'Escape') return;
    event?.preventDefault();
    this.next();
  }
}
