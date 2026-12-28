import { SCAN_RANGE, SCAN_SECONDS, trapDistance, type DetectorScan } from '../core/dead-channel';
import type { DeviceRuntime } from '../core/night';
import type { SectorId } from '../core/types';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { fmt, S } from '../engine/i18n';
import { calmMotion } from '../render/lighting';

function text(node: HTMLElement, value: string) {
  if (node.textContent !== value) node.textContent = value;
}

export function distanceLabel(n: number) {
  return fmt(S().night.detector.cells, { n });
}

/** The amber reading comes from the detector. Blue notches are just the
 * distances of the ready keys on this page, whether or not a target is near. */
export class DetectorPanel {
  readonly root: HTMLElement;
  readonly button: HTMLButtonElement;
  private readonly timer = el('span', { class: 'detector-time' });
  private readonly digits = Array.from({length: SCAN_RANGE + 1}, (_, n) => el('b', {text: String(n)}));
  private readonly legend = el('span', { class: 'detector-legend' });
  private readonly readout = el('span', { class: 'detector-readout' });
  private readonly mini = el('span', { class: 'detector-mini' });
  private nextPing = 0;

  constructor(start: () => void) {
    const s = S().night.detector;
    this.button = el('button', { class: 'btn', onClick: start });
    this.button.setAttribute('aria-keyshortcuts', 'G');
    this.legend.textContent = s.traps;
    const scale = el('div', { class: 'detector-meter' }, [...this.digits].reverse());
    scale.setAttribute('aria-hidden', 'true');
    this.readout.setAttribute('role', 'status');
    this.root = el('section', { class: 'dead-channel' }, [
      el('header', {}, [el('strong', { text: s.title }), this.timer]),
      el('div', { class: 'detector-scale' }, [el('span', { text: s.scale }), this.legend]),
      scale, this.readout, this.button,
    ]);
    this.root.hidden = true;
  }

  sync(channel: SectorId, main: boolean, thumb: HTMLElement | null, now: number, run: DetectorScan | null,
    battery: boolean, ready: readonly DeviceRuntime[]) {
    const s = S().night.detector;
    const left = run ? run.endsAt - now : 0;
    const live = left > 0;
    const distance = live && run ? run.distance : null;
    const n = distance === null ? null : Math.round(distance);
    const time = fmt(s.timer, { n: Math.ceil(left) });
    this.root.hidden = !main;
    if (!main && live && thumb) {
      if (this.mini.parentElement !== thumb) thumb.append(this.mini);
      text(this.mini, (n === null ? '—' : distanceLabel(n)) + ' · ' + time);
      this.mini.classList.toggle('contact', n !== null);
    } else if (this.mini.isConnected) this.mini.remove();

    if (main) {
      const spent = !!run && !live;
      this.button.hidden = live;
      this.button.disabled = !!run || !battery;
      text(this.button, run ? s.done : battery ? s.start : s.empty);
      text(this.timer, live ? time : !run ? fmt(s.timer, { n: SCAN_SECONDS }) : '');
      const reading = n === null ? s.quiet : n === 0 ? s.atDoor : fmt(s.contact, { n });
      text(this.readout, live ? reading : spent ? run.closest === null ? s.quiet : fmt(s.closest, { n: run.closest }) : '');
      this.root.classList.toggle('scanning', live);
      this.root.classList.toggle('spent', spent);
      const notches = ready.map(d => trapDistance(channel, d));
      this.legend.hidden = !notches.some(d => d <= SCAN_RANGE);
      this.digits.forEach((digit, i) => {
        digit.classList.toggle('marked', notches.includes(i));
        digit.classList.toggle('contact', i === n);
      });
    }
    if ((main || thumb) && distance !== null && now >= this.nextPing) {
      audio.play('tracker_ping');
      this.nextPing = now + 0.19 + 0.085 * distance;
      const light = main ? this.digits[Math.round(distance)] : this.mini;
      if (!calmMotion()) light?.animate([{ opacity: 0.58 }, { opacity: 1 }], { duration: 160 });
    }
  }
}
