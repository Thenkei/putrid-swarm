// Run against a fresh Vite dev server. Walk the real desk clock one tick at a time.
import { launch } from './browser.mjs';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

const [url,dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const browser = await launch();
try {
  for (const phone of [false,true]) {
    const page=await browser.newPage({viewport:phone?{width:844,height:390}:{width:1280,height:720},
      reducedMotion:phone?'reduce':'no-preference',isMobile:phone,hasTouch:phone});
    const errors=[];
    page.on('pageerror', e=>errors.push(e.message));
    await page.addInitScript(lang=>{
      for (const [k,v] of Object.entries({warned:'1',coach:'1',sound:'off',lang})) localStorage.setItem('putrid-swarm.'+k,v);
    },phone?'en':'fr');
    await page.goto(url);
    if (phone) await page.locator('.gate button').click();
    await page.waitForFunction(()=>window.__app&&!window.__app.pendingScene&&!document.querySelector('.loading'),null,{timeout:90000});
    // Exercise the synthesizer itself without changing the computer volume.
    const cues = await page.evaluate(async () => {
      const {audio}=await import('/src/engine/audio.ts');
      const render = async (name,enabled) => {
        const a = new audio.constructor();
        const ctx = a.ctx = new OfflineAudioContext(1,44100,44100);
        a.enabled=enabled;
        a.master=ctx.createGain();
        a.master.connect(ctx.destination);
        a.noiseBuffer=ctx.createBuffer(1,44100,44100);
        const noise=a.noiseBuffer.getChannelData(0);
        for(let i=0;i<noise.length;i++) noise[i]=Math.random()*2-1;
        a.play(name);
        const data=(await ctx.startRendering()).getChannelData(0);
        const peak=range=>range.reduce((max,v)=>Math.max(max,Math.abs(v)),0);
        return [peak(data),peak(data.subarray(44100*.33,44100*.5)),peak(data.subarray(44100*.9))];
      };
      return Promise.all([render('spring_snap',true),render('hedge_chimes',true),render('hedge_chimes',false)]);
    });
    const [spring,chime,mute]=cues;
    for(const cue of [spring,chime]) assert.ok(cue[0]>.04 && cue[0]<1 && cue[2]===0);
    assert.ok(chime[1]>spring[1]+.0001,'the brass rings out beyond the snap');
    assert.deepEqual(mute,[0,0,0]);
    for (const [kind,sector,key] of [['wire','grange',2],['chimes','portail',1]]) {
      const prefix=(phone?'still-':'live-')+kind;
      const shot=async label=>{ if(dir) await page.screenshot({path:dir+'/'+prefix+'-'+label+'.png'}); };
      await page.evaluate(async ({sector,kind})=>{
        const {newCampaign,startNight}=await import('/src/core/game.ts');
        const {NightScene}=await import('/src/scenes/night.ts');
        const {prepareWatch}=await import('/src/core/watch.ts');
        const {audio}=await import('/src/engine/audio.ts');
        const {project}=await import('/src/render/projection.ts');
        const a=window.__app, dog=kind==='chimes';
        const s={...newCampaign(83),day:dog?6:5,flags:{'week.version':1,
          ...(dog ? {'week.date.flood':6,'week.answer.flood':1} : {'week.date.tracks':5,'week.answer.tracks':1})}};
        a.state=startNight(prepareWatch(s,kind,sector)).value;
        const scene=new NightScene(a);
        a.swap(scene);
        const update=scene.update.bind(scene);
        scene.update=()=>{};
        const sounds=[];
        window.realPlay ??= audio.play.bind(audio);
        audio.play=(name,...args)=>{sounds.push([scene.sim.time,name]); window.realPlay(name,...args)};
        window.tickHedge=({left,frames=0})=>{
          const sim=scene.sim;
          if(left!==undefined){
            let limit=60*90;
            while(sim.installedRig.left>left && --limit>0) update(1/60);
            if(!limit) throw Error('stuck '+JSON.stringify([sim.time,scene.cam,scene.epic.active,scene.paused]));
          }
          for(let i=0;i<frames;i++) update(1/60);
          const v=scene.mainView;
          return {time:sim.time,rig:sim.installedRig,sounds:sounds.splice(0),aim:[v.cx,v.cy,v.zoom],
            stopped:sim.enemies.filter(e=>e.hedgeCatch).map(e=>{
              const p=project(v,e.x,e.y);
              return {id:e.id,at:e.hedgeCatch.at,space:Math.min(p.x-v.x,v.x+v.w-p.x)};
            })};
        };
      },{sector,kind});
      await page.keyboard.press('Digit'+key);
      await page.waitForFunction(sector=>window.__app.scene.cam===sector,sector);
      const tick=async args=>page.evaluate(args=>window.tickHedge(args),args);
      const start = await tick({frames:1});
      for (const left of [2,1,0]) {
        const event=await tick({left});
        assert.equal(event.rig.left,left);
        assert.ok(event.stopped.length>0);
        assert.match(await page.locator('.trap-auto').textContent(), new RegExp(left+'/3'));
        const hit = event.stopped.at(-1);
        assert.ok(hit.space>54,'whole catch fits the monitor '+JSON.stringify(hit));
        assert.deepEqual(event.aim,start.aim);
        assert.deepEqual(event.sounds.filter(([,name])=>['spring_snap','hedge_chimes'].includes(name)),
          [[hit.at,kind==='wire'?'spring_snap':'hedge_chimes']]);
        assert.equal(event.rig.struckAt,hit.at);
        if (left===2) {
          await shot('contact');
          // The menu must not consume any of the hold or issue the cue a second time.
          await page.keyboard.press('Escape');
          const paused = await tick({frames:15});
          assert.equal(paused.time,event.time);
          assert.deepEqual(paused.rig,event.rig);
          await page.keyboard.press('Escape');
        }
        await tick({frames:10});
        await shot('hit-'+left);
        if (left===2) {
          await tick({frames:35});
          await shot('hold');
        }
      }
      const end=await tick({frames:181});
      assert.deepEqual(end.stopped,[]);
      assert.deepEqual(end.aim,start.aim);
      console.log(prefix,'three catches in frame with synchronized cues and release');
      await shot('release');
      if (sector === 'portail') {
        // With the fixed hedge framing, the log still fires at its new
        // projected location (including the letterbox on a phone).
        const target = await page.evaluate(async () => {
          const {project}=await import('/src/render/projection.ts');
          const a=window.__app, scene=a.scene;
          const d=scene.sim.devices.find(d=>d.type==='log');
          const pos=project(scene.mainView,d.x+.5,d.y+.5);
          const rect=a.canvas.getBoundingClientRect();
          return {id:d.id,x:rect.left+pos.x*rect.width/1280,y:rect.top+pos.y*rect.height/720};
        });
        if (phone) await page.touchscreen.tap(target.x,target.y);
        else await page.mouse.click(target.x,target.y);
        await tick({frames:2});
        assert.notEqual(await page.evaluate(id=>window.__app.scene.sim.device(id).state,target.id),'armed','log fired');
      }
      assert.deepEqual(errors,[]);
    }
    await page.close();
  }
} finally { await browser.close(); }
