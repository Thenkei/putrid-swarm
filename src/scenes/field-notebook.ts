import { weekdayOf } from '../core/calendar';
import { journalDate, writeNote } from '../core/journal';
import type { JournalLine, LocationId } from '../core/types';
import type { App } from '../engine/app';
import { el, magnified } from '../engine/dom';
import { dayKey } from '../engine/bindings';
import { fmt, line as L, S } from '../engine/i18n';
import { svg } from '../engine/svg';
import { closeOnAnswer, closeWith } from '../engine/shade';
import { calmMotion } from '../render/lighting';
import { reachableNotes } from './outing-notes';
import { notebookPage } from './garage-key-art';
import { notebookEntries } from './notebook-entries';
import type { EvidencePicture } from './scene-evidence';
import { indexRows, notebookIndex } from './notebook-index';
import { enlargeable } from './notebook-print';
import './field-notebook.css';

const readLines = new WeakSet<JournalLine>();
const seenPrints = new WeakSet<JournalLine>();

function penMark(shape: 'map' | 'write' | 'search') {
  const paths = {
    map: 'M12 21S5 14 5 9a7 7 0 1 1 14 0c0 5-7 12-7 12ZM9.5 9a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0',
    write: 'M3 21l1-5L17 3q2-2 4 0t0 4L8 20Zm2-6 4 4m5-13 4 4',
    search: 'M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0m12 5 6 6',
  };
  return svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', class: 'notebook-mark' }, [svg('path', { d: paths[shape] })]);
}

/** Uncover the ink along each actual line of handwriting, including when a sentence wraps on a phone. */
function writeOn(p: HTMLElement, line: JournalLine) {
  if (readLines.has(line)) return;
  readLines.add(line);
  if (calmMotion()) return;
  const range = document.createRange();
  range.selectNodeContents(p);
  const rows = [...range.getClientRects()];
  const box = p.getBoundingClientRect();
  if (!rows.length || !box.width || !box.height) return;
  const frames: Keyframe[] = [];
  rows.forEach((row, i) => {
    const top = i ? (row.top - box.top) * 100 / box.height : 0;
    const bottom = i + 1 < rows.length ? (rows[i + 1]!.top - box.top) * 100 / box.height : 100;
    for (const x of [0, (row.right - box.left) * 100 / box.width + 1]) {
      frames.push({ offset: (i + Number(x > 0)) / rows.length,
        clipPath: `polygon(0 0,100% 0,100% ${top}%,${x}% ${top}%,${x}% ${bottom}%,0 ${bottom}%)` });
    }
  });
  p.animate(frames, { duration: Math.min(1150, 330 * rows.length), easing: 'linear' });
}

function print(p: EvidencePicture, fallback: string) {
  const img = el('img');
  img.alt = p.caption || fallback;
  const figure = el('figure');
  if (p.crop) {
    const [x, y, w, h] = p.crop;
    const crop = el('div', { class: 'notebook-crop' }, [img]);
    crop.style.aspectRatio = '2';
    img.style.width = (100 / w) + '%';
    img.style.height = (100 / h) + '%';
    img.style.left = (-100 * x / w) + '%';
    img.style.top = (-100 * y / h) + '%';
    img.addEventListener('load', () => {
      crop.style.aspectRatio = String(img.naturalWidth * w / (img.naturalHeight * h));
      crop.style.setProperty('--crop-ratio', crop.style.aspectRatio);
    });
    figure.append(crop);
  } else figure.append(img);
  img.src = p.url;
  if (p.caption) figure.append(el('figcaption', { text: p.caption }));
  return figure;
}

/** Wait for the actual picture, so an uncached print never settles as an empty rectangle. */
function settlePrint(figure: HTMLElement, line: JournalLine): void {
  if (seenPrints.has(line)) return;
  const image = figure.querySelector('img')!;
  const settle = () => {
    if (!figure.isConnected || !image.naturalWidth) return;
    seenPrints.add(line);
    if (!calmMotion()) figure.classList.add('notebook-print-settling');
  };
  if (image.complete) settle();
  else image.addEventListener('load', settle, { once: true });
}

/** Only a notebook the player can actually click can answer the shortcut.
 * This also handles a pause menu on top of a scene with its own notebook. */
export function bindNotebookShortcut(app: App) {
  window.addEventListener('keydown', event => {
    if (event.key.toUpperCase() !== dayKey('notebook') || event.repeat || event.isComposing || event.defaultPrevented
      || event.altKey || event.ctrlKey || event.metaKey || app.pointer.down) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || target.matches('input:not([type=range]), textarea, select'))) return;
    const buttons = app.ui.querySelectorAll<HTMLButtonElement>('.notebook-open:enabled, .notebook-close:enabled');
    for (const button of buttons) {
      // The current scene may need this physical key. Its pause menu and
      // the notebook's own close button still have independent shortcuts.
      if (button.dataset.localKeys?.split(' ').includes(event.code)) continue;
      const r = button.getBoundingClientRect();
      if (!r.width || !r.height || !button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) continue;
      event.preventDefault();
      event.stopPropagation();
      button.click();
      return;
    }
  }, true);
}

export function notebookButton(app: App, preferred?: string, onRead?: (open: boolean) => void, planTrip?: (place: LocationId) => void) {
  const title = L('Carnet de terrain', 'Field notebook');
  const shelf = !!planTrip;
  const button = el('button', { class: shelf ? 'notebook-open notebook-shelf' : 'btn notebook-open',
    title: title + ' (' + dayKey('notebook') + ')', text: shelf ? '' : L('Carnet', 'Notebook'), onClick: open });
  button.setAttribute('aria-label', title);
  button.setAttribute('aria-keyshortcuts', dayKey('notebook'));
  button.dataset.key = dayKey('notebook');
  button.setAttribute('aria-haspopup', 'dialog');

  function open() {
    const origin = document.activeElement;
    const state = app.state!;
    const today = journalDate(state);
    const entries = new Map(notebookEntries(state).map(e => [e.id, e]));
    const lines = () => app.state!.journal ?? [];
    const readable = (line: JournalLine) => line.words !== undefined || entries.has(line.id);
    const days = [...new Set([...lines().filter(readable).map(l => l.day), today.day])].sort((a, b) => a - b);
    const s = S();
    const topics: Record<string, string> = {
      home: L('À la maison', 'At home'), menu: L('Au snack', 'Snack counter'), trail: L('Sous l’établi', 'Under the bench'),
      garage: L('Chez Gérard', 'At Gérard’s'), seals: L('Les scellés', 'The seals'), shells: L('Les cartouches', 'The shells'), vhs: L('La cassette', 'The tape'),
      chief: s.enemy.chief, photo: L('La fenêtre', 'The window'), moon: L('Pleine lune', 'Full moon'),
      orchard: L('Au verger', 'In the orchard'), shed: L('Au poteau', 'By the post'), radio: L('À la radio', 'At the radio'),
      finale: L('Les amplis', 'The amps'), relay: L('La dernière veille', 'Last watch'),
      mower: s.enemy.mower, mechanic: s.enemy.mechanic, mail: s.enemy.mail, mayor: s.enemy.mayor,
    };
    const close = el('button', { class: 'notebook-close', text: L('Refermer', 'Close notebook'), onClick: () => shut() });
    close.setAttribute('aria-label', close.textContent!);
    close.setAttribute('aria-keyshortcuts', dayKey('notebook') + ' Escape');
    close.dataset.key = dayKey('notebook');
    const index = el('nav', { class: 'notebook-index' });
    index.setAttribute('aria-label', L('Pages du carnet', 'Notebook pages'));
    const leaf = el('article', { class: 'notebook-leaf' });
    const dayName = (day: number) => day ? s.weekday[weekdayOf(day)] : L('Sans date', 'Undated');
    const dayLabel = (day: number) => day ? L('Jour ', 'Day ') + day : dayName(day);
    const look = el('button', { class: 'notebook-lookup', title: L('Chercher', 'Search') + ' (Ctrl+F)', onClick: () => toggleIndex() },
      [penMark('search'), 'Index']);
    look.setAttribute('aria-keyshortcuts', 'Control+f Meta+f /');
    look.setAttribute('aria-pressed', 'false');
    const write = el('button', { class: 'notebook-write', onClick: addNote }, [penMark('write'), L('Écrire', 'Write')]);
    write.title = L('Écrire une ligne pour aujourd’hui', 'Write a line for today');
    write.setAttribute('aria-label', write.title);
    const trips = reachableNotes(state);
    const beforeDark = L('Avant la nuit', 'Before dark');
    const catalog = notebookIndex(() => [
      ...trips.map((n, i) => ({ id: 'trip.' + i, day: today.day, date: beforeDark, topic: s.location[n.place].name, words: n.words })),
      ...indexRows(lines(), entries, topics, day => day ? dayLabel(day) + ' · ' + dayName(day) : dayName(day)),
    ], row => turn(row.day, row.id, undefined, true), id => {
      const entry = entries.get(id);
      if (entry?.tracing !== undefined) return notebookPage(state.seed, entry.tracing);
      if (entry?.picture) return print(entry.picture, entry.text);
    });
    const pageFrame = el('div', { class: 'notebook-page-frame' }, [leaf, catalog.root]);
    const bookmark = el('aside', { class: 'notebook-binding' }, [
      el('h2', { text: L('Mon carnet', 'My notebook') }), el('span', { class: 'notebook-owner', text: 'Hugo' }),
      look, index, write,
    ]);
    const dialog = el('dialog', { class: shelf ? 'field-notebook from-shelf' : 'field-notebook' }, [bookmark, close, pageFrame]);
    dialog.setAttribute('aria-label', title);
    let activeDay: number | undefined;
    let turning: HTMLElement | null = null;
    let unfolded = false;

    function size(input: HTMLTextAreaElement) {
      input.style.height = 'auto';
      input.style.height = input.scrollHeight + 3 + 'px';
      if (document.activeElement === input && input.selectionEnd === input.value.length) {
        const spill = (input.getBoundingClientRect().bottom - leaf.getBoundingClientRect().bottom) / magnified(leaf) + 8;
        if (spill > 0) leaf.scrollTop += spill;
      }
    }
    function edit(line: JournalLine) {
      const input = el('textarea', { class: 'notebook-ink' });
      input.rows = 1;
      input.placeholder = L('Quelques mots de ma main…', 'A few words of my own…');
      input.setAttribute('aria-label', L('Ma note personnelle', 'My own note'));
      input.value = line.words ?? '';
      input.addEventListener('input', () => {
        size(input);
        app.state = writeNote(app.state!, line, input.value);
        app.save();
      });
      return input;
    }

    function addNote() {
      if (activeDay !== today.day || !catalog.root.hidden) turn(today.day);
      let input = [...leaf.querySelectorAll('textarea')].find(field => !field.value);
      if (!input) {
        let i = lines().length;
        while (lines().some(l => l.id === 'ink.' + i)) i++;
        const line = { id: 'ink.' + i, ...today };
        input = edit(line);
        leaf.append(el('div', { class: 'notebook-entry', data: { entry: line.id, topic: 'ink' } }, [input]));
      }
      size(input);
      input.focus({ preventScroll: true });
      input.scrollIntoView({ block: 'center' });
    }

    function toggleIndex(focusSearch = false) {
      turning?.remove();
      turning = null;
      dialog.classList.add('notebook-cover-open');
      const opened = catalog.root.hidden || focusSearch;
      look.setAttribute('aria-pressed', String(opened));
      leaf.hidden = opened;
      if (opened) catalog.show(focusSearch);
      else {
        catalog.root.hidden = true;
        look.focus({ preventScroll: true });
      }
    }

    function alignTab() {
      const current = index.querySelector<HTMLElement>('[aria-pressed=true]');
      if (!current) return;
      const frame = index.getBoundingClientRect(), tab = current.getBoundingClientRect(), pixel = magnified(index);
      if (tab.left < frame.left - .5 || tab.right > frame.right + .5) {
        index.scrollLeft += (tab.x - frame.x - Math.floor((frame.width/tab.width - .9)/2)*tab.width) / pixel;
      }
      if (tab.top < frame.top || tab.bottom > frame.bottom) index.scrollTop += (tab.y - frame.y + (tab.height-frame.height)/2) / pixel;
    }

    function turn(day: number, anchor?: string, fresh?: JournalLine, fromIndex = false) {
      const fromPage = catalog.root.hidden;
      catalog.root.hidden = true;
      leaf.hidden = false;
      look.setAttribute('aria-pressed', 'false');
      turning?.remove();
      turning = null;
      if (fromPage && activeDay !== undefined && day !== activeDay && !calmMotion()) {
        dialog.classList.add('notebook-cover-open');
        // Keep the old page at its scroll position while the real page can already be read and edited.
        const page = leaf.cloneNode(true) as HTMLElement;
        // Cloning a canvas loses its pixels. Keep the key rubbings on the turning page.
        const drawings = leaf.querySelectorAll('canvas');
        page.querySelectorAll('canvas').forEach((drawing, i) => drawing.getContext('2d')!.drawImage(drawings[i]!, 0, 0));
        page.classList.add('notebook-outgoing');
        page.dataset.turn = day > activeDay ? 'forward' : 'back';
        page.setAttribute('aria-hidden', 'true');
        page.inert = true;
        const finish = (event: AnimationEvent) => {
          if (event.target !== page) return;
          if (turning === page) turning = null;
          page.remove();
        };
        page.addEventListener('animationend', finish);
        page.addEventListener('animationcancel', finish);
        pageFrame.append(page);
        page.scrollTop = leaf.scrollTop;
        turning = page;
      }
      activeDay = day;
      Array.from(index.children).forEach((tab, i) => tab.setAttribute('aria-pressed', String(days[i] === day)));
      const heading = el('header', {}, [el('span', { class: 'notebook-dateline', text: day ? dayLabel(day) : '' }), el('h3', { text: dayName(day) })]);
      leaf.replaceChildren(heading);
      let target: HTMLElement | undefined;
      if (day === today.day && trips.length) {
        const leads = el('section', { class: 'notebook-entry outing-notes' }, [el('h4', { text: beforeDark })]);
        const notes = trips.map(({ place, words, tag }, i) => {
          const label = s.location[place].name;
          const name = planTrip ? el('button', { class: 'notebook-trip', data: { place },
            title: L('Voir sur la carte', 'Show on map'), onClick: () => closeOnAnswer(dialog, () => planTrip(place)) },
          [penMark('map'), label]) : el('strong', { text: label });
          if (planTrip) name.setAttribute('aria-label', label + ' · ' + name.title);
          const note = el('p', { data: { entry: 'trip.' + i, ...(tag && { lead: tag }) } }, [name, ' ', words]);
          if (note.dataset.entry === anchor) {
            target = note;
            if (i >= 2) unfolded = true;
          }
          return note;
        });
        leads.append(...notes);
        // Leave room for today's writing. Looking up a hidden lead always unfolds it.
        if (notes.length > 2) {
          const more = el('button', { class: 'notebook-more', onClick: () => fold(!unfolded) });
          const fold = (open: boolean) => {
            unfolded = open;
            more.setAttribute('aria-expanded', String(open));
            more.textContent = open ? L('Replier', 'Fold up')
              : fmt(L('+ {n} {n:piste|pistes}', '+ {n} more {n:lead|leads}'), { n: notes.length - 2 });
            for (const note of notes.slice(2)) note.hidden = !open;
          };
          fold(unfolded);
          leads.append(more);
        }
        leaf.append(leads);
      }
      let previous = '';
      let freshWords: HTMLElement | undefined;
      let freshPrint: HTMLElement | undefined;
      for (const line of lines().filter(l => l.day === day && readable(l))) {
        const entry = entries.get(line.id);
        const block = el('div', { class: 'notebook-entry', data: { entry: line.id, topic: entry?.topic ?? 'ink' } });
        const topic = entry?.topic ?? '';
        const group = (line.night ? 'night/' : 'day/') + topic;
        if (group !== previous) {
          const label = [line.night ? L('De nuit', 'At night') : '', topics[topic]].filter(Boolean).join(' · ');
          if (label) block.append(el('h4', { text: label }));
        }
        if (topic) previous = group;
        if (entry?.text) {
          const words = el('p', { text: entry.text });
          block.append(words);
          if (line === fresh) freshWords = words;
        }
        if (entry?.tracing !== undefined) {
          // The same drawing must resolve the cuts under the ×3 magnifier.
          const figure = notebookPage(state.seed, entry.tracing, 8);
          enlargeable(figure, figure.getAttribute('aria-label') ?? entry.text);
          block.append(figure);
        }
        if (entry?.picture) {
          const figure = print(entry.picture, entry.text || topics[topic] || title);
          enlargeable(figure, entry.picture.caption || topics[topic] || dayName(day), entry.picture.crop);
          block.append(figure);
          if (line === fresh) freshPrint = figure;
        }
        if (line.words !== undefined) block.append(edit(line));
        leaf.append(block);
        if (line.id === anchor) target = block;
      }
      if (fromIndex && target) {
        target.classList.add('notebook-match');
        target.tabIndex = -1;
        target.focus({ preventScroll: true });
      }
      leaf.scrollTop = 0;
      alignTab();
      requestAnimationFrame(async () => {
        await document.fonts.ready;
        if (!dialog.open || !heading.isConnected || leaf.hidden) return;
        leaf.querySelectorAll('textarea').forEach(size);
        alignTab();
        // Wait for crops to acquire their real aspect ratios before aligning the entry.
        if (target) {
          await Promise.all([...leaf.querySelectorAll('img')].map(img => img.decode().catch(() => {})));
          if (!heading.isConnected || leaf.hidden) return;
          const offset = (target.getBoundingClientRect().top - leaf.getBoundingClientRect().top) / magnified(leaf);
          leaf.scrollTop += offset - 14;
        }
        if (fresh && freshWords) writeOn(freshWords, fresh);
        if (fresh && freshPrint) settlePrint(freshPrint, fresh);
      });
    }
    days.forEach(day => {
      const tab = el('button', { title: dayLabel(day), data: { day: String(day) }, onClick: () => turn(day) }, [
        el('span', { text: dayName(day) }),
        el('span', { class: 'notebook-short', text: day ? dayName(day).slice(0,3) : L('S. d.', 'N.d.') }),
        day ? el('small', { text: String(day) }) : null,
      ]);
      tab.setAttribute('aria-label', day ? dayLabel(day) + ' · ' + dayName(day) : dayName(day));
      if (day === today.day) tab.setAttribute('aria-current', 'date');
      index.append(tab);
    });
    const resize = new ResizeObserver(() => {
      alignTab();
      if (!leaf.hidden) leaf.querySelectorAll('textarea').forEach(size);
    });
    // On phones the software keyboard can shrink the visible area without
    // changing CSS viewport units. Keep the whole writing surface reachable.
    const viewport = window.visualViewport;
    function fitKeyboard() {
      if (viewport && viewport.scale === 1 && viewport.height < innerHeight - 80) {
        dialog.style.maxHeight = viewport.height / magnified(dialog) + 'px';
        dialog.style.marginTop = viewport.offsetTop / magnified(dialog) + 'px';
      } else {
        dialog.style.removeProperty('max-height');
        dialog.style.removeProperty('margin-top');
      }
    }
    viewport?.addEventListener('resize', fitKeyboard);
    viewport?.addEventListener('scroll', fitKeyboard);
    dialog.addEventListener('keydown', e => {
      e.stopPropagation();
      const typing = e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement;
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') ||
          (!typing && e.key === '/' && !e.altKey && !e.ctrlKey && !e.metaKey)) {
        e.preventDefault();
        toggleIndex(true);
        return;
      }
      if (!catalog.root.hidden || typing || e.altKey || e.metaKey || e.ctrlKey) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const i = days.indexOf(activeDay!) + (e.key === 'ArrowRight' ? 1 : -1);
        const tab = index.children[i] as HTMLButtonElement | undefined;
        tab?.focus({ preventScroll: true });
        tab?.click();
      }
    });
    dialog.addEventListener('keyup', e => e.stopPropagation());
    dialog.addEventListener('cancel', e => {
      e.preventDefault();
      if (!catalog.root.hidden) toggleIndex();
      else shut();
    });
    /** Where it stands on its shelf, seen from the hands that hold it open. */
    const onShelf = () => {
      const source = button.getBoundingClientRect(), page = dialog.getBoundingClientRect(), pixel = magnified(dialog);
      const x = source.left + source.width * 0.4 - page.left - page.width / 2;
      const y = source.top + source.height / 2 - page.top - page.height / 2;
      return `translate(${x / pixel}px,${y / pixel}px) scale(${source.height / page.height})`;
    };
    /** Back to its shelf, its cover falling shut on the way; or simply put down, where it has no shelf in sight. */
    function shut() {
      if (!shelf || !button.isConnected) return closeWith(dialog, [{ opacity: 0, translate: '0 14px' }], { seconds: .16 });
      dialog.classList.add('notebook-shuts');
      closeWith(dialog, [{ opacity: 1, offset: .8 }, { transform: onShelf(), opacity: 0 }], { seconds: .3, easing: 'cubic-bezier(.5,0,.8,.55)' });
    }
    dialog.addEventListener('close', () => {
      resize.disconnect();
      viewport?.removeEventListener('resize', fitKeyboard);
      viewport?.removeEventListener('scroll', fitKeyboard);
      dialog.remove();
      onRead?.(false);
      const back = origin instanceof HTMLElement && origin !== document.body && origin.isConnected ? origin : button;
      back.focus({ preventScroll: true });
    }, { once: true });
    app.ui.append(dialog);
    onRead?.(true);
    dialog.showModal();
    fitKeyboard();
    resize.observe(leaf);
    resize.observe(index);
    if (shelf && !calmMotion()) {
      dialog.animate([{ transform: onShelf() }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
    }
    const recent = [...lines()].reverse().find(l => preferred ? entries.get(l.id)?.topic === preferred : shelf && l.day <= today.day && readable(l));
    const fresh = recent ?? lines().at(-1);
    if (shelf && !preferred && trips.length) turn(today.day);
    else turn(recent?.day ?? today.day, recent?.id, fresh?.day === today.day ? fresh : undefined);
    close.focus({ preventScroll: true });
  }
  return button;
}
