import { expect, it } from 'vitest';
import { indexRows, searchNotes } from '../src/scenes/notebook-index';
import type { NotebookEntry } from '../src/scenes/notebook-entries';

const pages = [
  { id: 'undated', day: 0, night: false },
  { id: 'garage', day: 2, night: false },
  { id: 'locked', day: 3, night: false },
  { id: 'print', day: 4, night: true },
  { id: 'ink.5', day: 5, night: false, words: 'Voir Gérard avant 14 h.' },
];
const entries = new Map<string, NotebookEntry>([
  ['undated', { id: 'undated', topic: 'home', text: 'Œil de bœuf' }],
  ['garage', { id: 'garage', topic: 'garage', text: 'J’ai décalqué le modèle.', tracing: 0 }],
  ['print', { id: 'print', topic: 'photo', text: '', picture: { url: 'secret.jpg', caption: 'Le chêne creux' } }],
  ['future', { id: 'future', topic: 'home', text: 'La découverte de demain' }],
]);
const rows = indexRows(pages, entries, { home: 'Maison', garage: 'Chez Gérard', photo: 'Pleine lune' },
  day => day ? 'Jour ' + day : 'Sans date');
const find = (q: string) => searchNotes(rows, q, 'all').map(r => r.id);

it('looks up readable lines only, most recent first, without revealing removed discoveries or internal filenames', () => {
  expect(find('')).toEqual(['ink.5', 'print', 'garage', 'undated']);
  expect(find('demain')).toEqual([]);
  expect(find('secret')).toEqual([]);
  expect(find('locked')).toEqual([]);
});

it('matches accents, ligatures, punctuation, topics, captions and dates across the line', () => {
  expect(find('gerard')).toEqual(['ink.5','garage']);
  expect(find('décalqué Chez GERARD')).toEqual(['garage']);
  expect(find('nuit chene')).toEqual(['print']);
  expect(find('sans date oeil')).toEqual(['undated']);
  expect(find('J\'ai')).toEqual(['garage']);
});

it('keeps key rubbings with images and handwriting in its own filter', () => {
  expect(searchNotes(rows, '', 'pictures').map(r=>r.id)).toEqual(['print','garage']);
  expect(searchNotes(rows, 'gerard', 'ink').map(r=>r.id)).toEqual(['ink.5']);
  const long = { ...rows[0]!, words: 'a '.repeat(60) + 'corde au verger' };
  expect(searchNotes([long], 'verger', 'ink')[0]?.excerpt).toContain('corde au verger');
});
