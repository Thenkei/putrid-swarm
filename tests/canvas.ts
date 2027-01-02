import type { Pieces } from '../src/render/cutout';

/** What a canvas was asked to do: the name of each call and what it was given, or `=name` for what was set. */
export type Log = [string, ...unknown[]][];

/**
 * A canvas that keeps what it is asked to draw, and throws on a number that is none. `extra` is what the thing under
 * test reads back from it: its size, a font, a measure. The names in `extra` are not logged when they are called.
 */
export function recorder(extra: Record<string, unknown> = {}) {
  const log: Log = [];
  // `restore` gives back what was set since `save`, as a canvas does: an alpha, a font.
  const saved: Record<string, unknown>[] = [];
  let depth = 0;
  const target: Record<string, unknown> = {
    globalAlpha: 1,
    save() { depth++; saved.push({ ...target }); log.push(['save']); },
    restore() { depth--; Object.assign(target, saved.pop()); log.push(['restore']); },
    ...extra,
  };
  const ctx = new Proxy(target, {
    get(held, name: string) {
      if (name in held) return held[name];
      return (...args: unknown[]) => {
        for (const arg of args) if (typeof arg === 'number' && !Number.isFinite(arg)) throw new Error(`${name}(${args.join(', ')})`);
        log.push([name, ...args]);
        return name.startsWith('create') ? { addColorStop(at: number, color: string) { log.push(['stop', at, color]); } } : undefined;
      };
    },
    set(held, name: string, value: unknown) {
      if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(`${name} = ${value}`);
      held[name] = value;
      log.push(['=' + name, value]);
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, log, target, depth: () => depth };
}

/** The pieces of a layout that do not lie inside their sheet. */
export const outside = (pieces: Pieces, { w, h }: { readonly w: number; readonly h: number }): string[] =>
  Object.entries(pieces).filter(([, [x, y, wide, high]]) => !(x >= 0 && y >= 0 && wide > 0 && high > 0 && x + wide <= w && y + high <= h)).map(([name]) => name);
