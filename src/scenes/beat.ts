// A moment the night stops for, read at the player's pace: a card beside the main monitor, one page at a time,
// over the camera frozen like a paused tape when a neighbour walks in. The night scene holds everything else.

import { textAt, type BeatStep } from '../core/beats';
import { assetUrl } from '../engine/assets';
import { audio, type Sfx } from '../engine/audio';
import { el } from '../engine/dom';
import { fmt, line, S } from '../engine/i18n';
import { unasked } from '../engine/unasked';
import { hush, say, type VoiceId } from '../engine/voice';
import { calmMotion } from '../render/lighting';
import './beat.css';

/** The camera frozen on the instant a neighbour came in. */
interface StillFeed {
  /** The main monitor's picture of that camera, at device pixels. */
  readonly still: HTMLCanvasElement;
  /** Where he stands on it, in monitor units. */
  readonly focus: { readonly x: number; readonly y: number };
  /** The camcorder caption: his name, then the camera. */
  readonly caption: readonly [string, string];
}

type FeedRect = { x: number; y: number; w: number; h: number };
type FeedCue = { readonly at: number; readonly sound: Sfx; readonly volume: number };

export type BeatFeed = StillFeed | {
  readonly drawMonitor: (ctx: CanvasRenderingContext2D, rect: FeedRect, elapsed: number, calm: boolean) => void;
  readonly caption: StillFeed['caption'];
  readonly cues: readonly FeedCue[];
} | {
  readonly drawShot: (ctx: CanvasRenderingContext2D, rect: FeedRect, elapsed: number, calm: boolean) => void;
  readonly hintAt: number;
  readonly cues: readonly FeedCue[];
};

export interface BeatOptions {
  readonly steps: readonly BeatStep[];
  /** What a `camera` page writes: the camera it happens on. */
  readonly camera?: string;
  /** What the pages' `{name}` marks stand for tonight (the hedge the tins rang at): pages themselves name none. */
  readonly vars?: Readonly<Record<string, string>>;
  readonly feed?: BeatFeed;
  /** The desk control a `point` page lights up. */
  readonly control?: (name: NonNullable<BeatStep['point']>) => HTMLElement | null;
  readonly onDone: () => void;
}

/** How far the frozen picture pushes in on him, and over how long. */
const PUSH = { zoom: 0.3, seconds: 9, calm: 0.12 } as const;
/** The tape's hiss under the frozen picture: low, and let go with a fade. */
const HISS = 0.11;
const CAPTION_DELAY = 0.45;
const CAPTION_RATE = 22;

const textOf = (path: string | undefined): string => (path ? textAt(S(), path) ?? '' : '');
const quoted = (said: string): string => line(`« ${said} »`, `“${said}”`);
const ease = (t: number): number => 1 - (1 - t) ** 3;

export class NightBeat {
  private readonly panel: HTMLElement;
  private readonly portrait = el('img', { class: 'beat-portrait' });
  private readonly title = el('h2');
  private readonly camera = el('p', { class: 'beat-camera' });
  private readonly said = el('blockquote', { class: 'beat-line' });
  private readonly body = el('p', { class: 'beat-text' });
  /** The lines under the text: what Hugo saw of it by day. */
  private readonly more = el('div', { class: 'beat-more' });
  private readonly button = el('button', { class: 'btn btn-primary' });
  private readonly count = el('span', { class: 'beat-count' });
  private readonly previousFocus: HTMLElement | null;
  private readonly spoken = new Set<number>();
  private index = 0;
  private elapsed = 0;
  private readonly playingCues = new Set<Sfx>();
  private pointed: HTMLElement | null = null;
  private quietened = false;
  private done = false;
  /** The camcorder caption written out whole: a click while it was being typed. */
  private typed = false;
  /** Hugo's line for a page, waiting for a line that was already running when the night stopped to end. */
  private pendingVoice: VoiceId | null = null;

  constructor(host: HTMLElement, private readonly options: BeatOptions) {
    this.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.title.id = 'night-beat-title';
    this.portrait.alt = '';
    this.panel = el('section', { class: `night-beat${options.feed ? ' over-feed' : ''}` }, [
      el('div', { class: 'beat-page' }, [this.portrait, this.title, this.camera, this.said, this.body, this.more]),
      el('footer', {}, [this.button, el('small', { text: S().beat.keys }), this.count]),
    ]);
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-modal', 'true');
    this.panel.setAttribute('aria-labelledby', this.title.id);
    if (this.hasShot) {
      this.panel.classList.add('shot-caption');
      this.body.id = 'night-shot-hint';
      this.panel.setAttribute('aria-describedby', this.body.id);
    }
    // One click anywhere on the card turns the page; the button is the same click.
    this.panel.addEventListener('click', () => this.advance());
    host.append(this.panel);
    this.show();
    // It comes up over the cameras, in the thick of it: a press meant for one of them does not turn its page.
    unasked(this.panel);
  }

  get hasFeed(): boolean {
    return this.options.feed !== undefined;
  }

  get hasShot(): boolean {
    return !!this.options.feed && 'drawShot' in this.options.feed;
  }

  /** Real time while the card is up (not while the pause menu covers it): the push-in and the hiss. */
  update(dt: number): void {
    const previous = this.elapsed;
    this.elapsed += dt;
    const feed = this.options.feed;
    if (feed && 'cues' in feed) {
      if ('hintAt' in feed && previous < feed.hintAt && this.elapsed >= feed.hintAt) this.panel.dataset.ordered = 'true';
      for (const cue of feed.cues) {
        if (previous < cue.at && this.elapsed >= cue.at) {
          audio.play(cue.sound, cue.volume);
          this.playingCues.add(cue.sound);
        }
      }
    }
    this.quietened = false;
    audio.hum('radio_static', this.hasFeed ? HISS : 0);
    if (this.pendingVoice && !audio.speaking) this.speak(this.pendingVoice);
  }

  /** The pause menu is over the card: the hiss goes, and comes back with the card. */
  quiet(): void {
    if (this.quietened) return;
    this.quietened = true;
    audio.hum('radio_static', 0);
    for (const sound of this.playingCues) audio.fadeOut(sound, .035);
    this.playingCues.clear();
  }

  /** Space or Enter turn the page; Escape and P are left to the night (its pause menu). Everything else waits. */
  keyDown(code: string, event: KeyboardEvent): boolean {
    if (code === 'Escape' || code === 'KeyP') return false;
    const turn = !event.defaultPrevented && (code === 'Space' || code === 'Enter' || code === 'NumpadEnter');
    // The focused button would take Enter or Space as a second click; Tab would leave the card.
    if (turn || code === 'Tab') event.preventDefault();
    if (turn) this.advance();
    return true;
  }

  advance(): void {
    if (this.done) return;
    // A click while the caption is being typed finishes writing it; the next one turns the page.
    if (!this.captionWritten()) {
      this.typed = true;
      return;
    }
    if (this.index + 1 < this.options.steps.length) {
      this.index++;
      this.show();
      return;
    }
    this.done = true;
    this.options.onDone();
  }

  private show(): void {
    const step = this.options.steps[this.index];
    if (!step) return;
    const s = S();
    const last = this.index === this.options.steps.length - 1;
    const url = step.portrait ? assetUrl(step.portrait) : undefined;
    this.portrait.hidden = !url;
    if (url) this.portrait.src = url;
    const text = (path: string | undefined): string => (this.options.vars ? fmt(textOf(path), this.options.vars) : textOf(path));
    this.title.textContent = text(step.title);
    this.camera.textContent = step.camera ? this.options.camera ?? '' : '';
    this.camera.hidden = !step.camera;
    const words = step.voice ? s.voice[step.voice as VoiceId] ?? '' : '';
    this.said.textContent = words ? quoted(words) : '';
    this.said.hidden = !words;
    this.body.textContent = text(step.text);
    this.body.hidden = !step.text;
    const more = (step.more ?? []).map(added => text(added.text)).filter(Boolean);
    this.more.replaceChildren(...more.map(words => el('p', { class: 'beat-text', text: words })));
    this.more.hidden = more.length === 0;
    this.button.textContent = last ? s.night.resume : s.beat.next;
    this.count.textContent = this.options.steps.length > 1 ? `${this.index + 1} / ${this.options.steps.length}` : '';
    this.panel.dataset.step = String(this.index);
    this.point(step.point);
    // Said once, when its page first comes up; written on the card, so no subtitle on top. A line still running
    // from before the night stopped is let finish first, with its subtitle.
    if (step.voice && !this.spoken.has(this.index)) {
      this.spoken.add(this.index);
      if (audio.speaking) this.pendingVoice = step.voice as VoiceId;
      else this.speak(step.voice as VoiceId);
    }
    this.button.focus();
  }

  private speak(voice: VoiceId): void {
    this.pendingVoice = null;
    // Nothing else may be heard or written over it: the card is the moment.
    hush();
    say(voice, { interrupt: true, subtitle: false });
  }

  /** Characters of the camcorder caption shown at `t` seconds into the moment. */
  private captionShown(t: number): number {
    if (this.typed || calmMotion()) return Infinity;
    return Math.max(0, Math.floor((t - CAPTION_DELAY) * CAPTION_RATE));
  }

  private captionWritten(): boolean {
    const feed = this.options.feed;
    if (!feed || !('still' in feed) || this.options.steps.length === 1) return true;
    const [who, where] = feed.caption;
    return this.captionShown(this.elapsed) >= who.length + where.length;
  }

  private point(name: BeatStep['point']): void {
    this.pointed?.classList.remove('beat-pointed');
    this.pointed = name ? this.options.control?.(name) ?? null : null;
    this.pointed?.classList.add('beat-pointed');
  }

  /** The frozen camera over the main monitor: pushed in on him, the tape's pause noise, the camcorder caption. */
  drawFeed(ctx: CanvasRenderingContext2D, rect: FeedRect): void {
    const feed = this.options.feed;
    if (!feed) return;
    const calm = calmMotion();
    const t = this.elapsed;
    if ('drawShot' in feed) {
      feed.drawShot(ctx, rect, t, calm);
      return;
    }
    if ('drawMonitor' in feed) {
      feed.drawMonitor(ctx, rect, t, calm);
      this.osd(ctx, rect, t, calm, feed.caption, true);
      return;
    }
    const k = 1 + (calm ? PUSH.calm : PUSH.zoom * ease(Math.min(1, t / PUSH.seconds)));
    const pull = calm ? 1 : ease(Math.min(1, t / PUSH.seconds));
    const w = rect.w / k;
    const h = rect.h / k;
    // The window slides from the whole picture towards him as it narrows, and never past its edges.
    const cx = clamp(rect.w / 2 + (feed.focus.x - rect.w / 2) * pull, w / 2, rect.w - w / 2);
    const cy = clamp(rect.h / 2 + (feed.focus.y - rect.h / 2) * pull, h / 2, rect.h - h / 2);
    const r = feed.still.width / rect.w;
    // A paused deck holds one field and shivers by a line now and then.
    const field = calm ? 0 : Math.floor(t * 12);
    const jitter = !calm && field % 5 === 0 ? 1 : 0;
    ctx.save();
    ctx.beginPath();
    ctx.rect(rect.x, rect.y, rect.w, rect.h);
    ctx.clip();
    ctx.drawImage(feed.still, (cx - w / 2) * r, (cy - h / 2) * r, w * r, h * r, rect.x, rect.y + jitter, rect.w, rect.h);
    ctx.fillStyle = 'rgba(12, 14, 18, 0.14)';
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    this.pauseNoise(ctx, rect, t, field);
    if (!calm && t < 0.4) tear(ctx, rect, 1 - t / 0.4);
    this.osd(ctx, rect, t, calm, feed.caption);
    ctx.restore();
  }

  /** The band of snow a paused tape shows near the bottom of the picture. */
  private pauseNoise(ctx: CanvasRenderingContext2D, rect: { x: number; y: number; w: number; h: number }, t: number, field: number): void {
    const y = rect.y + rect.h * (0.8 + 0.025 * Math.sin(t * 0.9));
    const band = 16;
    ctx.fillStyle = 'rgba(8, 10, 12, 0.35)';
    ctx.fillRect(rect.x, y, rect.w, band);
    let seed = field * 7919 + 17;
    const next = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 70; i++) {
      const light = 170 + next() * 80;
      ctx.fillStyle = `rgba(${light}, ${light + 8}, ${light + 4}, ${0.25 + next() * 0.5})`;
      ctx.fillRect(rect.x + next() * rect.w, y + next() * band, 6 + next() * 46, 1 + next() * 2);
    }
  }

  /** The deck's own words on the picture: PAUSE in a corner, the camcorder title typed in at the bottom. */
  private osd(ctx: CanvasRenderingContext2D, rect: FeedRect, t: number, calm: boolean, caption: StillFeed['caption'], livePicture = false): void {
    ctx.save();
    ctx.font = "700 22px 'Courier New', monospace";
    ctx.textBaseline = 'top';
    ctx.textAlign = 'right';
    ctx.lineJoin = 'round';
    const pause = `❚❚ ${S().night.paused.toUpperCase()}`;
    if (!livePicture && (calm || Math.floor(t * 1.6) % 4 !== 3)) outlined(ctx, pause, rect.x + rect.w - 18, rect.y + 44);
    const shown = livePicture ? Infinity : this.captionShown(t);
    const [who, where] = caption;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = "700 34px 'Courier New', monospace";
    outlined(ctx, who.toUpperCase().slice(0, shown), rect.x + 22, rect.y + rect.h - 52);
    ctx.font = "700 20px 'Courier New', monospace";
    outlined(ctx, where.toUpperCase().slice(0, Math.max(0, shown - who.length)), rect.x + 24, rect.y + rect.h - 24);
    ctx.restore();
  }

  dispose(): void {
    this.done = true;
    this.quiet();
    this.point(undefined);
    this.panel.remove();
    const back = this.previousFocus;
    if (back && back !== document.body && back.isConnected && !back.closest('[inert]')) back.focus();
  }
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function outlined(ctx: CanvasRenderingContext2D, words: string, x: number, y: number): void {
  if (!words) return;
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(6, 8, 10, 0.85)';
  ctx.strokeText(words, x, y);
  ctx.fillStyle = 'rgba(240, 244, 236, 0.95)';
  ctx.fillText(words, x, y);
}

/** The picture tearing as the deck drops into pause. */
function tear(ctx: CanvasRenderingContext2D, rect: { x: number; y: number; w: number; h: number }, strength: number): void {
  for (let i = 0; i < 9; i++) {
    ctx.fillStyle = `rgba(232, 239, 233, ${strength * (0.12 + Math.random() * 0.45)})`;
    ctx.fillRect(rect.x, rect.y + Math.random() * rect.h, rect.w, 1 + Math.random() * rect.h * 0.03);
  }
}
