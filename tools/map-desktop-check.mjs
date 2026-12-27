// Run against Vite dev: node tools/map-desktop-check.mjs URL [capture directory]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launch } from './browser.mjs';

const [url, dir] = process.argv.slice(2);
if (dir) await mkdir(dir, { recursive: true });
const browser = await launch();
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  const errors = [];
  page.setDefaultTimeout(7500);
  page.on('pageerror', e => errors.push(e.message));
  const shot = async name => {
    if (dir) await page.screenshot({ path: dir + '/' + name + '.png' });
  };
  await page.addInitScript(() => {
    for (const [k,v] of Object.entries({ coach: '1', sound: 'off', warned: '1' })) localStorage.setItem('putrid-swarm.' + k, v);
  });
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => window.__app && !window.__app.pendingScene && !document.querySelector('.loading'), null, { timeout: 90000 });
  const visit = async (lang, day, hoursLeft) => page.evaluate(async ({ lang, day, hoursLeft }) => {
    const { LOCATIONS } = await import('/src/core/data/locations.ts');
    const { LOCATION_IDS } = await import('/src/core/types.ts');
    const { newCampaign, clockLabel, visitBudget, roundTripHours } = await import('/src/core/game.ts');
    const { shouldPlayCrossing } = await import('/src/core/crossing.ts');
    const { MapScene } = await import('/src/scenes/map.ts');
    const { setLang } = await import('/src/engine/i18n.ts');
    setLang(lang);
    const app = window.__app;
    app.state = { ...newCampaign(11), day, hoursLeft };
    app.swap(new MapScene(app));
    await document.fonts.ready;
    return LOCATION_IDS.map(id => {
      const place = LOCATIONS[id];
      const { hoursAfterReturn } = visitBudget(app.state, place);
      return {
        id, when: clockLabel(hoursAfterReturn), herd: shouldPlayCrossing(app.state,id),
        available: day >= place.unlockDay && hoursLeft >= roundTripHours(place),
      };
    });
  }, { lang, day, hoursLeft });
  const state = () => page.evaluate(() => JSON.stringify(window.__app.state));
  const key = k => page.keyboard.press(k);
  const pin = id => page.locator('[data-pin=' + id + ']');
  const cursor = id => pin(id).evaluate(node => getComputedStyle(node).cursor);
  const fit = () => page.evaluate(() => {
    const bounds = node => node.getBoundingClientRect();
    const stage = bounds(document.querySelector('#game'));
    const bar = bounds(document.querySelector('.map-desktop .topbar'));
    const desk = bounds(document.querySelector('.map-card'));
    const issues = [];
    for (const node of document.querySelectorAll('.map-pins .pin, .map-actions button, .map-searches button, .map-labels')) {
      const box = bounds(node);
      const hit = document.elementFromPoint(box.x + box.width/2, box.y + box.height/2);
      if (!node.contains(hit)) issues.push('not interactive: ' + node.className);
    }
    for (const sign of document.querySelectorAll('.map-pins .tag')) {
      if (getComputedStyle(sign).visibility === 'hidden') continue;
      const r = bounds(sign);
      if (r.left < stage.left - 1 || r.right > desk.left + 1 || r.top < bar.bottom - 1 || r.bottom > stage.bottom + 1 || sign.scrollWidth > sign.clientWidth + 1)
        issues.push('clipped sign: ' + sign.innerText + ' at ' + [r.left,r.right,r.top,r.bottom]);
      for (const dot of document.querySelectorAll('.map-pins .dot')) {
        const d = bounds(dot);
        if (r.left < d.right && d.left < r.right && r.top < d.bottom && d.top < r.bottom)
          issues.push('obscured door: ' + dot.parentNode.dataset.pin);
      }
    }
    for (const panel of document.querySelectorAll('.map-details, .map-actions, .topbar')) {
      if (panel.clientWidth + 1 < panel.scrollWidth) issues.push('overflow in ' + panel.className);
    }
    return issues;
  });
  for (const [lang, width, height] of [['fr',1280,720], ['en',1920,1080], ['fr',960,540], ['en',1024,640]]) {
    await page.setViewportSize({ width, height });
    const label = lang + '-' + width;
    await page.mouse.move(8, 8);
    await visit(lang, 1, 12);
    const start = await state();
    await page.locator('.map-desktop .yard-clock').waitFor();
    assert.equal(await page.locator('.map-pins .tag:visible').count(), 0);
    await shot(label + '-rest');
    await pin('police').hover();
    assert.equal(await pin('police').locator('.map-preview').count(), 0);
    await pin('hardware').hover();
    await pin('hardware').locator('.map-preview-time').waitFor();
    assert.equal(await pin('hardware').locator('.map-preview [data-resource]').count(), 5);
    assert.equal(await pin('hardware').locator('[data-resource=shells]').count(), 0);
    await shot(label + '-hover');
    const labels = page.locator('.map-labels');
    await labels.click();
    assert.equal(await page.locator('.map-pins .tag:visible').count(), 8);
    await pin('garage').hover();
    await pin('garage').locator('.map-preview').waitFor();
    await labels.click();
    await page.mouse.move(8, 8);
    await page.keyboard.down('Alt');
    assert.equal(await page.locator('.tag kbd:visible').count(), 7);
    assert.deepEqual(await fit(), [], label + ' labels');
    await shot(label + '-names');
    await key('Digit3');
    await page.keyboard.up('Alt');
    await page.locator('.map-actions .btn-primary:focus').waitFor();
    await key('NumpadSubtract');
    assert.match(await page.locator('.map-searches h4').innerText(), /5\/6/);
    await shot(label + '-plan');
    await key('NumpadAdd');
    assert.match(await page.locator('.map-searches h4').innerText(), /6\/6/);
    // On French AZERTY the minus sign occupies the physical Digit6 key.
    const minus = altKey => page.evaluate(altKey => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit6', key: '-', altKey, cancelable: true }));
    }, altKey);
    await minus(false);
    assert.equal(await pin('hardware').getAttribute('aria-pressed'), 'true', 'AZERTY minus stays on the current plan');
    assert.match(await page.locator('.map-searches h4').innerText(), /5\/6/);
    await minus(true);
    assert.equal(await page.locator('.pin[aria-keyshortcuts="6"]').getAttribute('aria-pressed'), 'true', 'Alt still selects destination 6');
    await key('Digit3');
    await key('Escape');
    await pin('hardware').locator('.map-preview').waitFor();
    await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', {
      code: 'Numpad2', key: 'ArrowDown', cancelable: true,
    })));
    assert.equal(await page.locator('.pin[aria-pressed=true]').count(), 0, label + ' Num Lock off leaves the map alone');
    // The second down, before up, is a native auto-repeat on Drive.
    await page.keyboard.down('Enter');
    await page.locator('.map-actions .btn-primary:focus').waitFor();
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    assert.equal(await state(), start, label + ' a held Enter must only select the pin');
    assert.equal(await pin('hardware').getAttribute('aria-pressed'), 'true');
    await page.locator('.map-notes-back').click();
    await page.locator('.map-notes [data-route=shed]').first().click();
    assert.equal(await pin('shed').getAttribute('aria-pressed'),'true');
    assert.equal(await state(), start, label + ' previews and plans must be free');
    for (const [day, hours] of [[4,12],[4,1.5],[7,7]]) {
      const places = await visit(lang, day, hours);
      const before = await state();
      for (const { id, available, when, herd } of places) {
        const context = label + ' day ' + day + ' at ' + hours + ' ' + id;
        const door = pin(id);
        await door.hover();
        assert.match(await cursor(id), available ? /13 3, pointer$/ : /16 16, not-allowed$/, context + ' destination cursor');
        assert.equal(await door.locator('.map-preview').isVisible(), available, context);
        if (available) assert.equal(await page.locator('.map-pins .tag:visible').count(), 1, context + ' single preview');
        if (herd) assert.ok(await door.locator('.map-risk').isVisible(), context + ' crossing');
        if (day === 4 && hours === 12 && id === 'townhall') await shot(label + '-crossing');
        assert.deepEqual(await fit(), [], context + ' hover');
        await door.click();
        assert.equal(await page.locator('.map-actions .btn-primary').isEnabled(), available, context);
        if (available) assert.equal(await page.locator('.return-time dd').innerText(), when, context);
        if (day === 4 && hours === 1.5 && id === 'townhall') await shot(label + '-late');
        assert.deepEqual(await fit(), [], context + ' chosen');
      }
      assert.equal(await state(), before, label + ' leaving card must not advance the game');
    }
    console.log(label, 'hover, focus, shortcuts, free plans, time limits, leads and crossing warnings OK');
  }
  await visit('en', 1, 12);
  await key('Digit3');
  await key('Escape');
  await key('Enter');
  await page.locator('.map-actions .btn-primary:focus').waitFor();
  await key('Enter');
  assert.equal(await page.evaluate(() => window.__app.state.where), 'hardware', 'fresh Enter commits the trip');
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
