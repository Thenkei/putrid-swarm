import { describe, expect, it } from 'vitest';

const sheets = import.meta.glob<string>('../src/**/*.css', { query: '?raw', import: 'default', eager: true });
const sources = import.meta.glob<string>('../src/**/*.ts', { query: '?raw', import: 'default', eager: true });

/** The names of the windows laid over the page, as the code makes them. `modal` also dresses the panels of the stage. */
const windows = [...new Set(Object.values(sources).flatMap(code => [...code.matchAll(/el\('dialog', \{ class: ?[^'}]*'([^']+)'/g)])
  .flatMap(([, names]) => names!.trim().split(' ')))].filter(name => name !== 'modal');
const ofWindow = new RegExp(`\\.(?:${windows.join('|')})(?![\\w-])`);
/** A hundredth of the window in the browser's own pixels. */
const RAW = /(?<![\w.-])-?\d*\.?\d+(?:vw|dvw|vh|dvh|svh|vmin|vmax)\b/;

const rules = Object.entries(sheets).flatMap(([path, css]) =>
  [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{};]+)\{([^{}]*)\}/g)]
    .map(([, head, body]) => ({ sheet: path.replace('../src/', ''), head: head!.trim().replace(/\s+/g, ' '), body: body! })));

// On a screen larger than the stage a window is drawn larger whole (`zoom: var(--magnify)`, src/styles.css). A `92vw` in it
// would be multiplied as well, and stick out: its rules count the window in --vw, --vh and --vmin.
describe('windows on a large screen', () => {
  it('knows the windows and their rules', () => {
    expect(windows.length).toBeGreaterThan(25);
    expect(windows).toEqual(expect.arrayContaining(['field-notebook', 'lived', 'night-traces', 'yard-drill']));
    expect(rules.filter(({ head }) => ofWindow.test(head)).length).toBeGreaterThan(500);
  });

  it('counts the screen in the pixels of what is laid in them', () => {
    const wrong = rules.filter(({ head, body }) => ofWindow.test(head) && RAW.test(body) && !body.includes('--stage-scale'));
    expect(wrong.map(({ sheet, head, body }) => `${sheet}: ${head} { ${RAW.exec(body)![0]} }`)).toEqual([]);
  });

  it('draws them larger with the screen, once', () => {
    // The way out of a replay stands at the head of the page, over the stage: a plate of its own, counted by itself.
    const zoomed = rules.filter(({ head, body }) => head !== 'body > .replay-exit' && /(?:^|;)\s*zoom:/.test(body));
    expect(zoomed.map(({ head, body }) => `${head} {${body.replace(/\s+/g, ' ')}}`)).toEqual([
      'dialog:is(:modal, .window-trace) { zoom: var(--magnify); }',
      'dialog:modal dialog:is(:modal, .window-trace) { zoom: 1; }',
    ]);
  });
});
