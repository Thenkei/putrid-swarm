// node --import tsx tools/night-alert-check.mjs [dev | URL | extracted game] [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { newGame } from '../src/core/game.ts';
import { launch } from './browser.mjs';

const [path = 'dev', dir] = process.argv.slice(2);
if (dir) await mkdir(dir, {recursive:true});
const host = '127.0.0.1';
const server = path === 'dev' ? await createServer({server:{host,port:4977,hmr:false,open:false}})
  : path.startsWith('http') ? null : await preview({build:{outDir:resolve(path)},preview:{host,port:0}});
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];

// First wave, 3 walkers and a log behind a row of six working lamps. No
// overrides to the clock or combat in the production and offline tests.
const game = {...newGame(11),hoursLeft:0};
const log = game.yard.devices.find(d=>d.type==='log');
game.yard.devices = Array.from({length:6},(_,i)=>({...log,type:'floodlight',hp:60,id:50+i,x:7+i,y:18}));
game.yard.devices.push({...log,id:60});
game.yard.nextDeviceId = 61;

async function tour(lang, touch) {
  const size = touch ? [390,844] : [1280,720];
  const sizes = path!=='dev' ? [size] : touch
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
    for (const [width,height] of sizes) {
      if (sizes.length>1) {
        await page.setViewportSize({width,height});
        await page.waitForTimeout(120);
      }
      const issues = await page.evaluate(()=>{
        const issues=[];
        const selector='.night-alert,.alert-trap,.trap-tabs button,.trap,.trap .status,.trap-bar,.door-contact,.mini.cue .cue-tag,.trap-outcome';
        for(const n of document.querySelectorAll(selector)){
          const r=n.getBoundingClientRect();
          if(!r.width) continue;
          if (n.matches('.trap-outcome')) {
            const box=n.parentElement.getBoundingClientRect();
            if (r.x<box.x || r.right>box.right || r.bottom>box.bottom) issues.push('result off the feed');
            for(const other of n.parentElement.querySelectorAll('.cam-label,.cam-clock,.count,.name,.cue-tag,.warn')) {
              if (!other.checkVisibility({visibilityProperty:true})||!other.textContent) continue;
              const b=other.getBoundingClientRect();
              if(r.left<b.right && r.right>b.left && r.top<b.bottom && r.bottom>b.top) issues.push('result over '+other.className);
            }
          }
          if(r.left<-.6||r.top<-.6||r.right>innerWidth+.6||r.bottom>innerHeight+.6) issues.push(n.className+' cropped');
          if(n.scrollWidth>n.clientWidth+1||n.scrollHeight>n.clientHeight+1)
            issues.push([n.className,'overflow',n.scrollWidth-n.clientWidth,n.scrollHeight-n.clientHeight]);
          if(n.matches('button:enabled')&&!n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))
            issues.push(n.className+' covered');
        }
        return issues;
      });
      if(issues.length) errors.push({label,lang,width,issues});
      await shot(label);
    }
  };

  try {
    await page.addInitScript(({game,lang})=>{
      localStorage.setItem('putrid-swarm.save.v1',JSON.stringify(game));
      for(const [k,v] of Object.entries({warned:'1',sound:'off',coach:'1',lang})) localStorage.setItem('putrid-swarm.'+k,v);
    },{game,lang});
    await page.goto(url);
    if(touch) await act('.gate button');
    await act('[data-menu-item=continue]');
    await page.locator('.yard-desk').waitFor();
    await page.waitForTimeout(340);
    if(await page.locator('.yard-jumps').isVisible()) await act('.yard-jumps button:last-child');
    await act('.day-actions > button:last-child');
    await act('.nightfall .btn');
    await page.locator('.trap-tabs [aria-pressed=true][data-page="1"]').waitFor();
    await act('.mini[aria-keyshortcuts="2"]');
    if(path==='dev') await page.evaluate(()=>{
      const scene=window.__app.scene;
      for(let i=0;i<1800&&!scene.sim.opportunity(60).now;i++) scene.sim.step(1/60);
      scene.sim.drainEvents();
      scene.update=()=>scene.syncHud();
      scene.syncHud();
    });
    const alert=page.locator('.night-alert');
    await alert.locator('.alert-trap').filter({hasText:/Rondin|Log/i}).waitFor({timeout:75000});
    assert.ok(await alert.isEnabled());
    assert.match(await alert.innerText(),/Portail|Gate/i);
    assert.match(await page.locator('.mini.cue .cue-tag').innerText(),/2 cibles|2 targets/i);
    await layouts('remote');
    if(touch) await act('.night-alert');
    else await page.keyboard.press('Space');
    await page.locator('.trap.now[data-trap="60"]').waitFor();
    assert.equal(await page.locator('.trap.active').count(),0);
    assert.ok(await alert.isDisabled());
    await layouts('selected');
    if (path==='dev') {
      // A door warning must remain legible alongside the longest trap name.
      await page.evaluate(()=>{
        const scene=window.__app.scene;
        const {sim}=scene;
        sim.device(60).state='broken';
        sim.barricades.portail.hp=0;
        scene.syncHud();
      });
      await page.locator('.night-alert.urgent .alert-trap:not(:empty)').waitFor();
      await layouts('breach');
      if (touch) await act('.night-alert');
      else await page.keyboard.press('Space');
      await page.locator('.trap.now[data-trap="51"]').waitFor();
      await layouts('lights');
      await page.evaluate(()=>{
        const scene=window.__app.scene;
        scene.sim.device(60).state='armed';
        scene.syncHud();
      });
      if (touch) await act('.night-alert');
      else await page.keyboard.press('Space');
      await page.locator('.trap.now[data-trap="60"]').waitFor();
    }
    if(touch) await act('[data-trap="60"]');
    else await page.keyboard.press('KeyQ');
    await page.locator('.trap.active[data-trap="60"]').waitFor();
    assert.match(await page.locator('.energy-cell').innerText(),/100/);
    if(path==='dev') {
      const report=await page.evaluate(()=>window.__app.scene.sim.report());
      assert.equal(report.triggers,1);
      assert.equal(report.traps[60].hits,2);
      await page.evaluate(()=>{
        window.advanceTrap=n=>{
          const scene=window.__app.scene;
          for(let i=0;i<n;i++) scene.sim.step(1/60);
          scene.syncHud();
        };
        window.advanceTrap(10);
      });
      assert.equal(await page.locator('.cam-frame .trap-outcome').textContent(),'');
      await page.evaluate(()=>window.advanceTrap(4));
    }
    const result=/2 arrêtés|2 stopped/i;
    await page.locator('.cam-frame .trap-outcome').filter({hasText:result}).waitFor();
    await layouts('fired');
    if(touch) await act('.mini[aria-keyshortcuts="2"]');
    else await page.keyboard.press('Digit2');
    await page.locator('.mini[aria-keyshortcuts="1"] .trap-outcome').filter({hasText:result}).waitFor();
    assert.equal(await page.locator('.cam-frame .trap-outcome').textContent(),'');
    await layouts('return');
    if (path==='dev') {
      await page.evaluate(()=>window.advanceTrap(190));
      assert.equal(await page.locator('.trap-outcome:visible').count(),0);
      await checkResults(page,act,shot,layouts);
    }
    console.log(lang,size,'barn → gate page 2 → manual log, 2 stopped, result follows the camera');
  } finally { await page.close(); }
}

// Start with an empty yard. The light is already on when the first two
// villagers enter its beam. These contacts must survive the morning save.
async function checkResults(page,act,shot,layouts) {
  await page.evaluate(async game=>{
    const {startNight}=await import('/src/core/game.ts');
    const {NightScene}=await import('/src/scenes/night.ts');
    const app=window.__app;
    app.state=startNight(game).value;
    const scene=new NightScene(app);
    app.swap(scene);
    scene.update=()=>scene.syncHud();
  },game);
  const top=page.locator('.cam-frame .trap-outcome');
  await act('.trap-tabs [data-page="2"]');
  await act('[data-trap="60"]');
  await page.evaluate(()=>window.advanceTrap(14));
  assert.match(await top.innerText(),/à vide|missed/i);
  await shot('miss');
  await act('.trap-tabs [data-page="1"]');
  await page.evaluate(()=>window.advanceTrap(600));
  await act('[data-trap="53"]');
  await page.evaluate(()=>window.advanceTrap(12));
  assert.equal(await top.textContent(),'');
  for (const [count,expected] of [[1,/1 éclairé|1 lit/i],[2,/2 éclairés|2 lit/i]]) {
    await page.evaluate(count=>{
      const sim=window.__app.scene.sim;
      for (let i=0;i<480&&sim.enemies.filter(e=>e.lit).length<count;i++) sim.step(1/60);
      window.__app.scene.syncHud();
    },count);
    assert.match(await top.innerText(),expected);
  }
  await layouts('beam');
  await page.evaluate(()=>{
    const scene=window.__app.scene;
    scene.sim.cameraLost='portail';
    scene.syncHud();
  });
  assert.equal(await top.textContent(),'');
  assert.doesNotMatch(await page.locator('.trap.active .status').innerText(),/éclairé|lit/i);
  await shot('blind');
  const counts=await page.evaluate(async()=>{
    const {concludeNight,startNextDay}=await import('/src/core/game.ts');
    const {serialize,deserialize}=await import('/src/core/save.ts');
    const {DayScene}=await import('/src/scenes/day.ts');
    const app=window.__app;
    const sim=app.scene.sim;
    for(let i=0;i<18000&&sim.outcome==='ongoing';i++) sim.step(1/60);
    const dawn=concludeNight(app.state,sim);
    if(dawn.phase!=='morning') throw Error('did not survive');
    app.state=startNextDay(deserialize(serialize(dawn)));
    app.swap(new DayScene(app));
    app.scene.openInspection(53);
    return app.state.lastNight.traps[53];
  });
  assert.deepEqual(counts,{fired:1,hits:0,contacts:2,kills:0});
  await page.locator('.device-note').waitFor();
  assert.match(await page.locator('.device-note').innerText(),/2 éclairés|2 lit/i);
  await page.waitForTimeout(300);
  await shot('day');
}

try {
  await tour('fr', true);
  await tour('en', false);
  assert.deepEqual(errors,[]);
} finally { await browser.close(); await server?.close(); }
