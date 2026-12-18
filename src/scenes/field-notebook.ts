import { weekdayOf } from '../core/calendar';
import { journalDate } from '../core/journal';
import type { JournalLine } from '../core/types';
import type { App } from '../engine/app';
import { el } from '../engine/dom';
import { line as L, S } from '../engine/i18n';
import { calmMotion } from '../render/lighting';
import { reachableNotes } from './outing-notes';
import { notebookPage } from './garage-key-art';
import { notebookEntries } from './notebook-entries';
import type { EvidencePicture } from './scene-evidence';
import './field-notebook.css';

const readLines = new WeakSet<JournalLine>();
const seenPrints = new WeakSet<JournalLine>();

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
    img.addEventListener('load', () => { crop.style.aspectRatio = String(img.naturalWidth * w / (img.naturalHeight * h)); });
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

export function notebookButton(app: App, preferred?: string, onRead?: (open: boolean) => void, presentation: 'button' | 'shelf' = 'button') {
  const title = L('Carnet de terrain', 'Field notebook');
  const shelf = presentation === 'shelf';
  const button = el('button', { class: shelf ? 'notebook-open notebook-shelf' : 'btn notebook-open',
    title, text: shelf ? '' : L('Carnet', 'Notebook'), onClick: open });
  button.setAttribute('aria-label', title);
  button.setAttribute('aria-haspopup', 'dialog');

  function open() {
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
    const close = el('button', { class: 'notebook-close', text: L('Refermer', 'Close notebook'), onClick: () => dialog.close() });
    const index = el('nav', { class: 'notebook-index' });
    index.setAttribute('aria-label', L('Pages du carnet', 'Notebook pages'));
    const leaf = el('article', { class: 'notebook-leaf' });
    const pageFrame = el('div', { class: 'notebook-page-frame' }, [leaf]);
    const bookmark = el('aside', { class: 'notebook-binding' }, [el('h2', { text: L('Mon carnet', 'My notebook') }), el('span', { class: 'notebook-owner', text: 'Hugo' }), index]);
    const dialog = el('dialog', { class: shelf ? 'field-notebook from-shelf' : 'field-notebook' }, [bookmark, close, pageFrame]);
    dialog.setAttribute('aria-label', title);
    let activeDay: number | undefined;
    let turning: HTMLElement | null = null;
    const dayName = (day: number) => day ? s.weekday[weekdayOf(day)] : L('Sans date', 'Undated');
    const dayLabel = (day: number) => day ? L('Jour ', 'Day ') + day : dayName(day);
    function size(input: HTMLTextAreaElement) {
      input.style.height = 'auto';
      input.style.height = input.scrollHeight + 3 + 'px';
    }
    function edit(line: JournalLine) {
      const input = el('textarea', { class: 'notebook-ink' });
      input.rows = 1;
      input.placeholder = L('Quelques mots de ma main…', 'A few words of my own…');
      input.setAttribute('aria-label', L('Ma note personnelle', 'My own note'));
      input.value = line.words ?? '';
      input.addEventListener('input', () => {
        size(input);
        const current = app.state!;
        const written = { ...line, words: input.value };
        const before = current.journal ?? [];
        const journal = before.some(l => l.id === line.id)
          ? before.flatMap(l => l.id !== line.id ? [l] : input.value ? [written] : [])
          : input.value ? [...before, written] : before;
        app.state = { ...current, journal };
        app.save();
      });
      return input;
    }

    function turn(day: number, anchor?: string, fresh?: JournalLine) {
      turning?.remove();
      turning = null;
      if (activeDay !== undefined && day !== activeDay && !calmMotion()) {
        dialog.classList.add('notebook-cover-open');
        // Keep the old page at its scroll position while the real page can already be read and edited.
        const page = leaf.cloneNode(true) as HTMLElement;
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
      const notes = day === today.day ? reachableNotes(state) : [];
      if (notes.length) leaf.append(el('section', { class: 'notebook-entry outing-notes' }, [
        el('h4', { text: L('Avant la nuit', 'Before dark') }),
        ...notes.map(n => el('p', {}, [el('strong', { text: s.location[n.place].name }), ' · ', n.words])),
      ]));
      let previous = '';
      let target: HTMLElement | undefined;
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
        if (entry?.tracing !== undefined) block.append(notebookPage(state.seed, entry.tracing));
        if (entry?.picture) {
          const figure = print(entry.picture, entry.text || topics[topic] || title);
          block.append(figure);
          if (line === fresh) freshPrint = figure;
        }
        if (line.words !== undefined) block.append(edit(line));
        leaf.append(block);
        if (line.id === anchor) target = block;
      }
      if (day === today.day) {
        const write = el('button', { class: 'notebook-write', text: L('Écrire une ligne', 'Write a line'), onClick: () => {
          const blank = [...leaf.querySelectorAll('textarea')].find(field => !field.value);
          if (blank) { blank.focus(); return; }
          let i = lines().length;
          while (lines().some(l => l.id === 'ink.' + i)) i++;
          const input = edit({ id: 'ink.' + i, ...today });
          write.before(input);
          input.focus();
          size(input);
        } });
        leaf.append(write);
      }
      requestAnimationFrame(async () => {
        await document.fonts.ready;
        if (!dialog.open || !heading.isConnected) return;
        leaf.querySelectorAll('textarea').forEach(size);
        if (target) target.scrollIntoView({ block: 'nearest' });
        else leaf.scrollTop = 0;
        if (fresh && freshWords) writeOn(freshWords, fresh);
        if (fresh && freshPrint) settlePrint(freshPrint, fresh);
      });
    }
    days.forEach(day => index.append(el('button', { text: dayName(day), title: dayLabel(day), data: { day: String(day) }, onClick: () => turn(day) })));
    dialog.addEventListener('keydown', e => e.stopPropagation());
    dialog.addEventListener('keyup', e => e.stopPropagation());
    dialog.addEventListener('close', () => { dialog.remove(); onRead?.(false); button.focus({ preventScroll: true }); }, { once: true });
    app.ui.append(dialog);
    onRead?.(true);
    dialog.showModal();
    if (shelf && !calmMotion()) {
      const source = button.getBoundingClientRect();
      const page = dialog.getBoundingClientRect();
      const x = source.left + source.width * 0.4 - page.left - page.width / 2;
      const y = source.top + source.height / 2 - page.top - page.height / 2;
      dialog.animate([{ transform: `translate(${x}px,${y}px) scale(${source.height / page.height})` }, { transform: 'none' }],
        { duration: 380, easing: 'ease-out' });
    }
    const recent = [...lines()].reverse().find(l => preferred ? entries.get(l.id)?.topic === preferred : shelf && readable(l));
    const fresh = recent ?? lines().at(-1);
    if (shelf && !preferred && reachableNotes(state).length) turn(today.day);
    else turn(recent?.day ?? today.day, recent?.id, fresh?.day === today.day ? fresh : undefined);
    close.focus({ preventScroll: true });
  }
  return button;
}
