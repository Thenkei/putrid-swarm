#!/usr/bin/env node
// Run against Vite: node --import tsx tools/postal-route-check.mjs [baseUrl] [screenshotDir]
import assert from 'node:assert/strict';
import { SEARCH_HOURS } from '../src/core/data/locations.ts';
import { launch, pressThing } from './browser.mjs';
import { slipPath } from './route-hands.mjs';
import { fingerOn, middle, minutes, searchTour } from './search-tour.mjs';

const [url = process.env.PS_URL ?? 'http://localhost:5173/', shots] = process.argv.slice(2);
const browser = await launch();
try {
  for (const [lang, touch] of [['en', false], ['fr', true]]) {
    await searchTour(browser, { url, shots }, lang, touch, async ({ page, open, resume, load, read, shot, collected }) => {
      const session = await open('post', 'minitel', { day: 6 });
      await pressThing(page.locator('.directory-keys button'));
      const route = await slipPath(page);
      const buttons = page.locator('.post-map button');
      const labels = await buttons.allTextContents();
      const finger = touch ? await fingerOn(page) : null;
      const stroke = async (start, ...ends) => {
        const from = await middle(buttons.nth(start));
        if (finger) await finger.down(from);
        else { await page.mouse.move(from.x, from.y); await page.mouse.down(); }
        for (const i of ends) {
          const to = await middle(buttons.nth(i));
          if (finger) await finger.move(to);
          else await page.mouse.move(to.x, to.y);
        }
        if (finger) await finger.up();
        else await page.mouse.up();
      };
      const path = async () => (await read()).paidSearch.move.path;
      const current = await read();
      assert.equal(current.paidSearch.move.roadworks, true);
      assert.equal(await page.locator('.post-barrier').count(), 2);
      // On this slip the first bottom-row street is closed. Neither a fast swipe
      // nor a number key can jump it. An old paid slip still has all its streets.
      await stroke(8, 6);
      assert.deepEqual(await path(), [8]);
      assert.equal(await page.locator('.post-knock').count(), 1);
      await buttons.nth(8).focus();
      await page.keyboard.press(labels[7]);
      assert.deepEqual(await path(), [8]);
      await shot('barricade');
      if (!touch) {
        const focused = () => buttons.evaluateAll(nodes => nodes.indexOf(document.activeElement));
        assert.equal(await page.locator('.post-refused').innerText(), labels[7]);
        await stroke(8, 2);
        assert.deepEqual(await path(), [8, 5, 2]);
        assert.equal(await focused(), 2);
        assert.equal(await page.locator('.post-knock, .post-refused').count(), 0);
        assert.equal(await page.locator('.post-stranded').innerText(), labels[2]);
        assert.equal(await page.locator('.post-map [aria-invalid]').innerText(), labels[2]);
        await shot('stranded');
        await page.keyboard.press('Backspace');
        assert.equal(await focused(), 5);
        assert.equal(await page.locator('.post-stranded, .post-map [aria-invalid]').count(), 0);
        await page.keyboard.press('ArrowLeft');
        await page.keyboard.press('Enter');
        assert.deepEqual(await path(), [8, 5, 4], 'switch from a drag to correcting the route by keyboard');
        await buttons.nth(8).click();
        assert.deepEqual(await path(), [8]);
      }
      const old = structuredClone(current);
      delete old.paidSearch.move.roadworks;
      await load(old);
      await buttons.first().waitFor();
      assert.equal(await page.locator('.post-barrier').count(), 0);
      await stroke(8, 6);
      assert.deepEqual(await path(), [8, 7, 6]);
      await load(current);
      await buttons.first().waitFor();
      await stroke(0);
      await stroke(2);
      await stroke(0, 4);
      assert.deepEqual(await path(), [0], 'no jumps between taps, no inferred turn on a diagonal');
      if (!touch) assert.equal(await page.locator('.post-refused').innerText(), labels[4]);
      await stroke(0, 2, 8);
      assert.deepEqual(await path(), [0, 1, 2, 5, 8], 'two straight swipes joined at a corner');
      await stroke(8, 2, 0);
      assert.deepEqual(await path(), [0]);
      await pressThing(page.locator('.post-undo'));

      await buttons.first().focus();
      for (const i of route.slice(0, 2)) await page.keyboard.press(labels[i]);
      const target = page.locator('.post-map .post-goal');
      assert.equal(await target.innerText(), labels[route[Math.floor(route.length / 2)]]);
      assert.equal(await page.locator('.post-stops [data-stop=""].post-goal').count(), 0);
      await resume();
      await target.waitFor();
      if (!touch) assert.equal(await page.locator('.post-map button:focus').innerText(), labels[route[1]]);
      assert.equal(await page.locator('.post-barrier').count(), 2);
      assert.deepEqual(await path(), route.slice(0, 2));
      if (touch) await page.setViewportSize({ width: 320, height: 568 });
      await page.waitForFunction(() => document.querySelector('#ui').style.opacity === '1');
      await shot('next-stop');
      const hint = page.locator('.salvage-hint');
      const marked = () => buttons.evaluateAll(nodes => nodes.flatMap((node, i) =>
        node.dataset.approach && getComputedStyle(node, '::after').content !== 'none' ? [i] : []));
      if (!touch) {
        assert.deepEqual(await marked(), []);
        await hint.click();
        await page.locator('.salvage-case[data-hint]').waitFor();
        // Both streets are open. Only one reaches the next printed number in time.
        assert.deepEqual(await marked(), [2, 4]);
        assert.equal(await page.locator('.post-stops .post-goal').innerText(), await target.innerText());
        assert.deepEqual(await path(), route.slice(0, 2));
        await shot('clues');
      }
      // Only give the browser the corners. The actual slip may admit several turns.
      const corners = route.filter((i, n) => i - route[n - 1] !== route[n + 1] - i);
      await stroke(route[1], ...corners.filter(i => route.indexOf(i) > 1));
      assert.deepEqual(await path(), route);
      if (!touch) {
        assert.deepEqual(await marked(), []);
        await hint.press('Enter');
      }
      const send = page.locator('.post-send');
      for (const [width, height] of touch ? [[320, 568], [480, 320]] : [[1280, 720]]) {
        await page.setViewportSize({ width, height });
        const box = await send.boundingBox();
        assert.ok(box.y + box.height <= (await page.locator('.salvage-back').boundingBox()).y);
        await shot('route-' + width);
      }
      await pressThing(send);
      await pressThing(page.locator('.directory-screen[data-page=address] button'));
      assert.equal(await collected(session, 'post', 'minitel'), minutes(SEARCH_HOURS));
      console.log(lang, 'Minitel turns, straight swipes, undo, typed stops, resumed slip and collection OK');
    });
  }
} finally { await browser.close(); }
