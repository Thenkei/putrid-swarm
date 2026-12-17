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
  // Observe the actual draw call, not a flag. A press used to drop all the
  // foliage and the light immediately, even when the pointer never moved.
  await page.evaluate(async () => {
    const {sprite} = await import('/src/engine/assets.ts');
    const apple = sprite('orchard_fg_branch').img;
    const ctx = document.querySelector('#game').getContext('2d');
    const draw = ctx.drawImage;
    window.apple = [];
    ctx.drawImage = function (img,...args) {
      if (img === apple) window.apple.push([this.globalAlpha,this.getTransform().e]);
      return draw.call(this,img,...args);
    };
  });
  const sample = async () => {
    await page.evaluate(() => {window.apple = []});
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    return page.evaluate(() => window.apple.at(-1));
  };
  const still = await sample();
  assert.equal(still[0],1);
  await shot('yard');
  await page.mouse.down();
  await page.waitForTimeout(250);
  assert.deepEqual(await sample(),still);
  await shot('yard-held');
  await page.mouse.move(368,550,{steps:4});
  const moved = await sample();
  assert.ok(moved[1]>still[1] && moved[0]>0 && moved[0]<1);
  await page.mouse.up();
  assert.deepEqual(await sample(),moved);
  await page.mouse.wheel(0,-100);
  await page.waitForFunction(()=>window.__app.scene.view.zoom>=.75);
  assert.equal(await sample(),undefined);
  await shot('yard-zoom');
  await page.mouse.wheel(0,-450);
  await page.waitForFunction(()=>window.__app.scene.view.zoom>=1.2);
  assert.equal(await sample(),undefined);
  await shot('yard-close');
  await day('parcel');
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
