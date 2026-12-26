#!/usr/bin/env node
// Run against the Vite dev server: node --import tsx tools/record-check.mjs [baseUrl] [screenshotDir]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { SEARCH_HOURS } from '../src/core/data/locations.ts';
import { streetNoise } from '../src/core/street-noise.ts';
import { recordAisle, recordThrow } from '../src/core/record-throw.ts';
import { launch } from './browser.mjs';
import { aimRecord } from './route-hands.mjs';
import { minutes, searchTour } from './search-tour.mjs';

const [url = process.env.PS_URL ?? 'http://localhost:5173/', shots] = process.argv.slice(2);
if (shots) await mkdir(shots, { recursive: true });

async function desktop({ page, open, resume, read, status, collected, shot }) {
  const visit = await open('grocery', 'records', { day: 6 });
  const scene = page.locator('.record-aisle'), hint = page.locator('.salvage-hint');
  const arc = () => page.locator('.record-arc').getAttribute('d');
  assert.equal((await read()).paidSearch, undefined);
  await page.locator('[data-cover="2"]').press('Enter');
  await aimRecord(page, 'inside');
  const short = await arc();
  const saved = await read();
  assert.equal(await scene.getAttribute('data-guide'), 'partial');
  assert.ok(!(await page.locator('.record-contact').isVisible()));
  assert.doesNotMatch(await status(), /inside|wire/i);
  await shot('record-drop');
  await hint.click();
  const full = await arc();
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

  // The result is committed at release, but neither the meter nor the window
  // should give it away until the flying disc actually hits the glass.
  await open('grocery', 'records', { day: 2 });
  await page.locator('[data-cover="0"]').click();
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
  assert.equal(await pane.getAttribute('data-step'), '3');
  assert.equal(await page.locator('.search-window.knock').count(), 0);
  assert.deepEqual(await read(), atRelease.save);
  console.log('Glass is paid on release, heard on impact and quiet on inspection.');
}

async function phone({ page, open, resume, read, collected, shot }) {
  await open('grocery', 'records', { day: 2 });
  await page.setViewportSize({ width: 320, height: 568 });
  const scene = page.locator('.record-aisle');
  await page.locator('[data-cover="1"]').tap();
  await aimRecord(page, 'inside', true);
  assert.equal(await scene.getAttribute('data-guide'), 'full');
  assert.ok(await page.locator('.record-outline').isVisible());
  await shot('record-single');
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
  console.log('Records: on a small phone the early guide is complete and a noisy rim strike survives reload.');
}

const browser = await launch();
try {
  await Promise.all([
    searchTour(browser, { url, shots }, 'en', false, desktop),
    searchTour(browser, { url, shots }, 'fr', true, phone),
  ]);
} finally { await browser.close(); }
