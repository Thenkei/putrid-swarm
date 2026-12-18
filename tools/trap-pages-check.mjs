// node --import tsx tools/trap-pages-check.mjs [dev | URL | extracted game] [screenshots] [cases]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { newGame } from '../src/core/game.ts';
import { launch } from './browser.mjs';

const [path = 'dev', dir, cases = 'touch,mouse'] = process.argv.slice(2);
if (dir) await mkdir(dir, { recursive: true });
const host = '127.0.0.1';
const server = path === 'dev' ? await createServer({ server: { host, port: 4972, hmr:false, open:false } })
  : path.startsWith('http') ? null : await preview({ build: { outDir: resolve(path) }, preview: { host, port: 0 } });
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];
const key = 'putrid-swarm.save.v1';
const game = newGame(11);
const log = game.yard.devices.find(d=>d.type==='log');
log.id = 60;
for (let i=0; i<6; i++) game.yard.devices.push({...log, id:50+i, type:'floodlight', hp:60, x:7+i, y:18});
game.yard.devices.push({...log, id:61, type:'horn', hp:70, x:14, y:18});
game.yard.nextDeviceId = 62;

async function tour(lang, touch) {
  const sizes = touch ? [[390,844],[320,568],[360,640],[768,1024],[568,320],[844,390]] : [[1280,720],[1920,1080]];
  const page = await browser.newPage({viewport:{width:sizes[0][0],height:sizes[0][1]},
    isMobile:touch,hasTouch:touch,reducedMotion:touch?'reduce':'no-preference'});
  page.setDefaultTimeout(7500);
  page.on('pageerror', e=>errors.push(e.message));
  const tap = q => touch ? page.locator(q).tap() : page.locator(q).click();
  const press = k => page.keyboard.press(k);
  const selected = n => page.locator('.trap-tabs [aria-pressed=true][data-page="'+n+'"]').waitFor();
  const turn = pageNo => tap('.trap-tabs [data-page="'+pageNo+'"]');
  const shot = async label=>{
    if (dir) await page.screenshot({path:dir+'/'+lang+'-'+page.viewportSize().width+'-'+label+'.png'});
  };
  const layouts = async label=>{
    for (const [width,height] of sizes) {
      await page.setViewportSize({width,height});
      await page.waitForTimeout(140);
      const issues=await page.evaluate(()=>{
        const issues=[];
        const selector='.trap-tabs button,.trap,.trap .status,.trap .key,.night-alert,.trap-bar,.door-contact,.yard-drill header,.drill-play';
        for(const node of document.querySelectorAll(selector)){
          const r=node.getBoundingClientRect();
          if(!r.width) continue;
          if(r.left<-.6||r.top<-.6||r.right>innerWidth+.6||r.bottom>innerHeight+.6)
            issues.push([node.className,'clipped',r.toJSON()]);
          if(node.scrollWidth>node.clientWidth+1 || node.scrollHeight>node.clientHeight+1)
            issues.push([node.className,'overflow',node.scrollWidth-node.clientWidth,node.scrollHeight-node.clientHeight]);
          if(node.matches('button:enabled')&&!node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))
            issues.push([node.className,'covered']);
        }
        return issues;
      });
      if(issues.length) errors.push({label,width,issues});
      await shot(label);
    }
    await page.setViewportSize({width:sizes[0][0],height:sizes[0][1]});
    await page.waitForTimeout(150);
  };
  try {
    await page.addInitScript(({key,lang,game})=>{
      localStorage.setItem(key,JSON.stringify(game));
      for(const [k,v] of Object.entries({warned:'1',sound:'off',coach:'1',lang})) localStorage.setItem('putrid-swarm.'+k,v);
    },{key,lang,game});
    await page.goto(url);
    if(touch) await tap('.gate button');
    await tap('[data-menu-item=continue]');
    await page.locator('.yard-desk').waitFor();
    await page.waitForTimeout(400);
    const save = ()=>page.evaluate(k=>localStorage.getItem(k),key);
    const before = await save();
    await tap(touch?'.drill-quick':'.drill-launch');
    await selected(1);
    await turn(2);
    assert.equal(await page.locator('.drill-traps button:visible').count(),2);
    await press('PageDown');
    await selected(1);
    await tap('.drill-play');
    await page.locator('.yard-drill[data-phase=aim]').waitFor({timeout:24000});
    await selected(2);
    assert.ok(await page.locator('[data-trap="60"].cue').isVisible());
    await press('PageUp');
    await selected(2);
    await layouts('practice');
    if(touch) await tap('.drill-traps .cue');
    else await press('KeyQ');
    await page.locator('.yard-drill[data-phase=clear]').waitFor();
    await tap('.drill-close');
    assert.equal(await save(),before);
    if(await page.locator('.yard-jumps').isVisible()) await tap('.yard-jumps button:last-child');
    await tap('.day-actions > button:last-child');
    await tap('.modal[aria-labelledby="wait-night-question"] .btn-primary');
    await tap('.nightfall .btn');
    await selected(1);
    assert.equal(await page.locator('.trap').count(),6);
    await layouts('first');
    if(touch) await turn(2);
    else await press('PageUp');
    await selected(2);
    assert.equal(await page.locator('.trap').count(),2);
    await press('Digit2');
    await page.locator('.trap-pages:visible').waitFor({state:'hidden'});
    await press('Digit1');
    await selected(2);
    await layouts('second');
    await press('KeyY');
    assert.equal(await page.locator('.trap.active').count(),0);
    if(touch) await tap('.trap[data-trap="61"]');
    else await press('KeyW');
    await page.locator('.trap.active[data-trap="61"]').waitFor();
    assert.match(await page.locator('.energy-cell').innerText(),/82/);
    await shot('horn');
    await turn(1);
    await selected(1);
    assert.equal(await page.locator('.trap.active').count(),0);
    console.log(lang,sizes.length,'layouts, practice log, camera memory, empty key and 18% horn');
  } finally { await page.close(); }
}

// Advance the real simulation to a frame that would otherwise last only a few milliseconds.
async function deskCases() {
  const page = await browser.newPage({viewport:{width:1280,height:720}});
  page.setDefaultTimeout(7000);
  page.on('pageerror', e=>errors.push(e.message));
  const press = k=>page.keyboard.press(k);
  const shot = async label=>{
    if(dir) await page.screenshot({path:dir+'/fr-1280-'+label+'.png'});
  };
  try {
    await page.addInitScript(()=>{
      for(const [k,v] of Object.entries({warned:'1',sound:'off',lang:'fr'})) localStorage.setItem('putrid-swarm.'+k,v);
    });
    await page.goto(url);
    await page.waitForFunction(()=>window.__app&&!window.__app.pendingScene&&!document.querySelector('.loading'),null,{timeout:60000});
    await page.evaluate(async game=>{
      const {startNight}=await import('/src/core/game.ts');
      const {NightScene}=await import('/src/scenes/night.ts');
      const a=window.__app;
      window.fixture=kind=>{
        if(kind==='coach') localStorage.removeItem('putrid-swarm.coach');
        else localStorage.setItem('putrid-swarm.coach','1');
        const barnLight = {...game.yard.devices.find(d=>d.id===50),id:62,x:16,y:10};
        const yard = {...game.yard,devices:[...game.yard.devices,barnLight],nextDeviceId:63};
        a.state=startNight(kind==='hand'?{...game,day:2,yard,orchard:'maimed'}:game).value;
        const desk=new NightScene(a);
        a.swap(desk);
        const sim=desk.sim;
        const update=desk.update.bind(desk);
        desk.update=()=>desk.syncHud();
        window.tick=n=>{for(let i=0;i<n;i++) update(1/60)};
        if(kind==='hand') return;
        for(let i=0;i<6500&&!sim.opportunity(60).now;i++) sim.step(1/60);
        if(!sim.opportunity(60).now) throw Error('log out of range');
        sim.drainEvents();
        if(kind==='coach') desk.maybeCoach();
        desk.syncHud();
      };
      window.fixture('signal');
    },game);
    await page.locator('.trap-tabs .ready[data-page="2"]').waitFor();
    await shot('alert');
    const alert=page.locator('.night-alert');
    assert.match(await alert.textContent(), /Page 2.*Rondin.*2/i);
    await press('Space');
    await page.locator('.trap.now[data-trap="60"]').waitFor();
    assert.ok(await alert.isDisabled());
    assert.ok((await alert.innerText()).includes(await page.locator('[data-trap="60"] .key b').innerText()));
    assert.match(await page.locator('[data-trap="60"] .status').innerText(),/2 cibles/i);
    await shot('targets');
    assert.deepEqual(await page.evaluate(()=>window.__app.scene.deviceVisuals('portail').filter(d=>d.label).map(d=>d.id)),[60,61]);
    await press('PageUp');
    // Choosing another camera by number preserves the gate's selected page.
    await press('Digit2');
    await page.locator('.mini.cue[aria-keyshortcuts="1"]').waitFor();
    await shot('other-camera');
    await press('Digit1');
    await page.locator('.trap-tabs [aria-pressed=true][data-page="1"]').waitFor();
    await page.evaluate(()=>{
      const s=window.__app.scene;
      s.sim.cameraLost='portail';
      s.syncHud();
    });
    assert.equal(await page.locator('.trap-tabs .ready,.trap.now').count(),0);
    assert.equal(await page.locator('.alert-trap').textContent(),'');
    assert.doesNotMatch(await page.locator('.trap-bar').innerText(),/cibles/i);
    await press('PageDown');
    assert.equal(await page.locator('.trap.now').count(),0);
    await press('KeyQ');
    await page.locator('.trap.active[data-trap="60"]').waitFor();
    await shot('blind');
    await page.evaluate(()=>window.fixture('coach'));
    await page.locator('.trap.coaching-target[data-trap="60"]').waitFor();
    await press('PageUp');
    assert.equal(await page.locator('.trap-tabs [aria-pressed=true]').innerText(),'2');
    assert.equal(await page.locator('.coach kbd').innerText(),await page.locator('.trap.coaching-target .key b').innerText());
    await shot('coach');
    await press('KeyQ');
    await page.locator('.trap.active[data-trap="60"]').waitFor();
    await page.evaluate(()=>window.fixture('hand'));
    await press('PageDown');
    await press('Digit2');
    await press('Digit1');
    await press('KeyW');
    await press('PageUp');
    assert.match(await page.locator('.hand-queue').innerText(),/\/2/);
    await shot('queue');
    await page.evaluate(()=>window.tick(75));
    assert.deepEqual(await page.evaluate(()=>[51,61].map(id=>window.__app.scene.sim.device(id).state)),['armed','active']);
    // A queued camera switch changes which set of keys the hand will reach.
    await page.evaluate(()=>window.fixture('hand'));
    await press('PageDown');
    await press('Digit2');
    await page.evaluate(()=>window.tick(75));
    await press('KeyQ');
    await press('Digit1');
    await press('KeyQ');
    assert.deepEqual(await page.evaluate(()=>window.__app.scene.sim.handView().queue),
      [{kind:'look',sector:'portail'},{kind:'key',slot:6}]);
    await page.evaluate(()=>window.tick(130));
    assert.deepEqual(await page.evaluate(()=>[50,60].map(id=>window.__app.scene.sim.device(id).state)),['armed','active']);

    // Follow an actual call while the hand is still at the barn controls.
    // The following press must address slot 6 even before the camera retunes.
    await page.evaluate(()=>window.fixture('hand'));
    await press('Digit2');
    await page.evaluate(()=>window.tick(75));
    await press('KeyQ');
    await page.evaluate(()=>{
      const {sim}=window.__app.scene;
      const log=sim.device(60);
      for (let i=0;i<2;i++) Object.assign(sim.spawn('shambler','portail',false),{x:log.x+.4+i*.2,y:log.y+.5});
      window.__app.scene.syncHud();
    });
    await page.locator('.mini.cue[aria-keyshortcuts="1"]').waitFor();
    assert.match(await alert.innerText(),/Rondin.*2/i);
    await press('Space');
    await press('KeyQ');
    assert.deepEqual(await page.evaluate(()=>window.__app.scene.sim.handView().queue),
      [{kind:'look',sector:'portail'},{kind:'key',slot:6}]);
    await page.locator('.mini.cue[aria-keyshortcuts="1"]').waitFor({state:'hidden'});
    await page.evaluate(()=>window.tick(67));
    await page.locator('.trap.queued[data-trap="60"]').waitFor();
    assert.equal(await page.locator('.trap.now,.trap-tabs .ready').count(),0);
    assert.equal(await page.locator('.alert-trap').textContent(),'');
    await shot('alert-queued');
    await page.evaluate(()=>window.tick(64));
    assert.deepEqual(await page.evaluate(()=>[50,60].map(id=>window.__app.scene.sim.device(id).state)),['armed','active']);

    // The carrier temporarily hands two automatic devices over to a full desk.
    await page.evaluate(async ()=>{
      const {layout}=await import('/tests/operator.ts');
      const {sectorOf}=await import('/src/core/map.ts');
      const {BARRICADE, DEVICES}=await import('/src/core/data/devices.ts');
      const {startNight,newGame}=await import('/src/core/game.ts');
      const {NightScene}=await import('/src/scenes/night.ts');
      const start = layout(newGame(42), 5);
      let next = start.yard.nextDeviceId;
      const gate = [['spikes', 10, 14], ['log', 9, 15], ['spikes', 10, 17], ['horn', 11, 17], ['barrier', 10, 16], ['floodlight', 8, 18], ['floodlight', 9, 18], ['floodlight', 12, 18]]
        .map(([type, x, y]) => ({ id: next++, type, facing: 0, x, y, hp: DEVICES[type].maxHp, broken: false }));
      const strong = { level: 1, hp: BARRICADE.maxHp[1] };
      const yard = { ...start.yard, nextDeviceId: next, barricades: { portail: strong, grange: strong, arriere: strong, verger: strong },
        devices: [...start.yard.devices.filter(d => sectorOf(d.x, d.y) !== 'portail'), ...gate] };
      const a=window.__app;
      a.state=startNight({...start,day:5,yard,orchard:'spared',shed:'freed'}).value;
      const desk=new NightScene(a);
      a.swap(desk);
      desk.update=()=>desk.syncHud();
      const {sim}=desk;
      for(let i=0;i<8000&&!sim.takesOrder(gate[0].id);i++) sim.step(1/60);
      for(let i=0;i<250&&sim.device(gate[0].id).state!=='armed';i++) sim.step(1/60);
      sim.drainEvents();
      desk.syncHud();
    });
    await page.locator('.trap-tabs [data-page="2"]').waitFor();
    assert.match(await page.locator('.trap-auto').innerText(),/aucun/i);
    assert.equal(await page.locator('.trap-tabs .ready').count(),0);
    await press('PageDown');
    assert.match(await page.locator('.trap.carrier .status').innerText(),/Factrice/i);
    await shot('carrier');
    await page.evaluate(()=>{
      const desk=window.__app.scene;
      for(let i=0;i<380;i++) desk.sim.step(1/60);
      desk.syncHud();
    });
    assert.equal(await page.locator('.trap-pages:visible').count(),0);
    assert.equal(await page.locator('.trap').count(),6);
    assert.match(await page.locator('.trap-auto').innerText(),/Pieux/i);
    console.log('Other-page cue, signal loss, coach, queued presses and temporary controls at the gate');
  } finally { await page.close(); }
}

try {
  if(path==='dev') await deskCases();
  if(cases.includes('touch')) await tour('fr',true);
  if(cases.includes('mouse')) await tour('en',false);
  assert.deepEqual(errors,[]);
} finally { await browser.close(); await server?.close(); }
