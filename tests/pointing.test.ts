import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** A thing of a room as the browser knows it: the mouse is on it, the keyboard is on it, or both. */
class Thing extends EventTarget {
  hovered = false;
  focused = false;
  /** Whether it was lit when it was last told that this may have changed. */
  lit = false;
  matches(selector: string): boolean {
    return selector === ':hover' ? this.hovered : this.focused && selector.includes(':focus-visible');
  }
}

const note = new Thing(), sacks = new Thing(), till = new Thing();
const things = [note, sacks, till];
let page: EventTarget, attributes: Set<string>, resting: boolean;

const key = (name: string) => page.dispatchEvent(Object.assign(new Event('keydown'), { key: name }));
const move = () => page.dispatchEvent(new Event('pointermove'));
/** In the order of the browser: what is entered or focused hears of it before the window does. */
const focus = (thing: Thing) => {
  const left = things.find(other => other.focused);
  if (left) { left.focused = false; left.dispatchEvent(new Event('blur')); }
  thing.focused = true;
  thing.dispatchEvent(new Event('focus'));
  page.dispatchEvent(new Event('focusin'));
};
const point = (thing: Thing) => {
  const left = things.find(other => other.hovered);
  if (left) { left.hovered = false; left.dispatchEvent(new Event('pointerleave')); }
  thing.hovered = true;
  thing.dispatchEvent(new Event('pointerenter'));
  move();
};
const lit = () => things.filter(thing => thing.lit);

beforeEach(async () => {
  for (const thing of things) Object.assign(thing, { hovered: false, focused: false, lit: false });
  page = new EventTarget();
  attributes = new Set();
  resting = false;
  vi.stubGlobal('window', page);
  vi.stubGlobal('document', {
    documentElement: { toggleAttribute: (name: string, on: boolean) => void (on ? attributes.add(name) : attributes.delete(name)) },
    get activeElement() { return things.find(thing => thing.focused) ?? null; },
    querySelectorAll: () => things.filter(thing => thing.hovered),
  });
  vi.resetModules();
  const { followHand, onPointed, pointedAt } = await import('../src/engine/pointing');
  for (const thing of things) onPointed(thing as unknown as Element, () => { thing.lit = pointedAt(thing as unknown as Element); });
  followHand(() => resting);
});
afterEach(() => vi.unstubAllGlobals());

describe('one hand, one light', () => {
  it('leaves only what is under the mouse lit once it moves, and the focus where it was', () => {
    point(note);
    key('Escape');
    focus(sacks);
    expect(lit()).toEqual([sacks]);
    expect(attributes).toContain('data-keys-lead');
    point(till);
    expect(lit()).toEqual([till]);
    expect(sacks.focused).toBe(true);
    expect(attributes).not.toContain('data-keys-lead');
  });

  it('gives the light back to the focus as soon as a key moves it', () => {
    point(till);
    key('Tab');
    expect(lit(), 'the key alone moves nothing').toEqual([till]);
    focus(note);
    expect(lit()).toEqual([note]);
    key('Tab');
    focus(sacks);
    expect(lit()).toEqual([sacks]);
  });

  it('lights what has the focus for whoever never takes the mouse', () => {
    focus(note);
    expect(lit()).toEqual([note]);
  });

  it('does not light what a click hands the focus to', () => {
    point(till);
    page.dispatchEvent(new Event('pointerdown'));
    focus(sacks);
    expect(lit()).toEqual([till]);
    key('Shift');
    focus(note);
    expect(lit(), 'nor a key held with another').toEqual([till]);
  });

  it('takes nothing from the keyboard when the page slides under a mouse that rests', () => {
    key('Tab');
    focus(sacks);
    resting = true;
    point(note);
    expect(lit()).toEqual([sacks]);
    resting = false;
    move();
    expect(lit()).toEqual([note]);
  });
});
