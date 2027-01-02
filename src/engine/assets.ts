// Runtime art. Everything is optional by design: a missing image degrades to a placeholder
// instead of blocking the game, so art can be regenerated independently of the code.

import { mobGaitSheets } from '../render/mob-cycles';

/** What a sprite is drawn from: its decoded pixels once `warmArt` holds them, the image element until then. */
export type ArtImage = HTMLImageElement | ImageBitmap;

export interface Sprite {
  /** Ask for it on every draw. Kept across frames, it may be the image element, which is decoded again to be drawn. */
  readonly img: ArtImage;
  readonly w: number;
  readonly h: number;
  /** Ground contact in normalized image coordinates, measured from the top left. */
  readonly footX?: number;
  readonly footY?: number;
  /** A picture laid over a plate: where its top left corner goes, in pixels of that plate. */
  readonly x?: number;
  readonly y?: number;
}

interface ManifestEntry {
  readonly file: string;
  readonly w: number;
  readonly h: number;
  readonly footX?: number;
  readonly footY?: number;
  readonly x?: number;
  readonly y?: number;
}

class LoadedSprite implements Sprite {
  bitmap: ImageBitmap | undefined;
  readonly w: number;
  readonly h: number;
  readonly footX: number;
  readonly footY: number;
  readonly x?: number;
  readonly y?: number;

  constructor(readonly element: HTMLImageElement, entry: ManifestEntry) {
    this.w = entry.w;
    this.h = entry.h;
    this.footX = entry.footX ?? 0.5;
    this.footY = entry.footY ?? 1;
    if (entry.x !== undefined) {
      this.x = entry.x;
      this.y = entry.y ?? 0;
    }
  }

  get img(): ArtImage { return this.bitmap ?? this.element; }
  get bytes(): number { return this.w * this.h * 4; }
}

const sprites = new Map<string, LoadedSprite>();
const BASE = `${import.meta.env.BASE_URL}assets/`;
// Everything visible or interactive on the opening desk, including its news inset.
const TITLE_ART = new Set(['plate_title_desk', 'logo', 'plate_news', 'desk_joint', 'desk_mug',
  'desk_hand_open', 'desk_hand_joint', 'desk_hand_mug', 'fx_smoke']);

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${url}`));
    img.src = url;
  });
}

export interface LoadReport {
  readonly loaded: number;
  readonly failed: readonly string[];
}

export async function loadAssets(onProgress: (done: number, total: number) => void, onTitleReady?: () => void): Promise<LoadReport> {
  let manifest: Record<string, ManifestEntry> = {};
  try {
    const response = await fetch(`${BASE}manifest.json`);
    if (response.ok) manifest = (await response.json()) as Record<string, ManifestEntry>;
    else console.warn(`[assets] manifest.json returned ${response.status}; running with placeholders`);
  } catch (error) {
    console.warn('[assets] manifest.json unavailable; running with placeholders', error);
  }

  const entries = Object.entries<ManifestEntry>({ ...manifest, ...mobGaitSheets });
  const failed: string[] = [];
  async function loadBatch(batch: typeof entries): Promise<void> {
    let done = 0;
    onProgress(0, batch.length);
    await Promise.all(batch.map(async ([key, entry]) => {
      try {
        sprites.set(key, new LoadedSprite(await loadImage(BASE + entry.file), entry));
      } catch (error) {
        failed.push(key);
        console.warn(`[assets] ${key}`, error);
      } finally {
        onProgress(++done, batch.length);
      }
    }));
  }
  if (onTitleReady) {
    await loadBatch(entries.filter(([key]) => TITLE_ART.has(key)));
    onTitleReady();
    // The news inset is alive as soon as the newscast is there (render/newscast.ts): it goes ahead of the campaign.
    const rest = entries.filter(([key]) => !TITLE_ART.has(key));
    const isNews = ([key]: (typeof rest)[number]): boolean => key.startsWith('news_');
    await loadBatch([...rest.filter(isNews), ...rest.filter(entry => !isNews(entry))]);
  } else {
    await loadBatch(entries);
  }
  return { loaded: sprites.size, failed };
}

export const sprite = (key: string): Sprite | undefined => sprites.get(key);
export const assetUrl = (key: string): string | undefined => sprites.get(key)?.element.src;
/** The page's own image of a sprite, for what must hold on to one: a WebGL texture, an SVG picture. */
export const spriteElement = (key: string): HTMLImageElement | undefined => sprites.get(key)?.element;
export const spriteKeys = (): IterableIterator<string> => sprites.keys();

const pictures = new Map<string, HTMLImageElement>();

/** A picture that the scene showing it imports by itself. It is drawn from as soon as it has a `naturalWidth`. */
export function pictureFor(url: string): HTMLImageElement {
  let picture = pictures.get(url);
  if (!picture) {
    picture = new Image();
    picture.src = url;
    pictures.set(url, picture);
  }
  return picture;
}

/** Decodes such pictures before they show. Never rejects: one that cannot be had is not drawn. */
export async function warmPictures(urls: readonly string[]): Promise<void> {
  await Promise.allSettled(urls.map(url => pictureFor(url).decode()));
}

// ───────────────────────────── Decoded art ─────────────────────────────

// An image element is decoded by whichever frame first draws it, on the main thread, and again for every new scale
// it is drawn at or once the browser has let its pixels go: 5 to 170 ms each, in the middle of a night. A bitmap made
// from the file is decoded on another thread and keeps its pixels. The whole art is 1.5 GB decoded, so a scene names
// what it is about to draw (render/art-sets.ts) and the least recently named goes first.

const MEGABYTE = 1024 * 1024;
/** Decoded pixels held at once. A phone gets less, and falls back on its image elements beyond it. */
const DESKTOP_BUDGET = 384 * MEGABYTE;
const SMALL_BUDGET = 160 * MEGABYTE;
/** Files decoded side by side: the picture on screen is being composed on the same cores. */
const DECODERS = 4;

const warm = new Map<string, LoadedSprite>();
const decoding = new Map<string, Promise<void>>();
const queue: (() => void)[] = [];
let decoders = 0;
let warmBytes = 0;

function budget(): number {
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  const phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return memory < 4 || phone ? SMALL_BUDGET : DESKTOP_BUDGET;
}

async function decoder<T>(work: () => Promise<T>): Promise<T> {
  if (decoders >= DECODERS) await new Promise<void>(resolve => queue.push(resolve));
  else decoders++;
  try {
    return await work();
  } finally {
    const next = queue.shift();
    if (next) next();
    else decoders--;
  }
}

async function decode(art: LoadedSprite): Promise<ImageBitmap> {
  // Already downloaded: the browser's copy is as good however old it is, and needs no network.
  const response = await fetch(art.element.src, { cache: 'force-cache' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return createImageBitmap(await response.blob());
}

/** Lets go of whatever `keep` does not name, least recently named first, until `bytes` more fit. False if they cannot. */
function makeRoom(bytes: number, keep: ReadonlySet<string>): boolean {
  const limit = budget();
  for (const [key, art] of warm) {
    if (warmBytes + bytes <= limit) break;
    if (keep.has(key)) continue;
    // Not closed: a tree of the forest cache or a running gesture may still hold this bitmap, and a closed one throws.
    art.bitmap = undefined;
    warm.delete(key);
    warmBytes -= art.bytes;
  }
  return warmBytes + bytes <= limit;
}

/**
 * Decodes the art a scene is about to draw, off the main thread, in the order given: the most urgent first. Resolves
 * once everything that fits is ready. Never rejects: what could not be decoded is drawn from its image element.
 */
export async function warmArt(keys: Iterable<string>): Promise<void> {
  if (typeof createImageBitmap !== 'function' || typeof fetch !== 'function') return;
  const wanted = new Set(keys);
  const pending: Promise<void>[] = [];
  for (const key of wanted) {
    const art = sprites.get(key);
    if (!art) continue;
    // Named again: now the last to go.
    if (warm.delete(key)) warm.set(key, art);
    else {
      // Reserved before it is decoded, so that several sets named together share one budget.
      if (!makeRoom(art.bytes, wanted)) continue;
      warm.set(key, art);
      warmBytes += art.bytes;
    }
    if (!art.bitmap) pending.push(decoding.get(key) ?? startDecoding(key, art));
  }
  await Promise.all(pending);
}

function startDecoding(key: string, art: LoadedSprite): Promise<void> {
  const wanted = (): boolean => warm.get(key) === art;
  const work = decoder(async () => {
    if (!wanted()) return;
    try {
      const bitmap = await decode(art);
      if (wanted()) art.bitmap = bitmap;
      else bitmap.close();
    } catch (error) {
      if (wanted()) {
        warm.delete(key);
        warmBytes -= art.bytes;
      }
      console.warn(`[assets] ${key} stays undecoded`, error);
    }
  }).finally(() => decoding.delete(key));
  decoding.set(key, work);
  return work;
}

/** What `warmArt` holds, for the development tools. */
export const warmReport = (): { keys: string[]; megabytes: number; decoding: number } =>
  ({ keys: [...warm.keys()], megabytes: Math.round(warmBytes / MEGABYTE), decoding: decoding.size });
