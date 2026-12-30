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
  const day=async (id,stock={})=>page.evaluate(async ({id,stock})=>{
    const {newGame}=await import('/src/core/game.ts');
    const {incidents}=await import('/src/core/week.ts');
    const {DayScene}=await import('/src/scenes/day.ts');
    const a=window.__app;
    const game=newGame(41);
    a.state={...game,inventory:{...game.inventory,...stock},day:incidents[id],flags:{'week.version':1,['week.date.'+id]:incidents[id]}};
    a.swap(new DayScene(a));
    a.ui.querySelector('.yard-home').click();
  },{id,stock});
  await day('parcel');
  // Start the pan in the wide view. The default desktop framing crops the foreground branches.
  await page.locator('.yard-home').click();
  await page.evaluate(async () => {
    const {YARD_OVERVIEW} = await import('/src/render/yard-depth.ts');
    window.__app.scene.zoom = YARD_OVERVIEW;
  });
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
  // The picture glides to a notch of the wheel: the branches leave on the way.
  await page.waitForFunction(()=>window.__app.scene.view.zoom>=.75&&!window.__app.scene.glide);
  assert.equal(await sample(),undefined);
  await shot('yard-zoom');
  await page.mouse.wheel(0,-450);
  await page.waitForFunction(()=>window.__app.scene.view.zoom>=1.2&&!window.__app.scene.glide);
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
  await day('flood',{wire:0});
  await page.locator('[data-watch=open]').click();
  await page.locator('[data-tool=chimes]').click();
  assert.match(await page.locator('.watch-warning').innerText(),/matériel/i);
  assert.equal(await page.locator('.watch-pin:enabled').count(),0);
  await page.keyboard.press('Escape');
  await page.locator('.watch-paper').waitFor({state:'detached'});

  // Move a paid rig after the flood has diverted the leading four dogs.
  await day('flood');
  await page.locator('[data-watch=open]').click();
  await page.locator('[data-tool=chimes]').click();
  const barn = page.locator('[data-rig=chimes][data-sector=grange]');
  // Tracks identify the hedge and the animal, even when the size of the pack changes.
  const checkTracks = async () => {
    assert.equal(await barn.textContent(),'Grange');
    assert.equal(await barn.getAttribute('aria-label'),'Carillon · Grange · Chiens');
    assert.doesNotMatch(await page.locator('.watch-paper p').innerText(),/passages prévus|éclairez/i);
  };
  await checkTracks();
  await barn.click();
  await page.locator('[data-watch=chimes]').waitFor();
  await page.locator('[data-incident=flood]').click();
  await page.locator('.week-picture').click();
  await page.locator('[data-answer=keep]').click();
  await page.locator('.week-close').click();
  await page.locator('[data-incident=log]').waitFor();
  await page.locator('[data-watch=chimes]').click();
  await checkTracks();
  await page.locator('.watch-undo').click();
  await page.locator('[data-watch=open]').click();
  await page.locator('[data-tool=chimes]').click();
  await page.locator('[data-rig=chimes][data-sector=arriere]').click();
  await page.locator('[data-watch=chimes]').waitFor();
  const afterFlood=await page.evaluate(()=>JSON.parse(localStorage.getItem('putrid-swarm.save.v1')));
  assert.equal(afterFlood.flags['week.answer.flood'],2);
  assert.equal(afterFlood.flags['watch.6'],7);
  assert.deepEqual([afterFlood.inventory.wood,afterFlood.inventory.scrap,afterFlood.inventory.wire,afterFlood.hoursLeft],[12,4,2,11.75]);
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
  await page.evaluate(async () => {
    const {startNight}=await import('/src/core/game.ts');
    const {NightScene}=await import('/src/scenes/night.ts');
    const a=window.__app;
    a.state=startNight(a.state).value;
    a.swap(new NightScene(a));
  });
  const rigLine = page.locator('.trap-auto').getByText(/Fil à ressort · 3\/3/);
  await page.keyboard.press('Digit2');
  await rigLine.waitFor({timeout:5000});
  await shot('hedge-night');
  await page.keyboard.press('Digit4');
  await rigLine.waitFor({state:'hidden',timeout:3000});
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
