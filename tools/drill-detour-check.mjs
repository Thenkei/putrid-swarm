// node --import tsx tools/drill-detour-check.mjs [dev | URL | extracted game] [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { newCampaign } from '../src/core/game.ts';
import { build } from '../src/core/yard.ts';
import { cameraView } from '../src/render/projection.ts';
import { launch } from './browser.mjs';

const [path = 'dev', dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const host = '127.0.0.1';
const server = path === 'dev' ? await createServer({server:{host,port:4957,hmr:false,open:false}})
  : path.startsWith('http') ? null : await preview({build:{outDir:resolve(path)},preview:{host,port:0}});
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const key = 'putrid-swarm.save.v1';
const game = newCampaign(51);
let state = {...game,inventory:{...game.inventory,wood:50,springs:20,scrap:20},yard:{...game.yard,devices:[]}};
function place(type,x,y) {
  const built = build(state,type,x,y);
  if (!built.ok) throw Error(built.error.code);
  state = built.value;
  return state.yard.devices.at(-1).id;
}
// Only the barn remains accessible from the gate. The one useful log is on page two.
for (const [x,y] of [[10,14],[11,13],[9,13]]) place('fence',x,y);
for (let y=7; y<=12; y++) place('barrier',18,y);
const log = place('log',14,13);
try {
  const page = await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  const click = q => page.locator(q).click();
  const press = k => page.keyboard.press(k);
  const phase = value => page.locator('.yard-drill[data-phase='+value+']').waitFor();
  const snapshot = () => page.evaluate(k=>localStorage.getItem(k),key);
  const shot = async name=>{if(dir) await page.screenshot({path:dir+'/fr-'+name+'.png'});};
  const drill = page.locator('.yard-drill');
  const current = async (side,phase) => {
    assert.equal(await drill.getAttribute('data-sector'),'portail');
    assert.equal(await drill.getAttribute('data-controls'),side);
    assert.equal(await drill.getAttribute('data-phase'),phase);
    assert.equal(await page.locator('[data-side=portail]').getAttribute('aria-pressed'),'true');
  };
  await page.addInitScript(({key,state})=>{
    for(const [k,v] of Object.entries({warned:'1',sound:'off',lang:'fr'})) localStorage.setItem('putrid-swarm.'+k,v);
    localStorage.setItem(key,JSON.stringify(state));
  },{key,state});
  await page.goto(url);
  await click('[data-menu-item=continue]');
  await page.locator('.yard-desk .topbar').waitFor();
  const before = await snapshot();
  await click('.yard-home');
  await click('.drill-launch');
  await phase('ready');
  await current('grange','ready');
  assert.match(await page.locator('.drill-route').innerText(),/Portail.*Grange/i);
  assert.match(await page.locator('.drill-tip').innerText(),/1 piège à portée/);
  assert.ok(await page.locator('[data-trap="'+log+'"]').isVisible());
  await shot('depart');
  await press('PageUp');
  assert.equal(await page.locator('.drill-traps button:visible').count(),6);
  assert.equal(await page.locator('.drill-traps button:visible small').first().innerText(),'Hors trajet');
  await press('PageDown');
  await press('Digit1');
  await current('portail','ready');
  // The same key navigates with Num Lock off and selects the barn with it on.
  const keypad = key => page.evaluate(key => window.dispatchEvent(
    new KeyboardEvent('keydown', {code:'Numpad2',key,bubbles:true,cancelable:true})), key);
  await keypad('ArrowDown');
  await current('portail','ready');
  await keypad('2');
  await current('grange','ready');
  assert.ok(await page.locator('[data-trap="'+log+'"]').isVisible());
  await press('PageUp');
  await click('.drill-play');
  await phase('running');
  await click('.drill-sectors [data-controls=arriere]');
  await current('arriere','running');
  await click('.drill-play');
  await press('Digit1');
  await current('portail','paused');
  // The foot of the log falls under the wagon roof in this projection.
  await page.mouse.click(830,393);
  await current('grange','paused');
  assert.ok(await page.locator('[data-trap="'+log+'"]').isVisible());
  await press('PageUp');
  await press('Digit1');
  await click('.drill-play');
  await phase('aim');
  await current('grange','aim');
  await press('Digit4');
  await press('PageUp');
  await current('grange','aim');
  const target = page.locator('.drill-traps .cue[data-trap="'+log+'"]');
  assert.ok(await target.isVisible());
  assert.equal(await page.locator('.trap-tabs [aria-pressed=true]').innerText(),'2');
  assert.ok((await page.locator('.drill-tip').innerText()).includes(await target.locator('kbd').innerText()));
  await shot('rondin');
  await press('KeyQ');
  await phase('reached');
  await current('grange','reached');
  assert.match(await page.locator('.drill-meter b').innerText(),/2 \/ 3/);
  assert.match(await page.locator('.drill-tip').innerText(),/Grange/);
  await shot('bilan');
  await press('Digit1');
  await current('portail','reached');
  await press('Digit2');
  assert.match(await page.locator('[data-trap="'+log+'"] small').innerText(),/^2 /);
  assert.match(await page.locator('.drill-trace').innerText(),/Voir la porte/i);
  await click('.drill-trace');
  await page.locator('.yard-home[aria-expanded=false]').waitFor();
  assert.match(await page.locator('.info-card').innerText(),/Porte · Grange/i);
  assert.equal(await page.locator('.view-tools, .approach-trace').count(),0);
  if (path === 'dev') {
    const view = await page.evaluate(()=>window.__app.scene.view);
    assert.deepEqual(view,cameraView('grange',{x:0,y:0,w:1280,h:720},view.zoom));
  }
  await shot('cour');
  assert.equal(await snapshot(),before);
  assert.deepEqual(errors,[]);
  console.log('FR gate to barn, paused and live controls, page memory, guide lock, two log hits and focus on the barn door OK');
} finally { await browser.close(); await server?.close(); }
