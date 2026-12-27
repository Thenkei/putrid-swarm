#!/usr/bin/env node
// Run against Vite: node --import tsx tools/scale-check.mjs [baseUrl] [screenshotDir]
// Read only the printed totals and the chalk. A ticket must save a weighing without altering the delivered goods.
import assert from 'node:assert/strict';
import { launch, pressThing } from './browser.mjs';
import { fingerOn, middle, minutes, searchTour } from './search-tour.mjs';
import { SEARCH_HOURS } from '../src/core/data/locations.ts';

const [url = process.env.PS_URL ?? 'http://localhost:5173/', shots] = process.argv.slice(2);
const browser = await launch();
try {
  for (const [mode, lang, id, key, day] of [
    ['mouse', 'en', 'garage', 'storeroom', 1],
    ['keys', 'fr', 'grocery', 'crates', 4],
    ['touch', 'fr', 'post', 'sacks', 6],
  ]) {
    const touch = mode === 'touch';
    await searchTour(browser, { url, shots }, lang, touch, async ({ page, open, resume, read, shot, collected }) => {
      const session = await open(id, key, { day });
      const shelf = page.locator('.scale-goods button');
      const target = parseInt(await page.locator('.scale-target').innerText());
      const chalk = () => shelf.locator('b').allTextContents();
      const labels = await shelf.locator('.scale-tag').allTextContents();
      const tagged = labels.findIndex(Boolean);
      const hand = touch ? await fingerOn(page) : null;
      const weigh = async i => {
        if (mode === 'keys') return shelf.nth(i).press('Space');
        const from = await middle(shelf.nth(i)), to = await middle(page.locator('.scale-landing'));
        if (hand) {
          await hand.down(from);
          await hand.move(to);
          await hand.up();
        } else {
          await page.mouse.move(from.x, from.y);
          await page.mouse.down();
          await page.mouse.move(to.x, to.y, { steps: 4 });
          await page.mouse.up();
        }
      };
      const drop = page.locator('.scale-drop');
      const hint = page.locator('.salvage-hint');
      if (!touch) {
        assert.ok(!await drop.isVisible());
        if (mode === 'keys') await hint.press('Space');
        else await hint.click();
        await drop.waitFor();
        assert.equal((await read()).paidSearch, undefined);
        await shot('tray-' + key);
      }
      assert.ok((await chalk()).every(item => item === '?'));
      let count = 0;
      for (const [i, label] of labels.entries()) {
        if (label && i !== labels.indexOf(label)) continue;
        await weigh(i);
        const weights = await chalk();
        const saved = (await read()).paidSearch.move;
        assert.equal(saved.weighings, ++count);
        if (label) {
          const partner = labels.lastIndexOf(label);
          const total = Number(label.slice(1));
          assert.notEqual(i, partner);
          assert.notEqual(total, target);
          assert.equal(parseInt(weights[i]) + parseInt(weights[partner]), total);
          assert.ok(!saved.known.includes(partner), 'calculated chalk was never weighed');
        }
        if (i === tagged) {
          if (!touch) {
            assert.ok(!await drop.isVisible());
            const rings = () => shelf.locator('.scale-tag strong').evaluateAll(nodes =>
              nodes.filter(n => getComputedStyle(n, '::after').content !== 'none').map(n => n.textContent));
            assert.deepEqual(await rings(), [label[0], label[0]]);
            await shot('pair-' + key);
            await hint.click();
            assert.deepEqual(await rings(), []);
          }
          await resume();
          await page.locator('.scale-cargo').waitFor();
          assert.deepEqual(await chalk(), weights);
          assert.deepEqual((await read()).paidSearch.move, saved);
          if (shots) await page.waitForFunction(() => document.querySelector('#ui').style.opacity === '1');
          await shot('ticket-' + key);
        }
        if (mode === 'keys') await shelf.nth(i).press('Space');
        else await pressThing(page.locator('.scale-cargo'));
      }
      const weights = (await chalk()).map(item => parseInt(item));
      assert.equal(count, Math.ceil(weights.length / 2));
      const first = weights.findIndex((a, i) => weights.some((b, j) => i !== j && a + b === target));
      const last = weights.findIndex((b, j) => j !== first && weights[first] + b === target);
      assert.ok(first >= 0 && last >= 0);
      // Trade an unwanted load for the first half of the winning pair. A
      // drag, or the same selection by keyboard, must count exactly once.
      const spare = weights.findIndex((_, i) => i !== first && i !== last);
      await weigh(spare);
      const bed = page.locator('.scale-cargo');
      if (mode === 'keys') {
        const before = await read();
        await page.locator('.scale-swap').press('Enter');
        await shelf.nth(1).press('ArrowLeft');
        assert.ok(await shelf.first().evaluate(b => b === document.activeElement));
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('.scale-swap').getAttribute('aria-pressed'),'false');
        assert.deepEqual((await read()).paidSearch,before.paidSearch);
        await page.locator('.scale-swap').press('Enter');
        await shelf.nth(first).focus();
      } else {
        const from = await middle(bed), to = await middle(shelf.nth(first));
        if (hand) {
          await hand.down(from);
          await hand.move(to);
        } else {
          await page.mouse.move(from.x, from.y);
          await page.mouse.down();
          await page.mouse.move(to.x, to.y, { steps: 4 });
        }
      }
      assert.equal(await page.locator('.scale-trial').getAttribute('display'), 'inline');
      assert.equal(parseInt(await page.locator('.scale-sum').textContent()), weights[first]);
      assert.equal((await read()).paidSearch.move.weighings, count + 1);
      await shot('exchange-' + key);
      if (mode === 'keys') await shelf.nth(first).press('Space');
      else if (hand) await hand.up();
      else await page.mouse.up();
      const exchanged = (await read()).paidSearch.move;
      assert.deepEqual(exchanged.pan, [first]);
      assert.equal(exchanged.weighings, count + 2);
      await resume();
      await bed.waitFor();
      assert.deepEqual((await read()).paidSearch.move, exchanged);
      await weigh(last);
      assert.equal(await collected(session, id, key), minutes(SEARCH_HOURS));
      console.log(mode, key, count + 3, 'weighings including an exchange, no overtime, reload OK');
    });
  }
} finally { await browser.close(); }
