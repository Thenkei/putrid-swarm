import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// Three sheets of 64 MB: a phone's budget holds two of them.
const manifest = { a: 1, b: 1, c: 1 };
const entry = (key: string) => ({ file: `${key}.webp`, w: 4096, h: 4096 });
const made: { key: string; close: ReturnType<typeof vi.fn> }[] = [];
let missing = '';

beforeEach(async () => {
  vi.resetModules();
  made.length = 0;
  missing = '';
  vi.stubGlobal('navigator', { deviceMemory: 2 });
  vi.stubGlobal('Image', class { onload?: () => void; private url = ''; get src() { return this.url; } set src(url: string) { this.url = url; queueMicrotask(() => this.onload?.()); } });
  vi.stubGlobal('fetch', async (url: string) => url.endsWith('manifest.json')
    ? { ok: true, json: async () => Object.fromEntries(Object.keys(manifest).map(key => [key, entry(key)])) }
    : { ok: !missing || !url.includes(missing), status: 404, blob: async () => url });
  vi.stubGlobal('createImageBitmap', async (url: string) => {
    const bitmap = { key: url.replace(/.*\/|\.webp/g, ''), close: vi.fn() };
    made.push(bitmap);
    return bitmap;
  });
});
afterEach(() => vi.unstubAllGlobals());

async function loaded() {
  const assets = await import('../src/engine/assets');
  await assets.loadAssets(() => {}, () => {});
  return assets;
}

it('draws the image element until its pixels are decoded, then the bitmap, decoded once', async () => {
  const { sprite, spriteElement, warmArt } = await loaded();
  const art = sprite('a')!;
  expect(art.img).toBe(spriteElement('a'));
  await Promise.all([warmArt(['a']), warmArt(['a'])]);
  expect(art.img).toMatchObject({ key: 'a' });
  expect(made).toHaveLength(1);
  expect(spriteElement('a')).not.toBe(art.img);
});

it('lets go of the least recently named art beyond the budget, without closing what may still be drawn', async () => {
  const { sprite, spriteElement, warmArt, warmReport } = await loaded();
  await warmArt(['a']);
  await warmArt(['b']);
  await warmArt(['a']);
  await warmArt(['c']);
  expect(warmReport().keys).toEqual(['a', 'c']);
  expect(sprite('b')!.img).toBe(spriteElement('b'));
  expect(made.every(bitmap => !bitmap.close.mock.calls.length)).toBe(true);
});

it('keeps the first art of a set that does not fit', async () => {
  const { warmArt, warmReport } = await loaded();
  await warmArt(['a', 'b', 'c']);
  expect(warmReport()).toMatchObject({ keys: ['a', 'b'], megabytes: 128 });
});

it('falls back on the image element when a file cannot be decoded, and tries again when it is named again', async () => {
  const { sprite, spriteElement, warmArt, warmReport } = await loaded();
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  missing = 'a.webp';
  await warmArt(['a']);
  expect(sprite('a')!.img).toBe(spriteElement('a'));
  expect(warmReport().megabytes).toBe(0);
  expect(warn).toHaveBeenCalled();
  missing = '';
  await warmArt(['a']);
  expect(sprite('a')!.img).toMatchObject({ key: 'a' });
});
