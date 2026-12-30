import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { dropCurtain, hush, raiseCurtain, showSubtitle, subtitleActive } from '../src/engine/voice';

// The caption band of the page: only what the voice engine touches.
const band = { textContent: '', classes: new Set<string>(), classList: {
  add: (name: string) => { band.classes.add(name); },
  remove: (name: string) => { band.classes.delete(name); },
} };
const shown = () => band.classes.has('on');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('document', { getElementById: (id: string) => id === 'subtitle' ? band : null });
});
afterEach(() => {
  raiseCurtain();
  hush();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('shows a line for as long as it was given', () => {
  showSubtitle('Rentré.', 3);
  expect(shown()).toBe(true);
  vi.advanceTimersByTime(2900);
  expect(shown()).toBe(true);
  vi.advanceTimersByTime(200);
  expect(shown()).toBe(false);
  expect(subtitleActive()).toBe(false);
});

it('holds a line said on the way to black until the next picture is there', () => {
  dropCurtain();
  showSubtitle('Rentré.', 3);
  expect(shown()).toBe(false);
  // Whoever waits for the line to be over still has to wait.
  expect(subtitleActive()).toBe(true);
  vi.advanceTimersByTime(2000);
  expect(shown()).toBe(false);
  raiseCurtain();
  expect(shown()).toBe(true);
  expect(band.textContent).toBe('Rentré.');
  vi.advanceTimersByTime(2900);
  expect(shown()).toBe(true);
  vi.advanceTimersByTime(200);
  expect(shown()).toBe(false);
});

it('takes a line off with the picture it was laid on, and gives back the time left to read it', () => {
  showSubtitle('Une phrase commencée avant le noir.', 4);
  vi.advanceTimersByTime(1000);
  dropCurtain();
  expect(shown()).toBe(false);
  vi.advanceTimersByTime(5000);
  expect(subtitleActive()).toBe(true);
  raiseCurtain();
  expect(shown()).toBe(true);
  vi.advanceTimersByTime(2900);
  expect(shown()).toBe(true);
  vi.advanceTimersByTime(200);
  expect(shown()).toBe(false);
});

it('does not bring a finished line back for a blink', () => {
  showSubtitle('Voilà.', 2);
  vi.advanceTimersByTime(1700);
  dropCurtain();
  raiseCurtain();
  expect(shown()).toBe(false);
  expect(subtitleActive()).toBe(false);
});

it('keeps a line cut during the black out of the next scene', () => {
  dropCurtain();
  showSubtitle('Coupée.', 3);
  hush();
  raiseCurtain();
  expect(shown()).toBe(false);
  expect(subtitleActive()).toBe(false);
});
