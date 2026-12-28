import { afterEach, expect, it, vi } from 'vitest';
import { Staged, finish, overFrames, type Steps } from '../src/engine/staged';

afterEach(() => vi.unstubAllGlobals());

const counted = (log: number[]) => new Staged<string>(function* () {
  for (let i = 0; i < 3; i++) { log.push(i); yield; }
  return 'done';
});

it('finishes a half painted picture instead of painting it twice', () => {
  const log: number[] = [], picture = counted(log);
  expect(picture.step()).toBe(false);
  expect(picture.finish()).toBe('done');
  expect(picture.finish()).toBe('done');
  expect(log).toEqual([0, 1, 2]);
});

it('starts over after a step that failed', () => {
  let broken = true;
  const picture = new Staged<number>(function* () { yield; if (broken) throw new Error('no context'); return 7; });
  expect(() => picture.finish()).toThrow('no context');
  broken = false;
  expect(picture.finish()).toBe(7);
});

it('shares one picture between two works that wait for it', () => {
  const log: number[] = [], picture = counted(log);
  const both = function* (): Steps<string> { return (yield* picture.wait()) + (yield* picture.wait()); };
  expect(finish(both())).toBe('donedone');
  expect(log).toHaveLength(3);
});

it('leaves the frame once its budget is spent', async () => {
  let clock = 0, frames = 0;
  vi.stubGlobal('performance', { now: () => clock });
  vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) => { queueMicrotask(() => { frames++; draw(0); }); return 0; });
  await overFrames((function* () { for (let i = 0; i < 10; i++) { clock += 3; yield; } })(), 6);
  expect(frames).toBe(6);
});
