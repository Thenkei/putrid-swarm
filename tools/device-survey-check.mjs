// node --import tsx tools/device-survey-check.mjs [dev | URL | extracted game] [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { launch } from './browser.mjs';
import { NightSim } from '../src/core/night.ts';
import { newGame, startNight, concludeNight, startNextDay } from '../src/core/game.ts';
import { project } from '../src/render/projection.ts';

const [path = 'dev', dir] = process.argv.slice(2);
if (dir) await mkdir(dir, {recursive:true});
const host = '127.0.0.1';
const server = path === 'dev' ? await createServer({server:{host,port:4969,hmr:false,open:false}})
  : path.startsWith('http') ? null : await preview({build:{outDir:resolve(path)},preview:{host,port:0}});
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];
const key = 'putrid-swarm.save.v1';
const night = startNight(newGame(11)).value;
const sim = new NightSim(1, night.yard, 5);
for (let frame=0; frame<36000 && sim.outcome==='ongoing'; frame++) sim.step(1/60);
assert.notEqual(sim.outcome,'ongoing');
const second = startNextDay(concludeNight(night, sim));
const log = second.yard.devices.find(d => d.type === 'log');
assert.equal(second.lastNight.traps[log.id].sighting.targets, 6);
const start = { ...second, yard:{ ...second.yard, devices:second.yard.devices.map(d => d.id === 2 ? {...d,hp:30} : d) } };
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
  const undo = '[data-work=undo]';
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
  const hit = ({x,y}) => touch ? page.touchscreen.tap(x,y) : page.mouse.click(x,y);
  const panel = page.locator('dialog.device-survey');
  const ok = '.device-confirm';
  const inspect = async () => {
    await panel.waitFor();
    assert.equal(await panel.getAttribute('data-device'),String(log.id));
    assert.match(await page.locator('.device-note').innerText(),/6 (cibles|targets)/);
    assert.ok(await page.locator('.device-trace').isVisible());
    await same(before);
  };
  const fit = async () => {
    const bad = await panel.evaluate(d => [d,...d.querySelectorAll('button, .device-detail, footer, .device-tools')].filter(el => {
      const r=el.getBoundingClientRect();
      return r.width && (el.scrollWidth>el.clientWidth+1 || r.right>innerWidth+1 || r.x<0 ||
        (el.tagName==='BUTTON' && (r.width<44 || r.height<44)) || r.bottom>innerHeight+1);
    }).map(el=>[el.className || el.textContent,el.clientWidth,el.scrollWidth,el.getBoundingClientRect().bottom]));
    assert.deepEqual(bad,[],lang+' '+width+' '+JSON.stringify(bad));
  };
  await shot('desk');
  await hit(cell(log.x,log.y,-2));
  await inspect();
  await shot('record');
  await fit();
  await act('.device-trace');
  assert.match(await page.locator('.device-legend').innerText(),/10, 14/);
  await act('.device-zoom');
  await shot('routes');
  await press('Escape');
  await same(before);
  await act('.device-inspect-open');
  await inspect();
  await press('ArrowRight');
  assert.equal(await panel.getAttribute('data-device'),'11');
  assert.ok(await page.locator('.device-trace').isHidden());
  await press('ArrowLeft');
  await act('[data-action=move]');
  assert.ok(await page.locator(ok).isDisabled());
  const point = async (x,y) => {
    const rect=await panel.locator('canvas').boundingBox();
    const zoom=Math.min(rect.width/1210,rect.height/700);
    await hit({x:rect.x+rect.width/2+(x-y)*32*zoom,y:rect.y+rect.height/2+((x+y-21)*16+30)*zoom});
  };
  await point(10,16);
  await shot('occupied');
  assert.ok(await page.locator(ok).isDisabled());
  assert.match(await page.locator('.device-legend').innerText(),/10, 16/);
  await point(17,11);
  await shot('wagon');
  await fit();
  assert.match(await page.locator('.device-price .risk').innerText(),/Break|Wagon/);
  await same(before);
  await point(7,14);
  await fit();
  await shot('move');
  assert.match(await page.locator('.device-price').innerText(),/45/);
  await act('.device-arrows button:last-child');
  assert.match(await page.locator('.device-legend').innerText(),/8, 14/);
  await act('.device-zoom');
  await press('ArrowLeft');
  await act('[data-action=turn]');
  await shot('detail');
  await same(before);
  await act(ok);
  const after = await save();
  const moved = after.yard.devices.find(d=>d.type==='log');
  assert.deepEqual([moved.x,moved.y,moved.id,moved.facing],[7,14,before.yard.nextDeviceId,1-log.facing]);
  assert.equal(after.hoursLeft,before.hoursLeft-.75);
  assert.equal(after.inventory.wood,before.inventory.wood-1);
  await press('Control+z');
  await same(before);
  await press('Control+y');
  await same(after);
  await resume();
  assert.deepEqual((await save()).yard.devices,after.yard.devices);
  const fence = cell(6,16,-7);
  if (touch) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[fence]});
    await page.waitForTimeout(510);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await cdp.detach();
  } else {
    await page.mouse.move(fence.x,fence.y);
    await press('i');
  }
  await panel.waitFor();
  assert.equal(await panel.getAttribute('data-device'),'2');
  await act('[data-action=repair]');
  await shot('repair');
  await fit();
  await act(ok);
  assert.equal((await save()).yard.devices.find(d=>d.id===2).hp,140);
  await press('Control+z');
  await same(after);
  await act('.device-inspect-open');
  await act('[data-action=dismantle]');
  await same(after);
  await act(ok);
  assert.equal((await save()).yard.devices.length,after.yard.devices.length-1);
  await act(undo);
  await same(after);
  await hit(fence);
  assert.equal((await save()).yard.devices.find(d=>d.id===2).hp,140);
  assert.ok(await panel.isHidden());
  await page.close();
  console.log(lang,width,'last night, forecast, move, turn, cost, undo, reload and quick repair OK');
}
try {
  await visit(390,844,true,'fr');
  await visit(1280,720,false,'fr');
  await visit(844,390,true,'en');
  await visit(320,568,true,'en');
  await visit(480,320,true,'fr');
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
  await server?.close();
}
