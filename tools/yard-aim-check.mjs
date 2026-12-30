// node --import tsx tools/yard-aim-check.mjs [dev | URL | extracted game] [screenshots] [mouse]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { launch } from './browser.mjs';
import { newGame } from '../src/core/game.ts';
import { project } from '../src/render/projection.ts';

const [path = 'dev', dir, mode] = process.argv.slice(2);
if (dir) await mkdir(dir, {recursive:true});
const host = '127.0.0.1';
const server = path === 'dev' ? await createServer({server:{host,port:4971,hmr:false,open:false}})
  : path.startsWith('http') ? null : await preview({build:{outDir:resolve(path)},preview:{host,port:0}});
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];
const key = 'putrid-swarm.save.v1';
const base = newGame(11);
const start = { ...base, day:2, yard:{ ...base.yard, devices:base.yard.devices.map(d =>
  d.id === 10 ? d : {...d,hp:30}) } };
async function visit(width,height,lang,full,touch=true) {
  const page = await browser.newPage({ viewport:{width,height}, hasTouch:touch, isMobile:touch,
    reducedMotion:lang==='fr'?'reduce':'no-preference' });
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(9000);
  const tap = selector => page.locator(selector).tap();
  const shot = async name => {
    if (!dir) return;
    await page.waitForTimeout(100);
    await page.screenshot({path:dir+'/'+lang+'-'+width+'-'+name+'.png'});
  };
  const save = () => page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  await page.addInitScript(({key,lang,start})=>{
    localStorage.setItem(key,JSON.stringify(start));
    for (const [k,v] of Object.entries({lang,coach:'1',sound:'off',warned:'1'})) localStorage.setItem('putrid-swarm.'+k,v);
  },{key,lang,start});
  await page.goto(url);
  if (touch) await tap('.gate button');
  await page.locator('[data-menu-item=continue]').click();
  await page.locator('.yard-frame').waitFor();
  await page.waitForTimeout(420);
  const before = await save();
  const unchanged = async () => assert.deepEqual(await save(),before);
  const box = await page.locator('#game').boundingBox();
  const field = await page.locator('.yard-frame').boundingBox();
  const desktop = await page.locator('.yard-desktop').count() > 0;
  const view = desktop
    ? {x:0,y:0,w:1280,h:720,zoom:.78} : {x:12,y:56,w:1256,h:652,zoom:.69};
  const cell = (x,y,dy=0,rot=0) => {
    const p = project({...view,cx:11,cy:11,rot},x+.5,y+.5);
    return {x:box.x+p.x*box.width/1280,y:box.y+(p.y+dy)*box.height/720,id:1};
  };
  const cdp = await page.context().newCDPSession(page);
  const send = (type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  const press = p=>send('touchStart',p);
  const slide = p=>send('touchMove',p);
  const lift = ()=>send('touchEnd');
  const shift = (p,x,y)=>({...p,x:p.x+x,y:p.y+y});
  const undo = async () => {await page.keyboard.press('Control+z');await unchanged()};
  const aim = async (x,y,rot=0) => {
    const selector='.yard-loupe[data-cell="'+x+','+y+'"]';
    await page.locator(selector).waitFor({timeout:2600});
    const r=await page.locator(selector).boundingBox();
    assert.ok(r.x>=-1&&r.y>=-1&&r.x+r.width<=width+1&&r.y+r.height<=height+1,'Loupe outside screen '+width+JSON.stringify(r));
    // The full-width yard extends under the drawers. Check the actual projected diamond.
    const tile=cell(x,y,0,rot), next=cell(x+1,y,0,rot);
    const dx=Math.abs(tile.x-next.x), dy=Math.abs(tile.y-next.y);
    assert.ok(r.x>=tile.x+dx||r.y>=tile.y+dy||r.x+r.width<=tile.x-dx||r.y+r.height<=tile.y-dy,
      'Magnifier covers the aimed tile '+JSON.stringify([tile,r]));
    const readout=await page.locator('.info-card').boundingBox();
    assert.ok(r.x+r.width<=readout.x+1 || readout.x+readout.width<=r.x+1 || readout.y+readout.height<=r.y+1,'Covered quote '+JSON.stringify([readout,r]));
    const prices=await page.locator('.info-card .plan-price').all();
    assert.ok(prices.length,'No quote for aimed tile');
    for (const line of prices) {
      const price=await line.boundingBox();
      assert.ok(price.y>=readout.y-1&&price.y+price.height<=readout.y+readout.height+1,'Clipped quote');
    }
    const image=await page.locator(selector+' canvas').boundingBox();
    assert.ok(image.height>64, 'Close view readable');
  };
  const inspect = async id => {
    await page.locator('dialog.device-survey[data-device="'+id+'"]').waitFor();
    assert.equal(await page.locator('.yard-loupe').count(),0);
    await unchanged();
    await page.keyboard.press('Escape');
    await page.locator('dialog.device-survey').waitFor({state:'hidden'});
  };
  const spikes=cell(10,16,-2);
  if (!touch) {
    const near=shift(spikes,-6,-3), far=shift(spikes,-10,-5);
    await page.mouse.move(far.x,far.y);
    assert.match(await page.locator('.info-card').innerText(),/palissade/i);
    await page.mouse.move(near.x,near.y);
    assert.match(await page.locator('.info-card').innerText(),/pieux/i);
    await page.keyboard.down('Shift');
    await page.mouse.down();
    await page.mouse.move(far.x,far.y);
    await page.mouse.up();
    await page.keyboard.up('Shift');
    const fixed=await save();
    assert.equal(fixed.yard.devices.find(d=>d.id===1).hp,90);
    assert.equal(fixed.yard.devices.find(d=>d.id===5).hp,30);
    await undo();
    await page.close();
    console.log('Mouse jitter over neighbouring fence repairs only the pressed trap');
    return;
  }
  // Reach the barn stakes by their ground tile, before opening the repair tools.
  const barn=before.yard.devices.find(d=>d.id===11);
  await press(cell(barn.x,barn.y,-2));
  await aim(barn.x,barn.y);
  await shot('barn');
  await lift();
  await inspect(barn.id);
  // Shift on the initial press requests a repair. A slight drift must not repair the fence.
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[spikes],modifiers:8});
  await slide(shift(spikes,-3,-2));
  await lift();
  const fixed=await save();
  assert.equal(fixed.yard.devices.find(d=>d.id===1).hp,90);
  assert.equal(fixed.yard.devices.find(d=>d.id===5).hp,30);
  await undo();
  await page.waitForTimeout(200);
  await press(spikes);
  await aim(10,16);
  await shot('spikes');
  assert.ok(await page.locator('.info-card .cost').isVisible());
  await slide(shift(spikes,26,13));
  await aim(11,16);
  await shot('next');
  await lift();
  await inspect(6);
  const bin='.tool-row:not(.undo-build) button:first-child';
  if (desktop) await tap('.yard-home');
  await tap(bin);
  await press(spikes);
  await aim(10,16);
  await slide(shift(spikes,-26,-13));
  await aim(9,16);
  await lift();
  await page.locator('dialog.device-survey[data-mode=dismantle][data-device="5"]').waitFor();
  await shot('salvage');
  await unchanged();
  await tap('.device-confirm');
  const removed=await save();
  assert.deepEqual(removed.yard.devices,before.yard.devices.filter(d=>d.id!==5));
  await undo();
  const plot=cell(7,14);
  for (const i of full ? [1,2,3,4,5,6,7] : [1]) {
    const card='.dev-card[aria-keyshortcuts="'+i+'"]';
    if (!await page.locator(card).evaluate(b=>b.classList.contains('sel'))) await tap(card);
    await press(plot);
    await aim(7,14);
    await slide(shift(plot,26,13));
    await aim(8,14);
    await shot('build-'+i);
    await unchanged();
    await lift();
    const placed=await save();
    const last=placed.yard.devices.at(-1);
    assert.deepEqual([last.x,last.y,last.type,placed.yard.devices.length],
      [8,14,['fence','spikes','net','log','barrier','horn','floodlight'][i-1],before.yard.devices.length+1]);
    await undo();
  }
  if (full) {
    await tap('.dev-card[aria-keyshortcuts="4"]');
    await press(spikes);
    await aim(10,16);
    assert.ok(await page.locator('.yard-loupe.risk').isVisible());
    await lift();
    await unchanged();
    await press(cell(17,11));
    await aim(17,11);
    await shot('wagon');
    assert.equal(await page.locator('#toast .toast').count(),0, 'No stale rejection over the new preview');
    assert.doesNotMatch(await page.locator('.info-card').innerText(),/Break|Wagon/);
    assert.ok(await page.locator('.yard-loupe:not(.risk)').isVisible());
    await page.keyboard.press('Escape');
    await lift();
    await unchanged();
    await tap('.view-tools button:first-child');
    const rear = cell(7,14,0,1);
    await press(rear);
    await aim(7,14,1);
    await slide(shift(rear,-26,-13));
    await aim(8,14,1);
    await shot('rear');
    await lift();
    const last=(await save()).yard.devices.at(-1);
    assert.deepEqual([last.x,last.y,last.type],[8,14,'log']);
    await undo();
    await tap('.view-tools button:first-child');
  }
  if (await page.locator('.dev-card.sel').count()===0) await tap('.dev-card[aria-keyshortcuts="2"]');
  await press(plot);
  await aim(7,14);
  await slide({...plot,y:field.y+field.height+14});
  await page.locator('.yard-loupe.outside').waitFor();
  await shot('cancel');
  await lift();
  await unchanged();
  await press(plot);
  await aim(7,14);
  const second={...shift(plot,52,0),id:2};
  await send('touchStart',plot,second);
  await send('touchMove',plot,shift(second,20,0));
  await lift();
  assert.equal(await page.locator('.yard-loupe').count(),0);
  await unchanged();
  await page.close();
  console.log(lang,width,'tap drift, neighbours, wagon, salvage, build, cancel and pinch OK');
}
try {
  await visit(1280,720,'fr',false,false);
  if (mode!=='mouse') {
    await visit(1280,720,'fr',false);
    await visit(390,844,'fr',true);
    await visit(844,390,'en',false);
    await visit(320,568,'en',false);
    await visit(480,320,'fr',false);
    await visit(768,1024,'fr',false);
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
  await server?.close();
}
