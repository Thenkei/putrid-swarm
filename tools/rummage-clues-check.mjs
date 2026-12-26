#!/usr/bin/env node
// Run against Vite: node --import tsx tools/rummage-clues-check.mjs [baseUrl] [screenshotDir]
import assert from 'node:assert/strict';
import { SEARCH_HOURS } from '../src/core/data/locations.ts';
import { streetNoise } from '../src/core/street-noise.ts';
import { launch } from './browser.mjs';
import { minutes, searchTour } from './search-tour.mjs';

const [url = process.env.PS_URL ?? 'http://localhost:5173/', shots] = process.argv.slice(2);
const browser = await launch();
try {
  for (const [lang, touch] of [['en', false], ['fr', true]]) {
    await searchTour(browser, { url, shots }, lang, touch, async ({ page, open, resume, load, read, shot, collected }) => {
      const first = page.locator('.rummage-box.loud').first();
      const quiet = page.locator('.rummage-box:not(.loud)');
      const select = node => touch ? node.tap() : node.press('Enter');
      const test = async node => { await select(node); await select(node); };
      const noise = () => page.locator('.rummage-pips .spent').count();
      const points = () => page.locator('.rummage-pips i').count();
      const again = async () => {
        await resume();
        await page.locator('.rummage-scene').waitFor();
        await page.waitForFunction(() => document.querySelector('#ui').style.opacity === '1');
      };

      // Catch the moving cue, or use the rag after the Mower has left.
      const day = touch ? 6 : 1;
      await open('shed', 'bench', { day });
      await select(first);
      if (!touch) await page.locator('.rummage-rev:not(.ready)').waitFor();
      await page.locator('.rummage-rev.ready').waitFor();
      await select(first);
      assert.equal(await noise(), 1);
      const saved = (await read()).paidSearch.move;
      assert.equal(saved.muffled, saved.probed[0]);
      const spare = touch ? 2 : 3;
      for (let i = 0; i < spare; i++) await test(quiet.nth(i));
      await again();
      assert.equal(await noise(), spare + 1);
      assert.equal(streetNoise(await read()), 0);
      assert.equal(await page.locator('.rummage-rev').isVisible(), false);
      await test(quiet.nth(spare));
      await again();
      assert.equal(streetNoise(await read()), 1);
      await page.locator('.salvage-back').click();
      await page.locator('.scavenge').waitFor({ state: 'detached' });
      assert.equal(streetNoise(await read()), 1);
      console.log(lang, 'bench, one discounted test, street threshold through reload and abandonment OK');

      // Reason only from the visible stamps and the tests we actually performed.
      for (const [id, key] of [['post', 'parcels'], ['police', 'locker']]) {
        const session = await open(id, key, { day: 6 });
        if (touch) await page.setViewportSize({ width: 320, height: 568 });
        const boxes = page.locator('.rummage-box');
        const codes = await boxes.locator('.rummage-stamp').allTextContents();
        await page.waitForFunction(() => document.querySelector('#ui').style.opacity === '1');
        assert.equal(codes.length, 6);
        assert.equal(await points(), 4);
        const hint = page.locator('.salvage-hint');
        await select(hint);
        await shot(key + '-hint');
        await select(hint);
        const price = await boxes.locator('.rummage-mark').allTextContents();
        let pairs = codes.flatMap((a, i) => codes.flatMap((b, j) => {
          const fits = id === 'post' ? Math.abs(Number(a) - Number(b)) === 1 : a !== b;
          return i < j && fits ? [[i, j]] : [];
        }));
        assert.equal(pairs.length, id === 'post' ? 5 : 9);
        const split = i => Math.abs(pairs.length / 2 - pairs.filter(pair => pair.includes(i)).length);
        await shot(key);
        while (pairs.length > 1) {
          const candidates = codes.map((_, i) => i).filter(i => price[i].length === 1);
          const i = candidates.sort((a, b) => split(a) - split(b))[0];
          assert.ok(split(i) < pairs.length / 2);
          await select(boxes.nth(i));
          assert.ok(await boxes.locator('.rummage-stamp.related').count() >= 1);
          await select(boxes.nth(i));
          const state = await boxes.nth(i).getAttribute('data-state');
          assert.ok(['good', 'junk'].includes(state));
          pairs = pairs.filter(pair => pair.includes(i) === (state === 'good'));
        }
        const [one, two] = pairs[0];
        const take = async i => {
          if (await boxes.nth(i).getAttribute('aria-pressed') !== 'true') await select(boxes.nth(i));
          await select(page.locator('.rummage-actions button').last());
        };
        await take(one);
        await again();
        assert.equal((await read()).paidSearch.move.limit, 4);
        assert.equal(await points(), 4);
        assert.equal(await page.locator('.rummage-bag .rummage-stamp').innerText(), codes[one]);
        if (touch) await page.setViewportSize({ width: 480, height: 320 });
        await shot(key + '-kept');
        await take(two);
        assert.equal(await collected(session, id, key), minutes(SEARCH_HOURS));
        console.log(lang, key, 'identified both by elimination, retained first mark through reload');
      }
      // The street still hears point four, regardless of which allowance the save uses.
      await open('post', 'parcels', { day: 6 });
      for (let i = 0; i < 3; i++) await test(quiet.nth(i));
      assert.equal(streetNoise(await read()), 0);
      await test(quiet.nth(3));
      await again();
      assert.equal(streetNoise(await read()), 1);
      const legacy = await read();
      await test(quiet.nth(4));
      assert.equal(await noise(), 4);
      assert.ok(await page.locator('.rummage-actions button').first().isDisabled());
      await shot('point-limit');
      delete legacy.paidSearch.move.limit;
      await load(legacy);
      await first.waitFor();
      assert.equal(await points(), 5);
      await test(quiet.nth(4));
      await again();
      assert.equal(await noise(), 5);
      assert.equal(streetNoise(await read()), 1);
      console.log(lang, 'four-point cap, fifth test on legacy saves, street heard once');
    });
  }
} finally { await browser.close(); }
