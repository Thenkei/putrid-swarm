// node --import tsx tools/closing-windows-check.mjs [dev | URL | extracted game]
// A window put away plays a short way out (src/engine/shade.ts). Nobody may have to wait for it: a key or a press made
// meanwhile reaches the game, a decision is applied as it is taken, and nothing of the window is left behind. Nor may a key
// held a little long go on pressing whatever has the focus next.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { LOCATIONS } from '../src/core/data/locations.ts';
import { newGame, startNight, travelTo } from '../src/core/game.ts';
import { project } from '../src/render/projection.ts';
import { launch } from './browser.mjs';

const [path = 'dev'] = process.argv.slice(2);
const host = '127.0.0.1';
const server = path === 'dev' ? await createServer({ server: { host, port: 4991, hmr: false, open: false } })
  : path.startsWith('http') ? null : await preview({ build: { outDir: resolve(path) }, preview: { host, port: 0 } });
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];
const key = 'putrid-swarm.save.v1';
const start = newGame(11);
const log = start.yard.devices.find(device => device.type === 'log');

/** The game taken up again from `save`. */
async function resume(save, options = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'no-preference', ...options });
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(9000);
  await page.addInitScript(({ key, save }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save));
    for (const [name, value] of Object.entries({ lang: 'fr', coach: '1', sound: 'off', warned: '1' })) localStorage.setItem('putrid-swarm.' + name, value);
  }, { key, save });
  await page.goto(url, { timeout: 60000 });
  await page.locator('[data-menu-item=continue]').click();
  return page;
}

async function yard(options = {}) {
  const page = await resume(start, options);
  await page.locator('.topbar').first().waitFor();
  await page.waitForTimeout(420);
  const box = await page.locator('#game').boundingBox();
  const at = project({ x: 0, y: 0, w: 1280, h: 720, cx: 11, cy: 11, rot: 0, zoom: .78 }, log.x + .5, log.y + .5);
  const device = [box.x + at.x * box.width / 1280, box.y + (at.y - 2) * box.height / 720];
  const survey = page.locator('dialog.device-survey');
  return { page, device, survey, open: async () => { await page.mouse.click(...device); await survey.waitFor(); await page.waitForTimeout(320); } };
}

/** What the page shows of the window, one picture after the other, from the next one on. */
const film = (page, name = 'dialog.device-survey') => page.evaluate(name => {
  const seen = window.closing = [];
  const look = () => {
    const window = document.querySelector(name), left = document.querySelector('.lifted-shade');
    seen.push({ window: window?.open ? Number(getComputedStyle(window).opacity) : null,
      shade: window?.open ? Number(getComputedStyle(window, '::backdrop').opacity) : left ? Number(getComputedStyle(left).opacity) : null });
    if (seen.length < 60) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}, name);
/** Once the shade has begun to lift it never falls again, nor does the window come back. */
const onlyGoes = async (page, what) => {
  await page.waitForTimeout(1100);
  for (const part of ['shade', 'window']) {
    const seen = (await page.evaluate(() => window.closing)).map(picture => picture[part] ?? 0), top = seen.indexOf(Math.max(...seen));
    // On its way in it is seen coming, by small steps; from the darkest picture on it only goes.
    seen.forEach((now, i) => assert.ok(!i || (i > top ? now <= seen[i - 1] + .02 : now - seen[i - 1] < .45), `${what}: the ${part} is ${JSON.stringify(seen.slice(0, 40))}`));
  }
};

try {
  const { page, device, survey, open } = await yard();
  await open();
  await film(page);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1100);
  const seen = await page.evaluate(() => window.closing), going = seen.filter(({ window }) => window !== null && window < 1);
  assert.ok(going.length >= 2, 'the window is seen going: ' + JSON.stringify(seen.slice(0, 20)));
  going.forEach(({ window }, i) => assert.ok(!i || window <= going[i - 1].window, 'it only fades'));
  const steps = seen.map(({ shade }) => shade ?? 0).map((shade, i, all) => i ? all[i - 1] - shade : 0);
  assert.ok(Math.max(...steps) < .6, 'the light never comes back in one picture: ' + JSON.stringify(steps));
  assert.deepEqual(seen.at(-1), { window: null, shade: null }, 'nothing of it is left');

  // Hurried by a key, or by the pointer: what is left of the shade goes on lifting from there.
  for (const hurry of [() => page.keyboard.press('ArrowLeft'), () => page.mouse.click(640, 40)]) {
    await open();
    await film(page);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(60);
    await hurry();
    await onlyGoes(page, 'hurried');
  }
  // Put away before it has finished coming in: it goes from where it is.
  await film(page, 'dialog.key-guide');
  await page.keyboard.down('F1');
  await page.waitForTimeout(70);
  await page.keyboard.up('F1');
  await onlyGoes(page, 'the help, tapped');

  // The browser takes no refusal after a few Escapes in a row. The yard has its answers back all the same.
  await open();
  await survey.evaluate(dialog => {
    dialog.dispatchEvent(new Event('cancel', { cancelable: false }));
    dialog.close();
  });
  await survey.waitFor({ state: 'detached' });
  // Opened from the picture, the window gives the focus back to nobody. The notebook still hears its key at once.
  await open();
  await page.keyboard.press('Escape');
  await page.keyboard.press('n');
  await page.waitForTimeout(420);
  assert.ok(await page.locator('dialog.field-notebook[open]').isVisible(), 'the notebook opens as the window goes');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);

  // Left hand on Escape, right hand on the mouse.
  await open();
  await page.keyboard.press('Escape');
  await page.mouse.click(...device);
  await page.waitForTimeout(320);
  assert.ok(await survey.isVisible(), 'a press made while the window goes reaches the yard');
  const notebook = await page.locator('.notebook-open').first().boundingBox();
  await page.keyboard.press('Escape');
  await page.mouse.click(notebook.x + notebook.width / 2, notebook.y + notebook.height / 2);
  await page.locator('dialog.field-notebook[open]').waitFor();
  await page.waitForTimeout(420);
  await page.keyboard.press('Escape');
  await page.keyboard.press('n');
  await page.waitForTimeout(420);
  assert.ok(await page.locator('dialog.field-notebook[open]').isVisible(), 'a key pressed while the window goes reaches the yard');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  // The press passed on is over: the next click is the browser's own again, and counts once.
  await page.locator('.notebook-open').first().click();
  await page.locator('dialog.field-notebook[open]').waitFor();
  await page.waitForTimeout(420);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);

  // A window lying under the one that goes has its keys back at once.
  await open();
  await page.keyboard.down('F1');
  await page.locator('dialog.key-guide').waitFor();
  await page.keyboard.up('F1');
  await page.keyboard.press('f');
  assert.equal(await survey.getAttribute('data-mode'), 'turn', 'a key pressed while the help goes reaches the window under it');

  // Nor does the button that has the focus under the window lose its two keys: pressed once, as it would have been.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(420);
  await page.evaluate(() => document.addEventListener('click', ({ target }) => { window.presses += target.closest('.notebook-open') ? 1 : 0; }, true));
  for (const name of ['Space', 'Enter']) {
    await page.evaluate(() => {
      window.presses = 0;
      document.querySelector('.notebook-open').focus();
    });
    await page.keyboard.down('F1');
    await page.locator('dialog.key-guide').waitFor();
    await page.keyboard.up('F1');
    await page.keyboard.press(name);
    await page.waitForTimeout(420);
    assert.equal(await page.evaluate(() => window.presses), 1, name + ' pressed while the help goes presses the button under it');
    assert.ok(await page.locator('dialog.field-notebook[open]').isVisible(), name + ' opens the notebook');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
  }
  // Held a little long, the same key does not go on pressing: neither what the window shows first, nor, once it is closed,
  // the button that opened it.
  const holdEnter = async () => {
    await page.keyboard.down('Enter');
    for (let i = 0; i < 12; i++) { await page.waitForTimeout(60); await page.keyboard.down('Enter'); }
    await page.keyboard.up('Enter');
  };
  await page.evaluate(() => {
    document.addEventListener('click', () => { window.clicks++; }, true);
    document.querySelector('.notebook-open').focus();
  });
  for (const shown of [true, false]) {
    await page.evaluate(() => { window.clicks = 0; });
    await holdEnter();
    assert.equal(await page.evaluate(() => window.clicks), 1, 'a key held down presses once');
    assert.equal(await page.locator('dialog.field-notebook[open]').count(), shown ? 1 : 0, shown ? 'the notebook stays open' : 'the notebook stays closed');
    if (shown) await page.locator('dialog.field-notebook .notebook-close').focus();
  }
  // A window that only steps back is never closed over what is read in it, however many times in a row it is asked.
  await page.locator('.notebook-open').first().click();
  await page.locator('dialog.field-notebook[open]').waitFor();
  await page.waitForTimeout(420);
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('/');
    await page.locator('.notebook-catalog').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.notebook-catalog').waitFor({ state: 'hidden' });
    assert.ok(await page.locator('dialog.field-notebook[open]').isVisible(), `Escape number ${i + 1} only leaves the index`);
  }
  await page.keyboard.press('Escape');
  await page.locator('dialog.field-notebook').waitFor({ state: 'detached' });
  await page.waitForTimeout(300);
  await open();
  await page.keyboard.press('f');

  // A decision does not wait for its window: it is applied as it is taken, once, and the window dissolves over it.
  const applied = await page.evaluate(async key => {
    const before = localStorage.getItem(key), sheet = document.querySelector('dialog.device-survey');
    sheet.querySelector('.device-confirm').click();
    const saved = localStorage.getItem(key);
    sheet.querySelector('.device-confirm').click();
    const answer = {
      saved: saved !== before, once: localStorage.getItem(key) === saved, inert: sheet.inert,
      // Asked of the movement, not of the picture: on a busy machine the next one may come after the window has gone.
      dissolving: sheet.getAnimations().some(way => way.effect.getKeyframes().at(-1).opacity === '0'),
    };
    await new Promise(done => setTimeout(done, 500));
    return { ...answer, gone: !document.querySelector('dialog.device-survey') };
  }, key);
  assert.deepEqual(applied, { saved: true, once: true, inert: true, dissolving: true, gone: true });
  await page.close();
  console.log('mouse and keyboard OK');

  // The wheel of defences spreads from the pointer and dissolves over a yard that is already at work. The hand waits for
  // neither: a piece not seen yet is chosen all the same.
  const wheel = await yard();
  await wheel.page.mouse.move(640, 400);
  await wheel.page.waitForTimeout(200);
  await wheel.page.evaluate(() => {
    const layer = () => document.querySelector('.build-wheel-layer'), moves = () => layer().getAnimations().map(way => way.animationName);
    // Before its first picture.
    window.wheel = new Promise(done => new MutationObserver(async (_, watch) => {
      if (!layer()) return;
      watch.disconnect();
      const opens = moves(), { duration: ms } = layer().getAnimations()[0].effect.getComputedTiming(), from = getComputedStyle(layer()).maskPosition;
      const piece = document.elementFromPoint(640 + 118, 400 - 27).closest('button');
      piece.click();
      const answer = { opens, ms, from, name: piece.getAttribute('aria-label'), mode: window.__app.scene.mode, leaves: moves(), inert: layer().inert };
      await new Promise(gone => setTimeout(gone, 500));
      done({ ...answer, left: document.querySelectorAll('.build-wheel').length });
    }).observe(document.querySelector('#ui'), { childList: true }));
  });
  await wheel.page.mouse.click(640, 400, { button: 'right' });
  const chosen = await wheel.page.evaluate(() => window.wheel);
  assert.deepEqual(chosen, { opens: ['wheel-opens'], ms: 180, from: '640px 400px', name: 'Pieux', mode: { kind: 'build', type: 'spikes' },
    leaves: ['wheel-opens', 'window-goes'], inert: true, left: 0 }, 'the wheel');
  // Near a corner it is whole, with the price of what is pointed at beside it and the stocks still in sight.
  for (const [x, y] of [[4, 70], [1276, 70], [4, 600], [1276, 600]]) {
    await wheel.page.mouse.click(x, y, { button: 'right' });
    const boxes = await wheel.page.evaluate(() => {
      document.querySelector('.wheel-choice').focus();
      return ['.build-wheel', '.wheel-preview', '.topbar'].map(name => document.querySelector(name).getBoundingClientRect().toJSON());
    });
    const [dial, price, bar] = boxes;
    for (const box of [dial, price]) {
      assert.ok(box.left >= 0 && box.right <= 1280 && box.top >= bar.bottom && box.bottom <= 720, `the wheel at ${x}, ${y}: ${JSON.stringify(boxes)}`);
    }
    assert.ok(price.top >= dial.bottom || price.bottom <= dial.top, `its price at ${x}, ${y}: ${JSON.stringify(boxes)}`);
    await wheel.page.keyboard.press('Escape');
    await wheel.page.locator('.build-wheel').waitFor({ state: 'detached' });
  }
  await wheel.page.close();
  console.log('wheel OK');

  // A question asked over a scene played from the keyboard: the scene hands the focus on as it hears the answer, and what
  // is left of the question dissolves without holding anything back.
  const grocery = (day, hoursLeft) => {
    const trip = travelTo({ ...start, day }, 'grocery', 60).value.state;
    return { ...trip, hoursLeft, encounter: null, flags: { ...trip.flags, 'epic.familySeen': day }, outing: { ...trip.outing, major: true } };
  };
  const answered = page => page.evaluate(async () => {
    document.activeElement.click();
    const focus = document.activeElement, open = document.querySelectorAll('dialog[open]').length, seen = [];
    for (let i = 0; i < 30; i++) {
      await new Promise(requestAnimationFrame);
      const trace = document.querySelector('.window-trace');
      if (trace) seen.push(Number(getComputedStyle(trace).opacity));
    }
    return { spot: focus.dataset.spot ?? null, search: !!focus.closest('.scavenge'), open,
      dissolves: seen.some(opacity => opacity > 0 && opacity < 1) && seen.every((opacity, i) => !i || opacity <= seen[i - 1]) };
  });
  const lot = await resume(grocery(LOCATIONS.grocery.unlockDay, 11));
  await lot.locator('.place-art [data-spot="0"]').click({ button: 'right' });
  await lot.locator('dialog.stash-choice[open]').waitFor();
  await lot.waitForTimeout(300);
  await lot.keyboard.press('Tab');
  assert.deepEqual(await answered(lot), { spot: '0', search: false, open: 0, dissolves: true }, 'the stash is hidden, and its place has the keys');
  await lot.waitForTimeout(500);
  assert.equal(await lot.locator('.window-trace, .lifted-shade, dialog.stash-choice').count(), 0, 'nothing of the question is left');
  await lot.close();
  // Saturday, too late for one more search: the convoy is asked about first.
  const saturday = await resume(grocery(7, 10));
  await saturday.locator('.place-art [data-spot="0"]').click();
  await saturday.locator('dialog.convoy-choice[open]').waitFor();
  await saturday.waitForTimeout(300);
  await saturday.keyboard.press('Tab');
  const search = await answered(saturday);
  assert.deepEqual(search, { spot: null, search: true, open: 0, dissolves: true }, 'the search has the keys');
  await saturday.close();
  console.log('questions OK');

  // The pause has the keys as well, whatever was still up when the window was left.
  const night = await resume(startNight(start).value);
  // A night taken up again starts at dusk.
  await night.locator('.nightfall .btn-primary').click();
  await night.locator('.night-desk').waitFor({ state: 'attached' });
  await night.waitForTimeout(1500);
  const leave = () => night.evaluate(() => {
    window.dispatchEvent(new Event('blur'));
    return { focus: !!document.activeElement.closest('.modal.pause'), open: document.querySelectorAll('dialog[open]').length };
  });
  for (const held of [true, false]) {
    await night.keyboard.down('F1');
    await night.locator('dialog.key-guide').waitFor();
    await night.waitForTimeout(250);
    if (!held) await night.keyboard.up('F1');
    assert.deepEqual(await leave(), { focus: true, open: 0 }, 'left with the help ' + (held ? 'up' : 'on its way out'));
    if (held) await night.keyboard.up('F1');
    await night.keyboard.press('Enter');
    await night.locator('.modal.pause').waitFor({ state: 'detached' });
    await night.waitForTimeout(300);
  }
  // One sheet turned into the other: the night is not lit in between.
  await night.keyboard.press('Escape');
  await night.locator('.modal.pause').waitFor();
  await night.waitForTimeout(400);
  const lit = await night.evaluate(async () => {
    [...document.querySelectorAll('.modal.pause button')].at(-1).click();
    const seen = [];
    for (let i = 0; i < 8; i++) {
      await new Promise(requestAnimationFrame);
      seen.push(Number(getComputedStyle(document.querySelector('.modal.pause')).opacity));
    }
    return seen;
  });
  assert.ok(await night.locator('.pause-confirm').isVisible());
  assert.ok(lit.every(opacity => opacity === 1), 'the shade stays from the pause to its question: ' + JSON.stringify(lit));
  await night.close();
  console.log('pause OK');

  const calm = await yard({ reducedMotion: 'reduce' });
  await calm.open();
  await calm.page.keyboard.press('Escape');
  assert.deepEqual(await calm.page.evaluate(() => [!!document.querySelector('dialog.device-survey'), !!document.querySelector('.lifted-shade')]), [false, false],
    'with reduced motion a window simply closes');
  await calm.page.mouse.click(640, 400, { button: 'right' });
  await calm.page.locator('.build-wheel').waitFor();
  await calm.page.keyboard.press('Escape');
  assert.equal(await calm.page.evaluate(() => document.querySelectorAll('.build-wheel').length), 0, 'and so does the wheel');
  await calm.page.close();
  console.log('reduced motion OK');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server?.close();
}
