import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Track } from '../src/engine/track';

class Source {
  buffer: { duration: number } | null = null;
  onended: (() => void) | null = null;
  startedAt: number | null = null;
  stopped = false;
  connect() {}
  disconnect() {}
  start(_when: number, offset: number) { this.startedAt = offset; }
  // The browser says a source has ended when it is stopped, too.
  stop() { this.stopped = true; this.onended?.(); }
}

const sources: Source[] = [];
let decoded = 0;
const ctx = {
  currentTime: 0,
  outputLatency: 0,
  createGain: () => ({ gain: { value: 0, setTargetAtTime: vi.fn() }, connect() {}, disconnect() {} }),
  createBufferSource: () => { const source = new Source(); sources.push(source); return source; },
  decodeAudioData: async () => { decoded++; return { duration: 75 }; },
};
const graph = ctx as unknown as AudioContext, out = {} as AudioNode;
const settled = () => new Promise(resolve => setTimeout(resolve));

beforeEach(() => {
  sources.length = decoded = ctx.currentTime = ctx.outputLatency = 0;
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })));
});
afterEach(() => vi.unstubAllGlobals());

it('has no position to go by until it can be heard', async () => {
  const track = new Track('song.mp3');
  track.play(graph, out);
  expect(track.sounding).toBe(false);
  await settled();
  expect(track.sounding).toBe(true);
  ctx.currentTime = 12;
  expect(track.time).toBe(12);
});

it('is as late as the speakers are', async () => {
  ctx.outputLatency = .05;
  const track = new Track('song.mp3');
  track.play(graph, out);
  await settled();
  expect(track.time).toBe(0);
  ctx.currentTime = 1;
  expect(track.time).toBeCloseTo(.95);
});

it('is resumed from where it was held', async () => {
  const track = new Track('song.mp3');
  track.play(graph, out);
  await settled();
  ctx.currentTime = 10;
  track.pause();
  ctx.currentTime = 100;
  expect(track.time).toBe(10);
  expect(track.ended).toBe(false);
  track.play(graph, out);
  expect(sources[1]!.startedAt).toBe(10);
  ctx.currentTime = 103;
  expect(track.time).toBe(13);
});

it('stays silent when it was held while still being decoded', async () => {
  const track = new Track('song.mp3');
  track.play(graph, out);
  track.pause();
  await settled();
  expect(sources).toHaveLength(0);
  track.play(graph, out);
  await settled();
  expect(sources).toHaveLength(1);
});

it('ends once, at its last second', async () => {
  const track = new Track('song.mp3');
  track.play(graph, out);
  await settled();
  sources[0]!.onended!();
  expect(track.ended).toBe(true);
  expect(track.time).toBe(75);
  track.play(graph, out);
  expect(sources).toHaveLength(1);
});

it('starts over without being fetched or decoded again', async () => {
  const track = new Track('song.mp3');
  track.play(graph, out);
  await settled();
  const next = track.again();
  track.stop();
  next.play(graph, out);
  expect(next.sounding).toBe(true);
  expect(decoded).toBe(1);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('plays at once when it was decoded ahead', async () => {
  const track = new Track('song.mp3');
  await track.load(graph);
  track.play(graph, out);
  expect(track.sounding).toBe(true);
});

it('says so when it cannot be had, and nothing else breaks', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })));
  const track = new Track('missing.mp3');
  track.play(graph, out);
  await settled();
  expect(track.failed).toBe(true);
  expect(track.sounding).toBe(false);
  track.stop();
});
