// node --import tsx tools/night-resume-check.mjs [dev | URL | extracted game] [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { LOCATIONS } from '../src/core/data/locations.ts';
import { newGame } from '../src/core/game.ts';
import { launch } from './browser.mjs';

const [path = 'dev', dir] = process.argv.slice(2);
if (dir) await mkdir(dir, {recursive:true});
const host = '127.0.0.1';
const server = path === 'dev' ? await createServer({ server: { host, port: 4978, hmr:false, open:false } })
  : path.startsWith('http') ? null : await preview({ build: { outDir: resolve(path) }, preview: { host, port: 0 } });
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const key = 'putrid-swarm.save.v1';
const errors = [];

async function run(lang, width, height) {
  const page = await browser.newPage({viewport:{width,height}, reducedMotion:lang==='en'?'reduce':'no-preference'});
  page.setDefaultTimeout(12000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if(m.text().includes('[app] frame failed')) errors.push(m.text()); });
  const click = q => page.locator(q).click();
  const press = k => page.keyboard.press(k);
  const wait = q => page.locator(q).waitFor();
  const save = () => page.evaluate(k => localStorage.getItem(k),key);
  const shot = async label => {
    await page.waitForTimeout(300);
    if(dir) await page.screenshot({path:dir+'/'+lang+'-'+label+'.png'});
  };
  const title = '[data-menu-item=continue]';
  const desk = '.night-top .icon-btn';
  const leave = '.pause button:last-child';
  const confirm = '.pause[aria-describedby] .btn-primary:focus';
  const dusk = '.night-restart';
  const spent = lang==='fr'?'Mob utilisée':'Moped spent';
  const late = {...newGame(11), day:2, hoursLeft:0, flags:{'epic.moped':1,'crossbow:found':1,'crossbow:shot':2,'beat:crossbow':1}};
  late.locations.garage.searched = [LOCATIONS.garage.spots.findIndex(spot=>spot.key==='crossbow')];
  try {
    await page.addInitScript(({key,late,lang})=>{
      if(!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(late));
      for(const [k,v] of Object.entries({warned:'1',sound:'off',coach:'1',lang})) localStorage.setItem('putrid-swarm.'+k,v);
    },{key,late,lang});
    await page.goto(url);
    await wait(title);
    assert.match(await page.locator('.crt-note').textContent(),/19:00/);
    const demo = (await page.locator('.crt-version').innerText()).toLowerCase().includes('demo');
    await click(title);
    await wait('.yard-desk');
    await click('.day-actions > button:last-child');
    await wait('.nightfall');
    assert.equal(await page.locator('.nightfall button').count(),1);
    await click('.nightfall button');
    await click('.epic-launch:not(.epic-crossbow)');
    await wait('.epic-launched');
    const before = await save();
    const night = JSON.parse(before);
    assert.equal(night.phase,'night');
    assert.equal(night.flags['epic.spent'],1);
    assert.equal(night.checkpoints.find(p=>p.moment==='night').state.flags['epic.spent'],undefined);
    await press('Escape');
    await page.locator(leave).dblclick();
    await wait(confirm);
    assert.ok((await page.locator('.pause-confirm').innerText()).includes(spent));
    assert.match(await page.locator('.pause-reason').innerText(),/21:00/);
    await shot('confirm');
    assert.equal(await save(),before);
    await press('Escape');
    await page.locator('.pause').waitFor({state:'detached'});
    await click(desk);
    await press('Shift+Tab');
    await press('Enter');
    await wait(confirm);
    await press(lang==='fr'?'ArrowRight':'Tab');
    await press('Enter');
    await wait(title);
    assert.equal(await save(),before);
    assert.equal(await page.locator('.crt-note').textContent(),(lang==='fr'?'Début de la nuit ':'Start of night ')+'2 · 21:00');
    await shot('title');
    await click('[data-menu-item=rewind]');
    await wait('.rewind-print');
    assert.equal(await page.locator('.rewind-list [data-moment=night] time').textContent(),'21:00');
    assert.ok((await page.locator('.rewind-state').innerText()).includes(spent));
    await press('Escape');
    await click(title);
    await wait(dusk+' .btn-primary:focus');
    assert.match(await page.locator('.night-restart h1').innerText(),/21:00/);
    const summary = await page.locator('.restart-state').innerText();
    assert.ok(summary.includes(spent),summary);
    assert.match(summary,lang==='fr'?/1 carreau\b/:/1 bolt\b/);
    await shot('dusk');
    await press('Escape');
    await wait(title);
    assert.equal(await save(),before);
    await page.reload();
    await wait(title);
    await press('Enter');
    await wait(dusk+' .btn-primary:focus');
    await press(lang==='fr'?'Tab':'ArrowRight');
    await wait(dusk+' button:last-child:focus');
    await press('Space');
    await wait('.yard-desk');
    await shot('yard');
    assert.equal(await save(),before,'Inspecting the yard must leave dusk and history untouched');
    await page.reload();
    await click(title);
    await wait(dusk);
    if(lang==='fr') await press('Enter');
    else await click(dusk+' .btn-primary');
    await wait(desk);
    assert.equal(await page.locator('.epic-launch:not(.epic-crossbow)').count(),0);
    assert.equal(await save(),before);
    await shot('restart');
    await press('KeyP');
    await click(leave);
    await wait(confirm);
    await press('Enter');
    await page.locator('.pause').waitFor({state:'detached'});
    assert.equal(await save(),before);
    if (lang === 'en' && demo) {
      // The desktop demo ends at the orchard, even if the player imports a later night.
      const later = JSON.stringify({...night,day:3});
      await page.evaluate(([key,raw])=>localStorage.setItem(key,raw),[key,later]);
      await page.reload();
      await click(title);
      await wait('.demo-end');
      assert.equal(await save(),later);
    }
    console.log(lang,width+'x'+height,'OK — evening, moped, pause, abandon, Continue, yard, reload, restart');
  } catch(e) {
    await shot('failure');
    throw e;
  } finally { await page.close(); }
}

try {
  await run('fr',1280,720);
  await run('en',1920,1080);
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
  await server?.close();
}
