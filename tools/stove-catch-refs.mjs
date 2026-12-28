// The stove's key catch as the scene lays it out, on magenta, for the painted keys of the catch.
//   node tools/stove-catch-refs.mjs        (with the dev server running; PS_URL to point elsewhere)
// Writes art/refs/stove-catch/open.png (the open hand on the hanging key, the last frame of the reach),
// key.png (the hanging key alone) and grip.png (the first frame of the grip), each the 720 × 405 door at
// twice its size. `python tools/fp-hands.py refs hands_stove_catch` lays them on the painter's guide.
import { mkdirSync } from 'node:fs';
import { launch } from './browser.mjs';

const OUT = 'art/refs/stove-catch';
mkdirSync(OUT, { recursive: true });
const browser = await launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2, locale: 'fr-FR' });
  await page.addInitScript(() => localStorage.setItem('putrid-swarm.warned', '1'));
  await page.goto(process.env.PS_URL ?? 'http://localhost:5173/');
  await page.waitForFunction(() => window.__app, null, { timeout: 30000 });
  // The sprites are loaded with the game.
  await page.waitForTimeout(1500);
  await page.evaluate(async () => {
    const field = document.createElement('div');
    field.id = 'catch-field';
    field.style.cssText = 'position:fixed;left:0;top:0;width:720px;height:405px;z-index:99999;';
    document.body.append(field);
    const style = document.createElement('style');
    style.textContent = '.stove-door-plate,.stove-gauge,.stove-cord{display:none!important}' +
      '.epic-key-door.stove-return{background:#ff00ff!important}.stove-return canvas{filter:none!important}';
    document.head.append(style);
    const { stoveReturn } = await import('/src/scenes/stove-return.ts');
    const tap = document.createElement('button');
    const clock = stoveReturn(field, document.createElement('p'), tap, document.createElement('button'), false, () => {}, () => {}, () => {});
    window.__catch = { tap, clock };
  });
  await page.waitForTimeout(800);
  const step = (dt) => page.evaluate((dt) => window.__catch.clock(dt), dt);
  const shot = (name) => page.locator('#catch-field').screenshot({ path: `${OUT}/${name}.png` });
  // The key settles, then crosses the middle of its swing: caught there, the hand reaches it in a tenth of a second.
  for (let k = 0; k < 37; k++) await step(1 / 30);
  await page.evaluate(() => window.__catch.tap.click());
  await step(0.0999);
  await shot('open');
  await page.evaluate(() => { document.querySelector('.stove-hand-open').style.visibility = 'hidden'; });
  await shot('key');
  await step(0.0002);
  await shot('grip');
  console.log(`wrote ${OUT}/open.png, key.png, grip.png`);
} finally {
  await browser.close();
}
