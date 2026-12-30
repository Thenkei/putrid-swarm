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
async function visit(width,height,lang) {
  const page = await browser.newPage({ viewport:{width,height}, reducedMotion:lang==='en'?'reduce':'no-preference' });
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(9000);
  const act = selector => page.locator(selector).click();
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
    if(lang==='en') localStorage.setItem('putrid-swarm.bindings.v1', JSON.stringify({
      flip:{ key:'J', legend:'J' }, rotate:{ key:'K', legend:'K' },
    }));
    for (const [k,v] of Object.entries({lang,coach:'1',sound:'off',warned:'1'})) localStorage.setItem('putrid-swarm.'+k,v);
  },{key,lang,start});
  const resume = async () => {
    if (page.url().startsWith('http')) await page.reload({timeout:60000}); else await page.goto(url, {timeout:60000});
    await act('[data-menu-item=continue]');
    await page.locator('.yard-desktop .topbar').waitFor();
    await page.waitForTimeout(420);
  };
  await resume();
  const before = await save();
  const box = await page.locator('#game').boundingBox();
  const cell = (x,y,dy=0) => {
    const p = project({x:0,y:0,w:1280,h:720,cx:11,cy:11,rot:0,zoom:.78},x+.5,y+.5);
    return {x:box.x+p.x*box.width/1280,y:box.y+(p.y+dy)*box.height/720,id:1};
  };
  const hit = ({x,y}) => page.mouse.click(x,y);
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
  assert.equal(await page.locator('.device-forecast').count(),0);
  const [flip, rotate] = lang === 'en' ? ['J', 'K'] : ['R', 'F'];
  assert.equal(await panel.locator('.device-tools [aria-keyshortcuts]').getAttribute('aria-keyshortcuts'),flip);
  assert.equal(await panel.locator('[data-action=turn]').getAttribute('aria-keyshortcuts'),rotate);
  await page.keyboard.down('F1');
  const shortcuts = await page.locator('.key-guide kbd').allTextContents();
  assert.ok(shortcuts.includes(flip) && shortcuts.includes(rotate), 'inspector guide follows the yard bindings');
  await page.keyboard.up('F1');
  if (rotate !== 'F') {
    await press('f');
    assert.equal(await panel.getAttribute('data-mode'),'inspect','old turn key is inactive');
  }
  await press(rotate.toLowerCase());
  assert.equal(await panel.getAttribute('data-mode'),'turn');
  await press(rotate.toLowerCase());
  assert.equal(await panel.getAttribute('data-mode'),'inspect');
  await act('.device-trace');
  assert.match(await page.locator('.device-legend').innerText(),/Hier|Last night/);
  await act('.device-trace');
  assert.match(await page.locator('.device-legend').innerText(),/10, 14/);
  await act('.device-zoom');
  await shot('wide');
  await press('Escape');
  await same(before);
  await hit(cell(log.x,log.y,-2));
  await inspect();
  await press('ArrowRight');
  assert.equal(await panel.getAttribute('data-device'),'11');
  assert.ok(await page.locator('.device-trace').isHidden());
  await press('ArrowLeft');
  await act('[data-action=move]');
  assert.ok(await page.locator(ok).isDisabled());
  // Right moves one tile west from the flipped camera, east from the original one.
  if (flip !== 'R') {
    await press('r');
    await press('ArrowRight');
    assert.match(await page.locator('.device-legend').innerText(),/11, 14/, 'old camera key is inactive');
    await press('ArrowLeft');
  }
  await press(flip.toLowerCase());
  await press('ArrowRight');
  assert.match(await page.locator('.device-legend').innerText(),/9, 14/);
  await press(flip.toLowerCase());
  await press('ArrowRight');
  assert.match(await page.locator('.device-legend').innerText(),/10, 14/);
  await same(before);
  const point = async (x,y) => {
    const rect=await panel.locator('canvas').boundingBox();
    const zoom=Math.min(rect.width/1210,rect.height/700);
    await hit({x:rect.x+rect.width/2+(x-y)*32*zoom,y:rect.y+rect.height/2+((x+y-21)*16+30)*zoom});
  };
  // The tile under the pointer answers before it is chosen, a free one and a taken one, and nothing is decided by it.
  const over = async (x,y) => {
    const rect=await panel.locator('canvas').boundingBox();
    const zoom=Math.min(rect.width/1210,rect.height/700);
    await page.mouse.move(rect.x+rect.width/2+(x-y)*32*zoom,rect.y+rect.height/2+((x+y-21)*16+30)*zoom);
    await page.waitForTimeout(120);
    return panel.locator('canvas').evaluate(c => c.toDataURL());
  };
  const away = async () => { await page.mouse.move(2,2); await page.waitForTimeout(120); return panel.locator('canvas').evaluate(c => c.toDataURL()); };
  await page.waitForTimeout(700);
  const still = await away();
  const free = await over(7,14);
  await shot('over-free');
  const taken = await over(10,16);
  await shot('over-taken');
  assert.equal(new Set([still,free,taken]).size,3,'the tile under the pointer says nothing');
  assert.equal(await away(),still,'the pointer leaves a mark behind');
  assert.match(await page.locator('.device-legend').innerText(),/10, 14/);
  assert.ok(await page.locator(ok).isDisabled());
  await point(10,16);
  await shot('occupied');
  assert.ok(await page.locator(ok).isDisabled());
  assert.match(await page.locator('.device-legend').innerText(),/10, 16/);
  await point(17,11);
  await shot('wagon');
  await fit();
  assert.match(await page.locator('.device-legend').innerText(),/17, 11/);
  assert.ok(await page.locator(ok).isEnabled());
  const drivewayPrice = await page.locator('.device-price').innerText();
  assert.doesNotMatch(await panel.innerText(),/Break|Wagon/i);
  await same(before);
  await point(7,14);
  await fit();
  await shot('move');
  assert.match(await page.locator('.device-price').innerText(),/45/);
  assert.equal(await page.locator('.device-price').innerText(),drivewayPrice);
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
  await page.mouse.move(fence.x,fence.y);
  await hit(fence);
  await panel.waitFor();
  assert.equal(await panel.getAttribute('data-device'),'2');
  await act('[data-action=repair]');
  await shot('repair');
  await fit();
  await act(ok);
  assert.equal((await save()).yard.devices.find(d=>d.id===2).hp,140);
  await press('Control+z');
  await same(after);
  await hit(fence);
  await act('[data-action=dismantle]');
  await same(after);
  await act(ok);
  assert.equal((await save()).yard.devices.length,after.yard.devices.length-1);
  await act(undo);
  await same(after);
  await page.keyboard.down('Shift');
  await hit(fence);
  await page.keyboard.up('Shift');
  assert.equal((await save()).yard.devices.find(d=>d.id===2).hp,140);
  assert.ok(await panel.isHidden());
  await page.close();
  console.log(lang,width,'last night, footprints, move, turn, cost, undo, reload and quick repair OK');
}
try {
  await visit(1280,720,'fr');
  await visit(1920,1080,'en');
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
  await server?.close();
}
