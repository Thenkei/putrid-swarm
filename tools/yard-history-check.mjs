// node --import tsx tools/yard-history-check.mjs [dev | URL | extracted game] [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { launch } from './browser.mjs';
import { newGame } from '../src/core/game.ts';
import { project } from '../src/render/projection.ts';

const [path = 'dev', dir] = process.argv.slice(2);
if (dir) await mkdir(dir, {recursive:true});
const host = '127.0.0.1';
const server = path === 'dev' ? await createServer({server:{host,port:4967,hmr:false,open:false}})
  : path.startsWith('http') ? null : await preview({build:{outDir:resolve(path)},preview:{host,port:0}});
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];
const key = 'putrid-swarm.save.v1';
const base = newGame(11);
const start = { ...base, day:2, inventory:{...base.inventory,wood:15,scrap:9}, yard:{ ...base.yard, houseHp:69,
  barricades:{ ...base.yard.barricades, portail:{hp:120,level:0} }, nextDeviceId:3, devices:[
    {type:'spikes',hp:30,id:1,facing:0,x:7,y:16,builtDay:1,broken:false},
    {type:'log',hp:0,id:2,facing:1,x:4,y:14,builtDay:1,broken:true},
  ] } };

async function visit(width,height,touch,lang) {
  const page = await browser.newPage({ viewport:{width,height}, hasTouch:touch, isMobile:touch, reducedMotion:touch?'reduce':'no-preference' });
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(9000);
  const act = selector => touch ? page.locator(selector).tap() : page.locator(selector).click();
  const press = name => page.keyboard.press(name);
  const shot = async name => {
    if (!dir) return;
    await page.waitForTimeout(140);
    await page.screenshot({path:dir+'/'+lang+'-'+width+'-'+name+'.png'});
  };
  const undo = '[data-work=undo]', redo = '[data-work=redo]';
  const save = () => page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  const same = async before => assert.deepEqual(await save(),before);
  await page.addInitScript(({key,lang,start})=>{
    if(!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(start));
    for (const [k,v] of Object.entries({lang,coach:'1',sound:'off',warned:'1'})) localStorage.setItem('putrid-swarm.'+k,v);
  },{key,lang,start});
  const resume = async () => {
    if (page.url().startsWith('http')) await page.reload(); else await page.goto(url);
    if(touch) await act('.gate button');
    await act('[data-menu-item=continue]');
    await page.locator(undo).waitFor();
    await page.waitForTimeout(420);
  };
  await resume();
  const before = await save();
  const box = await page.locator('#game').boundingBox();
  const cell = (x,y,dy=0) => {
    const p = project({x:292,y:56,w:976,h:652,cx:11,cy:11,rot:0,zoom:.69},x+.5,y+.5);
    return {x:box.x+p.x*box.width/1280,y:box.y+(p.y+dy)*box.height/720,id:1};
  };
  const drag = async (from,to) => {
    if (!touch) {
      await page.mouse.move(from.x,from.y);
      await page.mouse.down();
      await page.mouse.move(to.x,to.y,{steps:8});
      await page.mouse.up();
      return;
    }
    const cdp = await page.context().newCDPSession(page);
    const send = (type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
    await send('touchStart',from);
    for(let i=1;i<=8;i++) await send('touchMove',{x:from.x+(to.x-from.x)*i/8,y:from.y+(to.y-from.y)*i/8,id:1});
    await send('touchEnd');
    await cdp.detach();
  };
  const spikes = cell(7,16,-2);
  const hit = () => touch ? page.touchscreen.tap(spikes.x,spikes.y) : page.mouse.click(spikes.x,spikes.y);
  const bin = '.tool-row:not(.undo-build) button:first-child';
  await act(bin);
  await drag({...spikes,x:spikes.x+75},spikes);
  await same(before);
  assert.ok(await page.locator(undo).isDisabled());
  // The very first tap after the swipe must recenter the view.
  // If a browser swallows it, the old spot below would now open the kitchen.
  await act('.yard-recenter');
  await act(bin);
  await page.locator('.yard-free').waitFor({state:'hidden'});
  await shot('aim');
  await hit();
  const repaired = await save();
  assert.equal(repaired.hoursLeft,11.75);
  assert.equal(repaired.yard.devices[0].hp,90);
  assert.equal(repaired.inventory.scrap,before.inventory.scrap-1);
  assert.match(await page.locator(undo).getAttribute('title'),/07:00.*\+1/);
  await shot('repaired');
  await act(bin);
  await hit();
  const removed = await save();
  assert.deepEqual(removed.yard.devices.map(d=>d.id),[2]);
  assert.match(await page.locator(undo).getAttribute('title'),/07:15.*−1/);
  await act(undo);
  await same(repaired);
  const confirmation = await page.locator('#toast .toast').boundingBox();
  assert.ok(confirmation && (confirmation.y + confirmation.height < spikes.y - 20 || confirmation.y > spikes.y + 20),
    'The message leaves the restored defense visible');
  await shot('restored');
  await act(undo);
  await same(before);
  await act(redo);
  await same(repaired);
  await act(redo);
  await same(removed);
  await press('Control+z');
  await same(repaired);
  await press('Backspace');
  await same(before);
  await press('Control+Shift+z');
  await same(repaired);
  await press('Control+y');
  await same(removed);
  await press('Backspace');
  await press('Backspace');
  await same(before);
  await act(bin);
  // One old trap interrupts the fence. Undo must leave it exactly where it was.
  await act('.dev-card[title="1"]');
  await drag(cell(4,16),cell(10,16));
  const row = await save();
  const posts = row.yard.devices.slice(2);
  assert.deepEqual(posts.map(d=>[d.x,d.y]),[4,5,6,8,9,10].map(x=>[x,16]));
  assert.match(await page.locator(undo).getAttribute('title'),/× 6/);
  assert.equal(await page.locator('.topbar [data-resource=wood]').getAttribute('data-delta'),'−6');
  assert.equal(await page.locator('#toast .toast').count(),0);
  assert.ok(await page.locator(redo).isDisabled());
  await shot('row');
  await act(undo);
  await same(before);
  await act(redo);
  await same(row);
  await shot('rebuilt');
  await press('Escape');
  if(!touch) {
    await page.mouse.move(spikes.x,spikes.y);
    await press('f');
    assert.equal((await save()).yard.devices[0].facing,1);
    await press('Control+z');
    await same(row);
  }
  await act('[data-door=portail] .icon-btn');
  const gate = await save();
  assert.deepEqual(gate.yard.barricades.portail,{level:0,hp:160});
  await act('[data-door=portail] .icon-btn');
  const upgraded = await save();
  assert.deepEqual(upgraded.yard.barricades.portail,{level:1,hp:280});
  await act('.house-repair .icon-btn');
  const house = await save();
  assert.equal(house.yard.houseHp,84);
  for (const state of [upgraded,gate,row]) { await press('Backspace'); await same(state); }
  for (const state of [gate,upgraded,house]) { await press('Control+y'); await same(state); }
  await act('.tool-row button.btn-alert');
  const batch = await save();
  assert.ok(!batch.yard.devices[1].broken);
  await act('.repairs-open');
  await press('Control+z');
  await same(batch);
  await act('.repair-add');
  await act('.repair-accept');
  const survey = await save();
  assert.ok(survey.hoursLeft<batch.hoursLeft);
  await act(undo);
  await same(batch);
  await act(undo);
  await same(house);
  await act(redo);
  await same(batch);
  await act(redo);
  await same(survey);
  await shot('survey');
  await resume();
  await same(survey);
  assert.ok(await page.locator(redo).isDisabled());
  await act(undo);
  const single = await save();
  assert.deepEqual(single.yard.devices,survey.yard.devices.slice(0,-1));
  assert.equal(single.inventory.wood,survey.inventory.wood+1);
  await act(redo);
  await same(survey);
  await page.close();
  console.log(lang,width,'pan, repair, salvage, row, doors, house, batch, survey, shortcuts and reload OK');
}

try {
  await visit(390,844,true,'fr');
  await visit(1280,720,false,'en');
  await visit(844,390,true,'fr');
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
  await server?.close();
}
