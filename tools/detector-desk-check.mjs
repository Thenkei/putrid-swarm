// node --import tsx tools/detector-desk-check.mjs [dev | URL | extracted game] [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { withBeatSeen } from '../src/core/beats.ts';
import { LOCATIONS } from '../src/core/data/locations.ts';
import { withDetectorFound } from '../src/core/dead-channel.ts';
import { newGame } from '../src/core/game.ts';
import { noteFailingCamera } from '../src/core/orchard.ts';
import { pokeTins, rigRattle } from '../src/core/rattle.ts';
import { build } from '../src/core/yard.ts';
import { layout } from '../tests/operator.ts';
import { launch } from './browser.mjs';

const [path = 'dev', dir] = process.argv.slice(2);
const dev = path === 'dev';
if (dir) await mkdir(dir, {recursive:true});
const host = '127.0.0.1';
const server = dev ? await createServer({server:{host,port:4978,hmr:false,open:false}})
  : path.startsWith('http') ? null : await preview({build:{outDir:resolve(path)},preview:{host,port:0}});
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];

// Both answers to the outage together. The wire has already been explained.
function evening() {
  let game = {...layout(newGame(42),2),day:2};
  game.inventory = {...game.inventory,wood:12,scrap:6,wire:6,battery:2};
  game.locations.hardware.searched = [LOCATIONS.hardware.spots.findIndex(s=>s.key==='detector')];
  game = rigRattle(pokeTins(noteFailingCamera(game)).state,'verger');
  assert.ok(game);
  game.flags = withDetectorFound(game.flags,2);
  game.flags['epic.moped']=1;
  for(const x of [4,6]){
    const placed = build(game,'log',x,10);
    assert.ok(placed.ok);
    game = placed.value;
  }
  return {...withBeatSeen(game,'rattle'),hoursLeft:0};
}

async function tour(lang, touch) {
  const size = touch ? [390,844] : [1280,720];
  const sizes = !dev ? [size] : touch
    ? [[320,568],[360,640],[768,1024],[568,320],[844,390],size] : [[1920,1080],size];
  const page = await browser.newPage({viewport:{width:size[0],height:size[1]},hasTouch:touch,isMobile:touch,
    reducedMotion:touch?'reduce':'no-preference'});
  page.setDefaultTimeout(7500);
  page.on('pageerror', e=>errors.push(e.message));
  const act = q => touch ? page.locator(q).tap() : page.locator(q).click();
  const shot = async label=>{
    if (dir) await page.screenshot({path:dir+'/'+lang+page.viewportSize().width+'-'+label+'.png'});
  };
  const layouts = async label=>{
    for(const [width,height] of sizes){
      if(dev){
        await page.setViewportSize({width,height});
        await page.waitForTimeout(125);
      }
      const issues=await page.evaluate(()=>{
        const issues=[];
        for(const n of document.querySelectorAll('.dead-channel,.detector-mini,.trap.blind-range,.dead-channel button,.detector-readout,.detector-scale')){
          const r=n.getBoundingClientRect();
          if(!r.width) continue;
          if(n.scrollWidth>n.clientWidth+1 || n.scrollHeight>n.clientHeight+1) issues.push(n.className+' overflow');
          if(r.x<-.6||r.y<-.6||r.right>innerWidth+.6||r.bottom>innerHeight+.6) issues.push(n.className+' cropped');
          if(n.matches('button:enabled')&&!n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))
            issues.push(n.className+' covered');
          if(n.matches('.dead-channel button:enabled')&&matchMedia('(pointer:coarse)').matches&&r.height<43.5)
            issues.push('scan target '+r.height);
          if(!n.matches('.dead-channel,.detector-mini')) continue;
          const others=[...n.parentElement.querySelectorAll('.cam-label,.cam-clock,.rattle-caption,.name,.door-bar,.warn')];
          if (n.matches('.dead-channel')) others.push(...document.querySelectorAll('.night-desk .banner div,.desk-gear .epic-launch'));
          for(const other of others){
            if (!other.checkVisibility({visibilityProperty:true})) continue;
            const b=other.getBoundingClientRect();
            if(r.left<b.right && r.right>b.left && r.top<b.bottom && r.bottom>b.top) issues.push('over '+other.className);
          }
        }
        const sub=document.querySelector('#subtitle.on');
        if(sub){
          const r=sub.getBoundingClientRect();
          if(r.y<-.5||r.bottom>innerHeight+.5) issues.push('subtitle cropped');
          for(const node of document.querySelectorAll('.night-top,.desk-gear,.desk-gear .epic-launch,.dead-channel,.rattle-caption,.mini,.banner div')){
            const b=node.getBoundingClientRect();
            if(r.left<b.right&&r.right>b.left&&r.top<b.bottom&&r.bottom>b.top) issues.push('subtitle over '+node.className);
          }
        }
        return issues;
      });
      if(issues.length) errors.push({label,lang,width,issues});
      await shot(label);
    }
  };

  try {
    await page.addInitScript(({game,lang})=>{
      if(sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded','1');
      localStorage.setItem('putrid-swarm.save.v1',JSON.stringify(game));
      for(const [k,v] of Object.entries({warned:'1',sound:'off',coach:'1',lang})) localStorage.setItem('putrid-swarm.'+k,v);
    },{game:evening(),lang});
    await page.goto(url);
    if(touch) await act('.gate button');
    await act('[data-menu-item=continue]');
    await page.locator('.yard-desk').waitFor();
    await page.waitForTimeout(350);
    if(await page.locator('.yard-jumps').isVisible()) await act('.yard-jumps button:last-child');
    await act('.day-actions > button:last-child');
    await act('.nightfall .btn');
    await page.locator('.night-desk .cam-frame').waitFor();
    if(dev) await page.evaluate(()=>{
      const desk=window.__app.scene;
      desk.speed=8;
    });
    await page.locator('.beat-page').waitFor({timeout:135000});
    await page.locator('.dead-channel button.beat-pointed').waitFor();
    if(dev) await page.evaluate(async()=>{
      const desk=window.__app.scene;
      const {audio}=await import('/src/engine/audio.ts');
      window.pings=0;
      const play=audio.play.bind(audio);
      audio.play=(sound,...args)=>{if(sound==='tracker_ping') window.pings++; play(sound,...args);};
      desk.speed=1;
      const update=desk.update.bind(desk);
      desk.update=()=>{if(!desk.beat) desk.syncHud();};
      window.advanceScan=frames=>{for(let i=0;i<frames;i++) update(1/60);};
    });
    await page.keyboard.press('Enter');
    await page.locator('.night-beat').waitFor({state:'detached'});
    // The last ring before the failure finishes its caption before the counter takes over.
    await page.locator('.rattle-caption').waitFor();
    const scale=page.locator('.detector-meter .marked');
    assert.deepEqual(await scale.allTextContents(),['4','2']);
    const logs=page.locator('.trap.blind-range .status');
    assert.deepEqual(await logs.allTextContents(),lang==='fr'?['4 cases','2 cases']:['4 cells','2 cells']);
    if(dev) {
      await page.locator('.epic-launch').waitFor();
      await layouts('ready');
      await page.evaluate(()=>{
        const app=window.__app;
        app.scene.rattleLine=null;
        app.state={...app.state,inventory:{...app.state.inventory,battery:0}};
        app.scene.syncHud();
      });
      await page.keyboard.press('KeyG');
      assert.ok(await page.locator('.dead-channel button').isDisabled());
      assert.equal(await page.evaluate(()=>window.__app.scene.scanEnds),0);
      await page.evaluate(()=>window.__app.scene.announceCameraLost('verger'));
      await page.waitForTimeout(260);
      await layouts('reminder');
      await page.evaluate(()=>{
        const app=window.__app;
        app.state={...app.state,inventory:{...app.state.inventory,battery:2}};
        app.scene.syncHud();
      });
    }
    if(touch || !dev) await act('.dead-channel button');
    else await page.keyboard.press('KeyG');
    await page.locator('.detector-meter .contact').waitFor();
    const initial=Number(await page.locator('.detector-meter .contact').innerText());
    assert.ok(initial>=6);
    await act('.mini[aria-keyshortcuts="1"]');
    const remote=page.locator('.mini[aria-keyshortcuts="4"] .detector-mini.contact');
    await remote.waitFor();
    if(dev) await page.evaluate(()=>window.advanceScan(140));
    assert.match(await remote.innerText(),/\d+ (cases|cells) · \d+ s/i);
    await layouts('remote');
    if(dev) {
      assert.ok(await page.evaluate(()=>window.pings)>1,'no ping while watching another door');
      assert.ok(Number((await remote.innerText()).split(' ')[0])<initial);
      await page.keyboard.press('KeyP');
      await page.evaluate(()=>window.advanceScan(150));
      await page.keyboard.press('KeyP');
      assert.ok(await page.evaluate(()=>window.__app.scene.scanEnds-window.__app.scene.sim.time)>7);
    }
    await act('.mini[aria-keyshortcuts="4"]');
    if(dev) await page.evaluate(()=>window.advanceScan(140));
    await page.locator('.detector-meter .contact').filter({hasText:/^4$/}).waitFor();
    assert.equal(await page.locator('.detector-mini,.trap.now,.trap-outcome:visible').count(),0);
    await page.keyboard.press('KeyG');
    await page.locator('.rattle-caption.counting').waitFor();
    await layouts('distance');
    if(touch) await page.locator('.trap.blind-range').first().tap();
    else await page.keyboard.press('KeyQ');
    await page.locator('.trap.active').waitFor();
    assert.deepEqual(await scale.allTextContents(),['2']);
    if(dev) await page.evaluate(()=>window.advanceScan(25));
    assert.equal(await page.locator('.trap-outcome:visible').count(),0);
    await shot('fired');
    if(dev) await page.evaluate(()=>window.advanceScan(304));
    await page.locator('.dead-channel.spent').waitFor({timeout:15000});
    assert.equal(await page.locator('.dead-channel button').isDisabled(),true);
    assert.match(await page.locator('.detector-readout').innerText(),/Au plus près|Closest/i);
    await layouts('spent');
    if(dev){
      const record=await page.evaluate(async()=>{
        const {deserialize}=await import('/src/core/save.ts');
        const {settleOrchard}=await import('/src/core/game.ts');
        const desk=window.__app.scene;
        const closest=desk.scanRun.closest;
        const sim=desk.sim;
        for(let i=0;i<15000 && sim.outcome==='ongoing';i++) sim.step(1/60);
        if(sim.outcome!=='survived') throw Error('did not survive');
        desk.finish();
        const morning=deserialize(localStorage.getItem('putrid-swarm.save.v1'));
        const day=settleOrchard(morning,'spared');
        if(!day.ok) throw Error('missing orchard chapter');
        window.__app.state=day.value;
        window.__app.save();
        return {closest,battery:morning.inventory.battery,date:morning.journal.find(e=>e.id==='detector.reading')?.day};
      });
      assert.equal(record.battery,1);
      assert.ok(record.closest>0 && record.closest<=4);
      assert.equal(record.date,3);
      await page.reload();
      if(touch) await act('.gate button');
      await act('[data-menu-item=continue]');
      await act('.notebook-shelf');
      const note=page.locator('.notebook-leaf:not(.notebook-outgoing) [data-entry="detector.reading"]');
      await note.waitFor();
      assert.ok((await note.innerText()).includes(String(record.closest)));
      await page.waitForTimeout(600);
      await note.scrollIntoViewIfNeeded();
      await shot('notebook');
    }
    console.log(lang,'outage, one scan, remote distance, blind shot, nearest reading',dev?'and dawn save':'in real time');
  } catch(e) {
    await shot('failed');
    throw e;
  } finally { await page.close(); }
}

try {
  await tour('fr',true);
  await tour('en',false);
  assert.deepEqual(errors,[]);
} finally { await browser.close(); await server?.close(); }
