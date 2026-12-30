// node tools/location-desktop-check.mjs [dev | Vite dev URL] [capture directory]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { launch } from './browser.mjs';
import { messagesOn } from './messages.mjs';

const [target = 'dev', shots] = process.argv.slice(2);
if (shots) await mkdir(shots, { recursive: true });
const server = target === 'dev' ? await createServer({ server: { host: '127.0.0.1', port: 4965, hmr: false } }) : null;
const browser = await launch();
try {
  await server?.listen();
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  const errors = [];
  page.setDefaultTimeout(8000);
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    for (const [k, v] of Object.entries({ coach: '1', sound: 'off', warned: '1' })) localStorage.setItem('putrid-swarm.' + k, v);
  });
  await page.goto(server?.resolvedUrls.local[0] ?? target, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => window.__app && !window.__app.pendingScene && !document.querySelector('.loading'), null, { timeout: 90000 });
  const ids = await page.evaluate(async () => Object.keys((await import('/src/core/data/locations.ts')).LOCATIONS));
  const visit = (id, lang, spareMinutes) => page.evaluate(async ({ id, lang, spareMinutes }) => {
    const { LOCATIONS, SEARCH_HOURS, CONCEAL_HOURS } = await import('/src/core/data/locations.ts');
    const { newCampaign, travelTo, clockLabel } = await import('/src/core/game.ts');
    const { LocationScene } = await import('/src/scenes/location.ts');
    const { setLang, S } = await import('/src/engine/i18n.ts');
    setLang(lang);
    const place = LOCATIONS[id];
    const campaign = newCampaign(11);
    const hoursLeft = spareMinutes === undefined ? campaign.hoursLeft : 2 * place.travelHours + spareMinutes / 60;
    const { state } = travelTo({ ...campaign, day: place.unlockDay, hoursLeft }, id, spareMinutes === undefined ? 60 : 15).value;
    if (spareMinutes !== undefined) state.yard.barricades.portail = { hp: 100, level: 0 };
    // Resume just after the greeting, as in search-tour.mjs.
    const app = window.__app;
    app.state = { ...state, encounter: null, flags: { ...state.flags, 'epic.familySeen': state.day }, outing: { ...state.outing, major: true } };
    app.swap(new LocationScene(app, id, null));
    app.save();
    await document.fonts.ready;
    const home = state.hoursLeft - place.travelHours;
    return {
      names: place.spots.map(spot => S().spot[id][spot.key]),
      arrival: clockLabel(home), afterSearch: clockLabel(home - SEARCH_HOURS), afterStash: clockLabel(home - CONCEAL_HOURS),
    };
  }, { id, lang, spareMinutes });
  const snapshot = () => page.evaluate(() => {
    const { hoursLeft, locations, where, outing, paidSearch } = window.__app.state;
    return { hoursLeft, covered: locations[where].covered, trunk: outing.trunk, paidSearch };
  });
  const key = k => page.keyboard.press(k);
  const help = async () => {
    await page.keyboard.down('F1');
    const text = await page.locator('.key-guide[open]').innerText();
    await page.keyboard.up('F1');
    return text;
  };
  const shot = async name => { if (shots) await page.screenshot({ path: shots + '/' + name + '.png' }); };
  const first = page.locator('.place-art [data-spot="0"]');
  const firstCursor = () => first.evaluate(node => getComputedStyle(node).cursor);
  const preview = page.locator('.place-thing');
  const choice = page.locator('.stash-choice[open]');

  for (const [lang, width, height] of [['fr', 1280, 720], ['en', 1024, 640], ['fr', 1920, 1080], ['en', 960, 540]]) {
    await page.setViewportSize({ width, height });
    for (const id of ids) {
      const label = lang + '-' + width + '-' + id;
      const { names, arrival, afterSearch, afterStash } = await visit(id, lang);
      await page.locator('.place-hud.place-desktop:not([inert])').waitFor({ state: 'attached' });
      const before = await snapshot();
      assert.ok((await page.locator('.loc-leave button').innerText()).includes(arrival), label + ' return time');
      const points = await page.evaluate(() => {
        const game = document.querySelector('#game').getBoundingClientRect();
        const center = el => {
          const r = el.getBoundingClientRect();
          const x = r.x + r.width / 2, y = r.y + r.height / 2;
          if (!el.contains(document.elementFromPoint(x, y))) throw new Error('Covered control ' + el.getAttribute('aria-label'));
          return { x, y };
        };
        for (const selector of ['.notebook-open', '.stash summary', '.loc-leave button', '.place-desktop .topbar .icon-btn']) {
          const el = document.querySelector(selector);
          const r = el.getBoundingClientRect();
          if (r.left < game.left - 1 || r.right > game.right + 1 || r.top < game.top - 1 || r.bottom > game.bottom + 1)
            throw new Error('Clipped control ' + selector);
          center(el);
        }
        return [...document.querySelectorAll('.place-art [data-spot]')].map(el => ({ ...center(el), index: Number(el.dataset.spot) }));
      });
      for (const { x, y, index } of points) {
        await page.mouse.move(x, y);
        await preview.waitFor();
        assert.ok((await preview.textContent()).includes(names[index]), label + ' hover ' + names[index]);
        const fits = await preview.evaluate((el, p) => {
          const box = el.getBoundingClientRect(), stage = document.querySelector('#game').getBoundingClientRect();
          // The arrow intentionally protrudes from the card. Only the content must fit inside it.
          const contents = document.createRange();
          contents.selectNodeContents(el);
          const text = contents.getBoundingClientRect();
          return box.left >= stage.left - 1 && box.right <= stage.right + 1 && box.top >= stage.top - 1 &&
            box.bottom <= stage.bottom + 1 && text.left >= box.left - 1 && text.right <= box.right + 1 &&
            !(box.left < p.x && box.right > p.x && box.top < p.y && box.bottom > p.y);
        }, { x, y });
        assert.ok(fits, label + ' preview clips or obscures ' + names[index]);
        if (index === 0) {
          const search = preview.locator('[data-action="search"]');
          const stash = preview.locator('[data-action="stash"]');
          assert.match(await firstCursor(), /12 12, zoom-in$/, 'search lens');
          assert.match(await search.textContent(), /30 min/);
          assert.equal(await search.locator('time').textContent(), afterSearch, label + ' search forecast');
          assert.match(await stash.textContent(), /15 min/);
          assert.equal(await stash.locator('time').textContent(), afterStash, label + ' stash forecast');
          const spoken = await first.getAttribute('aria-label');
          assert.ok(spoken.includes(afterSearch) && spoken.includes(afterStash), label + ' accessible forecasts');
          await shot(label);
        }
      }
      if (id === 'garage') {
        // The bench lights up round Hugo, who stands at it; it is still pressed there (above, at the middle of its box).
        const bench = await page.evaluate(() => {
          const line = Number(document.querySelector('.place-art [data-spot="0"]').dataset.line);
          const path = document.querySelectorAll('.place-shape')[line];
          const mark = document.querySelectorAll('.place-marker')[line];
          const lit = (x, y) => path.isPointInFill(new DOMPoint(x, y));
          return { hugo: lit(384, 265), doors: lit(495, 265), glint: lit(parseFloat(mark.style.left), parseFloat(mark.style.top)) };
        });
        assert.deepEqual(bench, { hugo: false, doors: true, glint: true }, label + ' bench outline');
      }
      await page.mouse.move(width / 2, 20);
      await preview.waitFor({ state: 'hidden' });
      if (id === 'hardware') {
        const noise = page.locator('.place-noise');
        await noise.click();
        assert.equal(await noise.getAttribute('aria-expanded'), 'true', label + ' noise explained');
        await key('Escape');
        assert.equal(await noise.getAttribute('aria-expanded'), 'false', label + ' noise collapsed');
        await page.locator('.place-desktop .topbar .icon-btn').click();
        await page.locator('.place-controls[open]').waitFor();
        await key('Digit1');
        assert.equal(await page.locator('.scavenge').count(), 0, label + ' menu owns the keyboard');
        await key('Escape');
        await page.locator('.place-controls[open]').waitFor({ state: 'detached' });
      }
      await key('n');
      await page.locator('.notebook-close:focus').waitFor();
      await key('Escape');
      await page.locator('.field-notebook').waitFor({ state: 'detached' });
      // The note at the foot of the picture is not thrown elsewhere by the trunk that opens beside it.
      const noteAt = () => page.locator('.place-desktop .loc-title').evaluate(node => {
        const { x, y } = node.getBoundingClientRect();
        return [Math.round(x), Math.round(y)];
      });
      const noteWas = await noteAt();
      await key('c');
      await page.locator('.stash[open] .home-stocks [data-resource]').first().waitFor();
      assert.deepEqual(await noteAt(), noteWas, label + ' the note keeps its place');
      const kept = '.yard-clock, .place-noise, .supply-toggle, .topbar .icon-btn, .stash, .notebook-open, .loc-leave button, .loc-title';
      assert.deepEqual(await messagesOn(page, kept), [], label + ' messages beside the open trunk');
      await key('Escape');
      assert.equal(await page.locator('.stash[open]').count(), 0, label + ' trunk closes');
      for (const { x, y, index } of points) {
        await page.mouse.move(x, y);
        await preview.waitFor();
        assert.deepEqual(await messagesOn(page, kept + ', .place-thing', [x, y]), [], label + ' messages over ' + names[index]);
      }
      await shot(label + '-said');
      await page.mouse.move(width / 2, 20);
      await preview.waitFor({ state: 'hidden' });
      await page.evaluate(async () => {
        (await import('/src/engine/voice.ts')).hush();
        window.__app.clearToast();
      });
      await page.keyboard.down('Alt');
      const numbers = await page.locator('.place-marker kbd:visible').allTextContents();
      assert.ok(points.every((_, i) => numbers.includes(String(i + 1))), label + ' reveal shortcuts ' + numbers);
      await shot(label + '-keys');
      await page.keyboard.up('Alt');
      assert.equal(await page.locator('.place-marker kbd:visible').count(), 0, label + ' shortcuts clear');
      await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', {
        code: 'Numpad2', key: 'ArrowDown', cancelable: true,
      })));
      assert.equal(await page.locator('.scavenge').count(), 0, label + ' Num Lock off does not open a puzzle');
      await key('Digit1');
      await page.locator('.salvage-case').waitFor();
      assert.equal(await page.locator('.salvage-caption strong').innerText(), names[0], label + ' shortcut');
      const puzzle = await help();
      assert.match(puzzle, /indice|hint/i, label + ' hint shortcut');
      if (id === 'hardware' || id === 'shed') assert.match(puzzle, /pile|stack/i, label + ' stack controls');
      if (id === 'garage') assert.match(puzzle, /écouter|listen/i, label + ' reach controls');
      await key('c');
      await key('n');
      assert.equal(await page.locator('.stash[open], .field-notebook').count(), 0, label + ' puzzle owns the keyboard');
      await key('Escape');
      await page.locator('.scavenge').waitFor({ state: 'detached' });
      assert.ok(await first.evaluate(el => document.activeElement === el), label + ' focus returns');
      // One hand, one light: what was searched keeps the focus and its light, until the mouse goes on to something else.
      const lit = () => page.locator('.place-shape').evaluateAll(paths => paths.flatMap((path, line) => path.matches('.is-on, .is-linked') ? [String(line)] : []));
      const reached = () => page.evaluate(() => document.activeElement.dataset.line);
      assert.deepEqual(await lit(), [await first.getAttribute('data-line')], label + ' the search left with a key lights its thing');
      const other = points.find(point => point.index !== 0);
      await page.mouse.move(other.x, other.y);
      assert.deepEqual(await lit(), [await page.locator('.place-art [data-spot="' + other.index + '"]').getAttribute('data-line')], label + ' the mouse lights one thing alone');
      assert.equal(await reached(), await first.getAttribute('data-line'), label + ' the mouse leaves the focus where it was');
      await key('Tab');
      assert.deepEqual(await lit(), [await reached()], label + ' the next key takes the light back');
      await first.click({ button: 'right' });
      await choice.locator('.btn-primary').waitFor();
      assert.ok((await choice.innerText()).includes(afterStash), label + ' stash forecast');
      await key('Escape');
      await choice.waitFor({ state: 'detached' });
      assert.deepEqual(await snapshot(), before, label + ' previews and cancellation are free');
      if (id === 'hardware') {
        await first.click({ button: 'right' });
        await choice.locator('.btn-primary').click();
        assert.deepEqual(await snapshot(), { ...before, covered: [0], hoursLeft: before.hoursLeft - .25 });
        await first.hover();
        await preview.locator('[data-action="search"]').waitFor();
        assert.equal(await preview.locator('[data-action="stash"]').count(), 0, 'a covered lot only offers search');
        await visit(id, lang, 30);
        await first.hover();
        const lateSearch = await preview.locator('[data-action="search"] .place-warning').innerText();
        assert.match(lateSearch, /15 min/);
        assert.match(lateSearch, /réparer|repair/);
        assert.equal(await preview.locator('[data-action="stash"] .place-warning').count(), 0, 'only searching misses the target');
        assert.ok(await page.locator('.loc-title .search-warning').isHidden(), 'no duplicate risk banner while reading a quote');
        await shot(label + '-late');
        await page.mouse.move(8, 8);
        await page.locator('.loc-title .search-warning').waitFor();
        await visit(id, lang, 15);
        await first.hover();
        await preview.locator('[data-action="stash"]').waitFor();
        assert.match(await preview.locator('[data-action="stash"] .place-warning').innerText(), /réparer|repair/);
        assert.equal(await preview.locator('.place-thing-comes').count(), 0, 'dusk notice already visible on the room');
        assert.equal(await preview.locator('[data-action="search"]').count(), 0, 'a quarter hour permits only stashing');
        assert.match(await firstCursor(), /13 3, pointer$/, 'the right click remains available');
        await shot(label + '-stash');
        const stashHelp = await help();
        assert.match(stashHelp, /Clic droit|Right click/i);
        assert.doesNotMatch(stashHelp, /Fouiller|Search/i);
        await visit(id, lang, 0);
        await first.hover();
        assert.match(await firstCursor(), /16 16, not-allowed$/, 'neither action is available');
        assert.equal(await preview.locator('.place-quote').count(), 0);
        assert.doesNotMatch(await help(), /Clic droit|Right click|Fouiller|Search/i);
      }
      console.log(label, points.length, 'spots, hover, keyboard and stash passed');
    }
  }
  // Captured pointer releases still reach the board while native help is
  // modal. Test a free first gesture and one where aiming has already paid.
  await page.setViewportSize({ width: 1280, height: 720 });
  const campaign = () => page.evaluate(() => ({
    live: window.__app.state, save: localStorage.getItem('putrid-swarm.save.v1'),
  }));
  for (const [id, digit, target, button] of [
    ['hardware', 1, '.stack-piece:enabled', 'left'],
    ['shed', 4, '.ring-roll', 'left'],
    ['shed', 5, '.catch-scene', 'right'],
  ]) {
    await visit(id, 'en');
    await key('Digit' + digit);
    await page.locator(target).first().hover();
    await page.mouse.down({ button });
    const before = await campaign();
    assert.ok(before.save);
    assert.equal(before.live.paidSearch?.move.kind, button === 'right' ? 'start' : undefined);
    await page.keyboard.down('F1');
    await page.locator('.key-guide[open]').waitFor();
    await page.mouse.up({ button });
    assert.deepEqual(await campaign(), before, target + ' releasing a captured pointer under F1 cannot commit a move');
    await page.keyboard.up('F1');
    assert.deepEqual(await campaign(), before, target + ' releasing F1 does not replay the gesture');
    if (target === '.ring-roll') {
      await page.locator(target).first().click();
      assert.equal((await campaign()).live.paidSearch?.move.kind, 'rings', 'a new gesture still turns the dial');
    }
    await key('Escape');
    await page.locator('.scavenge').waitFor({ state: 'detached' });
  }
  console.log('F1 cancels captured stack, ring and timing gestures without changing the campaign or save');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server?.close();
}
