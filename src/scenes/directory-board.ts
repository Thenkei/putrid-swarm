import './directory-board.css';
import { missedStop, neighbours, postRoute } from '../core/post-route';
import type { Rng } from '../core/rng';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { fmt, S } from '../engine/i18n';
import type { SearchDesk } from './search-desk';

export function directoryBoard(desk: SearchDesk, length: number, rng: Rng, collect: () => void): void {
  const s = S().scavenge, p = s.postal;
  const route = postRoute(rng, length);
  const saved = desk.resume?.kind === 'directory' ? desk.resume : undefined;
  const path = [...(saved?.path ?? [])];
  desk.hint(s.directory, p.trace);
  const marks = route.slip.map(n => el('b', { text: n === null ? '○' : String(n), data: { stop: n === null ? '' : String(n) } }));
  const slip = el('div', { class: 'post-slip' }, [
    el('strong', { text: p.plan }), el('div', { class: 'post-stops' }, marks),
  ]);
  slip.setAttribute('role', 'img');
  slip.setAttribute('aria-label', p.plan + ' · ' + route.slip.map(n => n ?? p.empty).join(', '));
  const keys = el('div', { class: 'directory-keys' });
  const screen = el('div', { class: 'directory-screen', data: { page: 'standby' } }, [keys]);
  desk.board.append(slip, screen);

  const address = (): void => {
    screen.dataset.page = 'address';
    const mark = desk.button(s.directoryMark, collect);
    keys.replaceChildren(el('strong', { text: p.found }), el('p', { text: s.directoryCache }), mark);
    desk.status('', false);
    mark.focus();
  };

  const index = (): void => {
    screen.dataset.page = 'index';
    const map = el('div', { class: 'post-map' });
    map.setAttribute('role', 'group');
    map.setAttribute('aria-label', p.head);
    const counter = el('span', { class: 'post-count' });
    const undo = desk.button(p.erase, () => { path.pop(); changed(); });
    const send = desk.button(p.send, () => {
      const wrong = missedStop(route, path);
      if (wrong >= 0) {
        const error = fmt(p.error, { n: wrong + 1, stop: route.slip[wrong]! });
        buttons[path[wrong]!]!.classList.add('missed-choice');
        marks[wrong]!.classList.add('post-error');
        keys.querySelectorAll('button').forEach(button => { button.disabled = true; });
        desk.miss(s.directoryMiss + ' ' + error, screen);
        return;
      }
      audio.play('ready');
      desk.progress({ kind: 'directory', page: 'address' });
      address();
    });
    undo.classList.add('post-undo');
    send.classList.add('post-send');
    const buttons = route.stops.map((n, i) => {
      const button = el('button', { class: 'salvage-piece', text: String(n), onClick: e => {
        if (e.detail === 0) visit(i);
      } });
      button.addEventListener('keydown', e => {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        const offset = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 } as Record<string, number>)[e.key];
        if (!offset) return;
        e.preventDefault();
        if (neighbours(i, i + offset)) buttons[i + offset]?.focus();
      });
      return button;
    });
    const paint = (): void => {
      counter.textContent = path.length + ' / ' + length;
      undo.disabled = !path.length;
      send.disabled = path.length !== length;
      buttons.forEach((button, i) => {
        const step = path.indexOf(i);
        const next = path[step + 1];
        button.setAttribute('aria-pressed', String(step >= 0));
        button.dataset.link = step < 0 || next === undefined ? '' : String(next - i);
        button.classList.toggle('post-last', i === path.at(-1));
        button.classList.toggle('post-near', step < 0 && path.length > 0 && path.length < length && neighbours(i, path.at(-1)!));
      });
      marks.forEach((mark, i) => {
        const cell = path[i];
        const wrong = cell !== undefined && route.slip[i] !== null && route.stops[cell] !== route.slip[i];
        mark.classList.toggle('post-used', cell !== undefined && !wrong);
        mark.classList.toggle('post-error', wrong);
        mark.classList.toggle('post-next', i === path.length);
        if (route.slip[i] === null) mark.textContent = cell === undefined ? '○' : String(route.stops[cell]);
      });
      const n = path.length;
      const wrong = missedStop(route, path);
      if (wrong >= 0 && wrong < n) {
        desk.status(fmt(p.mismatch, { n: wrong + 1, entered: route.stops[path[wrong]!]!, stop: route.slip[wrong]! }), true);
        return;
      }
      desk.status(!n ? fmt(p.start, { n: route.slip[0]! }) : n === length ? p.check :
        fmt(p.step, { n: n + 1, total: length, stop: route.slip[n] ?? p.empty }), false);
    };
    const changed = (): void => {
      desk.progress({ kind: 'directory', page: 'index', path: [...path] });
      paint();
    };
    const visit = (i: number): void => {
      if (!desk.gesture()) return;
      const at = path.indexOf(i);
      if (at >= 0) {
        if (at === path.length - 1) return;
        path.length = at + 1;
      } else {
        if (path.length === length) return;
        if (path.length && !neighbours(i, path.at(-1)!)) {
          desk.status(p.adjacent, true);
          return;
        }
        path.push(i);
      }
      audio.play('click', 0.72, 0.86 + path.length * 0.07);
      changed();
    };
    // Capture on the map, so a mouse or finger can draw across the gaps between keys.
    let drawing: number | null = null;
    const touch = (e: PointerEvent): void => {
      const key = document.elementFromPoint(e.clientX, e.clientY)?.closest('button');
      if (!key || key.disabled) return;
      const i = buttons.indexOf(key);
      if (i !== -1 && i !== path.at(-1)) visit(i);
    };
    map.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0 || buttons[0]!.disabled) return;
      drawing = e.pointerId;
      map.setPointerCapture(drawing);
      touch(e);
    });
    map.addEventListener('pointermove', e => { if (drawing === e.pointerId) touch(e); });
    map.addEventListener('lostpointercapture', e => { if (drawing === e.pointerId) drawing = null; });
    desk.onPause(() => { drawing = null; });
    keys.onkeydown = e => {
      if (screen.dataset.page !== 'index' || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'Backspace') { e.preventDefault(); undo.click(); }
      else if (/^[1-9]$/.test(e.key)) {
        e.preventDefault();
        const key = buttons[route.stops.indexOf(Number(e.key))]!;
        key.focus({ preventScroll: true });
        key.click();
      }
    };
    map.append(...buttons);
    keys.replaceChildren(map, el('div', { class: 'post-controls' }, [counter, undo, send]));
    paint();
    buttons[0]!.focus();
  };

  if (saved?.page === 'address') address();
  else if (saved) index();
  else keys.append(el('strong', { text: p.open }), desk.button(s.directoryOpen, () => {
    audio.play('radio_squelch', 0.6);
    desk.progress({ kind: 'directory', page: 'index' });
    index();
  }));
}
