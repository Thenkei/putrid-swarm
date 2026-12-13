// Play the second outing through the normal menu. Observe which painted cels actually reach the canvas.
// node --import tsx tools/window-descent-check.mjs <URL of the running game> [capture directory]
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tsImport } from 'tsx/esm/api';
import { launch } from './browser.mjs';

const [url, out] = process.argv.slice(2);
if (!url) throw new Error('Pass the URL of the running game (a dev server or a preview on a port of its own).');
if (out) await mkdir(out, { recursive: true });
const { newGame } = await tsImport('../src/core/game.ts', import.meta.url);
const { build } = await tsImport('../src/core/yard.ts', import.meta.url);
const browser = await launch();
try {
  for (const [oneArm, reduced] of [[false, false], [true, false], [true, true]]) {
    // A clear repeat drive skips boarding. An obstacle behind the car
    // makes Hugo check the exit, so the second walk is shown in full.
    const placed = build(newGame(17), 'fence', 15, 11);
    assert.ok(placed.ok);
    const state = placed.value;
    state.day = 3;
    state.locations.garage.visits = 1;
    if (oneArm) state.orchard = 'maimed';
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, locale: 'fr-FR',
      reducedMotion: reduced ? 'reduce' : 'no-preference' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(({ save, capture }) => {
      localStorage.setItem('putrid-swarm.warned', '1');
      localStorage.setItem('putrid-swarm.save.v1', JSON.stringify(save));
      const seen = window.descentCels = {};
      const original = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function(image, ...args) {
        original.call(this, image, ...args);
        if (this.canvas.id !== 'game' || args.length !== 8 || !image.src) return;
        const [x, y] = args;
        let id;
        // His way out of the window is painted cel by cel (hero_window, tools/hero-acts.py): two arms on the upper
        // half of the sheet, one arm on the lower. Each cel is named after its row and where it starts on the sheet.
        if (/\/hero_window(\.[\w-]+)?\.webp(\?.*)?$/.test(image.src)) {
          const row = y / image.naturalHeight >= .5 ? 'one' : 'two';
          id = row + '-' + Math.round(1000 * x / image.naturalWidth) + '-' + Math.round(1000 * y / image.naturalHeight);
        }
        if (id && !(id in seen)) {
          seen[id] = true;
          if (capture) queueMicrotask(() => { seen[id] = this.canvas.toDataURL(); });
        }
      };
    }, { save: state, capture: !!out });
    await page.goto(url);
    await page.locator('[data-menu-item="continue"]').click();
    await page.getByRole('button', { name: 'Prendre le break' }).click();
    await page.locator('.pin:not(.home):not(.locked)').first().click();
    await page.locator('.map-card .btn-primary').click();
    await page.locator('.travel-summary:not([hidden]) .center-col').waitFor();
    const cels = await page.evaluate(() => window.descentCels);
    const row = oneArm ? 'one' : 'two';
    // Reduced motion skips the climb; otherwise he is seen on a good many cels, all of them with the arms he has.
    const drawn = Object.keys(cels);
    if (reduced) assert.deepEqual(drawn, []);
    else {
      assert.ok(drawn.length >= 8, 'the way out of the window is played cel by cel: ' + drawn.length + ' cels drawn');
      assert.deepEqual(drawn.filter(id => !id.startsWith(row + '-')), [], 'only the cels of a hero with ' + row + ' arm(s) are drawn');
    }
    if (out) for (const [id, image] of Object.entries(cels)) {
      await writeFile(join(out, id+'.png'), Buffer.from(image.split(',')[1], 'base64'));
    }
    await page.locator('.travel-summary .center-col').click();
    await page.locator('.travel-summary').waitFor({ state: 'detached' });
    assert.deepEqual(errors, []);
    console.log(row+' arm, '+(reduced ? 'reduced motion' : 'regular motion')+': departure and road verified');
    await page.close();
  }
} finally { await browser.close(); }
