// node --import tsx tools/moped-ride-check.mjs [dev | URL | extracted game] [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { NightSim } from '../src/core/night.ts';
import { trackCell } from '../src/core/night-tracks.ts';
import { newGame, startNight, concludeNight } from '../src/core/game.ts';
import { launch } from './browser.mjs';

const [path = 'dev', dir] = process.argv.slice(2);
if (dir) await mkdir(dir, {recursive:true});
const host = '127.0.0.1';
const server = path === 'dev' ? await createServer({server:{host,port:4982,hmr:false,open:false}})
  : path.startsWith('http') ? null : await preview({build:{outDir:resolve(path)},preview:{host,port:0}});
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];

const dev = path === 'dev';
const game = {...newGame(11),hoursLeft:0,flags:{'epic.moped':1,'epic.lane':3}};

// A repeatable morning from a complete simulation, independent of how fast
// the browser clicked the lever in the live test.
function dawn(){
  const state = startNight({...game,flags:{'epic.moped':1,'epic.lane':0,'epic.spent':1}}).value;
  const sim = new NightSim(1,state.yard,state.seed,null,null,null,null,null,28,state);
  for(let i=0;i<18000 && sim.outcome==='ongoing';i++){
    sim.step(1/60);
    if(i===1115) assert.ok(sim.launchMoped('portail'));
    sim.drainEvents();
  }
  assert.equal(sim.outcome,'survived');
  const morning = concludeNight(state,sim);
  assert.deepEqual(morning.lastNight.moped.hits.map(h=>h.by),['blades','blades','blast']);
  return morning;
}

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
  const read = ()=>page.evaluate(()=>JSON.parse(localStorage.getItem('putrid-swarm.save.v1')));
  async function check(label, selector){
    for(const [width,height] of sizes){
      if(dev){
        await page.setViewportSize({width,height});
        await page.waitForTimeout(140);
      }
      const issues = await page.evaluate(sel=>{
        const issues=[];
        for(const n of document.querySelectorAll(sel)){
          const b=n.getBoundingClientRect();
          if(!b.width)continue;
          if(n.scrollWidth>n.clientWidth+1 || n.scrollHeight>n.clientHeight+1) issues.push(n.className+' overflow');
          if(b.x<-.6||b.y<-.6||b.right>innerWidth+.6||b.bottom>innerHeight+.6) issues.push(n.className+' cropped');
          if(n.matches('button:enabled,input:enabled,select:enabled') && !n.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)))
            issues.push(n.className+' covered');
        }
        const wave=document.querySelector('.night-top .wave-cell')?.getBoundingClientRect();
        const ammo=document.querySelector('.night-top .shells-cell')?.getBoundingClientRect();
        if(wave?.width && ammo?.width && wave.right>ammo.left)issues.push('wave over shells');
        return issues;
      },selector);
      if(issues.length)errors.push({label,lang,width,issues});
      await shot(label);
    }
  }
  async function load(state){
    await page.goto(url);
    await page.evaluate(({state,lang})=>{
      localStorage.setItem('putrid-swarm.save.v1',JSON.stringify(state));
      for(const [k,v] of Object.entries({warned:'1',sound:'off',coach:'1',lang}))localStorage.setItem('putrid-swarm.'+k,v);
    },{state,lang});
    await page.reload();
    if(touch)await act('.gate button');
    await act('[data-menu-item=continue]');
    await page.evaluate(()=>document.fonts.ready);
  }
  try{
    await load(game);
    await page.locator('.yard-desk').waitFor();
    await page.waitForTimeout(380);
    for(const lane of dev?[0,1,2,3,0]:[0]){
      await act('[data-lying=moped] .yard-mark');
      assert.equal((await read()).flags['epic.lane'],lane);
      await page.waitForTimeout(1060);
      assert.ok(await page.locator('.moped-aim').evaluate(n=>n.scrollHeight<=n.clientHeight+1));
      await shot(lane?'aim-'+lane:'aim');
    }
    if(await page.locator('.yard-jumps').isVisible())await act('.yard-jumps button:last-child');
    await act('.day-actions > button:last-child');
    await act('.nightfall .btn');
    const lever='.btn.epic-launch.moped-illustrated';
    await page.locator(lever).waitFor();
    if(dev)await page.evaluate(()=>{
      const scene=window.__app.scene;
      while(scene.sim.time<18.6)scene.sim.step(1/60);
      scene.sim.drainEvents();
      const update=scene.update.bind(scene);
      scene.update=dt=>scene.sim.mopedRide?update(dt):scene.syncHud();
      scene.syncHud();
    });
    // The first three-target window lasts only 380 ms. Sample each rendered
    // frame so locator backoff cannot skip it and match a later wave.
    await page.waitForFunction(sel=>{
      const button=document.querySelector(sel);
      return button?.dataset.stage==='crowd' && /≈ 3 /.test(button.textContent);
    },lever,{polling:'raf',timeout:33000});
    assert.match(await page.locator('.wave-cell').innerText(),/1\s*\/\s*3/);
    if(dev){
      assert.equal(await page.evaluate(()=>window.__app.scene.epic.mopedMarks.length),3);
      await page.evaluate(()=>{
        const scene=window.__app.scene;
        scene.sim.cameraLost='portail';
        scene.syncHud();
      });
      assert.match(await page.locator(lever).innerText(),/aveugle|blind/i);
      assert.equal(await page.evaluate(()=>window.__app.scene.epic.mopedMarks.length),0);
      await page.evaluate(()=>{
        const scene=window.__app.scene;
        scene.sim.cameraLost=null;
        scene.syncHud();
      });
      await page.locator(lever+'[data-stage=crowd]').waitFor();
    }
    await check('cue',lever);
    // Let the first two get close enough to the armed stakes to win
    // the race against the blades. They are still walking on camera.
    if(dev)await page.evaluate(()=>{
      const scene=window.__app.scene;
      for(let i=0;i<30;i++)scene.sim.step(1/60);
      scene.syncHud();
      if(scene.sim.enemies.filter(e=>e.alive).length<3)throw Error('forecast came too late');
    });
    await page.waitForFunction(sel=>{
      const button=document.querySelector(sel);
      return button?.dataset.stage==='armed' && /≈ 1 · (Pieux|Stakes) ≈ 2/.test(button.textContent);
    },lever,{polling:'raf'});
    if(dev)assert.equal(await page.evaluate(()=>window.__app.scene.epic.mopedMarks.length),1);
    await check('intercept',lever);
    await act(lever);
    assert.equal((await read()).flags['epic.spent'],1);
    await page.waitForTimeout(1360);
    await shot('run');
    await page.locator(lever+'[data-stage=spent]').waitFor();
    assert.match(await page.locator(lever).innerText(),/1 (touché|hit)/i);
    assert.ok(await page.locator(lever).isDisabled());
    await check('spent',lever);

    if(dev){
      // Take this exact ride into the morning, with the other traps still
      // active. They can beat the moped to a target during the crossing.
      const actual=await page.evaluate(()=>{
        const scene=window.__app.scene;
        const pass=scene.sim.mopedPass;
        scene.update=()=>scene.syncHud();
        for(let i=0;i<12000&&scene.sim.outcome==='ongoing';i++){
          scene.sim.step(1/60);
          scene.consume(scene.sim.drainEvents().filter(e=>e.type==='outcome'));
        }
        if(scene.sim.outcome!=='survived')throw Error('no sunrise');
        scene.ending.t=2.7;
        scene.syncHud();
        return pass;
      });
      await act('.dawn-report');
      await page.locator('.report').waitFor();
      assert.deepEqual((await read()).lastNight.moped,actual);
      assert.equal(actual.hits.length,1);
      assert.equal(actual.hits[0].by,'blast');
      await act('.traces-open');
      await act('.traces-moped');
      assert.equal(+await page.locator('.traces-seek').inputValue(),actual.hits[0].step);
      await shot('live-contacts');
    }

    const morning=dawn();
    await load(morning);
    await page.locator('.report').waitFor();
    await page.waitForTimeout(680);
    assert.match(await page.locator('.report table').innerText(),/3 touchés · 3 à terre|3 hit · 3 down/i);
    await shot('report');
    const before=await read();
    await act('.traces-open');
    await act('.traces-moped');
    const seek=page.locator('.traces-seek');
    const hits=morning.lastNight.moped.hits;
    for(const [i,hit] of hits.entries()){
      if(i)await act('.traces-next');
      assert.equal(Number(await seek.inputValue()),hit.step);
      assert.match(await page.locator('.traces-impact').innerText(),i===2?/Souffle|Blast/:/Lames|Blades/);
    }
    await check('impact','.night-traces,.night-traces :is(button,input,select,.traces-caption,.traces-yard)');
    await seek.press('Home');
    assert.equal(await seek.inputValue(),'0');
    await act('.traces-impact');
    assert.equal(+await seek.inputValue(),hits[2].step);
    await act('.traces-turn');
    await shot('turn');
    await act('.traces-hedges [data-sector=portail]');
    assert.ok(await page.locator('.traces-kind').isVisible());
    await act('.traces-moped');
    await act('.traces-prev');
    assert.equal(+await seek.inputValue(),hits[2].step);
    assert.deepEqual(await read(),before);
    await act('.traces-visit');
    await page.locator('.morning-inspect-caption').waitFor();
    await page.waitForTimeout(720);
    await shot('spot');
    if(dev){
      const cell=trackCell(morning.lastNight.tracks[hits[2].index].cells[hits[2].step]);
      assert.deepEqual(await page.evaluate(()=>window.__app.scene.inspection.frame.inspectionSpot),{x:cell.x+.5,y:cell.y+.5});
    }
    if(dev) {
      // The motor can hit the carrier while she holds out her pen.
      // No release advice even if three other people are in the lane.
      await page.evaluate(async game=>{
        const app=window.__app;
        const {startNight}=await import('/src/core/game.ts');
        const {NightScene}=await import('/src/scenes/night.ts');
        app.state=startNight({...game,day:5,flags:{'epic.moped':1},yard:{...game.yard,devices:[]}}).value;
        const scene=new NightScene(app);
        app.swap(scene);
        scene.update=()=>scene.syncHud();
        const sim=scene.sim;
        const carrier=sim.spawn('mail','portail',false);
        for(let i=0;i<660&&carrier.boss.phase!=='signature';i++)sim.step(1/60);
        if(carrier.boss.phase!=='signature')throw Error('no signature');
        for(const x of [8.5,10.5,12.5])Object.assign(sim.spawn('shambler','portail',false),{x,y:19.5,stunnedFor:4});
        sim.drainEvents();
        scene.syncHud();
      },game);
      await page.locator(lever+'[data-stage=letter]').waitFor();
      assert.match(await page.locator(lever).innerText(),/lettre en danger|letter at risk/i);
      assert.ok(await page.locator(lever).isEnabled());
      await check('letter',lever);
      await act(lever);
      assert.ok(await page.evaluate(()=>{
        const sim=window.__app.scene.sim;
        for(let i=0;i<160;i++)sim.step(1/60);
        return sim.report().letterRefused;
      }));

      // Stress the desk with the entire gate surge in view at the same time.
      const stress = await page.evaluate(async game=>{
        const app=window.__app;
        const {startNight}=await import('/src/core/game.ts');
        const {GATE_CROWD}=await import('/src/core/data/waves.ts');
        const {NightScene}=await import('/src/scenes/night.ts');
        app.state=startNight({...game,day:5,flags:{'epic.moped':1}}).value;
        const scene=new NightScene(app);
        app.swap(scene);
        scene.update=()=>{};
        const sim=scene.sim;
        for(let i=0;i<GATE_CROWD.walkers+GATE_CROWD.runners;i++){
          const e=sim.spawn(i<GATE_CROWD.walkers?'shambler':'runner','portail',false);
          e.x=5.5+i%12;
          e.y=16.5+Math.floor(i/12);
        }
        sim.time=19;
        const parts=[];
        do{
          const start=performance.now();
          scene.epic.syncEquipment();
          parts.push(performance.now()-start);
        }while(scene.epic.projection && parts.length<40);
        return {count:scene.epic.mopedMarks.length,steps:parts.length,max:Math.max(...parts)};
      },game);
      console.log(lang,'gate crowd',stress);
      assert.ok(stress.count>10&&stress.steps<40);
      await check('crowd',lever);
    }
    console.log(lang,'aim, live estimates, stakes, single ride, report, contacts, turn, inspection OK');
  }catch(error){
    await shot('error');
    throw error;
  }finally{await page.close();}
}
try{
  await tour('fr',true);
  await tour('en',false);
  assert.deepEqual(errors,[]);
}finally{
  await browser.close();
  await server?.close();
}
