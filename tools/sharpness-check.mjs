#!/usr/bin/env node
// A machine that is late gives up some of the picture's sharpness, then takes it back (src/engine/pace.ts): the canvas
// changes size under the player's eyes, which empties it. Checks that no frame is ever shown empty for it, and that the
// game is still there behind the help when the window is resized while it is open.
//   node tools/sharpness-check.mjs [baseUrl]
import assert from 'node:assert/strict';
import { launch } from './browser.mjs';

const URL = process.argv[2] ?? process.env.PS_URL ?? 'http://localhost:5173/';
const browser = await launch();
try {
  // A fine screen: the canvas is never given fewer pixels than the stage has, so on a plain one there is nothing to give up.
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    for (const [key, value] of Object.entries({ warned: '1', coach: '1', sound: 'off' })) localStorage.setItem('putrid-swarm.' + key, value);
  });
  await page.goto(URL);
  // A scene asked for while another one is on its way is not heard.
  await page.waitForFunction(() => window.__app?.scene && !window.__app.pendingScene, null, { timeout: 60000 });
  await page.evaluate(async () => {
    const [game, flow] = await Promise.all([import('/src/core/game.ts'), import('/src/scenes/flow.ts')]);
    const app = window.__app;
    app.state = { ...game.newGame(7), day: 2 };
    flow.goDay(app);
    /** Share of the canvas that has something on it. */
    const small = Object.assign(document.createElement('canvas'), { width: 64, height: 36 }), ink = small.getContext('2d', { willReadFrequently: true });
    window.painted = () => {
      ink.clearRect(0, 0, 64, 36);
      ink.drawImage(app.canvas, 0, 0, 64, 36);
      const { data } = ink.getImageData(0, 0, 64, 36);
      let full = 0;
      for (let i = 3; i < data.length; i += 4) full += data[i] > 250;
      return full / (64 * 36);
    };
  });
  await page.waitForFunction(() => !window.__app.pendingScene && window.__app.fade === 0 && window.painted() === 1, null, { timeout: 30000 });

  const seen = await page.evaluate(() => new Promise(resolve => {
    const app = window.__app, frames = [], steps = [.8, .65, .8, 1];
    // Asked for after the game's own frame, this one looks at what the browser is about to show.
    const watch = () => {
      frames.push({ width: app.canvas.width, painted: window.painted() });
      if (frames.length % 5 === 0) app.pace.quality = { ...app.pace.quality, density: steps[frames.length / 5 % steps.length] };
      if (frames.length < 60) requestAnimationFrame(watch);
      else resolve(frames);
    };
    requestAnimationFrame(watch);
  }));
  // A scene that shows another place in the very frame the sharpness changes still leaves from the picture it had.
  const kept = await page.evaluate(() => new Promise(resolve => {
    const app = window.__app, update = app.scene.update.bind(app.scene), copy = app.picture.bind(app);
    let held = null;
    app.picture = area => { held = window.painted(); return copy(area); };
    app.pace.quality = { ...app.pace.quality, density: app.pace.quality.density === 1 ? .65 : 1 };
    app.scene.update = dt => { delete app.scene.update; update(dt); app.dissolve(); };
    const wait = () => held === null ? requestAnimationFrame(wait) : resolve(held);
    wait();
  }));
  assert.equal(kept, 1, 'a scene dissolves from an empty picture');
  assert.ok(new Set(seen.map(frame => frame.width)).size >= 2, 'the sharpness did change');
  assert.deepEqual(seen.filter(frame => frame.painted < 1), [], 'a frame was shown empty');

  // The help is up for as long as its key is held.
  await page.keyboard.down('F1');
  await page.waitForFunction(() => window.__app.help);
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => window.painted()), 1, 'the game is gone from behind the help');
  await page.keyboard.up('F1');
  assert.deepEqual(errors, []);
  console.log('OK the picture stays whole while its sharpness changes, and behind the help');
} finally {
  await browser.close();
}
