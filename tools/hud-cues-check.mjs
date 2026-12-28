// node tools/hud-cues-check.mjs [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { launch } from './browser.mjs';

const dir = process.argv[2];
if (dir) await mkdir(dir, { recursive: true });
const server = await createServer({ server: { host: '127.0.0.1', port: 5337, hmr: false, watch: null, open: false } });
const browser = await launch();

async function tour(lang, width, height, mode) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: mode === 'system' ? 'reduce' : 'no-preference' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.text().includes('[app] frame failed')) errors.push(m.text()); });
  const ready = () => page.waitForFunction(() => window.__app && !window.__app.pendingScene && !document.querySelector('.loading'), null, { timeout:90000 });
  const shot = async label => {
    if (dir) await page.screenshot({path:dir + '/' + lang + '-' + mode + '-' + label + '.png'});
  };
  await page.addInitScript(({lang,mode}) => {
    for (const [k,v] of Object.entries({lang, warned:'1', coach:'1', sound:'off', readability: JSON.stringify({reduceMotion:mode === 'game'})}))
      localStorage.setItem('putrid-swarm.' + k, v);
  }, { lang, mode });
  const start = (scene, day, extra = {}) => page.evaluate(async ({scene,day,extra}) => {
    const { newCampaign } = await import('/src/core/game.ts');
    const { DayScene } = await import('/src/scenes/day.ts');
    const { MapScene } = await import('/src/scenes/map.ts');
    const base = newCampaign(124);
    const app = window.__app;
    app.state = { ...base, day, ...extra };
    if (scene === 'repair') app.state.yard.houseHp = 80;
    app.swap(scene === 'map' ? new MapScene(app) : new DayScene(app, scene === 'repair' ? {dawnRepairs:['house']} : {}));
    await document.fonts.ready;
  }, {scene,day,extra});
  const motion = async (target, pseudo, name) => {
    const anim = await page.locator(target).first().evaluate((el,pseudo) => {
      const style = getComputedStyle(el,pseudo);
      return parseFloat(style.animationDuration) > .01 ? style.animationName : 'none';
    },pseudo);
    assert.equal(anim,mode === 'normal' ? name : 'none', name + ' · ' + mode);
  };
  try {
    await page.goto(server.resolvedUrls.local[0], {waitUntil:'domcontentloaded',timeout:90000});
    await ready();
    const fresh = '.band-desk .just-recorded';
    await start('day',1);
    assert.equal(await page.locator(fresh).textContent(),'1');
    await motion(fresh,'::before','tape-arrival');
    await page.waitForTimeout(510);
    await shot('call');
    await page.locator('.band-desk').click();
    await page.locator('.phone-room .band-exit').click();
    await page.locator('.phone-room').waitFor({state:'detached'});
    assert.equal(await page.locator(fresh).count(),0);
    assert.equal(await page.locator('.band-desk .tape-unread').textContent(),'1');
    assert.equal(await page.evaluate(() => window.__app.state.flags['epic.band.message']),undefined);

    await page.locator('.dev-card').nth(1).click();
    const [x,y] = await page.evaluate(async () => {
      const { project } = await import('/src/render/projection.ts');
      const { scene, canvas } = window.__app;
      const rect = canvas.getBoundingClientRect();
      const p = project(scene.view, 10.5, 19.5);
      return [rect.left + p.x * rect.width / 1280, rect.top + p.y * rect.height / 720];
    });
    const changes = () => page.locator('.topbar [data-change]').evaluateAll(nodes => Object.fromEntries(nodes.map(el => [el.dataset.resource, el.dataset.delta])));
    await page.mouse.move(x, y);
    assert.deepEqual(await changes(),{});
    await page.mouse.click(x, y);
    assert.deepEqual(await changes(),{ scrap:'−2', springs:'−1' });
    await motion('.topbar [data-change] img',null,'stock-spent');
    await shot('paid');
    await page.keyboard.press('Control+z');
    assert.deepEqual(await changes(),{ scrap:'+2', springs:'+1' });
    await start('repair',2);
    assert.deepEqual(await changes(),{ wood:'−2', scrap:'−1' });
    await page.locator('.topbar [data-change]').first().waitFor({state:'detached', timeout:4000});

    const pins = () => page.locator('.pin.just-opened').evaluateAll(nodes => nodes.map(n => n.dataset.pin));
    await start('map',1);
    assert.deepEqual(await pins(),[]);
    await start('map',2,{hoursLeft:1});
    assert.deepEqual(await pins(),[]);
    await start('map',2);
    assert.deepEqual(await pins(),['grocery','post']);
    await motion('.pin.just-opened .dot','::after','door-opens');
    await page.waitForTimeout(520);
    await shot('map');
    await page.locator('.pin[data-pin=post]').click();
    assert.equal(await page.locator('.pin.sel').getAttribute('data-pin'),'post');
    await start('map',2);
    assert.deepEqual(await pins(),[]);
    await start('map',3);
    assert.deepEqual(await pins(),['police']);
    await start('map',4);
    assert.deepEqual(await pins(),['townhall']);

    // The 06:12 recording arrives before the crossing, whichever way it ends.
    await start('day',3);
    assert.equal(await page.locator(fresh).textContent(),'2');
    const drummer = { flags: {'epic.neighbor':1} };
    await start('day',4,drummer);
    assert.equal(await page.locator(fresh).textContent(),'3');
    await start('day',5,drummer);
    assert.equal(await page.locator(fresh).count(),0,'Older unread calls stay quiet');
    await start('day',6);
    assert.equal(await page.locator(fresh).textContent(),'3');
    await start('day',7,drummer);
    assert.equal(await page.locator(fresh).textContent(),'5');
    await page.reload({waitUntil:'domcontentloaded',timeout:90000});
    await ready();
    await start('day',6);
    assert.equal(await page.locator(fresh).count(),0);
    await start('map',4);
    assert.deepEqual(await pins(),[]);
    await start('day',1,{seed:825});
    assert.equal(await page.locator(fresh).textContent(),'1');
    assert.deepEqual(errors,[]);
    console.log(lang,width,mode,'billing, undo, dawn repair, calls, unlocks and reload OK');
  } finally { await page.close(); }
}

try {
  await server.listen();
  await tour('fr',1280,720,'normal');
  await tour('en',1920,1080,'system');
  await tour('fr',1024,640,'game');
} finally {
  await browser.close();
  await server.close();
}
