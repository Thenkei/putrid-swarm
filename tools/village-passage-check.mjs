// node tools/village-passage-check.mjs [screenshots directory]
// Desktop, real trip and search controls. Set up visits without replaying the seven nights.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { launch } from './browser.mjs';

const dir = process.argv[2];
if (dir) await mkdir(dir, {recursive: true});
const server = await createServer({server: {host:'127.0.0.1', port:4946, strictPort:true, hmr:false, open:false}});
await server.listen();
const browser = await launch();
async function run(lang, width, height) {
  const page = await browser.newPage({viewport:{width,height}, reducedMotion:lang==='fr'?'reduce':'no-preference'});
  page.setDefaultTimeout(11000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.text().includes('[app] frame failed')) errors.push(m.text()); });
  const click = q => page.locator(q).click();
  const wait = q => page.locator(q).waitFor();
  const game = () => page.evaluate(() => JSON.stringify(window.__app.state));
  const shot = async name => {
    if (!dir) return;
    await page.mouse.move(2, 2);
    await page.waitForTimeout(140);
    await page.screenshot({path:dir+'/'+lang+'-'+name+'.png'});
  };
  const scene = async (id, day, hoursLeft, searched = {}, meeting = false) => {
    await page.evaluate(async ({id,day,hoursLeft,searched,meeting}) => {
      const { newGame, travelTo } = await import('/src/core/game.ts');
      const { MapScene } = await import('/src/scenes/map.ts');
      const { LocationScene } = await import('/src/scenes/location.ts');
      const a = window.__app;
      const base = {...newGame(11), day, flags:{'road:crossing':1, 'epic.familySeen':1, 'epic.burnNight':2}};
      for (const [place,spots] of Object.entries(searched)) {
        base.locations[place] = {...base.locations[place], visits:1, searched:spots};
      }
      if (id === 'map') {
        a.state = {...base, hoursLeft};
        a.swap(new MapScene(a));
      } else {
        if (meeting) base.flags['met:mail:'+day]=1;
        const trip = travelTo(base, id).value;
        a.state = {...trip.state, encounter:null, hoursLeft};
        a.swap(new LocationScene(a, id, meeting ? trip.meeting : null));
      }
    }, {id,day,hoursLeft,searched,meeting});
    await wait(id === 'map' ? '.map-rest' : '.loc-leave button');
  };
  try {
    await page.addInitScript(lang => {
      for (const [k,v] of Object.entries({warned:'1',sound:'off',coach:'1',lang})) localStorage.setItem('putrid-swarm.'+k,v);
    },lang);
    await page.goto(server.resolvedUrls.local[0], {timeout:60000});
    await page.waitForFunction(()=>window.__app && !window.__app.pendingScene && !document.querySelector('.loading'),null,{timeout:90000});

    const lots = {shed:[0,1,3],garage:[1,3,4],hardware:[0,2,3],grocery:[0,1,2],post:[0,2],police:[0,2,4],townhall:[2,4]};
    await scene('map',4,11);
    await wait('.map-notes [data-lead=spare]');
    assert.equal(await page.locator('.map-pins .pin').count(),8);
    await shot('early');
    await click('.map-notes [data-lead=spare]');
    await wait('[data-pin=grocery][aria-pressed=true]');
    await scene('map',3,5,lots);
    await shot('after');
    await scene('map',6,1,lots);
    await shot('evening');
    for (const [id,spots] of Object.entries(lots)) {
      await scene(id,4,8,lots);
      assert.equal(await page.locator('.spot.done').count(),spots.length,id);
      const before = await game();
      await shot(id);
      assert.equal(await game(), before);
    }
    await scene('grocery',3,1,lots);
    await shot('grocery-evening');
    await scene('post',4,8,{post:[0]},true);
    assert.match(await page.locator('.modal.met').innerText(),/colis ouvert|open parcel/i);
    await click('.modal.met .btn-primary');
    console.log(lang,'map, seven interiors, grocery lead and return greeting OK');

    await scene('map',7,12);
    await click('[data-pin=hardware]');
    const before = await game();
    await click('.map-actions .btn-primary');
    await wait('.convoy-choice[open]');
    assert.match(await page.locator('.convoy-choice strong').innerText(),/11:30/);
    await page.keyboard.press('Escape');
    assert.equal(await game(),before);
    for (let i=0;i<3;i++) await click('.map-searches [data-adjust="-1"]');
    await click('.map-actions .btn-primary');
    await page.locator('.fm-deck').waitFor({timeout:60000});
    assert.equal(await page.locator('.convoy-choice[open]').count(),0);
    await page.keyboard.press('Escape');
    await wait('.loc-leave button');

    for (const [hours, late] of [[10.25,false],[10.25-1/60,true]]) {
      await scene('hardware',7,hours);
      const untouched = await game();
      await click('[data-spot="0"]');
      if (late) {
        await wait('.convoy-choice[open]');
        assert.match(await page.locator('.convoy-choice strong').innerText(),/10:01/);
        await click('.convoy-choice .btn-primary');
        assert.equal(await game(),untouched);
        await click('[data-spot="0"]');
        await click('.convoy-choice .btn:not(.btn-primary)');
      }
      await wait('.salvage-photo');
      await page.keyboard.press('Escape');
      assert.equal(await game(),untouched);
    }
    assert.deepEqual(errors,[]);
    console.log(lang,'convoy, return at 10:00 vs 10:01, no debit on cancellation OK');
  } catch(e) {
    await shot('error');
    console.error(errors);
    throw e;
  } finally { await page.close(); }
}

try {
  await run('fr',1280,720);
  await run('en',1920,1080);
} finally { await browser.close(); await server.close(); }
