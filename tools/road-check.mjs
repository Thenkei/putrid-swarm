// node tools/road-check.mjs http://127.0.0.1:5173/ [screenshot directory]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launch } from './browser.mjs';

const [url, dir] = process.argv.slice(2);
if (dir) await mkdir(dir, {recursive:true});
const browser = await launch();
try {
  for (const [lang, phone, screens] of [
    ['fr',true,[[568,320],[320,568],[390,844],[844,390]]],
    ['en',true,[[768,1024],[667,375]]],
    ['fr',false,[[1280,720],[640,360]]],
  ]) {
    const page = await browser.newPage({hasTouch:phone,isMobile:phone,reducedMotion:lang==='fr'?'no-preference':'reduce'});
    const errors = [];
    page.on('pageerror', e=>errors.push(e.message));
    await page.addInitScript(lang => {
      for (const [k,v] of Object.entries({lang,coach:'1',sound:'off',warned:'1'})) localStorage.setItem('putrid-swarm.'+k,v);
    },lang);
    await page.goto(url);
    if (phone) await page.locator('.gate button').tap();
    await page.waitForFunction(()=>window.__app && !window.__app.pendingScene && !document.querySelector('.loading'),null,{timeout:90000});
    const press = selector=>phone?page.locator(selector).tap():page.locator(selector).click();
    const settle = async selector=>{
      await page.locator(selector).waitFor();
      await page.waitForFunction(()=>!window.__app.pendingScene && window.__app.fade===0);
    };
    const check = async selectors=>{
      const issues = await page.evaluate(selectors=>{
        const boxes = [], issues = [];
        for (const selector of selectors) for (const node of document.querySelectorAll(selector)) {
          const r = node.getBoundingClientRect();
          if (!r.width || !r.height) continue;
          if (r.x < -1 || r.y < -1 || r.right>innerWidth+1 || r.bottom>innerHeight+1 || node.scrollWidth>node.clientWidth+1)
            issues.push(['clipped',selector,r.toJSON(),node.scrollWidth-node.clientWidth]);
          if (node.matches('button')) {
            if (r.height<43.5 || r.width<43.5) issues.push(['small',selector]);
            const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
            if (!node.contains(hit)) issues.push(['blocked',selector,hit?.className]);
          }
          for (const [label,b] of boxes) if (r.left < b.right-1 && r.right > b.left+1 && r.top < b.bottom-1 && r.bottom > b.top+1)
            issues.push(['overlap',selector,label]);
          boxes.push([selector,r]);
        }
        return issues;
      },selectors);
      assert.deepEqual(issues,[]);
    };
    for (const [width,height] of screens) {
      console.log(lang,width,height);
      await page.setViewportSize({width,height});
      const shot = async name=>{
        await page.waitForTimeout(210);
        if (dir) await page.screenshot({path:dir+'/'+lang+width+'-'+name+'.png'});
      };
      const speaker = width===390 || width===640 || lang==='en'?'camper':'mail';
      const approach = async skip=>{
        await page.evaluate(async ({speaker,skip})=>{
          const {newCampaign}=await import('/src/core/game.ts');
          const {MapScene}=await import('/src/scenes/map.ts');
          const {hush}=await import('/src/engine/voice.ts');
          hush();
          const a=window.__app;
          a.state={...newCampaign(11),day:speaker==='camper'?4:2};
          a.swap(new MapScene(a));
          a.scene.drive('hardware');
          a.tick(.25);
          if (a.scene.options.approach!==speaker) throw Error('wrong stop');
          if (!skip) {
            // Complete the last braking frame rather than covering the handoff with a fade.
            const s=a.scene;
            s.time=s.roadStart+s.drive.plan.seconds-.01;
            s.drive.elapsed=s.drive.plan.seconds-.01;
            s.summary.hidden=false;
            a.tick(.24);
            if (!a.cutPending || !s.lastView) throw Error('no seamless handoff');
            a.tick(.01);
            if (a.fade) throw Error('dark frame');
          }
        },{speaker,skip});
        if (skip) await press('.travel-skip');
        await settle('.road-talk.at-stop');
        return page.evaluate(()=>{
          const a=window.__app, frame=a.scene.windscreen;
          const c=document.createElement('canvas');
          c.width=96; c.height=54;
          const ctx=c.getContext('2d');
          ctx.drawImage(frame,0,0,c.width,c.height);
          const stop=c.toDataURL();
          ctx.drawImage(a.canvas,0,0,c.width,c.height);
          if (stop!==c.toDataURL()) throw Error('conversation changed road painting');
          return [stop,a.state.hoursLeft,a.state.rng];
        });
      };
      const skipped=await approach(true);
      assert.deepEqual(await approach(false),skipped,'identical road stop, clock and RNG');
      await shot(speaker);
      await check(['.road-choices button']);
      await press('.road-choices button:first-child');
      await shot('tip');
      await check(['.road-choices button']);

      const expected=await page.evaluate(async () => {
        const {newCampaign,travelTo,arriveHome}=await import('/src/core/game.ts');
        const {goHomeStretch}=await import('/src/scenes/flow.ts');
        const {hush,showSubtitle}=await import('/src/engine/voice.ts');
        const a=window.__app;
        a.swap({update(){},render(){}});
        hush();
        const trip=travelTo(newCampaign(11),'hardware').value.state;
        a.state={...trip,where:'road',hoursLeft:1.75,encounter:null,flags:{...trip.flags,'epic.loaded':1},
          outing:{...trip.outing,yardMinutes:120,shells:2,trunk:{wood:4,scrap:3,wire:2,springs:1,battery:1},
            parted:{...trip.outing.parted,scrap:1}}};
        a.save();
        const wanted=arriveHome(a.state).value.state;
        goHomeStretch(a);
        showSubtitle('Attention !',15);
        a.tick(.23);
        a.tick(.23);
        const s=a.scene;
        s.update(1);
        if (document.querySelector('.fm-caption').textContent) throw Error('two speakers');
        s.update=()=>{};
        return {inventory:wanted.inventory,shells:wanted.shells,rng:wanted.rng,hours:wanted.hoursLeft};
      });
      const save=()=>page.evaluate(()=>window.__app.loadSave());
      const road=await save();
      const forward=page.locator('.fm-key').last();
      for (let n=0;n<3;n++) {
        if (phone) await forward.tap();
        else await page.keyboard.press('ArrowRight');
      }
      await page.evaluate(()=>window.__app.scene.drive.update(.1));
      assert.match(await page.locator('.fm-display small').innerText(),/101.2/);
      assert.equal(await page.locator('#subtitle.on').count(),0);
      await shot('radio');
      const buttons=['.travel-controls button','.travel-summary header'];
      await check([...buttons,'.fm-caption','.fm-key','.fm-power']);
      if (width===320 || width===844 || width===1280) {
        await page.evaluate(()=>{
          const s=window.__app.scene;
          delete s.update;
          s.drive.elapsed=s.drive.plan.seconds-.01;
          s.update(.02);
          if (s.engineStopped) throw Error('engine stopped before the tyres');
          s.update=()=>{};
        });
        await shot('brake');
        await check([...buttons,'.travel-load']);
      }
      const frame=()=>page.evaluate(()=>{
        const road=window.__app.scene.drive;
        const image=document.createElement('canvas');
        image.width=160; image.height=90;
        const ctx=image.getContext('2d');
        ctx.scale(1/8,1/8);
        road.render(ctx,0);
        return Array.from(ctx.getImageData(0,0,image.width,image.height).data);
      });
      const rolling=await frame();
      if (phone) await press('.travel-inspect');
      else await page.keyboard.press('KeyC');
      await settle('.travel-summary.reading .travel-load');
      // Repeated Chrome draws can round a handful of downsampled channels
      // up or down by one, even with no change to the scene at all.
      const afterOpen=await frame();
      const changes=afterOpen.map((value,i)=>Math.abs(value-rolling[i])).filter(Boolean);
      assert.ok(changes.length<=64 && changes.every(d=>d===1),'no camera jump when the boot opens');
      await shot('load');
      await check([...buttons,'.travel-load']);
      assert.equal(await page.locator('.travel-load .lost').count(),2);
      assert.match(await page.locator('.travel-time').innerText(),/17:15.*15 min/i);
      const returnStop=await page.evaluate(()=>{
        const s=window.__app.scene;
        delete s.update;
        const delay=s.drive.secondsToStop;
        if (!(delay>0 && delay<=2.81)) throw Error('braking should already be under way');
        s.update(delay-.01);
        if (s.engineStopped) throw Error('engine stopped with the wagon still moving');
        s.update(30);
        if (!s.engineStopped) throw Error('engine still running over the receipt');
        return s.drive.parked;
      });
      // Reading now persists the stopped wagon and the dial for a reload.
      // No stock, cargo, time or other campaign state may change yet.
      assert.deepEqual(await save(),{...road,
        flags:{...road.flags,'fm:preset':2,'fm:dance':1,'fm:firstDance':road.day},
        outing:{...road.outing,returnStop},
      },'no early unload while reading');
      await press('.travel-skip');
      await settle('.yard-frame');
      const after=await save();
      assert.equal(after.outing,null);
      assert.equal(after.where,'home');
      assert.equal(after.flags['fm:preset'],2);
      assert.deepEqual({inventory:after.inventory,shells:after.shells,rng:after.rng,hours:after.hoursLeft},expected);
      if (width <= 1024) {
        await shot('unloaded');
        const moped='[data-lying=moped] .yard-mark';
        await check([moped,'#subtitle.on','#toast .toast-good']);
        assert.ok(await page.locator(moped).evaluate(button => {
          const box=button.getBoundingClientRect(), list=button.closest('.yard-scroll').getBoundingClientRect();
          return box.top>=list.top-1 && box.bottom<=list.bottom+1;
        }));
        assert.equal(after.flags['epic.lane'] ?? 0,0);
        await press(moped);
        const aimed=await save();
        assert.equal(aimed.flags['epic.lane'],1);
        assert.equal(aimed.hoursLeft,after.hoursLeft);
        assert.deepEqual(aimed.inventory,after.inventory);
      }
      console.log('Same stop after skip, dialogue and pinned boot, exact unload and moped OK');
    }
    assert.deepEqual(errors,[]);
    await page.close();
  }
} finally { await browser.close(); }
