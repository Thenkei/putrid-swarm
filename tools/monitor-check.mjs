// node --import tsx tools/monitor-check.mjs [dev | URL | extracted game] [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { newGame } from '../src/core/game.ts';
import { cameraView, project } from '../src/render/projection.ts';
import { launch } from './browser.mjs';

const [path = 'dev', dir] = process.argv.slice(2);
if (dir) await mkdir(dir, { recursive: true });
const host = '127.0.0.1';
const server = path === 'dev' ? await createServer({ server: { host, port: 4974, hmr:false, open:false } })
  : path.startsWith('http') ? null : await preview({ build: { outDir: resolve(path) }, preview: { host, port: 0 } });
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];

const rect = {x:12,y:54,w:884,h:497};
const key = 'putrid-swarm.save.v1';
const game = {...newGame(11),hoursLeft:0};
const log = game.yard.devices.find(d=>d.type==='log');
const mark = project(cameraView('portail',rect,1.22),log.x+.5,log.y+.5);

async function tour(lang) {
  const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,
    reducedMotion:lang==='fr'?'no-preference':'reduce'});
  page.setDefaultTimeout(7500);
  page.on('pageerror', e=>errors.push(e.message));
  const tap = q=>page.locator(q).tap();
  const shot = async label=>{
    if(dir) await page.screenshot({path:dir+'/'+lang+page.viewportSize().width+'-'+label+'.png'});
  };
  const resize = async ([width,height])=>{
    await page.setViewportSize({width,height});
    await page.waitForTimeout(140);
  };
  async function check(label) {
    await shot(label);
    const issues=await page.evaluate(feed=>{
      const errors=[];
      const one=q=>document.querySelector(q).getBoundingClientRect();
      const bounds=one('#game'),frame=one('.cam-frame'),top=one('.night-top'),tray=one('.trap-bar');
      const scale=bounds.width/1280;
      const match=(a,b)=>Math.abs(a-b)<.8;
      if(!match(bounds.left+feed.x*scale,frame.left+2)||!match(bounds.top+feed.y*scale,frame.top+2)
         ||!match(feed.w*scale,frame.width-4)||!match(feed.h*scale,frame.height-4)) errors.push('misaligned canvas');
      if(frame.width<Math.min(innerWidth*.93,305)||frame.top<top.bottom) errors.push('small or obstructed feed');
      const minis=[...document.querySelectorAll('.mini')].filter(n=>n.getClientRects().length);
      if(minis.length!==3) errors.push('missing side camera');
      let last=0;
      for(const node of minis){
        const r=node.getBoundingClientRect();
        if(r.left<last||r.top<frame.bottom||r.height<44||r.bottom>tray.top) errors.push('misplaced thumbnail '+node.innerText);
        last=r.right;
        const canvas=node.querySelector('.mini-feed');
        const image=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
        if(!image.data.some((c,i)=>i%4!==3&&c>50)) errors.push('missing image');
      }
      for(const n of document.querySelectorAll('.night-top,.mini,.trap-bar,.cam-frame,.desk-gear,.desk-gear button,.dead-channel,.desk-intruders,.dawn-report,#subtitle.on')){
        if(!n.checkVisibility({visibilityProperty:true})) continue;
        const r=n.getBoundingClientRect();
        if(r.left<-.6||r.top<-.6||r.right>innerWidth+.6||r.bottom>innerHeight+.6) errors.push('edge '+n.className);
        if(n.matches('.desk-gear, .desk-gear button') && (n.scrollWidth>n.clientWidth+1 || n.scrollHeight>n.clientHeight+1
          ||r.top<top.bottom-1||r.bottom>frame.top+1)) errors.push(['cropped gear',n.className,n.scrollWidth,n.clientWidth,n.scrollHeight,n.clientHeight]);
        if(n.matches('button:enabled')&&!n.closest('[inert]')&&!n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))
          errors.push('covered '+n.className);
        if(n.matches('#subtitle') && document.querySelector('.cam-frame .camper-door')
          && r.left<one('.cam-frame .camper-door').right) errors.push('covered insert');
        if(n.matches('#subtitle,.desk-intruders')&&r.bottom>frame.bottom+1) errors.push('text on thumbnails');
      }
      return errors;
    },rect);
    if(issues.length) errors.push([lang,label,page.viewportSize(),issues]);
  }

  try {
    await page.addInitScript(({key,lang,game})=>{
      localStorage.setItem(key,JSON.stringify(game));
      for(const [k,v] of Object.entries({warned:'1',sound:'off',coach:'1',lang})) localStorage.setItem('putrid-swarm.'+k,v);
    },{key,lang,game});
    await page.goto(url,{timeout:60000});
    await tap('.gate button');
    await tap('[data-menu-item=continue]');
    await page.locator('.yard-desk').waitFor();
    await page.waitForTimeout(350);
    if(await page.locator('.yard-jumps').isVisible()) await tap('.yard-jumps button:last-child');
    await tap('.day-actions > button:last-child');
    await tap('.nightfall .btn');
    await page.locator('.night-desk').waitFor();
    await page.waitForTimeout(420);
    for(const size of [[320,568],[360,640],[390,844],[412,915],[768,1024]]){
      await resize(size);
      await check('live');
    }
    await resize([844,390]);
    assert.equal(await page.locator('.mini-feed:visible').count(),0);
    await shot('wide');
    await resize([390,844]);
    for(const n of [2,3,4,1]){
      await tap('.mini[aria-keyshortcuts="'+n+'"]');
      await page.locator('.mini[aria-keyshortcuts="'+n+'"]').waitFor({state:'hidden'});
      await check('camera-'+n);
    }
    await page.waitForTimeout(440);
    const frame=await page.locator('.cam-frame').boundingBox();
    // Aim through the visible bezel, independently of #game's CSS offsets.
    await page.touchscreen.tap(frame.x+2+(mark.x-rect.x)*(frame.width-4)/rect.w,
      frame.y+2+(mark.y-rect.y)*(frame.height-4)/rect.h);
    await page.locator('.trap.active[data-trap="'+log.id+'"]').waitFor({timeout:1800});
    await shot('triggered');
    console.log(lang,'four live feeds, no black buffers, rotation, tap on the painted log');
    if(path==='dev') await lateDesk(page,check,resize,tap,shot);
  } finally { await page.close(); }
}

async function lateDesk(page,check,resize,tap,shot) {
  await page.evaluate(async ()=>{
    const {newCampaign,startNight}=await import('/src/core/game.ts');
    const {NightScene}=await import('/src/scenes/night.ts');
    const {LOCATIONS}=await import('/src/core/data/locations.ts');
    const {showSubtitle}=await import('/src/engine/voice.ts');
    const {S}=await import('/src/engine/i18n.ts');
    const {takeCrossbow}=await import('/src/core/crossbow.ts');
    const {withBeatSeen}=await import('/src/core/beats.ts');
    const a=window.__app;
    window.monitorTest=day=>{
      let state={...newCampaign(17),day};
      state.inventory.battery=2;
      state.locations.hardware.searched=[LOCATIONS.hardware.spots.findIndex(spot=>spot.key==='detector')];
      if(day===7){
        state.locations.garage.searched=[LOCATIONS.garage.spots.findIndex(spot=>spot.key==='crossbow')];
        state=withBeatSeen(takeCrossbow({...state,orchard:'spared',
          flags:{...state.flags,'epic.moped':1,'epic.stove':1,chiefWhistleBlown:1}}),'crossbow');
        state.radio={...state.radio,stage:'done',ending:'trusted',answer:'shelter',
          call:{caller:'camper_owes',secret:false,at:.66,phase:.8,news:.27,baker:null}};
      }
      a.state=startNight(state).value;
      const scene=new NightScene(a);
      a.swap(scene);
      scene.update=()=>scene.syncHud();
      if(day===2) scene.sim.cameraLost='portail';
      scene.syncHud();
      if(day===7) showSubtitle(S().voice.vo_radio_camper_owes_shelter,20);
    };
    window.monitorTest(2);
  });
  await page.locator('.dead-channel button').waitFor();
  await resize([320,568]);
  await check('outage');
  await tap('.dead-channel button');
  await page.locator('.detector-readout:not(:empty)').waitFor();
  await check('scan');
  await page.evaluate(()=>window.monitorTest(7));
  await page.locator('.epic-whistle').waitFor();
  for(const size of [[320,568],[390,844],[768,1024]]){
    await resize(size);
    await check('equipment');
  }
  await resize([390,844]);
  await tap('.mini[aria-keyshortcuts="3"]');
  await page.locator('.cam-frame .camper-door').waitFor();
  await check('camper');
  await resize([320,568]);
  await tap('.epic-whistle');
  assert.ok(await page.locator('.epic-whistle').isDisabled());
  await check('whistle');
  await tap('.moped-illustrated');
  await page.locator('.epic-launched').waitFor();
  await check('moped');
  await page.evaluate(()=>{
    window.monitorTest(7);
    const sim=window.__app.scene.sim;
    for (const type of ['shambler','runner','dog']) sim.spawn(type,'portail',false);
  });
  await tap('.epic-whistle');
  const whistle=page.locator('.epic-whistle');
  await page.waitForFunction(()=>document.querySelector('.epic-whistle').textContent.includes('6'));
  assert.match(await whistle.locator('small').textContent(),/^2 /);
  await check('halt');
  for(const time of [3.1,6.1]){
    await page.evaluate(t=>{
      const sim=window.__app.scene.sim;
      for(let i=0;i<200 && sim.time<t;i++) sim.step(1/60);
      window.__app.scene.syncHud();
    },time);
    assert.match(await whistle.textContent(),time<6?/3 ?s/:/utilisé|used/);
    assert.ok(await whistle.isDisabled());
  }
  await check('ready');
  await page.evaluate(()=>{
    const scene=window.__app.scene;
    scene.sim.cameraLost=scene.epic.mopedSector;
    for(let i=0;i<12;i++) scene.sim.step(1/60);
    scene.syncHud();
  });
  await check('blind');
  await resize([390,844]);
  await page.evaluate(()=>{
    window.monitorTest(1);
    const scene=window.__app.scene;
    for(let i=0;i<9000&&scene.sim.outcome==='ongoing';i++){
      scene.sim.step(1/60);
      scene.consume(scene.sim.drainEvents().filter(e=>e.type==='outcome'));
    }
    if(scene.sim.outcome!=='survived') throw Error('night did not reach dawn');
    scene.ending.t=2.7;
    scene.syncHud();
  });
  await page.locator('.dawn-report').waitFor();
  await page.waitForTimeout(260);
  await check('sunrise');
  await tap('.dawn-report');
  await page.locator('.report').waitFor();
  await page.waitForTimeout(300);
  await shot('report');
}
try {
  for(const lang of ['fr','en']) await tour(lang);
  assert.deepEqual(errors,[]);
} finally { await browser.close(); await server?.close(); }
