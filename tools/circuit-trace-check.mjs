#!/usr/bin/env node
// Run with `node --import tsx tools/circuit-trace-check.mjs [baseUrl] [screenshotDir]`.
import assert from 'node:assert/strict';
import { circuitFreeTurns, circuitOpposite, circuitStep, circuitTiles, PORTS, turnTile } from '../src/core/scavenge.ts';
import { launch, pressThing } from './browser.mjs';
import { fingerOn, middle, minutes, searchTour } from './search-tour.mjs';

// Find a route in the dealt pieces independently of the preview, and sum its clockwise turns.
function route({ side, inlet, outlet, tiles }) {
  const walk = (path, entry, cost) => {
    const cell = path.at(-1);
    let tile = tiles[cell];
    for (let n = 0; n < 4; n++, tile = turnTile(tile)) {
      if (!(tile & entry)) continue;
      const exit = tile ^ entry;
      if (cell === outlet * side + side - 1 && exit === 2) return { path, cost: cost + n };
      const next = circuitStep(cell, exit, side);
      if (next === null || path.includes(next)) continue;
      const found = walk([...path, next], circuitOpposite(exit), cost + n);
      if (found) return found;
    }
  };
  return walk([inlet * side], 8, 0);
}

const url = process.argv[2] ?? process.env.PS_URL ?? 'http://localhost:5173/';
const shots = process.argv[3];
const browser = await launch();
try {
  for (const [mode, day, lang] of [['mouse', 1, 'fr'], ['keys', 6, 'en'], ['touch', 6, 'fr']]) {
    const touch = mode === 'touch';
    await searchTour(browser, { url, shots }, lang, touch, async ({ page, open, resume, read, shot, collected, status }) => {
      const session = await open('hardware', 'detector', { day });
      if (touch) await page.setViewportSize({ width: 320, height: 568 });
      const board = circuitTiles(session.rng(), session.tuning.circuit);
      const { side } = board;
      const { path, cost } = route(board);
      const cells = page.locator('.wire-grid button');
      const fit = page.locator('.wire-fit');
      const wire = () => cells.evaluateAll(nodes => nodes.map(button => button.ariaLabel));
      const first = cells.nth(path[0]);
      const finger = touch ? await fingerOn(page) : null;
      const direction = { [side]: 'ArrowDown', [-side]: 'ArrowUp', 1: 'ArrowRight', '-1': 'ArrowLeft' };
      const draw = async (steps, cable = false) => {
        const reverse = steps[0] === path.at(-1);
        if (mode === 'keys') {
          await first.focus();
          if (reverse) await page.keyboard.press('End');
          for (let i = 1; i < steps.length; i++) await page.keyboard.press(direction[steps[i] - steps[i-1]]);
        } else {
          const points = await Promise.all(steps.map(index => middle(cells.nth(index))));
          if (cable) points.unshift(await middle(page.locator(reverse ? '.wire-finish' : '.wire-start')));
          if (finger) {
            await finger.down(points[0]);
            for (const point of points.slice(1)) await finger.move(point);
            await finger.up();
          } else {
            await page.mouse.move(points[0].x, points[0].y);
            await page.mouse.down();
            for (const { x, y } of points.slice(1)) await page.mouse.move(x, y, { steps: 4 });
            await page.mouse.up();
          }
        }
      };
      const firstStraight = [5, 10].includes(board.tiles[path[0]]);
      const wrong = PORTS.map(port => circuitStep(path[0], port, side))
        .find(cell => cell !== null && (cell === path[0] + 1) !== firstStraight);
      await draw([path[0], wrong], mode === 'mouse');
      assert.ok(await first.evaluate(cell => cell.classList.contains('snag')));
      assert.ok(await fit.isDisabled());
      await shot(mode + '-snag');
      if (!touch) {
        const stop = page.locator('.wire-stop');
        const tip = () => cells.evaluateAll(nodes => nodes.findIndex(n => n.matches('.tip:focus')));
        assert.ok(await stop.isVisible());
        assert.equal(await tip(), path[0], 'a wrong exit leaves the pencil at the last good contact');
        assert.equal(await page.locator('.wire-grid .planned').count(), 1);
        // Continue a mouse stroke with one arrow or a keyboard path with a click.
        if (mode === 'mouse') await page.keyboard.press(direction[path[1] - path[0]]);
        else await cells.nth(path[1]).click();
        assert.equal(await tip(), path[1]);
        assert.ok(!await stop.isVisible());
        await page.keyboard.press('Backspace');
        assert.equal(await tip(), path[0]);
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('.wire-grid:not(.planning)').count(), 1);
        if (mode === 'mouse') {
          const { x, y } = await middle(page.locator('.wire-finish'));
          await page.mouse.move(x, y);
          await page.mouse.down();
          await page.keyboard.press('Escape');
          await page.mouse.up();
          assert.ok(await cells.nth(path.at(-1)).evaluate(cell => cell === document.activeElement));
          assert.equal(await page.locator('.wire-grid.planning').count(), 0, 'lifting after cancel cannot draw or turn');
        }
        assert.equal((await read()).paidSearch, undefined);
        await draw([path[0], wrong]);
      }
      if (mode !== 'keys') {
        await pressThing(first);
        await page.evaluate(() => window.dispatchEvent(new Event('blur')));
        for (const i of path.slice(1)) await pressThing(cells.nth(i));
        assert.ok(await fit.isEnabled(), 'tap to correct and finish a draft after looking away');
        assert.equal((await read()).paidSearch, undefined, 'editing a draft is free');
      }
      await pressThing(page.locator('.wire-actions button').first());
      assert.equal((await read()).paidSearch, undefined);
      assert.equal(await page.locator('.wire-break').isVisible(), true);
      assert.equal(await page.locator('.wire-signal polyline').evaluate(node => getComputedStyle(node).animationName === 'none'), touch);
      await shot(mode + '-open');
      const brackets = page.locator('.wire-bracket:visible');
      const hint = page.locator('.salvage-hint');
      if (!touch) {
        assert.equal(await brackets.count(), 0);
        if (mode === 'keys') await hint.press('Enter');
        else await hint.click();
        await brackets.first().waitFor();
        assert.equal(await brackets.count(), 2);
        assert.equal((await read()).paidSearch, undefined);
        await shot(mode + '-terminals');
      }
      await draw([...path].reverse(), true);
      if (!touch) assert.equal(await brackets.count(), 0, 'pencil marks leave when a draft starts');
      assert.ok(await fit.isEnabled(), 'the lamp end can draft the same route');
      assert.equal(await cells.evaluateAll(nodes => nodes.reduce((sum, node) => sum + Number(node.dataset.twist || 0), 0)), cost);
      assert.equal((await read()).paidSearch, undefined);
      await pressThing(page.locator('.wire-actions button').first());

      if (!touch) {
        await hint.click();
        assert.equal(await brackets.count(), 0);
      }
      // Deliberately use up the allowance on a spare tile. The same turn price must apply to the drawn line.
      const manual = mode === 'keys' ? circuitFreeTurns(board) : Number(touch);
      const spare = cells.nth(board.tiles.findIndex((_, i) => !path.includes(i)));
      if (touch) await spare.tap();
      else for (let i = 0; i < manual; i++) await spare.press('Space');
      if (manual) assert.equal((await read()).paidSearch.move.turns, manual);
      const wires = await wire(), before = await read();
      if (mode === 'keys') {
        await draw(path.slice(0, 3));
        await page.keyboard.press('Escape');
        assert.deepEqual((await read()).paidSearch, before.paidSearch, 'Escape leaves paid turns alone');
        assert.deepEqual(await wire(), wires);
      }
      await draw([path[0], path[1], path[0], ...path.slice(1)], mode === 'mouse');
      assert.ok(await fit.isEnabled(), await status());
      assert.deepEqual(await wire(), wires, 'preview leaves pieces untouched');
      assert.equal(await cells.evaluateAll(nodes => nodes.reduce((sum, node) => sum + Number(node.dataset.twist || 0), 0)), cost);
      assert.deepEqual((await read()).paidSearch, before.paidSearch, 'preview neither charges nor saves');
      assert.match(await status(), new RegExp(String(cost)));
      if (mode === 'keys') assert.match(await status(), new RegExp('−' + cost + ' min'));
      await shot(mode + '-draft');
      if (mode === 'keys') await page.keyboard.press('Enter');
      else await pressThing(fit);
      await page.locator('.wire-grid.complete').waitFor();
      assert.equal(await page.locator('.wire-break').isVisible(), side === 4);
      if (side === 4) {
        const probe = page.locator('.wire-grid button[data-clip].connected');
        const cold = page.locator('.wire-grid button[data-clip]:not(.connected)');
        assert.ok(await page.locator('.board-circuit > button').isDisabled());
        await page.locator('.wire-grid').evaluate(grid => Promise.all(grid.getAnimations({ subtree: true })
          .filter(animation => animation.animationName === 'wire-assemble').map(animation => animation.finished)));
        await shot(mode + '-probe');
        if (touch) {
          await cold.tap();
          await probe.tap();
        } else {
          await cold.press('Enter');
          await probe.press('Space');
        }
        assert.equal(await cold.getAttribute('aria-pressed'), 'false');
        assert.equal(await probe.getAttribute('aria-pressed'), 'true');
        assert.ok(await page.locator('.board-circuit > button').isEnabled());
      } else assert.match(await page.locator('.board-circuit > button').innerText(), /Lampe|Lamp/i);
      const saved = await read();
      assert.equal(saved.paidSearch.move.turns, manual + cost);
      const expected = 30 + Math.max(0, manual + cost - circuitFreeTurns(board));
      assert.equal(minutes(session.game.hoursLeft - saved.hoursLeft), expected);
      const fitted = await wire();
      await resume();
      await page.locator('.wire-grid.complete').waitFor();
      assert.deepEqual(await wire(), fitted);
      assert.equal((await read()).hoursLeft, saved.hoursLeft);
      assert.deepEqual((await read()).paidSearch.move, saved.paidSearch.move);
      await page.locator('.salvage-hint').click();
      await shot(mode + '-resume');
      await pressThing(page.locator('.board-circuit > button'));
      await pressThing(page.locator('.salvage-reveal button'));
      assert.equal(await collected(session, 'hardware', 'detector'), expected);
      console.log(mode, side + 'x' + side, cost, 'turns fitted,', expected, 'minutes paid, reload and test OK');
    });
  }
  // Follow the physical route, not the direction it was drawn. Read only
  // visible posts and the printed countdown to operate the two other devices.
  for (const [lang, touch] of [['fr', true], ['en', false]]) {
    await searchTour(browser, { url, shots }, lang, touch, async ({ page, open, resume, load, read, shot, collected, status }) => {
      if (touch) await page.setViewportSize({ width: 320, height: 568 });
      for (const [id, key] of [['police', 'radios'], ['townhall', 'siren']]) {
        const session = await open(id, key, { day: 6 });
        const { path } = route(circuitTiles(session.rng(), session.tuning.circuit));
        const cells = page.locator('.wire-grid button');
        const press = target => touch ? target.tap() : target.press('Enter');
        const test = page.locator('.board-circuit > button');
        const panel = page.locator('.wire-grid[data-instrument="' + key + '"]');
        // Draft backwards from the lamp using actual pieces.
        await pressThing(page.locator('.wire-finish'));
        for (const i of [...path].reverse().slice(1)) await pressThing(cells.nth(i));
        await pressThing(page.locator('.wire-fit'));
        await panel.waitFor();
        assert.ok(await test.isDisabled());
        assert.equal(await panel.locator('.wire-arrow').count(), path.length - 1);
        const posts = await cells.evaluateAll(nodes => nodes.flatMap((node, i) => node.hasAttribute('data-clip') ? [i] : []));
        const ordered = path.filter(i => posts.includes(i));
        assert.equal(ordered.length, 3);
        const saved = await read();
        await panel.evaluate(grid => Promise.all(grid.getAnimations({ subtree: true })
          .filter(animation => animation.animationName === 'wire-assemble').map(animation => animation.finished)));
        await shot(key + '-live');
        if (key === 'radios') {
          await press(cells.nth(ordered[0]));
          assert.ok(await test.isDisabled());
          await resume();
          await panel.waitFor();
          assert.equal(await cells.nth(ordered[0]).getAttribute('data-clip'), '+');
          await press(cells.nth(ordered[1]));
          await press(cells.nth(ordered[1]));
          assert.ok(await test.isDisabled());
          await press(cells.nth(ordered[2]));
          assert.equal(await cells.nth(ordered[2]).getAttribute('data-clip'), '−');
        } else {
          const steps = Number((await status()).match(/\d+/)[0]);
          assert.equal(await cells.nth(path.at(-1)).locator('.wire-horn').count(), 1);
          const target = path.at(-1 - steps);
          assert.ok(ordered.includes(target));
          // A wrong committed bypass fails. Uncommitted choices are reversible.
          const bypassHint = !touch && await page.locator('.salvage-note').textContent();
          await press(cells.nth(ordered.find(i => i !== target)));
          await press(test);
          await page.locator('.search-review').waitFor();
          if (!touch) {
            assert.equal(await page.locator('.review-advice').textContent(), bypassHint);
            await shot('siren-advice');
          }
          await load(saved);
          await panel.waitFor();
          await press(cells.nth(target));
        }
        assert.ok(await test.isEnabled());
        const ready = await read();
        assert.equal(ready.paidSearch.move.turns, saved.paidSearch.move.turns);
        assert.equal(ready.hoursLeft, saved.hoursLeft);
        if (!touch) {
          const legacy = structuredClone(ready);
          delete legacy.paidSearch.move.contacts;
          await load(legacy);
          await page.locator('.wire-grid.complete').waitFor();
          assert.equal(await panel.count(), 0);
          assert.match(await test.innerText(), /Lamp/);
          // A paid retry saved before play has no earlier rotations.
          legacy.paidSearch.move = { kind: 'start' };
          await load(legacy);
          await cells.nth(0).press('Space');
          assert.deepEqual((await read()).paidSearch.move.contacts, []);
          await load(ready);
          await panel.waitFor();
        }
        assert.deepEqual((await read()).paidSearch, ready.paidSearch);
        await page.waitForFunction(() => document.querySelector('#ui').style.opacity === '1');
        await shot(key + '-set');
        await press(test);
        await collected(session, id, key);
        console.log(lang, key, 'reading the line, changing clips and restoring the board OK');
      }
    });
  }
} finally { await browser.close(); }
