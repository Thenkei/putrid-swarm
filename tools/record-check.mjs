#!/usr/bin/env node
// Run against the Vite dev server: node --import tsx tools/record-check.mjs [baseUrl] [screenshotDir]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { SEARCH_HOURS } from '../src/core/data/locations.ts';
import { streetNoise } from '../src/core/street-noise.ts';
import { recordAisle, recordThrow, RELEASE, TILES } from '../src/core/record-throw.ts';
import { launch } from './browser.mjs';
import { aimRecord } from './route-hands.mjs';
import { minutes, searchTour } from './search-tour.mjs';

const [url = process.env.PS_URL ?? 'http://localhost:5173/', shots] = process.argv.slice(2);
if (shots) await mkdir(shots, { recursive: true });

/** What a miss leaves in the aisle: how much of it is painted, what is still in the air, and how high the glass lies. */
const remains = page => page.locator('.record-aisle').evaluate(aisle => ({
  flying: !!aisle.querySelector('.record-burst image[href*="flour"]'),
  drawn: aisle.querySelectorAll(':is(.record-burst, .record-spill, .record-crack) :is(circle, ellipse, path, polygon)').length,
  spill: Number(aisle.querySelector('.record-spill')?.getAttribute('opacity') ?? 0),
  panes: aisle.querySelectorAll('.record-crack image').length,
  glass: [...aisle.querySelectorAll('.record-burst > g')].map(piece => Math.round(piece.transform.baseVal[0].matrix.f)),
}));
const FLOUR_LEFT = { flying: false, drawn: 0, spill: 1, panes: 0, glass: [] };

async function partialGuide(page) {
  const scene = page.locator('.record-aisle');
  assert.equal(await scene.getAttribute('data-guide'), 'partial');
  assert.ok(await page.locator('.salvage-hint').isVisible());
  assert.ok(await scene.locator('.record-tip').isVisible());
  assert.ok(!(await scene.locator('.record-contact').isVisible()));
  assert.ok(!(await scene.locator('.record-outline').isVisible()));
  return scene.locator('.record-arc').evaluate(path => path.getPointAtLength(path.getTotalLength()).x);
}

async function desktop({ page, open, resume, read, status, collected, shot }) {
  const visit = await open('grocery', 'records', { day: 6 });
  const scene = page.locator('.record-aisle'), hint = page.locator('.salvage-hint');
  const arc = () => page.locator('.record-arc').getAttribute('d');
  assert.equal((await read()).paidSearch, undefined);
  await page.locator('[data-cover="2"]').press('Enter');
  await aimRecord(page, 'inside');
  const short = await arc();
  const saved = await read();
  await partialGuide(page);
  assert.doesNotMatch(await status(), /inside|wire/i);
  await shot('record-drop');
  // Compare under the same lift and power. Merely looking at the sleeves
  // must leave the last paid aim intact, and neither trail can reveal the drop.
  const compare = page.locator('.record-change');
  const previous = () => page.locator('.record-previous').getAttribute('d');
  await compare.press('Enter');
  assert.equal(await page.locator('[data-cover="2"]').getAttribute('aria-pressed'), 'true');
  assert.deepEqual((await read()).paidSearch, saved.paidSearch);
  await shot('record-sleeves');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await previous(), short);
  assert.notEqual(await arc(), short);
  assert.equal(await scene.getAttribute('data-guide'), 'partial');
  const single = await arc();
  const singleNote = await status();
  await page.locator('[data-cover="0"]').hover();
  assert.equal(await page.locator('.record-tray :focus').getAttribute('data-cover'), '0');
  assert.notEqual(await arc(), single);
  assert.equal(await previous(), short);
  await shot('record-preview');
  await page.keyboard.press('Escape');
  assert.equal(await arc(), short);
  assert.equal(await previous(), null);
  assert.deepEqual((await read()).paidSearch, saved.paidSearch);
  assert.ok(await compare.evaluate(node => node === document.activeElement));
  await compare.press('Enter');
  await page.locator('[data-cover="1"]').press('Enter');
  assert.equal(await previous(), short);
  assert.equal(await arc(), single);
  assert.equal(await status(), singleNote, 'choosing the sleeve preserves the preview and its flight note');
  assert.deepEqual((await read()).paidSearch.move, { ...saved.paidSearch.move, album: 1 });
  await shot('record-compare');
  await hint.click();
  assert.ok(await compare.evaluate(node => node === document.activeElement), 'using the mouse to read keeps keyboard focus');
  const long = await previous();
  assert.notEqual(long, short);
  await hint.click();
  assert.equal(await previous(), short);
  await compare.click();
  await page.locator('[data-cover="2"]').click();
  assert.deepEqual((await read()).paidSearch, saved.paidSearch);
  assert.equal(await arc(), short);
  await hint.click();
  const full = await arc();
  assert.equal(full, long);
  assert.notEqual(full, short);
  assert.match(await status(), /inside/i);
  const { aim } = saved.paidSearch.move;
  const flight = recordThrow(recordAisle(visit.rng(), visit.tuning.basketWidth), 2, aim);
  const end = flight.at(flight.time);
  assert.equal(flight.rim, false);
  assert.equal(flight.hit, 'baskets');
  for (const axis of ['x', 'y']) {
    assert.equal(await page.locator('.record-contact').getAttribute('c' + axis), end[axis].toFixed(2));
  }
  await shot('record-guide');
  const power = page.locator('input[data-aim=power]');
  await power.press('ArrowLeft');
  assert.equal(await previous(), null);
  assert.notEqual(await arc(), full);
  await power.press('ArrowRight');
  assert.equal(await arc(), full);
  await hint.click();
  assert.equal(await arc(), short);
  await resume();
  assert.equal(await arc(), short);
  assert.deepEqual((await read()).paidSearch, saved.paidSearch);
  // A fast machine can show and hide an entire flinch between two protocol calls.
  await scene.evaluate(scene => {
    window.reacts = { ducked: false, heard: false, wave: false };
    new MutationObserver(() => {
      if (scene.querySelector('.record-shopper image[href*="flinch"][display=inline]')) {
        window.reacts[scene.dataset.hit ? 'heard' : 'ducked'] = true;
      }
      if (scene.querySelector('.record-clink')) window.reacts.wave = true;
    }).observe(scene, { subtree: true, attributes: true, childList: true });
  });
  await page.locator('.record-release').press('Enter');
  await page.locator('.record-take').waitFor();
  await page.waitForFunction(() => window.reacts.heard);
  assert.deepEqual(await page.evaluate(() => window.reacts), { ducked: true, heard: true, wave: true });
  assert.equal(await scene.getAttribute('data-landing'), 'inside');
  await page.locator('.record-take').click();
  assert.equal(await collected(visit, 'grocery', 'records'), minutes(SEARCH_HOURS));
  console.log('Records: the hint predicts the warped flight, the saved aim survives, the shopper ducks and follows the clink.');

  // The unassisted guide stops before even an early impact. Changing the
  // target must not change the sleeve note or announce a miss in advance.
  await open('grocery', 'records', { day: 2 });
  await page.locator('[data-cover="0"]').click();
  const sleeve = await status();
  assert.match(sleeve, /heavy LP/i);
  await power.press('Home');
  await page.locator('input[data-aim=loft]').press('Home');
  for (const target of ['floor', 'flour', 'inside', 'window']) {
    if (target === 'floor') assert.equal(await scene.getAttribute('data-aim'), target);
    else await aimRecord(page, target);
    const tip = await partialGuide(page);
    assert.equal(await status(), sleeve);
    if (target === 'inside') await shot('record-first');
    const beforeHint = await read();
    await page.keyboard.press('h');
    assert.equal(await scene.getAttribute('data-guide'), 'full');
    const contact = page.locator('.record-contact');
    assert.ok(await contact.isVisible());
    assert.ok(tip > RELEASE.x && tip < Number(await contact.getAttribute('cx')), target);
    assert.notEqual(await status(), sleeve);
    if (target === 'inside') await shot('record-first-hint');
    await page.keyboard.press('h');
    assert.equal(await partialGuide(page), tip);
    assert.equal(await status(), sleeve);
    assert.deepEqual(await read(), beforeHint, 'a hint is free and keeps the aim');
  }
  console.log('Day 2: H reveals where the throw lands, even on a short throw.');

  // The result is committed at release, but neither the meter nor the window
  // should give it away until the flying disc actually hits the glass.
  await aimRecord(page, 'window');
  const atRelease = await page.locator('.record-release').evaluate(button => {
    button.click();
    return {
      save: JSON.parse(localStorage.getItem('putrid-swarm.save.v1')),
      pips: document.querySelector('.street-noise b').textContent,
      window: !!document.querySelector('.search-window'),
    };
  });
  assert.equal(streetNoise(atRelease.save), 3);
  assert.equal(atRelease.pips, '○○○');
  assert.equal(atRelease.window, false);
  const pane = page.locator('.search-window');
  await page.locator('.search-review').waitFor();
  assert.equal(await pane.getAttribute('data-step'), '3');
  await shot('window');
  await page.locator('.review-inspect').click();
  assert.equal(await scene.getAttribute('data-guide'), 'full');
  assert.ok(await page.locator('.record-contact').isVisible());
  assert.equal(await pane.getAttribute('data-step'), '3');
  assert.equal(await page.locator('.search-window.knock').count(), 0);
  assert.deepEqual(await read(), atRelease.save);
  const { panes, glass, drawn } = await remains(page);
  assert.ok(panes > 1 && !drawn, 'the door is split pane by pane, with nothing drawn over the painting');
  assert.ok(glass.length && glass.every(y => y > TILES), 'every piece has come down on the tiles: ' + glass);
  await shot('window-inspect');
  console.log('Glass is paid on release, heard on impact and quiet on inspection.');

  // The puff of flour rolls up out of the sacks, and is on the tiles by the time the gesture is looked at again.
  await open('grocery', 'records', { day: 4 });
  await page.locator('[data-cover="0"]').click();
  await aimRecord(page, 'flour');
  await partialGuide(page);
  assert.equal(await status(), sleeve);
  await page.locator('.record-release').click();
  // Read in the frame that shows it: it is gone in less than a second.
  const burst = await page.waitForFunction(() => {
    const cloud = document.querySelector('.record-aisle[data-hit=flour] .record-burst');
    return cloud && { painted: cloud.querySelectorAll('image').length, drawn: cloud.querySelectorAll('circle, ellipse, path, polygon').length };
  });
  assert.deepEqual(await burst.jsonValue(), { painted: 1, drawn: 0 });
  await page.locator('.review-inspect').click();
  assert.deepEqual(await remains(page), FLOUR_LEFT);
  await shot('flour-inspect');
  console.log('The flour bursts out of its sack and comes down on the tiles.');
}

async function phone({ page, open, resume, read, collected, shot }) {
  await open('grocery', 'records', { day: 2 });
  await page.setViewportSize({ width: 320, height: 568 });
  const scene = page.locator('.record-aisle');
  await page.locator('[data-cover="1"]').tap();
  await aimRecord(page, 'inside', true);
  await partialGuide(page);
  await shot('record-single');
  await page.locator('.salvage-hint').tap();
  assert.equal(await scene.getAttribute('data-guide'), 'full');
  assert.ok(await page.locator('.record-outline').isVisible());
  await page.locator('.salvage-hint').tap();
  const single = (await read()).paidSearch.move;
  await page.locator('.record-change').tap();
  assert.ok(await page.locator('.record-tray button').evaluateAll(nodes =>
    nodes.length === 3 && nodes.every(n => n.clientWidth >= 44 && n.scrollWidth <= n.clientWidth && n.clientHeight >= 44)));
  await shot('record-tray');
  await page.locator('[data-cover="0"]').tap();
  assert.deepEqual((await read()).paidSearch.move, { ...single, album: 0 });
  await shot('record-compare');
  const visit = await open('grocery', 'records', { day: 6 });
  await page.locator('[data-cover="0"]').tap();
  await aimRecord(page, 'rim', true);
  assert.equal(await scene.getAttribute('data-guide'), 'partial');
  await page.locator('.salvage-hint').tap();
  assert.equal(await scene.getAttribute('data-guide'), 'full');
  await shot('record-rim');
  await page.locator('.record-release').tap();
  await page.locator('.record-take').waitFor();
  assert.equal((await read()).paidSearch.move.rim, true);
  await resume();
  await page.locator('.record-take').waitFor();
  assert.equal(await scene.getAttribute('data-restored'), 'true');
  assert.equal(await page.locator('.search-window').getAttribute('data-step'), '1');
  assert.equal(await scene.getAttribute('data-landing'), 'rim');
  await page.locator('.record-take').tap();
  assert.equal(await collected(visit, 'grocery', 'records'), minutes(SEARCH_HOURS));
  // With no animations, only what the flour leaves is seen.
  await open('grocery', 'records', { day: 2 });
  await page.locator('[data-cover="0"]').tap();
  await aimRecord(page, 'flour', true);
  await page.locator('.record-release').tap();
  await page.locator('.review-inspect').tap();
  await page.locator('.record-aisle[data-hit=flour]').waitFor();
  assert.deepEqual(await remains(page), FLOUR_LEFT);
  console.log('Records: tapping the hint shows the full flight and a noisy rim strike survives reload.');
}

const browser = await launch();
try {
  await Promise.all([
    searchTour(browser, { url, shots }, 'en', false, desktop),
    searchTour(browser, { url, shots }, 'fr', true, phone),
  ]);
} finally { await browser.close(); }
