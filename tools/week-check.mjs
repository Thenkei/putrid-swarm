// Run against a local Vite development server, with an isolated Chrome profile.
import { launch } from './browser.mjs';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const [url,dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const browser = await launch();
try {
  const page=await browser.newPage({viewport:{width:1366,height:768},locale:'fr-FR'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{for(const [k,v] of Object.entries({warned:'1',coach:'1',sound:'off',lang:'fr'})) localStorage.setItem('putrid-swarm.'+k,v)});
  await page.goto(url);
  await page.waitForFunction(()=>window.__app&&!window.__app.pendingScene&&!document.querySelector('.loading'),null,{timeout:90000});
  const shot=async label=>{if(dir) await page.screenshot({path:dir+'/'+label+'.png'})};
  const day=async id=>page.evaluate(async id=>{
    const {newGame}=await import('/src/core/game.ts');
    const {incidents}=await import('/src/core/week.ts');
    const {DayScene}=await import('/src/scenes/day.ts');
    const a=window.__app;
    a.state={...newGame(41),day:incidents[id],flags:{'week.version':1,['week.date.'+id]:incidents[id]}};
    a.swap(new DayScene(a));
  },id);
  await day('parcel');
  await page.mouse.move(350,550);
  await page.waitForTimeout(500);
  await shot('yard');
  await page.mouse.move(974,230);
  await page.waitForTimeout(550);
  await shot('yard-right');
  assert.equal(await page.evaluate(()=>window.__app.scene.view.look),undefined);
  for (const id of ['parcel','tow','visitor','fuse','tracks','toll','flood','rail']) {
    await day(id);
    await page.locator('[data-incident='+id+']').click();
    await page.locator('.week-picture').click();
    if(id==='parcel')await shot('parcel');
    await page.locator('[data-answer=help]').click();
    await page.locator('.week-close').click();
    await page.locator('[data-incident=log]').waitFor();
    assert.equal(await page.evaluate(id=>JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['week.answer.'+id],id),1);
  }
  await day('tracks');
  await page.locator('[data-incident=tracks]').click();
  await page.locator('.week-picture').click();
  await page.locator('[data-answer=help]').click();
  await page.locator('.week-close').click();
  await page.locator('[data-watch=open]').click();
  await shot('hedges');
  await page.locator('[data-rig=wire][data-sector=grange]').click();
  await page.locator('[data-watch=wire]').waitFor();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['watch.5']),2);
  await shot('hedges-set');
  for(const kind of ['mail','camper','herd','ambush']) {
    await page.evaluate(async kind=>{
      const a=window.__app;
      const {TravelScene}=await import('/src/scenes/travel.ts');
      a.swap(new TravelScene(a,{plate:'plate_drive_road',title:'La route',approach:kind,next:()=>{}}));
      a.scene.drive.elapsed=a.scene.drive.plan.seconds-1.6;
    },kind);
    await page.waitForTimeout(480);
    await shot(kind);
  }
  assert.equal(await page.evaluate(()=>performance.getEntriesByType('resource').some(e=>e.name.includes('/road/drive.ts'))),false);
  assert.deepEqual(errors,[]);
  console.log('Both pointer positions, eight decisions, saves and four painted approaches OK');
} finally { await browser.close(); }
