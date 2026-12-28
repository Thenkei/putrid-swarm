import birthdayUrl from '../assets/mamie-birthday.webp';
import { TAPE, type MorningTape } from '../core/cassette';
import { SECTOR_IDS, type SectorId } from '../core/types';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { S } from '../engine/i18n';
import { calmMotion } from '../render/lighting';

const counter = (t: number) => `00:${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t) % 60).padStart(2, '0')}`;
const BIRTHDAY_SECONDS = .68;
const REWIND_RATE = 14;

export class CassettePlayer {
  readonly root: HTMLElement;
  readonly launch: HTMLButtonElement;
  private readonly screen = el('canvas');
  private readonly sheet = new Image();
  private readonly birthday = new Image();
  private readonly transport: HTMLButtonElement;
  private readonly seek = el('input');
  private readonly stamp = el('span', { class: 'tape-stamp' });
  private readonly supplyReel = el('i');
  private readonly takeUpReel = el('i');
  private readonly shotFrames: readonly number[];
  private elapsed = 0;
  private playing = false;
  private winding = false;
  private insert = 0;
  private leadIn = 0;
  private lastFrame = -1;
  private hadTracking = false;
  private audibleThrough = -Infinity;

  constructor(
    private readonly tape: MorningTape,
    sector: SectorId,
    private firstViewing: boolean,
    private readonly seen: () => void,
    inspect: () => void,
  ) {
    const s = S().cassette;
    // Start the sound on the first recorded exposure that can show the flash.
    this.shotFrames = (tape.shots ?? []).map(shot => tape.times.find(t => t >= shot)! - tape.times[0]!);
    if (this.shotFrames.length) void audio.prepareSample('house_shotgun');
    this.screen.width = TAPE.width * 2;
    this.screen.height = TAPE.height * 2;
    this.screen.setAttribute('aria-label', S().sector[sector]);
    this.launch = el('button', { class: 'tape-launch', disabled: true, onClick: () => this.open() }, [
      el('span', { class: 'tape-mini', text: 'VHS' }),
      el('span', { text: s.rewind }),
    ]);
    this.launch.setAttribute('aria-expanded', 'false');
    this.transport = el('button', { class: 'vcr-key play-key', onClick: () => this.toggle() });
    this.seek.type = 'range';
    this.seek.min = '0';
    this.seek.max = String(this.duration);
    this.seek.step = '0.01';
    this.seek.value = '0';
    this.seek.setAttribute('aria-label', s.seek);
    this.seek.addEventListener('input', () => {
      this.stopSound();
      this.insert = 0;
      this.winding = false;
      this.playing = false;
      this.elapsed = this.seek.valueAsNumber;
      this.audibleThrough = this.elapsed;
      this.paint();
    });
    const cam = `CAM 0${SECTOR_IDS.indexOf(sector) + 1} · ${S().sector[sector]}`;
    const monitor = el('div', { class: 'tape-monitor' }, [this.screen, el('span', { class: 'tape-cam', text: cam }), this.stamp]);
    const reels = el('div', { class: 'tape-window' }, [this.supplyReel, this.takeUpReel]);
    reels.setAttribute('aria-hidden', 'true');
    const rewind = el('button', { class: 'vcr-key rewind-key', text: '◀◀', title: s.rewind, onClick: () => this.rewind() });
    rewind.setAttribute('aria-label', s.rewind);
    const eject = el('button', { class: 'vcr-key', text: '⏏', title: s.eject, onClick: () => this.close() });
    eject.setAttribute('aria-label', s.eject);
    this.root = el('section', { class: 'vcr-deck' }, [
      el('header', { class: 'tape-case' }, [
        el('div', { class: 'tape-paper' }, [el('strong', { text: s.label }), el('span', { text: s.keep })]),
        reels,
      ]),
      monitor,
      this.seek,
      el('div', { class: 'vcr-transport' }, [
        rewind,
        this.transport,
        el('button', { class: 'vcr-key tape-yard', text: S().morning.inspect, onClick: () => { this.close(); inspect(); } }),
        eject,
      ]),
    ]);
    this.root.setAttribute('aria-label', s.title);
    this.root.hidden = true;
    const ready = () => {
      this.launch.disabled = this.sheet.naturalWidth !== TAPE.columns * TAPE.width
        || this.sheet.naturalHeight !== TAPE.frames / TAPE.columns * TAPE.height
        || (firstViewing && !this.birthday.complete);
    };
    this.sheet.onload = ready;
    if (firstViewing) {
      this.birthday.onload = ready;
      this.birthday.onerror = ready;
      this.birthday.src = birthdayUrl;
    }
    this.sheet.src = tape.image;
  }

  private get duration(): number { return this.tape.times.at(-1)! - this.tape.times[0]!; }

  private open(): void {
    this.root.hidden = false;
    this.launch.setAttribute('aria-expanded', 'true');
    this.leadIn = this.firstViewing && this.birthday.naturalWidth ? BIRTHDAY_SECONDS : 0;
    this.insert = this.leadIn;
    if (this.insert) {
      this.firstViewing = false;
      this.seen();
    }
    audio.play('vhs_play', .54);
    this.start();
    this.transport.focus({ preventScroll: true });
  }

  stopSound(): void { audio.fadeOut('tape_shot', .025); }

  close(): void {
    this.stopSound();
    audio.play('vhs_eject', .48);
    this.root.hidden = true;
    this.playing = false;
    this.winding = false;
    this.insert = 0;
    this.launch.setAttribute('aria-expanded', 'false');
    this.launch.focus({ preventScroll: true });
  }

  private toggle(): void {
    audio.play('click');
    if (this.elapsed >= this.duration && !this.winding) this.start();
    else {
      this.winding = false;
      this.playing = !this.playing;
      if (!this.playing) this.stopSound();
      this.paint();
    }
  }

  private rewind(): void {
    this.stopSound();
    audio.play('click');
    this.insert = 0;
    if (calmMotion() || !this.elapsed) this.start();
    else {
      this.winding = true;
      this.playing = true;
      this.paint();
    }
  }

  private start(): void {
    this.winding = false;
    this.elapsed = 0;
    this.audibleThrough = -Infinity;
    this.playing = true;
    this.lastFrame = -1;
    this.paint();
    if (!this.insert) this.playShots();
  }

  private playShots(): void {
    for (const shot of this.shotFrames) if (this.audibleThrough < shot && shot <= this.elapsed) audio.playTapeShot();
    this.audibleThrough = this.elapsed;
  }

  update(dt: number): void {
    if (this.root.hidden || !this.playing) return;
    let remaining = dt;
    if (this.winding) {
      const windingTime = this.elapsed / REWIND_RATE;
      this.winding = dt < windingTime;
      this.elapsed = this.winding ? this.elapsed - dt * REWIND_RATE : 0;
      remaining = Math.max(0, dt - windingTime);
      this.audibleThrough = this.winding ? this.elapsed : -Infinity;
    } else if (this.insert > 0) {
      const insertTime = Math.min(dt, this.insert);
      this.insert -= insertTime;
      remaining -= insertTime;
    }
    if (!this.winding && !this.insert) this.elapsed = Math.min(this.duration, this.elapsed + remaining);
    if (this.elapsed >= this.duration) this.playing = false;
    this.paint();
    if (!this.winding && !this.insert) this.playShots();
  }

  private paint(): void {
    const ctx = this.screen.getContext('2d');
    if (!ctx) return;
    const time = this.tape.times[0]! + this.elapsed;
    const next = this.tape.times.findIndex(t => t > time + 0.00001);
    const index = next < 0 ? this.tape.times.length - 1 : Math.max(0, next - 1);
    const w = this.screen.width, h = this.screen.height;
    const tracking = this.winding && !calmMotion();
    if (this.insert > 0) {
      const img = this.birthday;
      const crop = Math.min(img.naturalHeight, img.naturalWidth * h / w);
      ctx.drawImage(img, 0, (img.naturalHeight - crop) * 0.42, img.naturalWidth, crop, 0, 0, w, h);
      if (!calmMotion()) {
        const y = Math.floor(h * (1 - this.insert / BIRTHDAY_SECONDS));
        ctx.drawImage(this.screen, 0, y, w - 14, 6, 14, y, w - 14, 6);
      }
    } else if (this.lastFrame !== index || tracking || this.hadTracking) {
      ctx.drawImage(this.sheet, (index % TAPE.columns) * TAPE.width, Math.floor(index / TAPE.columns) * TAPE.height,
        TAPE.width, TAPE.height, 0, 0, w, h);
      this.lastFrame = index;
      if (tracking) {
        const band = Math.floor(this.elapsed * 24) % 9;
        const y = h - 24 - band * 14;
        ctx.drawImage(this.screen, 0, y, w - 24, 10, 24, y, w - 24, 10);
        ctx.fillStyle = '#b6d2c77a';
        ctx.fillRect(0, y + 9, w, 2);
      }
    }
    this.hadTracking = tracking;
    const position = this.elapsed + this.leadIn - this.insert;
    const length = this.duration + this.leadIn;
    const wound = .68 * position / length;
    const degrees = 192 * length / .68;
    // With a constant pull past the head, each spool turns faster as its pack runs down.
    const supply = degrees * (1 - Math.sqrt(1 - wound));
    const takeUp = degrees * (Math.sqrt(.32 + wound) - Math.sqrt(.32));
    this.supplyReel.style.setProperty('--reel-angle', `${-Math.round(supply)}deg`);
    this.takeUpReel.style.setProperty('--reel-angle', `${29 - Math.round(takeUp)}deg`);
    this.root.classList.toggle('tape-winding', this.winding);
    this.root.classList.toggle('family-frame', this.insert > 0);
    this.root.classList.toggle('tape-running', this.playing);
    const label = this.playing ? 'Ⅱ  ' + S().cassette.pause : '▶  ' + S().cassette.play;
    if (this.transport.textContent !== label) this.transport.textContent = label;
    this.seek.value = String(this.elapsed);
    this.stamp.textContent = counter(this.elapsed);
  }
}
