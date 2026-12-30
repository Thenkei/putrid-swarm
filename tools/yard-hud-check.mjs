// node tools/yard-hud-check.mjs [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { launch } from './browser.mjs';
import { messagesOn } from './messages.mjs';

const dir = process.argv[2];
if (dir) await mkdir(dir, { recursive: true });
const server = await createServer({ server: { host: '127.0.0.1', port: 4968, hmr: false, open: false, watch: null } });
const browser = await launch();

async function tour(lang, hasTouch = false) {
  const page = await browser.newPage({ locale: lang, reducedMotion: 'reduce', hasTouch });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => { if (msg.text().includes('[app] frame failed')) errors.push(msg.text()); });
  await page.addInitScript(lang => {
    for (const [k, v] of Object.entries({ lang, warned: '1', coach: '1', sound: 'off' })) localStorage.setItem('putrid-swarm.' + k, v);
  }, lang);
  await page.goto(server.resolvedUrls.local[0], { waitUntil: 'domcontentloaded', timeout: 90000 });
  if (hasTouch) await page.locator('.gate button').tap();
  await page.waitForFunction(() => window.__app && !window.__app.pendingScene && !document.querySelector('.loading'), null, { timeout: 90000 });
  const reset = () => page.evaluate(async () => {
    const { newCampaign } = await import('/src/core/game.ts');
    const { DayScene } = await import('/src/scenes/day.ts');
    const app = window.__app;
    app.state = newCampaign(11);
    app.swap(new DayScene(app));
    await document.fonts.ready;
  });
  const press = key => page.keyboard.press(key);
  const cursor = () => page.locator('#game').evaluate(node => getComputedStyle(node).cursor);
  const yard = () => page.evaluate(() => {
    const { yard, inventory, hoursLeft } = window.__app.state;
    return { yard, inventory, hoursLeft };
  });
  const cell = (x, y) => page.evaluate(async ([x, y]) => {
    const { project } = await import('/src/render/projection.ts');
    const { canvas, scene } = window.__app;
    const rect = canvas.getBoundingClientRect();
    const p = project(scene.view, x + .5, y + .5);
    return [rect.left + p.x * rect.width / 1280, rect.top + p.y * rect.height / 720];
  }, [x, y]);
  if (hasTouch) {
    // At 1280 × 720 a tablet uses the same hotbar as a desktop.
    await reset();
    await page.locator('.yard-desktop .dev-card').nth(1).tap();
    const [x, y] = await cell(16, 18);
    const covered = () => page.locator('.info-card').evaluate((node, [x, y]) => {
      const r = node.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    }, [x, y]);
    const before = await yard();
    assert.ok(await covered(), 'the quote initially covers the target');
    await page.touchscreen.tap(x, y);
    assert.deepEqual(await yard(), before, 'first tap is free');
    assert.ok(!await covered(), 'first tap uncovers the target');
    await page.touchscreen.tap(x, y);
    const after = await yard();
    assert.equal(after.yard.devices.length, before.yard.devices.length + 1);
    const placed = after.yard.devices.at(-1);
    assert.deepEqual([placed.type, placed.x, placed.y], ['spikes', 16, 18]);
    await page.close();
    assert.deepEqual(errors, []);
    console.log(lang, 'tablet quote moved and second tap placed stakes');
    return;
  }
  for (const [width, height] of [[1920, 1080], [1366, 768], [1024, 768]]) {
    await page.setViewportSize({ width, height });
    await page.mouse.move(1, 1);
    await reset();
    await page.locator('.yard-desktop .dev-card').first().waitFor();
    const { header, shelf, tools, actions } = await page.evaluate(() => {
      const box = el => {
        const { left, top, right, bottom, width, height } = el.getBoundingClientRect();
        return { left, top, right, bottom, hit: el.contains(document.elementFromPoint(left + width / 2, top + height / 2)) };
      };
      const all = selector => [...document.querySelectorAll(selector)].map(box);
      return {
        header: box(document.querySelector('.topbar')),
        shelf: all('.band-shelf .band-desk, .band-shelf .notebook-shelf'),
        tools: all('.dev-card'),
        actions: all('.day-actions > button'),
      };
    });
    assert.equal(shelf.length, 2);
    assert.equal(tools.length, 7);
    assert.equal(actions.length, 2);
    assert.ok(header.bottom > header.top && header.bottom < height / 3);
    assert.equal(await page.locator('.topbar [data-resource]:visible').count(), 6);
    assert.ok(await page.locator('.day-actions .take-car').isVisible());
    assert.ok(await page.locator('.day-actions').getByText(lang === 'fr' ? 'Attendre la nuit' : 'Wait for night').isVisible());
    assert.equal(await page.locator('.tonight-toggle:visible, .device-inspect-open:visible').count(), 0);
    for (const b of [...shelf, ...tools, ...actions]) {
      assert.ok(b.hit && b.left >= 0 && b.right <= width + 1 && b.top > height / 2 && b.bottom <= height + 1, JSON.stringify(b));
    }
    const strip = [...shelf, ...tools, actions[0]];
    for (let i = 1; i < strip.length; i++) assert.ok(strip[i - 1].right <= strip[i].left + 1);
    assert.ok(actions[0].bottom <= actions[1].top + 1);
    if (dir) await page.screenshot({ path: dir + '/' + lang + '-' + width + '.png' });

    assert.ok(await page.locator('.info-card').isHidden());
    assert.equal(await page.locator('.yard-camera button:visible').count(), 2);
    await page.locator('.yard-home').focus();
    await press('Enter');
    assert.ok(await page.locator('#yard-management').isVisible());
    await page.locator('.guide-toggle').click();
    const keys = await page.locator('.yard-guide-sections kbd').allTextContents();
    assert.ok(keys.includes('M') && !keys.includes('I') && !keys.includes('T'));
    await press('Escape');
    await press('Escape');
    assert.ok(await page.locator('#yard-management').isHidden());
    assert.ok(await page.locator('.yard-home:focus').count());

    await page.mouse.move(...await cell(15, 14));
    assert.match(await cursor(), /13 3, pointer$/, 'the wagon is interactive');
    const stakes = await cell(10, 16);
    await page.mouse.move(...stakes);
    assert.match(await cursor(), /12 12, pointer$/, 'inspect an intact trap');
    await press('KeyI');
    await press('KeyT');
    assert.equal(await page.locator('.device-survey[open]').count(), 0);
    assert.ok(await page.evaluate(() => !window.__app.scene.showRoutes));
    await page.mouse.click(...stakes);
    await page.locator('.device-survey[open]').waitFor();
    assert.equal(await page.locator('.device-survey .device-forecast').count(), 0);
    await press('Escape');
    await page.locator('.device-survey').waitFor({ state: 'detached' });
    await page.locator('.band-desk').click();
    await page.locator('.band-room[open] .band-exit').click();
    await page.locator('.band-room').waitFor({ state: 'detached' });
    await page.locator('.notebook-shelf').click();
    await page.locator('.field-notebook[open]').waitFor();
    await press('n');
    await page.locator('.field-notebook').waitFor({ state: 'detached' });

    const before = await yard();
    for (const [slot, type] of [[2, 'spikes'], [1, 'fence']]) {
      if (slot === 2) await page.locator('.dev-card').nth(slot - 1).click();
      else await press('Digit1');
      assert.equal(await page.locator('.dev-card').nth(slot - 1).getAttribute('aria-pressed'), 'true');
      await page.mouse.move(...stakes);
      assert.match(await cursor(), /16 16, not-allowed$/, 'occupied cell');
      const [x, y] = await cell(10, 19);
      await page.mouse.move(x, y);
      assert.equal(await cursor(), 'crosshair', 'available cell');
      assert.ok(await page.evaluate(() => !window.__app.scene.showRoutes));
      assert.ok(await page.locator('.info-card.by-pointer .plan-end').isVisible());
      if (slot === 2) {
        assert.match(await page.locator('.info-card .plan-end').innerText(), /07:30/);
        assert.equal(await page.locator('.topbar [data-resource=scrap]').getAttribute('data-spend'), '−2');
        assert.equal(await page.locator('.topbar [data-resource=springs]').getAttribute('data-spend'), '−1');
        if (dir) await page.screenshot({ path: dir + '/' + lang + '-' + width + '-placement.png' });
      }
      await page.mouse.click(x, y);
      const placed = await yard();
      assert.equal(placed.yard.devices.length, before.yard.devices.length + 1);
      assert.equal(placed.yard.devices.at(-1).type, type);
      assert.ok(placed.hoursLeft < before.hoursLeft);
      await press('Control+z');
      assert.deepEqual(await yard(), before);
      await press('Escape');
    }
    // On AZERTY, the unshifted key for the sixth slot sends a minus sign.
    await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit6', key: '-', cancelable: true })));
    assert.equal(await page.locator('.dev-card.sel').getAttribute('aria-keyshortcuts'), '6');
    await press('Escape');
    await page.mouse.click(...await cell(10, 19), { button: 'right' });
    await page.locator('.build-wheel').waitFor();
    await press('Escape');
    assert.ok(await page.locator('.build-wheel').isHidden());
    // A damaged trap still opens its inspection. The tool badge signals
    // the Shift + click option only while the repair can be paid for.
    await page.evaluate(() => {
      const { state, scene } = window.__app;
      const stake = state.yard.devices.find(d => d.x === 10 && d.y === 16);
      stake.hp--;
      scene.refresh();
    });
    await page.mouse.move(...stakes);
    assert.match(await cursor(), /11 11, pointer$/, 'repair available');
    await page.keyboard.down('Shift');
    await page.mouse.click(...stakes);
    await page.keyboard.up('Shift');
    assert.ok((await yard()).hoursLeft < before.hoursLeft, 'quick repair was applied');
    assert.match(await cursor(), /12 12, pointer$/, 'repaired trap returns to inspection');
    await page.evaluate(() => {
      const { state, scene } = window.__app;
      state.hoursLeft = 0;
      state.yard.devices.find(d => d.x === 10 && d.y === 16).hp--;
      scene.refresh();
    });
    assert.match(await cursor(), /12 12, pointer$/, 'inspection remains available without repair time');
    await page.mouse.move(...await cell(15, 14));
    assert.match(await cursor(), /16 16, not-allowed$/, 'late departure unavailable');

    // On the second day something waits in the kitchen. The mouse that comes back from it leaves the focus on the house,
    // but neither its light nor its card. The keyboard has both, until the mouse points at something else.
    await page.evaluate(async () => {
      const { newCampaign } = await import('/src/core/game.ts');
      const { DayScene } = await import('/src/scenes/day.ts');
      const app = window.__app;
      app.state = { ...newCampaign(11), day: 2 };
      app.swap(new DayScene(app));
    });
    const room = page.locator('.house-room').first(), out = page.locator('.lived-leave');
    const pointed = () => page.evaluate(async () => {
      for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
      return { focus: document.activeElement.matches('.house-room'), lit: !!document.querySelector('.house-room-over'), read: document.querySelector('.info-card').textContent !== '' };
    });
    await room.click();
    await out.click();
    await out.waitFor({ state: 'detached' });
    assert.deepEqual(await pointed(), { focus: true, lit: false, read: false }, 'back from the kitchen with the mouse');
    await press('Enter');
    await out.waitFor();
    await press('Escape');
    await out.waitFor({ state: 'detached' });
    assert.deepEqual(await pointed(), { focus: true, lit: true, read: true }, 'back with the keyboard');
    await page.mouse.move(...await cell(2, 12));
    assert.deepEqual(await pointed(), { focus: true, lit: false, read: false }, 'then the mouse points');

    // A refusal and a long line of Hugo's, both up: whatever the hand is at, neither lies on the other, on the card that is
    // read, on what is aimed at or on a button.
    const apart = async (what, aim) => {
      const seen = await messagesOn(page, '.topbar, .info-card:not(:empty), .yard-desktop button:not(.house-room), .build-wheel, .wheel-preview:not([hidden]), #yard-management:not([hidden])', aim);
      assert.deepEqual(seen, [], what);
      if (dir) await page.screenshot({ path: dir + '/' + lang + '-' + width + '-said-' + what.replaceAll(' ', '-') + '.png' });
    };
    await apart('nothing pointed at');
    await page.locator('.dev-card').nth(3).hover();
    await apart('a trap in the bar');
    await page.locator('.yard-home').click();
    await apart('the house');
    await press('Escape');
    await press('Digit2');
    for (const at of [[10, 19], [2, 2], [12, 17]]) {
      const aim = await cell(...at);
      await page.mouse.move(...aim);
      await apart('aimed at ' + at, aim);
    }
    await press('Escape');
    for (const at of [[6, 6], [18, 14]]) {
      await page.mouse.click(...await cell(...at), { button: 'right' });
      await page.locator('.wheel-choice').first().hover();
      await apart('the wheel at ' + at);
      await press('Escape');
    }
    console.log(lang, width, 'desktop controls, messages, notebook, placement and undo OK');
  }
  await page.setViewportSize({ width: 860, height: 640 });
  await reset();
  await page.locator('.yard-scroll').waitFor();
  const zoom = () => page.evaluate(() => window.__app.scene.view.zoom);
  const initial = await zoom();
  await press('Equal');
  const zoomed = await zoom();
  assert.ok(zoomed > initial);
  const send = (code, key) => page.evaluate(([code, key]) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { code, key, cancelable: true })), [code, key]);
  await send('Numpad0', 'Insert');
  assert.equal(await zoom(), zoomed, 'Insert with NumLock off keeps the camera in place');
  await send('Digit0', 'à');
  assert.equal(await zoom(), initial, 'the AZERTY zero key recenters');
  const mapKey = await page.locator('.take-car').getAttribute('aria-keyshortcuts');
  assert.equal(mapKey, 'M');
  await page.keyboard.down('F1');
  assert.ok((await page.locator('.key-guide kbd').allTextContents()).includes(mapKey));
  await page.keyboard.up('F1');
  await press(mapKey.toLowerCase());
  await page.locator('.travel-map').waitFor();
  console.log(lang, 'compact window, recenter and F1 map shortcut OK');
  await page.close();
  assert.deepEqual(errors, []);
}

try {
  await server.listen();
  for (const lang of ['fr', 'en']) await tour(lang);
  await tour('en', true);
} finally {
  await browser.close();
  await server.close();
}
