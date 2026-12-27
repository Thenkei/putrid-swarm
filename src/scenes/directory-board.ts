import './directory-board.css';
import { crossedStop, missedStop, neighbours, postRoute, postTarget, streetOpen } from '../core/post-route';
import type { Rng } from '../core/rng';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { fmt, S } from '../engine/i18n';
import type { SearchDesk } from './search-desk';

export function directoryBoard(desk: SearchDesk, length: number, rng: Rng, collect: () => void): void {
  const s = S().scavenge, p = s.postal;
  const saved = desk.resume?.kind === 'directory' ? desk.resume : undefined;
  const route = postRoute(rng, length, !desk.resume || saved?.roadworks === true);
  const rules = route.closed ? { roadworks: true as const } : {};
  const path = [...(saved?.path ?? [])];
  desk.hint(s.directory, route.closed ? p.works : p.trace);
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
    desk.retireHint();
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
    const undo = desk.button(p.erase, () => {
      const erased = path.pop()!;
      changed();
      buttons[path.at(-1) ?? erased]!.focus({ preventScroll: true });
    });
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
    const closure = (a: number, b: number) => fmt(p.closed, { a: route.stops[a]!, b: route.stops[b]! });
    for (const [a, b] of route.closed ?? []) {
      const marker = el('i', { class: 'post-barrier', data: { across: String(b - a) } });
      marker.setAttribute('aria-hidden', 'true');
      buttons[a]!.append(marker);
      for (const i of [a, b]) buttons[i]!.setAttribute('aria-description', closure(a, b));
    }
    const clearBump = (): void => {
      map.querySelector('.post-knock')?.classList.remove('post-knock');
      map.querySelector('.post-refused')?.classList.remove('post-refused');
    };
    const paint = (): void => {
      clearBump();
      const wrong = missedStop(route, path);
      const target = wrong === path.length ? postTarget(route, path) : undefined;
      // Mark the same entry in pencil and on screen. Only flag what the slip
      // already tells us, never check whether the next choice would work.
      const problem = target?.state === 'far' ? path.length - 1
        : target?.state === 'used' ? path.indexOf(target.cell) : wrong;
      const from = path.at(-1);
      counter.textContent = path.length + ' / ' + length;
      undo.disabled = !path.length;
      send.disabled = path.length !== length;
      buttons.forEach((button, i) => {
        const step = path.indexOf(i);
        const next = path[step + 1];
        button.setAttribute('aria-pressed', String(step >= 0));
        if (step >= 0 && step === problem) button.setAttribute('aria-invalid', 'true');
        else button.removeAttribute('aria-invalid');
        button.dataset.link = step < 0 || next === undefined ? '' : String(next - i);
        button.classList.toggle('post-goal', i === target?.cell);
        button.classList.toggle('post-last', i === from);
        button.toggleAttribute('data-initial-focus', i === from);
        const near = step < 0 && from !== undefined && path.length < length && streetOpen(route.closed, i, from);
        button.classList.toggle('post-near', near);
        // A missing address offers every open street, even the dead ends.
        if (near && target && route.slip[path.length] === null) button.dataset.approach = String(i - from);
        else delete button.dataset.approach;
      });
      marks.forEach((mark, i) => {
        const cell = path[i];
        const mismatch = cell !== undefined && route.slip[i] !== null && route.stops[cell] !== route.slip[i];
        mark.classList.toggle('post-used', cell !== undefined && !mismatch);
        mark.classList.toggle('post-error', mismatch);
        mark.classList.toggle('post-stranded', cell !== undefined && i === problem && !mismatch);
        mark.classList.toggle('post-goal', i === target?.index);
        mark.classList.toggle('post-next', i === path.length);
        if (route.slip[i] === null) mark.textContent = cell === undefined ? '○' : String(route.stops[cell]);
      });
      if (wrong >= 0 && wrong < path.length) {
        desk.status(fmt(p.mismatch, { n: wrong + 1, entered: route.stops[path[wrong]!]!, stop: route.slip[wrong]! }), true);
        return;
      }
      if (!path.length) desk.status(fmt(p.start, { n: route.slip[0]! }), false);
      else if (target) desk.status(fmt(p[target.state], { n: target.moves, stop: target.stop }), target.state !== 'step');
      else desk.status(p.check, false);
    };
    const changed = (): void => {
      desk.progress({ kind: 'directory', page: 'index', path: [...path], ...rules });
      paint();
    };
    const visit = (i: number): void => {
      if (!desk.gesture()) return;
      const at = path.indexOf(i);
      if (at >= 0) {
        if (at === path.length - 1) return paint();
        path.length = at + 1;
      } else {
        if (path.length === length) return;
        const from = path.at(-1);
        if (from !== undefined && !streetOpen(route.closed, from, i)) {
          clearBump();
          const adjacent = neighbours(from, i);
          if (adjacent) buttons[Math.min(from, i)]!.querySelector('.post-barrier')?.classList.add('post-knock');
          buttons[i]!.classList.add('post-refused');
          audio.play('deny', .35);
          desk.status(adjacent ? closure(from, i) : p.adjacent, true);
          buttons[from]!.focus({ preventScroll: true });
          return;
        }
        path.push(i);
      }
      audio.play('click', 0.72, 0.86 + path.length * 0.07);
      changed();
    };
    // Capture on the map, so a mouse or finger can draw across the gaps between keys.
    let drawing: { id: number; last?: number } | null = null;
    const touch = (e: PointerEvent): void => {
      if (!drawing || drawing.id !== e.pointerId) return;
      const hit = document.elementFromPoint(e.clientX, e.clientY);
      if (!map.contains(hit)) { delete drawing.last; return; }
      const key = hit?.closest('button');
      if (!key || key.disabled) return;
      const i = buttons.indexOf(key);
      if (i === -1 || drawing.last === i) return;
      // Fill skips only on a straight stroke from the current tip. An isolated
      // tap still has to be a neighbour, and tapping an old stop rewinds.
      const from = drawing.last;
      drawing.last = i;
      if (from !== undefined && from === path.at(-1) && !path.includes(i)) {
        const crossed = crossedStop(from, i);
        if (crossed !== undefined) {
          visit(crossed);
          if (path.at(-1) !== crossed) return;
        }
      }
      if (i !== path.at(-1) || map.querySelector('.post-refused')) visit(i);
    };
    map.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0 || buttons[0]!.disabled) return;
      drawing = { id: e.pointerId };
      map.setPointerCapture(e.pointerId);
      touch(e);
    });
    map.addEventListener('pointermove', e => {
      if (drawing?.id !== e.pointerId) return;
      for (const sample of e.getCoalescedEvents?.() ?? []) touch(sample);
      touch(e);
    });
    map.addEventListener('pointerup', e => {
      if (drawing?.id !== e.pointerId) return;
      touch(e);
      // Continue a drag with the arrows from its end, not the initial key.
      if (path.length) buttons[path.at(-1)!]!.focus({ preventScroll: true });
    });
    map.addEventListener('lostpointercapture', e => { if (drawing?.id === e.pointerId) drawing = null; });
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
    buttons[path.at(-1) ?? 0]!.focus();
  };

  if (saved?.page === 'address') address();
  else if (saved) index();
  else keys.append(el('strong', { text: p.open }), desk.button(s.directoryOpen, () => {
    audio.play('radio_squelch', 0.6);
    desk.progress({ kind: 'directory', page: 'index', ...rules });
    index();
  }));
}
