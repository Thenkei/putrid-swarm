// node tools/desktop-check.mjs <preview URL>
import assert from 'node:assert/strict';
import { launch } from './browser.mjs';

const url = process.argv[2] ?? process.env.PS_URL ?? 'http://localhost:5173/';
const browser = await launch();

async function outing(locale, width, height) {
  const page = await browser.newPage({ locale, viewport: { width, height }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const save = () => page.evaluate(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')));
  const press = key => page.keyboard.press(key);
  const click = selector => page.locator(selector).click();
  try {
    await page.goto(url);
    await page.locator('.notice button').first().waitFor();
    await press('Enter');
    await click('[data-menu-item=start]');
    await page.locator('.intro').waitFor();
    for (let i = 0; i < 3; i++) await press('Space');
    await page.locator('.tonight').waitFor();
    const initial = await save();
    await click('.topbar .icon-btn');
    await page.locator('[data-menu-item=rewind]').waitFor();
    await page.locator('[data-menu-item=start]').dblclick();
    await click('[data-menu-item=continue]');
    await page.locator('.tonight').waitFor();
    // With the floodlight selected, even the last shortcut should fit.
    await press('Digit7');
    await click('.guide-toggle');
    await page.locator('.yard-guide-piece').waitFor();
    assert.ok(await page.locator('.yard-guide-sections').evaluate(el => el.scrollHeight <= el.clientHeight + 1));
    await press('Escape');
    await press('Escape');
    const trip = page.locator('.day-actions .btn-primary');
    await trip.focus();
    await press('n');
    await page.locator('.notebook-close:focus').waitFor();
    await press('Control+f');
    await page.locator('.notebook-query:focus').waitFor();
    await page.keyboard.type('nina');
    assert.equal(await page.locator('.notebook-query').inputValue(), 'nina');
    await click('.notebook-write');
    await page.locator('.notebook-ink:focus').waitFor();
    await page.keyboard.type('Nuit 1');
    assert.equal(await page.locator('.notebook-ink').first().inputValue(), 'Nuit 1');
    await press('Escape');
    await page.locator('.field-notebook').waitFor({ state: 'detached' });
    assert.ok(await trip.evaluate(node => document.activeElement === node), 'Return to the previous control');
    await press('n');
    await page.locator('.notebook-close:focus').waitFor();
    assert.equal(await page.locator('.notebook-ink').first().inputValue(), 'Nuit 1');
    await press('n');
    await page.locator('.field-notebook').waitFor({state:'detached'});
    await press('Enter');
    assert.equal((await save()).seed, initial.seed);

    await click('[data-pin=police]');
    assert.ok(await page.locator('.map-actions .btn-primary').isDisabled());
    assert.equal(await page.locator('.map-loot').count(), 0);
    await press('Escape');
    assert.equal(await page.locator(':focus').getAttribute('data-pin'), 'police');
    await click('[data-pin=hardware]');
    await click('.map-actions .btn-primary');
    await page.locator('.on-road .fm-deck').waitFor();
    await press('ArrowRight');
    const station = page.locator('.fm-display b');
    const chosen = await station.innerText();
    await press('KeyR');
    await page.locator('.fm-deck.fm-off').waitFor();
    await press('Escape');

    const spot = '[data-spot="0"]';
    await page.locator('.trunk-empty').waitFor();
    assert.equal(await page.locator('.stash [data-resource]:visible').count(), 0);
    await click('.stash summary');
    assert.ok(await page.locator('.stash [data-resource]:visible').count());
    await click('.stash summary');
    await click(spot);
    const arrival = await save();
    assert.equal(await page.locator('.salvage-photo .street-noise').count(), 1);
    assert.equal(arrival.where, 'hardware');
    assert.equal(arrival.checkpoints.find(p => p.moment === 'outing')?.destination, 'hardware');
    await click('.salvage-hint');
    await press('Shift+Tab');
    assert.ok(await page.locator('.salvage-back:focus').count());
    await press('Tab');
    assert.ok(await page.locator('.salvage-hint:focus').count());
    await press('Escape');
    assert.ok(await page.locator(spot + ':focus').count());
    assert.equal((await save()).hoursLeft, arrival.hoursLeft);

    await press('Enter');
    const target = parseInt(await page.locator('.scale-target').innerText(), 10);
    const weights = await page.locator('.salvage-weights button').evaluateAll(nodes => nodes.map(n => Number(n.value)));
    const first = weights.find(n => n * 2 !== target && weights.includes(target - n));
    assert.ok(first, 'The cutting order must be solvable with two different labels');
    for (const n of [first, target - first]) await click(`.salvage-weights button[value="${n}"]`);
    await page.locator('.scavenge').waitFor({ state: 'detached' });
    const loaded = await save();
    assert.equal(loaded.hoursLeft, arrival.hoursLeft - 0.5);
    assert.ok(loaded.outing.trunk.wood > 0);
    assert.equal(await page.locator('.cargo-stock [data-resource]:visible').count(), 1);
    assert.equal(await page.locator('.trunk-empty:visible').count(), 0);
    const gain = '+' + loaded.outing.trunk.wood;
    assert.equal(await page.locator('.cargo-stock [data-resource=wood]').getAttribute('data-delta'), gain);
    assert.deepEqual(loaded.inventory, arrival.inventory);
    await page.reload();
    await click('[data-menu-item=continue]');
    await click('.loc-leave button');
    await page.locator('.on-road .fm-deck.fm-off').waitFor();
    await press('KeyR');
    assert.equal(await station.innerText(), chosen, 'Power restores the last station after reloading');
    await click('.travel-skip');
    await page.locator('.tonight').waitFor();
    const home = await save();
    assert.equal(home.where, 'home');
    assert.equal(await page.locator('.topbar [data-resource=wood]').getAttribute('data-delta'), gain);
    assert.equal(home.outing, null);
    assert.equal(home.inventory.wood, arrival.inventory.wood + loaded.outing.trunk.wood);
    await click('.topbar .icon-btn');
    await click('[data-menu-item=rewind]');
    const morning = page.locator('.rewind-list button').last();
    await morning.click();
    await press('Escape');
    assert.ok(await morning.evaluate(node => node === document.activeElement), 'Cancel returns to the chosen checkpoint');
    assert.equal((await save()).hoursLeft, home.hoursLeft);
    await press('Enter');
    await click('.rewind-sheet .btn-primary');
    await page.locator('.tonight').waitFor();
    const restored = await save();
    assert.equal(restored.hoursLeft, initial.hoursLeft);
    assert.deepEqual(restored.inventory, initial.inventory);
    assert.deepEqual(errors, []);
    console.log(`${locale} ${width}×${height} passed save protection, notebook, map, search, reload, return and rewind`);
  } finally { await page.close(); }
}

try {
  await outing('fr-FR', 1366, 768);
  await outing('en-GB', 1920, 1080);
} finally { await browser.close(); }
