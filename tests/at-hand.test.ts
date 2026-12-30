import { describe, expect, it } from 'vitest';

const MODULE = '../src/scenes/at-hand.ts';
const sources = import.meta.glob<string>('../src/**/*.{ts,css,json}', { eager: true, import: 'default', query: '?raw' });
const ahead = sources[MODULE]!;
const shown = Object.entries(sources).filter(([path]) => path !== MODULE).map(([, text]) => text).join('\n');
const leftOut = /!\.\.\/assets\/\{([^}]+)\}/.exec(ahead)![1]!.split(',');
const pictures = Object.keys(import.meta.glob('../src/assets/*.webp')).map(path => path.split('/').at(-1)!.replace('.webp', ''));

describe('the pictures brought to hand', () => {
  it('are those the game shows, and none that it never does', () => {
    expect(pictures.length).toBeGreaterThan(leftOut.length);
    expect(pictures.filter(name => !shown.includes(name + '.webp')).sort()).toEqual([...leftOut].sort());
  });

  it('come with every hand of writing the style sheets load', () => {
    const written = new Set([...shown.matchAll(/@font-face\s*\{[^}]*?font-family:\s*'?([^;']+)'?;/g)].map(match => match[1]!));
    expect(written.size).toBeGreaterThan(0);
    for (const name of written) expect(ahead).toContain(name);
  });
});
