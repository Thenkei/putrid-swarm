// node --import tsx tools/night-alert-check.mjs [dev | URL | extracted game] [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { newGame } from '../src/core/game.ts';
import { build } from '../src/core/yard.ts';
import { project } from '../src/render/projection.ts';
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

// A single walker can take the gate. The only answer is on the orchard's second page.
const rescue = structuredClone(game);
rescue.yard.barricades.portail.hp = 7;
rescue.yard.devices = Array.from({length:6}, (_, i) => ({...log,type:'barrier',hp:220,id:50+i,x:6,y:7+i}));
rescue.yard.devices.push({...log,id:60,hp:70,type:'horn',x:8,y:12});

async function sealedHorn(lang) {
  const page = await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});
  page.setDefaultTimeout(7500);
  page.on('pageerror', e=>errors.push(e.message));
  const start = newGame(11);
  let state = {...start,inventory:{...start.inventory,wood:50,scrap:20,battery:2},yard:{...start.yard,devices:[]}};
  for (const [x,y] of [[6,10],[5,10],[7,10],[6,9],[6,11]]) {
    const placed = build(state,state.yard.devices.length?'fence':'horn',x,y);
    if (!placed.ok) throw Error(placed.error.code);
    state = placed.value;
  }
  const horn = state.yard.devices[0].id;
  const click = q => page.locator(q).click();
  const key = k => page.keyboard.press(k);
  const inspectHorn = async () => {
    if (await page.locator('.yard-home[aria-expanded=true]').count()) await key('Escape');
    // The house hides the horn. Start on its visible south post and cycle to the horn.
    const box = await page.locator('#game').boundingBox();
    const p = project({x:0,y:0,w:1280,h:720,rot:0,cx:11,cy:11,zoom:.78},6.5,11.5);
    await page.mouse.click(box.x + p.x * box.width / 1280, box.y + p.y * box.height / 720);
    await page.locator('.device-survey[open]').waitFor();
    await key('ArrowRight');
    await page.locator('.device-survey[data-device="'+horn+'"]').waitFor();
  };
  const shot = async name=>{ if(dir) await page.screenshot({path:dir+'/'+lang+'-'+name+'.png'}); };
  try {
    await page.addInitScript(({lang,state})=>{
      localStorage.setItem('putrid-swarm.save.v1',JSON.stringify(state));
      for(const [k,v] of Object.entries({warned:'1',sound:'off',coach:'1',lang})) localStorage.setItem('putrid-swarm.'+k,v);
    },{lang,state});
    await page.goto(url, {timeout:30000});
    await click('[data-menu-item=continue]');
    await page.locator('.yard-desk .topbar').waitFor();
    await inspectHorn();
    const report = page.locator('.device-report');
    assert.match(await report.innerText(),/Klaxon inaccessible|Horn blocked/i);
    await shot('enclosed');
    await key('Escape');
    const check = async blocked=>{
      if (!await page.locator('.drill-launch').isVisible()) await click('.yard-home');
      await click('.drill-launch');
      await page.locator('.yard-drill[data-phase=ready]').waitFor();
      await key('Digit4');
      const status = await page.locator('[data-trap="'+horn+'"] small').innerText();
      if(blocked) assert.match(status,/Accès bloqué|Path blocked/i);
      else assert.match(status,/Prêt|Ready/i);
      await shot(blocked?'no-path':'open-path');
      await click('.drill-close');
    };
    await check(true);
    await inspectHorn();
    if (lang === 'fr') {
      // The north-facing close-up puts the south post one tile up and to the right.
      const point = await page.locator('.device-picture canvas').evaluate(canvas=>{
        const box=canvas.getBoundingClientRect();
        const zoom=Math.min(3.2,canvas.width/315,canvas.height/188);
        return {x:box.x+box.width*(.5+32*zoom/canvas.width),y:box.y+box.height*.5};
      });
      await page.mouse.click(point.x,point.y);
    } else await key('ArrowLeft');
    assert.equal(await page.locator('.device-survey').getAttribute('data-device'),String(state.yard.devices.at(-1).id));
    await click('.device-actions [data-action=dismantle]');
    await click('.device-confirm');
    await check(false);
    if (await page.locator('.yard-home[aria-expanded=true]').count()) await key('Escape');
    await click('[data-work=undo]');
    await check(true);
    console.log(lang,'enclosed horn, inspection, open a path, retest and undo');
  } finally { await page.close(); }
}

async function tour(lang, remote) {
  const size = lang === 'fr' ? [1366,768] : [1280,720];
  const sizes = path === 'dev' ? [[1920,1080],size] : [size];
  const page = await browser.newPage({viewport:{width:size[0],height:size[1]},reducedMotion:lang==='fr'?'reduce':'no-preference'});
  page.setDefaultTimeout(7500);
  page.on('pageerror', e=>errors.push(e.message));
  const act = q => page.locator(q).click();
  const follow = () => lang==='fr' ? act('.night-alert') : page.keyboard.press('Space');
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
    },{game:remote?rescue:game,lang});
    await page.goto(url);
    await act('[data-menu-item=continue]');
    await page.locator('.yard-desk .topbar').waitFor();
    await page.waitForTimeout(340);
    if(await page.locator('.yard-jumps').isVisible()) await act('.yard-jumps button:last-child');
    await act('.day-actions > button:last-child');
    await act('.nightfall .btn');
    if(remote) {
      await page.locator('.trap-empty').waitFor();
      if(path==='dev') await page.evaluate(()=>{
        const scene=window.__app.scene;
        const {sim}=scene;
        for(let i=0;i<2400&&!sim.opportunity(60).now;i++) sim.step(1/60);
        sim.drainEvents();
        scene.update=()=>scene.syncHud();
        scene.syncHud();
      });
      const alert=page.locator('.night-alert.urgent');
      await alert.locator('.alert-trap').filter({hasText:/Klaxon|Horn/i}).waitFor({timeout:75000});
      assert.ok(await alert.isEnabled());
      assert.match(await alert.innerText(), /Portail|Gate/i);
      assert.match(await alert.locator('.alert-trap').innerText(),/→ (Verger|Orchard)/i);
      assert.ok(await page.locator('.mini.priority.cue[aria-keyshortcuts="4"]').isVisible());
      if(path==='dev') await layouts('gate-needs-orchard');
      await follow();
      const horn=page.locator('.trap[data-trap="60"]');
      await page.locator('.trap.now[data-trap="60"]').waitFor();
      assert.ok(await page.locator('.trap-tabs [aria-pressed=true][data-page="2"]').isVisible());
      assert.ok(await alert.isDisabled());
      assert.match(await alert.innerText(), /Portail|Gate/i);
      const key=await horn.locator('.key b').innerText();
      assert.ok((await alert.locator('.alert-trap').innerText()).startsWith(key+' · '));
      assert.match(await page.locator('.energy-cell').innerText(),/100/);
      if(path==='dev') await layouts('orchard-horn');
      if(lang==='fr') await horn.click();
      else await page.keyboard.press('KeyQ');
      if(path==='dev') await page.evaluate(()=>{
        const scene=window.__app.scene;
        for(let i=0;i<135;i++)scene.sim.step(1/60);
        scene.syncHud();
      });
      const result = /3 attirés|3 lured/i;
      await page.locator('.cam-frame .trap-outcome').filter({hasText:result}).waitFor();
      assert.match(await page.locator('.energy-cell').innerText(),/82/);
      assert.equal(await page.locator('.mini[aria-keyshortcuts="1"] .giving-way').count(),0);
      await layouts('lured');
      await page.keyboard.press('Digit1');
      await page.locator('.mini[aria-keyshortcuts="4"] .trap-outcome').filter({hasText:result}).waitFor();
      assert.equal(await page.locator('.door-contact[data-contact=open]').count(),0);
      assert.equal(await page.locator('.door-contact.giving-way').count(),0);
      await shot('gate-saved');
      console.log(lang,size,'gate → orchard page 2 → horn, 3 lured, gate intact, 82% power');
      return;
    }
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
    await follow();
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
      await follow();
      await page.locator('.trap.now[data-trap="51"]').waitFor();
      await layouts('lights');
      await page.evaluate(()=>{
        const scene=window.__app.scene;
        scene.sim.device(60).state='armed';
        scene.syncHud();
      });
      await follow();
      await page.locator('.trap.now[data-trap="60"]').waitFor();
    }
    if(lang==='fr') await act('[data-trap="60"]');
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
    if(lang==='fr') await act('.mini[aria-keyshortcuts="2"]');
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
  for (const lang of ['fr','en']) await sealedHorn(lang);
  for (const remote of [true,false]) {
    await tour('fr', remote);
    await tour('en', remote);
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); await server?.close(); }
