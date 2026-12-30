import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reduceMotion } from '../src/engine/motion';
import { SteadyMessage } from '../src/engine/steady-message';

/** A message on the stage, wherever the style sheets have it: `room` is what they say at the moment. */
function message(words: string, room: { x: number; y: number; h?: number }) {
  const classes = new Set<string>(), style: Record<string, string> = {};
  const node = {
    textContent: words, offsetParent: {}, style,
    get offsetLeft() { return room.x; }, get offsetTop() { return room.y; },
    get offsetHeight() { return room.h ?? 60; },
    classList: { add: (name: string) => classes.add(name), remove: (name: string) => classes.delete(name) },
    animate: vi.fn(),
  };
  let up = true;
  const steady = new SteadyMessage(node as unknown as HTMLElement, () => up);
  return { node, room, style, steady, going: () => classes.has('moves'), end: () => { up = false; } };
}

describe('a message that is up', () => {
  beforeEach(() => { vi.stubGlobal('getComputedStyle', () => ({ font: '22px serif', width: '400.6px' })); });
  afterEach(() => { reduceMotion(false); vi.unstubAllGlobals(); });

  it('stays where it was being read while it goes, then comes back where there is room', () => {
    const line = message('Midi.', { x: 640, y: 660 });
    line.steady.keep(1);
    line.room.y = 96;
    line.steady.keep(1.02);
    expect(line.going()).toBe(true);
    // As wide as it was, to the fraction: its words are not broken into other lines on the way.
    expect(line.style).toMatchObject({ translate: '0px 564px', width: '400.6px', font: '22px serif' });
    line.steady.keep(1.2);
    expect(line.going()).toBe(true);
    line.steady.keep(1.27);
    expect(line.going()).toBe(false);
    expect(line.style).toMatchObject({ translate: '', width: '', font: '' });
    line.steady.keep(1.3);
    expect(line.going()).toBe(false);
  });

  it('is seen in one place even if its room changes again while it goes', () => {
    const line = message('Midi.', { x: 640, y: 660 });
    line.steady.keep(1);
    line.room.y = 96;
    line.steady.keep(1.02);
    line.room.y = 120;
    line.steady.keep(1.1);
    expect(line.style.translate).toBe('0px 540px');
  });

  it('slides over a few pixels, and is read all the way', () => {
    const line = message('Midi.', { x: 640, y: 660 });
    line.steady.keep(1);
    line.room.y = 636;
    line.steady.keep(1.02);
    expect(line.going()).toBe(false);
    expect(line.node.animate).toHaveBeenCalledOnce();
    expect(line.node.animate.mock.calls[0]![0]).toEqual([{ translate: '0px 24px' }, { translate: '0px 0px' }]);
    // There, it is not carried a second time.
    line.steady.keep(1.04);
    expect(line.node.animate).toHaveBeenCalledOnce();
  });

  it('goes and comes back when its words break into other lines, however near', () => {
    const line = message('Midi.', { x: 640, y: 660 });
    line.steady.keep(1);
    Object.assign(line.room, { y: 636, h: 88 });
    line.steady.keep(1.02);
    expect(line.going()).toBe(true);
    expect(line.node.animate).not.toHaveBeenCalled();
  });

  it('gives its new place to new words at once', () => {
    const line = message('Midi.', { x: 640, y: 660 });
    line.steady.keep(1);
    line.room.y = 96;
    line.node.textContent = 'On fait vite.';
    line.steady.keep(1.02);
    expect(line.going()).toBe(false);
  });

  it('does not move while its last words are going, and is free once they are gone', () => {
    const line = message('Midi.', { x: 640, y: 660 });
    line.steady.keep(1);
    line.end();
    line.room.y = 96;
    line.steady.keep(1.1);
    expect(line.style.translate).toBe('0px 564px');
    line.steady.keep(1.5);
    expect(line.going()).toBe(false);
    expect(line.style.translate).toBe('');
  });

  it('takes its new place in one picture when movement is reduced', () => {
    reduceMotion(true);
    const line = message('Midi.', { x: 640, y: 660 });
    line.steady.keep(1);
    line.room.y = 96;
    line.steady.keep(1.02);
    expect(line.going()).toBe(false);
    expect(line.style.translate).toBeUndefined();
  });
});
