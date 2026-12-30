// node tools/opening-hours-check.mjs [capture directory]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { launch } from './browser.mjs';

const dir = process.argv[2];
if (dir) await mkdir(dir, { recursive: true });
const openings = { grocery: 2, post: 2, police: 3, townhall: 4 };
const server = await createServer({ server: { host: '127.0.0.1', port: 0, watch: null, hmr: false, open: false } });
await server.listen();
const browser = await launch();
const errors = [];

// The details may scroll on a short screen. The whole clue must be readable at
// once, with the travel and return controls still reachable below it.
function layout(card) {
  const issues = [];
  const details = card.querySelector('.map-details');
  const story = card.querySelector('[data-access]');
  story?.scrollIntoView({ block: 'nearest' });
  const frame = details.getBoundingClientRect();
  const clock = card.querySelector('.return-time dd');
  if (story?.dataset.access === 'open' && clock && innerHeight >= 720 && innerWidth >= 390) {
    const time = clock.getBoundingClientRect();
    if (time.top < frame.top - 1 || time.bottom > frame.bottom + 1) issues.push(['return clock', 'clipped']);
  }
  for (const node of [card, details, story, ...card.querySelectorAll('.map-actions button')]) {
    if (!node) continue;
    const r = node.getBoundingClientRect();
    const name = node.dataset.access || node.className;
    if (!r.width || !r.height || r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1)
      issues.push([name, 'outside viewport']);
    if (node.scrollWidth > node.clientWidth + 1 || (node !== details && node.scrollHeight > node.clientHeight + 1))
      issues.push([name, 'overflow', node.scrollWidth - node.clientWidth, node.scrollHeight - node.clientHeight]);
    if (node === story && (r.top < frame.top - 1 || r.bottom > frame.bottom + 1))
      issues.push([name, 'clipped by details']);
    if (node.matches('button:enabled') && !node.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)))
      issues.push([name, 'covered']);
  }
  return issues;
}

try {
  for (const [width, height] of [[1280,720], [390,844], [320,568], [480,320], [844,390]]) {
    const viewport = { width, height };
    const phone = width < 1000;
    const compact = height < 720;
    const page = await browser.newPage({ viewport, hasTouch: phone, isMobile: phone, reducedMotion: 'reduce' });
    page.setDefaultTimeout(7500);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.text().includes('[app] frame failed')) errors.push(m.text()); });
    const press = locator => phone ? locator.tap() : locator.click();
    const card = page.locator('.map-card');
    const drive = card.locator('.map-actions .btn-primary');
    const french = new Map();
    let label = 'boot';
    try {
      await page.addInitScript(() => {
        localStorage.setItem('putrid-swarm.sound', 'off');
        localStorage.setItem('putrid-swarm.warned', '1');
      });
      await page.goto(server.resolvedUrls.local[0], { timeout: 60000 });
      if (phone) await press(page.locator('.gate button'));
      await page.waitForFunction(() => window.__app && !__app.pendingScene && !__app.fade, null, { timeout: 90000 });
      await page.evaluate(async () => {
        const { newCampaign } = await import('/src/core/game.ts');
        const { MapScene } = await import('/src/scenes/map.ts');
        const { setLang } = await import('/src/engine/i18n.ts');
        const app = window.__app;
        // Exercise real departures without creating a campaign or a checkpoint on disk.
        app.beginReplay(newCampaign(54), document.createElement('span'));
        window.openingMap = ({ lang, day, id, mode }) => {
          setLang(lang);
          const state = { ...newCampaign(54), day };
          if (mode === 'late') state.hoursLeft = 0.25;
          if (mode === 'visited') state.locations[id] = { ...state.locations[id], visits: 1 };
          app.state = state;
          app.swap(new MapScene(app));
        };
        await document.fonts.ready;
      });
      if (!phone) {
        // Their sheet comes with the rest of the art, behind the title.
        await page.waitForFunction(async () => !!(await import('/src/engine/assets.ts')).sprite('map_fronts'), null, { timeout: 60000 });
        // Compare just the original painting's doorways. A static map must look
        // like the end of the animation, even before the first frame advances.
        const checks = await page.evaluate(async days => {
          const { newCampaign } = await import('/src/core/game.ts');
          const { drawVillageAccess } = await import('/src/render/village-access.ts');
          const crops = { grocery: [860,370], post: [191,155], police: [620,135], townhall: [1017,135] };
          const canvas = document.createElement('canvas');
          canvas.width = 166; canvas.height = 140;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          const sample = (id, t, animate, flags = {}, empty = false) => {
            const [x,y] = crops[id];
            ctx.setTransform(1,0,0,1,-x,-y);
            ctx.clearRect(x,y,canvas.width,canvas.height);
            drawVillageAccess(ctx, { ...newCampaign(54), day: days[id], flags }, t, empty, animate ? new Set([id]) : undefined);
            return ctx.getImageData(0,0,canvas.width,canvas.height).data;
          };
          const differs = (a,b) => a.some((channel,i) => Math.abs(channel - b[i]) > 8);
          const results = {};
          for (const id of Object.keys(days)) {
            const [start, middle, end] = [0,.6,1.3].map(time => sample(id, time, true));
            results[id + ' movement'] = differs(start, middle) && differs(middle, end) && differs(start, end);
            results[id + ' settled pose'] = !differs(end, sample(id, 0, false));
          }
          const hall = sample('townhall', 0, false);
          results.ticket = differs(hall, sample('townhall', 0, false, { 'dance:carried': 4 }));
          results.boards = differs(hall, sample('townhall', 0, false, { 'met:mayor:4': 1 }));
          results.crate = differs(sample('grocery', 0, false), sample('grocery', 0, false, {}, true));
          return results;
        }, openings);
        for (const [detail, passed] of Object.entries(checks)) assert.ok(passed, detail + ' must respond to the week');
      }

      for (const lang of ['fr', 'en']) {
        for (const [id, opens] of Object.entries(openings)) {
          const check = async (day, mode = 'fresh') => {
            const locked = day < opens;
            const available = !locked && mode !== 'late';
            const access = locked ? 'closed' : day === opens && mode === 'fresh' ? 'open' : null;
            label = [lang, viewport.width, id, 'day' + day, access ?? mode].join('-');
            await page.evaluate(args => window.openingMap(args), { lang, day, id, mode });
            const pin = page.locator('[data-pin="' + id + '"]');
            await press(pin);
            assert.equal(await pin.getAttribute('aria-pressed'), 'true', label);
            assert.equal(await pin.evaluate(node => node.classList.contains('locked')), locked, label);
            if (locked && !phone) assert.match(await pin.evaluate(node => getComputedStyle(node).cursor), /inspect\.svg/, label);
            assert.equal(await drive.isEnabled(), available, label);
            assert.equal(await card.locator('.map-plan').count(), Number(available), label);
            const story = card.locator('[data-access]');
            assert.equal(await story.count(), Number(!!access), label);
            if (access) {
              assert.equal(await story.getAttribute('data-access'), access, label);
              assert.ok(await story.isVisible(), label);
              const text = (await story.innerText()).trim();
              assert.ok(text.length > 12, label + ' needs a story');
              const key = id + day;
              if (lang === 'fr') french.set(key, text);
              else assert.notEqual(text, french.get(key), label + ' untranslated');
            }
            await page.evaluate(() => document.fonts.ready);
            const issues = await card.evaluate(layout);
            if (issues.length) errors.push([label, issues]);
            if (dir && (access || issues.length)) await page.screenshot({ path: dir + '/' + label + '.png' });
            if (!compact && access === 'open') {
              await press(drive);
              // Monday's roadside choice can precede the actual visit.
              const target = await page.evaluate(() => __app.state.outbound?.destination ?? __app.state.outing?.to);
              assert.equal(target, id, label);
              await page.waitForFunction(() => !__app.pendingScene && !__app.fade);
            }
          };
          for (let day = 1; day <= (compact ? opens : 4); day++) await check(day);
          if (!compact) {
            await check(opens, 'late');
            await check(opens, 'visited');
          }
        }
        assert.ok(await page.evaluate(() => __app.replaying && !localStorage.getItem('putrid-swarm.save.v1')
          && !sessionStorage.getItem('putrid-swarm.save.tab.v1')));
        console.log(lang, width, compact ? 'compact notices checked' : 'opening days, departures, late returns and repeat visits checked');
      }
    } catch (error) {
      if (dir) await page.screenshot({ path: dir + '/' + label + '-failure.png' });
      throw error;
    } finally { await page.close(); }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
