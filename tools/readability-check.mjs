// node tools/readability-check.mjs [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { launch } from './browser.mjs';

const dir = process.argv[2];
if (dir) await mkdir(dir, { recursive:true });
const server = await createServer({ server: { host:'127.0.0.1', port:5198, hmr:false, watch:null, open:false } });
const browser = await launch();

try {
  await server.listen();
  const page = await browser.newPage({ reducedMotion:'no-preference' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.text().includes('[app] frame failed')) errors.push(m.text()); });
  await page.addInitScript(() => {
    for (const [k,v] of Object.entries({ coach:'1', warned:'1', sound:'off' })) localStorage.setItem('putrid-swarm.' + k, v);
  });
  const boot = async () => {
    await page.goto(server.resolvedUrls.local[0], { waitUntil:'domcontentloaded', timeout:90000 });
    await page.waitForFunction(() => window.__app && !window.__app.pendingScene && !document.querySelector('.loading'), null, { timeout:90000 });
    assert.ok(await page.locator('html[data-text-size]').count(), 'Settings loaded before accessing the preferences module');
    await page.evaluate(async () => {
      window.prefs = await import('/src/engine/readability.ts');
      window.game = await import('/src/core/game.ts');
      window.light = await import('/src/render/lighting.ts');
      await document.fonts.ready;
    });
  };
  const set = value => page.evaluate(value => window.prefs.setReadability(value), value);
  const get = () => page.evaluate(() => window.prefs.getReadability());
  const still = on => page.waitForFunction(on => window.light.calmMotion() === on &&
    document.documentElement.hasAttribute('data-reduced-motion') === on, on, { timeout:5000 });
  const defaults = { size:'normal', contrast:false, reduceMotion:false };
  const large = { size:'large', contrast:true, reduceMotion:true };
  await boot();
  assert.deepEqual(await get(), defaults);
  await still(false);
  await page.emulateMedia({ reducedMotion:'reduce' });
  await still(true);
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await still(false);
  await page.locator('[data-menu-item=options]').click();
  await page.locator('[data-menu-item=preferences]').click();
  for (const pref of ['size','contrast','motion']) await page.locator('[data-pref=' + pref + ']').click();
  assert.deepEqual(await get(), large);
  await still(true);
  await boot();
  assert.deepEqual(await get(), large);
  await still(true);
  assert.equal(await page.evaluate(() => window.light.floodlightOutput(.08).intensity), 1);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.title-desk button')).transitionDuration), '0s');
  const fit = async (label, query) => {
    const issues = await page.evaluate(query => {
      const bad = [];
      const stage = document.querySelector('#game').getBoundingClientRect();
      for (const n of document.querySelectorAll(query)) {
        const r = n.getBoundingClientRect();
        if (!r.width || getComputedStyle(n).visibility === 'hidden') continue;
        const name = n.className + ' ' + n.textContent.slice(0,32);
        if (r.x < stage.x-1 || r.y < stage.y-1 || r.right > stage.right+1 || r.bottom > stage.bottom+1) bad.push([name,'bounds']);
        if (n.clientWidth && n.scrollWidth > n.clientWidth+1) bad.push([name,'width',n.scrollWidth-n.clientWidth]);
        if (n.clientHeight && n.scrollHeight > n.clientHeight+1) bad.push([name,'height',n.scrollHeight-n.clientHeight]);
        if (n.matches('button:enabled') && !n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))) bad.push([name,'covered']);
      }
      const top = [...document.querySelectorAll('.topbar > *')].map(n => n.getBoundingClientRect()).filter(r=>r.width).sort((a,b)=>a.x-b.x);
      if (top.some((r,i) => i>0 && r.left < top[i-1].right-1)) bad.push(['header overlap',top.map(r=>[r.x,r.right])]);
      for (const cost of document.querySelectorAll('.trap .power-cost')) {
        const key = cost.closest('.trap').querySelector('.key');
        const price = cost.getBoundingClientRect();
        const text = document.createRange();
        text.selectNodeContents(key.lastChild);
        for (const r of [text.getBoundingClientRect(),key.querySelector('b').getBoundingClientRect()]) {
          if (price.left < r.right && price.right > r.left && price.top < r.bottom && price.bottom > r.top)
            bad.push(['cost overlaps shortcut or name',key.textContent]);
        }
      }
      return bad;
    }, query);
    if (issues.length) errors.push([label, issues]);
  };
  const font = selector => page.locator(selector).first().evaluate(n=>parseFloat(getComputedStyle(n).fontSize));
  const screens = () => page.locator('.cam-frame, .mini').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect()).filter(r=>r.width).map(r=>[r.x,r.y,r.width,r.height]));
  for (const [lang,width,height] of [['fr',1280,720],['en',1920,1080],['fr',960,540],['en',1366,768]]) {
    await page.setViewportSize({width,height});
    await page.mouse.move(1,1);
    const id = lang+'-'+width;
    const shot = async name => { if (dir) await page.screenshot({path:dir+'/'+id+'-'+name+'.png'}); };
    await page.evaluate(async lang => {
      const { setLang } = await import('/src/engine/i18n.ts');
      const { DayScene } = await import('/src/scenes/day.ts');
      setLang(lang);
      const a = window.__app;
      a.state = window.game.newCampaign(11);
      a.swap(new DayScene(a));
    },lang);
    await page.locator('.yard-desktop .yard-clock').waitFor();
    await set(defaults);
    const time = await font('.yard-clock time');
    const ink = () => page.locator('.topbar').evaluate(n=>getComputedStyle(n).color);
    const normal = await ink();
    await set(large);
    assert.ok(await font('.yard-clock time') > time);
    assert.notEqual(await ink(),normal);
    await fit(id + ' yard','.yard-desktop .topbar,.dev-card,.day-actions .btn,.band-desk,.notebook-shelf');
    await shot('yard');
    await page.evaluate(async () => {
      const { MapScene } = await import('/src/scenes/map.ts');
      const a=window.__app;
      a.swap(new MapScene(a));
    });
    await page.locator('[data-pin=hardware]').click();
    await fit(id + ' map','.map-desktop .topbar,.map-searches button,.map-actions button,.map-plan dt,.map-plan dd');
    await shot('map');
    const places = await page.evaluate(async () => Object.keys((await import('/src/core/data/locations.ts')).LOCATIONS));
    for (const place of places) {
      await page.evaluate(async place => {
        const { LocationScene } = await import('/src/scenes/location.ts');
        const { LOCATIONS } = await import('/src/core/data/locations.ts');
        const { state } = window.game.travelTo({...window.game.newCampaign(11),day:LOCATIONS[place].unlockDay},place,60).value;
        const a=window.__app;
        a.state={...state,encounter:null,flags:{...state.flags,'epic.familySeen':state.day},outing:{...state.outing,major:true}};
        a.swap(new LocationScene(a,place,null));
      },place);
      await page.locator('.place-desktop .loc-leave button').waitFor();
      await fit(id + ' ' + place,'.place-desktop .topbar,.loc-leave button,.place-shelf summary,.notebook-shelf');
      if (place === 'hardware') {
        await page.locator('.place-art [data-spot="0"]').hover();
        await page.locator('.place-thing').waitFor();
        await fit(id + ' quote','.place-thing');
        await shot('place');
      }
    }
    await set(defaults);
    await page.evaluate(async () => {
      const { NightScene } = await import('/src/scenes/night.ts');
      const { DEVICES } = await import('/src/core/data/devices.ts');
      const a = window.__app;
      const state = window.game.newCampaign(1);
      const extra = ['barrier','floodlight','horn','log','floodlight','net'];
      state.yard.devices.push(...extra.map((type,i)=>({type,x:8+i,y:17,id:50+i,hp:DEVICES[type].maxHp,broken:false,facing:0})));
      a.state = window.game.startNight(state).value;
      a.swap(new NightScene(a));
      a.scene.update(1/30);
      a.scene.update=()=>{};
      a.scene.syncHud();
    });
    const glass = await screens();
    assert.equal(glass.length,4);
    const legend = await font('.mini .name');
    await set(large);
    assert.ok(await font('.mini .name') > legend);
    assert.deepEqual(await screens(),glass);
    await fit(id + ' night','.night-top,.mini .name,.trap,.trap .key,.trap .status,.trap-bar,.door-contact,.night-alert');
    await shot('night');
    console.log(id, 'yard, map, seven locations, four cameras checked');
  }
  await page.evaluate(() => localStorage.setItem('putrid-swarm.readability','{'));
  await boot();
  assert.deepEqual(await get(), defaults);
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('Storage unavailable'); }; });
  await set(large);
  assert.deepEqual(await get(),large);
  await still(true);
  assert.deepEqual(errors,[]);
  console.log('Readability, settings persistence, system motion and storage fallback passed');
} finally {
  await browser.close();
  await server.close();
}
