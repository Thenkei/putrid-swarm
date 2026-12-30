import type { JournalLine } from '../core/types';
import { el } from '../engine/dom';
import { fmt, line as L } from '../engine/i18n';
import type { NotebookEntry } from './notebook-entries';

type Kind = 'all' | 'ink' | 'pictures';

export interface IndexRow {
  id: string;
  day: number;
  date: string;
  topic: string;
  words: string;
  personal?: boolean;
  picture?: boolean;
}

// Search only the words Hugo can still read on this run. A rolled-back discovery
// may still have a journal id, but must never supply a clue to the index.
export function indexRows(lines: readonly JournalLine[], entries: ReadonlyMap<string, NotebookEntry>,
  topics: Record<string, string>, date: (day: number) => string): IndexRow[] {
  const rows: IndexRow[] = [];
  for (const line of lines) {
    const entry = entries.get(line.id);
    const personal = line.words !== undefined;
    if (!personal && !entry) continue;
    const topic = personal ? L('Ma note', 'My note') : topics[entry!.topic] ?? '';
    const words = line.words ?? [entry?.text, entry?.picture?.caption].filter(Boolean).join(' ');
    const when = line.night ? date(line.day) + L(' · nuit', ' · night') : date(line.day);
    rows.push({ id: line.id, day: line.day, date: when, topic, words, personal,
      picture: !!entry?.picture || entry?.tracing !== undefined });
  }
  return rows.reverse();
}

function fold(words: string) {
  return words.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/œ/g, 'oe').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function searchNotes(rows: IndexRow[], query: string, kind: Kind) {
  const terms = fold(query).split(' ').filter(Boolean);
  return rows.filter(row => {
    if ((kind === 'ink' && !row.personal) || (kind === 'pictures' && !row.picture)) return false;
    const text = fold([row.date, row.topic, row.words].join(' '));
    return terms.every(term => text.includes(term));
  }).map(row => {
    // Even the end of a long personal note should be recognisable in the results.
    const words = row.words.trim().split(/\s+/);
    const match = terms.length ? words.findIndex(word => terms.some(term => fold(word).includes(term))) : -1;
    const start = Math.max(0, match - 3);
    const excerpt = (start ? '… ' : '') + words.slice(start, start + 18).join(' ') + (words.length > start + 18 ? '…' : '');
    return { ...row, excerpt };
  });
}

/** A loose index tucked into the notebook. Keep the query and the reader's place
 * between visits, but rebuild the results from current ink whenever it opens. */
export function notebookIndex(read: () => IndexRow[], choose: (row: IndexRow) => void, print: (id: string) => HTMLElement | undefined) {
  let rows: IndexRow[] = [];
  let kind: Kind = 'all';
  let last: string | undefined;
  const input = el('input', { class: 'notebook-query' });
  input.type = 'search';
  input.placeholder = L('Un nom, un lieu, un indice…', 'A name, a place, a clue…');
  input.setAttribute('aria-label', L('Chercher dans le carnet', 'Search notebook'));
  const count = el('span', { class: 'notebook-count' });
  count.setAttribute('role', 'status');
  const results = el('div', { class: 'notebook-results' });
  const kinds: [Kind,string][] = [['all', L('Tout','All')], ['ink', L('Mes notes','My notes')], ['pictures', L('Images','Pictures')]];
  const filters = kinds.map(([id,text]) => el('button', { text, data: { kind: id }, onClick: () => {
    // The line that had the keys goes when the list is made again: they return to the words typed, or they would leave the notebook.
    const listed = results.contains(document.activeElement);
    kind = id;
    render();
    if (listed) input.focus({ preventScroll: true });
  } }));
  // Pressed with the mouse, a filter leaves the keys to what is being typed.
  for (const filter of filters) filter.addEventListener('mousedown', event => event.preventDefault());
  const root = el('section', { class: 'notebook-catalog' }, [
    el('div', { class: 'notebook-search' }, [input, count]),
    el('div', { class: 'notebook-filters' }, filters),
    results,
  ]);
  root.hidden = true;

  function render(follow?: string) {
    filters.forEach(btn => btn.setAttribute('aria-pressed', String(kind === btn.dataset.kind)));
    const found = searchNotes(rows, input.value, kind);
    const label = kind === 'pictures' ? L('{n} {n:image|images}', '{n} {n:picture|pictures}')
      : L('{n} {n:ligne|lignes}', '{n} {n:line|lines}');
    count.textContent = fmt(label, { n: found.length });
    let focus: HTMLButtonElement | undefined;
    results.classList.toggle('notebook-gallery', kind === 'pictures' && found.length > 0);
    results.classList.toggle('notebook-filtered', !!input.value.trim());
    results.replaceChildren(...found.map(row => {
      const picture = kind === 'pictures' ? print(row.id) : undefined;
      const title = row.date + ' · ' + row.topic;
      const button = el('button', { class: 'notebook-result', data: { line: row.id }, onClick: () => {
        last = row.id;
        choose(row);
      } }, [
        picture,
        el('b', { text: title }),
        !picture && el('span', { text: row.excerpt }),
      ]);
      if (picture) {
        button.title = row.excerpt;
        button.setAttribute('aria-label', title + ' · ' + row.excerpt);
      }
      if (row.id === follow) focus = button;
      return button;
    }));
    if (!found.length) results.append(el('p', { text: input.value.trim() ? L('Aucune ligne trouvée.', 'No matching lines.')
      : kind === 'ink' ? L('Je n’ai encore rien écrit de ma main.', 'I haven’t written anything of my own yet.')
      : L('Je n’ai encore rien collé ici.', 'I haven’t stuck anything in here yet.') }));
    if (focus) {
      focus.setAttribute('aria-current', 'true');
      focus.focus({ preventScroll: true });
      focus.scrollIntoView({ block: 'nearest' });
    } else results.scrollTop = 0;
  }
  input.addEventListener('input', () => render());
  root.addEventListener('keydown', event => {
    if (event.isComposing || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    if (event.key === 'Enter' && event.target === input) {
      event.preventDefault();
      // The one that opened the index may still be held down.
      if (!event.repeat) results.querySelector('button')?.click();
      return;
    }
    if (!event.key.startsWith('Arrow')) return;
    const buttons = [...results.querySelectorAll('button')];
    const i = buttons.findIndex(button => event.target === button);
    if (i < 0 && event.target !== input) return;
    const cols = results.classList.contains('notebook-gallery') ? getComputedStyle(results).gridTemplateColumns.split(' ').length : 1;
    const step = event.key === 'ArrowDown' ? cols : event.key === 'ArrowUp' ? -cols
      : i >= 0 && event.key === 'ArrowLeft' ? -1 : i >= 0 && event.key === 'ArrowRight' ? 1 : 0;
    if (!step || (i < 0 && step < 0)) return;
    event.preventDefault();
    // From the field, back to the line that was being read.
    const next = i < 0 ? Math.max(0, buttons.findIndex(button => button.hasAttribute('aria-current'))) : i + step;
    if (next < 0) input.focus();
    else buttons[Math.min(next, buttons.length - 1)]?.focus();
  });
  return { root, show(focusSearch: boolean) {
    rows = read();
    root.hidden = false;
    render(focusSearch ? undefined : last);
    // Whoever opens it can type at once. A finger touches the field first: its keyboard covers half the page.
    if (focusSearch || !matchMedia('(pointer: coarse)').matches) { input.focus({ preventScroll: true }); input.select(); }
  } };
}
