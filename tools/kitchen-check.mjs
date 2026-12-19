// node --import tsx tools/kitchen-check.mjs [dev | URL | demo game dir] [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { launch } from './browser.mjs';
import { newGame } from '../src/core/game.ts';
import { rig, RIG_STEPS } from '../src/core/stove.ts';
import { markEpic } from '../src/core/epics.ts';

const [path, dir] = process.argv.slice(2);
if (dir) await mkdir(dir, {recursive:true});
const dev = !path || path === 'dev';
const demo = !dev && !path.startsWith('http');
const host = '127.0.0.1';
const server = dev ? await createServer({server:{host,port:4967,hmr:false,open:false}})
  : demo ? await preview({build:{outDir:resolve(path)},preview:{host,port:0}}) : null;
if (dev) await server.listen();
const url = server ? server.resolvedUrls.local[0] : path;
const browser = await launch();
const errors = [];
const key = 'putrid-swarm.save.v1';
const start = markEpic({...newGame(33), day:2, hoursLeft:2}, 'menu');

async function run(lang, touch) {
  const size = touch ? [390,844] : [1280,720];
  const screens = !dev ? [size] : touch
    ? [[320,568],[360,640],[768,1024],[480,320],[568,320],[844,390],size]
    : [[640,360],[1920,1080],size];
  const page = await browser.newPage({viewport:{width:size[0],height:size[1]},hasTouch:touch,isMobile:touch,
    reducedMotion:touch?'reduce':'no-preference'});
  page.setDefaultTimeout(14000);
  page.on('pageerror', e => errors.push(e.message));
  const read = () => page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  const act = q => touch ? page.locator(q).tap() : page.locator(q).click();
  const shot = async label => { if(dir) await page.screenshot({path:dir+'/'+lang+page.viewportSize().width+'-'+label+'.png'}) };
  const resume = async s => {
    if(s) await page.evaluate(({key,s})=>localStorage.setItem(key,JSON.stringify(s)),{key,s});
    await page.reload();
    if(touch) await act('.gate button');
    await act('[data-menu-item=continue]');
  };
  try {
    await page.addInitScript(lang=>{
      for(const [k,v] of Object.entries({warned:'1',sound:'off',coach:'1',lang}))localStorage.setItem('putrid-swarm.'+k,v);
    },lang);
    await page.goto(url);

    const d = page.locator('.refuge-room');
    const strip = d.locator('.kitchen-progress');
    const points = d.locator('.room-point');
    const table = page.locator('.kitchen-table');
    const open = async () => {
      await act('.house-room[data-room=stove]');
      await d.locator('.room-painting > img').evaluate(img=>img.decode());
    };
    const dusk = async () => {
      if(await page.locator('.yard-jumps').isVisible()) await act('.yard-jumps button:last-child');
      await act('.day-actions > button:last-child');
      await page.locator('.dusk-check').waitFor();
    };
    const layout = async label=>{
      for(const [width,height] of screens){
        await page.setViewportSize({width,height});
        await page.waitForTimeout(touch?160:450);
        const issues = await page.evaluate(()=>{
          const root=document.querySelector('.kitchen-table')??document.querySelector('.refuge-room');
          const issues=[];
          for (const n of root.querySelectorAll('header,.kitchen-progress,.lived-top button,header .room-clock,.lived-story button,.notebook-loupe,.kitchen-table button, footer')) {
            if(!n.getClientRects().length) continue;
            const b=n.getBoundingClientRect();
            const top=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
            if(b.x < -1 || b.y < -1 || b.right > innerWidth+1 || b.bottom > innerHeight+1
              || n.scrollWidth > n.clientWidth+1 || n.scrollHeight>n.clientHeight+1
              || (n.tagName==='BUTTON' && !n.contains(top))) issues.push([n.className,n.innerText,Math.round(b.x),Math.round(b.y),top?.className]);
          }
          const target=root.querySelector('.lived-close .room-board');
          if (target) {
            const b=target.getBoundingClientRect(), frame=root.querySelector('.room-frame').getBoundingClientRect();
            const x=b.x+b.width*parseFloat(target.style.getPropertyValue('--focus-x'))/100;
            if(x<frame.left||x>frame.right) issues.push('focus outside frame');
          }
          return issues;
        });
        if(issues.length) errors.push({label,lang,width,issues});
        await shot(label);
      }
    };
    const grab = async index => {
      if(touch) await points.nth(index).tap();
      else await points.nth(index).press('Enter');
    };
    const gesture = async(index=0)=>{
      const button = d.locator('.lived-choices button').nth(index);
      const steps=Number(await button.getAttribute('data-steps'));
      for(let i=0;i<steps;i++) {
        if(touch) await button.tap();
        else await button.press(index ? 'Space' : 'Enter');
      }
    };
    await resume({...newGame(33),day:2,hoursLeft:2});
    await open();
    assert.equal(await d.locator('.kitchen-progress,.kitchen-pages').count(),0);
    await resume(start);
    await open();
    await layout('room');
    await act('.kitchen-pages');
    await layout('compare');
    assert.match(await table.locator('footer').innerText(),/19:00/);
    await act('.kitchen-table figure:last-child .notebook-loupe');
    await act('.notebook-viewer footer button:last-child');
    await page.locator('.notebook-detail[data-zoom="2"]').waitFor();
    await shot('zoom');
    await act('.notebook-viewer footer button:first-child');
    await act('.kitchen-table .lived-leave');
    await grab(0);
    const action = d.locator('.lived-choices button').first();
    await action.click();
    const made=()=>d.locator('.lived-choices .is-made').count();
    assert.equal(await made(),1);
    await act('.kitchen-progress');
    await page.keyboard.press('Escape');
    await table.waitFor({state:'detached'});
    assert.equal(await made(),1);
    for(let i=0;i<3;i++) await action.click();
    assert.equal((await read()).hoursLeft,1.5);
    assert.equal(await d.locator('.kitchen-marks .checked').count(),1);
    await grab(1);
    await gesture();
    await d.locator('.kitchen-progress[data-stage=short]').waitFor();
    assert.equal((await read()).hoursLeft,1);
    await act('.kitchen-progress');
    assert.match(await table.locator('footer span').innerText(),/30/);
    await shot('late');
    await resume();
    await open();
    assert.equal(await strip.getAttribute('data-stage'),'short');
    assert.equal(await d.locator('.kitchen-marks .checked').count(),1);
    await shot('saved');

    // With just enough daylight, the last free decision should survive a reload at 19:00.
    const last=RIG_STEPS.slice(0,4).reduce(rig,start);
    assert.equal(last.hoursLeft,.25);
    await resume(last);
    await dusk();
    await act('.dusk-task[data-task=kitchen]');
    await grab(0);
    await layout('choice');
    await gesture(2);
    await d.locator('.kitchen-progress[data-stage=ready]').waitFor();
    assert.equal((await read()).hoursLeft,0);
    assert.equal((await read()).flags['epic.stove'],undefined);
    await shot('ready');
    await act('.refuge-room .lived-leave');
    await d.waitFor({state:'detached'});
    if (touch) {
      const room=page.locator('.house-room[data-room=stove]');
      await page.waitForTimeout(100);
      assert.ok(await room.evaluate(n=>{
        const b=n.getBoundingClientRect();
        return document.activeElement===n && n.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
      }), 'kitchen returns to a visible room control');
    }
    await dusk();
    await act('.dusk-check footer button:first-child');
    assert.equal((await read()).flags['epic.stove'],undefined);
    await resume();
    await dusk();
    await shot('dusk');
    await act('.dusk-task[data-task=kitchen]');
    await grab(0);
    await gesture();
    await d.locator('.kitchen-progress').waitFor({state:'detached'});
    assert.equal((await read()).flags['epic.stove'],1);
    assert.equal((await read()).hoursLeft,0);
    await act('.refuge-room .lived-leave');
    await d.waitFor({state:'detached'});
    await shot('outside');
    console.log(lang,'OK kitchen papers, zoom, gesture, delay, reload, dusk and free last move');
  } catch(e) { await shot('error');console.log(JSON.stringify(errors));throw e; }
  finally {await page.close()}
}
try {
  await run('fr',true);
  await run('en',false);
  assert.deepEqual(errors,[]);
} finally { await browser.close(); if(server) await server.close(); }
