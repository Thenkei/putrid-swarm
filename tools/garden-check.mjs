// Run against a Vite dev server. Feed the night fixed amounts of time between real inputs.
import { launch } from './browser.mjs';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

const [url,dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const browser = await launch();
const errors = [];
try {
  for (const [lang,phone] of [['fr',true],['en',false]]) {
    const [width,height] = phone ? [390,844] : [1280,720];
    const page = await browser.newPage({viewport:{width,height},hasTouch:phone,isMobile:phone,
      reducedMotion:'no-preference'});
    page.setDefaultTimeout(10500);
    page.on('pageerror', e=>errors.push(e.message));
    // The neighbour's sheet is held back until the camera has been seen waiting for him.
    let send;
    const sheet=new Promise(resolve=>{send=resolve;});
    await page.route(/neighbour-moves\.webp$/,async route=>{await sheet;await route.continue();});
    await page.addInitScript(lang=>{
      for (const [k,v] of Object.entries({warned:'1',sound:'off',coach:'1',lang})) localStorage.setItem('putrid-swarm.'+k,v);
    },lang);
    await page.goto(url,{timeout:60000});
    if (phone) await page.locator('.gate button').tap();
    await page.waitForFunction(()=>window.__app&&!window.__app.pendingScene&&!document.querySelector('.loading'),null,{timeout:90000});
    const tap = selector=>phone ? page.locator(selector).tap() : page.locator(selector).click();
    const choose = name=>page.getByRole('button',{name}).first()[phone?'tap':'click']();
    const shot = async label=>{
      if(dir) await page.screenshot({path:dir+'/'+lang+page.viewportSize().width+'-'+label+'.png'});
    };
    const advance = ticks=>page.evaluate(n=>window.advanceGarden(n),ticks);
    const resize = async ([width,height])=>{
      await page.setViewportSize({width,height});
      await page.waitForTimeout(100);
      await advance(0);
    };
    const signal=page.locator('.garden-signal');
    const anchors=new Map();
    const sizes=phone?[[320,568],[390,844],[480,320],[568,320],[844,390],[768,1024]]:[[1280,720]];
    const views = async label=>{
      for(const size of sizes){
        await resize(size);
        const rect=await signal.count()?await signal.boundingBox():null;
        if(rect){
          assert.ok(rect.x>=0&&rect.y>=0&&rect.x+rect.width<=size[0]+1&&rect.y+rect.height<=size[1]+1&&rect.height>=44,
            JSON.stringify({size,label,rect}));
          if(!anchors.has(size[0])) anchors.set(size[0],rect);
          else assert.deepEqual(rect,anchors.get(size[0]),'signal moved during '+label+' at '+size[0]);
        }
        await shot(label);
      }
      await resize([width,height]);
    };
    await page.evaluate(async ()=>{
      const {newCampaign,startNight,concludeNight} = await import('/src/core/game.ts');
      const {withBeatSeen}=await import('/src/core/beats.ts');
      const {NightScene} = await import('/src/scenes/night.ts');
      const {MorningScene} = await import('/src/scenes/morning.ts');
      const {serialize,deserialize} = await import('/src/core/save.ts');
      window.gardenReady=(await import('/src/render/garden-feed.ts')).gardenReady;
      const a=window.__app;
      window.atWindow=(lamp,seed,first)=>{
        const state={...newCampaign(seed),day:3,orchard:'spared'};
        if(lamp)state.flags['epic.lamp']=1;
        if(first)state.flags['epic.band.pane']=3;
        a.state=startNight(first?state:withBeatSeen(state,'garden')).value;
        a.swap(new NightScene(a));
        const scene=a.scene,sim=scene.sim;
        scene.epic.shown=true;
        sim.waveIndex=2;
        const update=scene.update.bind(scene);
        scene.update=()=>{};
        window.advanceGarden=ticks=>{
          update(ticks/60);
          return {time:sim.time,paused:scene.paused,flags:a.state.flags,cam:scene.cam,
            active:scene.epic.active,note:scene.epic.note.textContent};
        };
        window.atDawn=()=>{
          sim.dawnAt=0;
          sim.step(1/60);
          a.state=deserialize(serialize(concludeNight(a.state,sim)));
          a.swap(new MorningScene(a));
        };
        window.advanceGarden(1);
      };
    });
    const enter = async (lamp,seed=11,first=false)=>{
      await page.evaluate(args=>window.atWindow(...args),[lamp,seed,first]);
      if(first)for(let i=0;i<2;i++)await choose(/^(Suite|Next)$/i);
      await page.getByRole('button',{name:/Lui faire signe|Signal him/i}).first().waitFor();
    };
    const play = async(late=false)=>{
      await choose(/Lui faire signe|Signal him/i);
      await page.waitForTimeout(340);
      if(late){
        // No picture and no walk while he cannot be drawn: nothing stands in for him.
        assert.match((await advance(120)).note,/1\/3.*(attend au portillon|Waiting at the wicket)/);
        assert.ok(await page.locator('canvas.garden-feed').evaluate(feed=>
          feed.getContext('2d').getImageData(0,0,feed.width,feed.height).data.every(value=>value===0)),'the feed drew without him');
        send();
      }
      await page.waitForFunction(()=>window.gardenReady());
      await advance(1);
    };
    // One second from the gate on. How far the painting of its leaf is from the shut one he leaves behind him: at the
    // most, and three pictures before the camera moves on.
    const passage=garden=>page.evaluate(garden=>{
      const [x,y,w,h]=[[801,190,30,34],[801,174,30,38],[830,102,28,112]][garden];
      const context=document.querySelector('canvas.garden-feed').getContext('2d'),seen=[];
      for(let tick=0;tick<60;tick++){
        if(!/Au portillon|At the wicket|À sa porte|At his door/.test(window.advanceGarden(1).note))continue;
        seen.push(context.getImageData(1.15*x-135,1.15*y-51.6,1.15*w,1.15*h).data);
      }
      const shut=seen.at(-1),far=patch=>patch.reduce((sum,v,i)=>sum+Math.abs(v-shut[i]),0)/patch.length;
      return {open:Math.max(...seen.map(far)),home:far(seen.at(-4))};
    },garden);
    // How wide the leaves leave the window open at the height of his face, where, and in how many colours they are painted.
    const leaves=()=>page.locator('canvas.room-overlay').evaluate(canvas=>{
      const row=canvas.getContext('2d').getImageData(230,300,1040,1).data,open=[],colours=new Set();
      for(let x=0;x<1040;x++){
        if(row[x*4+3]<200)open.push(230+x);
        else colours.add(row[x*4]<<16|row[x*4+1]<<8|row[x*4+2]);
      }
      return {open:open.length,middle:open[open.length>>1],colours:colours.size};
    });
    try {
      const buttonState=async (pressed,disabled=false)=>{
        assert.equal(await signal.getAttribute('aria-pressed'),String(pressed));
        assert.equal(await signal.getAttribute('aria-disabled'),String(disabled));
      };
      const dawn=async outcome=>{
        await advance(120);
        await shot(outcome);
        await choose(/Reprendre la veille|Back to the desk/i);
        await page.locator('.epic-night').waitFor({state:'detached'});
        assert.ok((await advance(3)).time>0);
        await page.evaluate(()=>window.atDawn());
        const letter=page.locator('.morning-letter').filter({hasText:/La fenêtre d’en face|Across the street/i}).first();
        await letter.waitFor({state:'attached'});
        assert.match(await letter.textContent(),{
          home:/cendrier|ashtray/i, fled:/la nuit à l’abri|night in shelter/i, shut:/portillon est resté ouvert|wicket stayed open/i,
        }[outcome]);
      };
      await enter(!phone,11,true);
      await views('choice');
      await choose(/Fermer le volet|Close the shutter/i);
      await choose(/Laisser le volet ouvert|Leave the shutter open/i);
      assert.equal((await advance(0)).flags['epic.gardenShut'],undefined);
      await play(true);
      await views('ready');
      // These windows for seed 11 include the time taken to read the curtain.
      // Wait at the post, walk to cover, let them pass, walk to the next gate.
      const timings=phone?[[15,152,633,245],[321,202,711,278],[168,160,561,361]]
        :[[15,152,657,221],[351,202,705,254],[195,160,558,337]];
      for(const [i,[start,steps,wait,cross]] of timings.entries()){
        const cover=['hedge','laundry','greenhouse'][i];
        assert.match((await advance(start)).note,new RegExp('^'+(i+1)+'/3'));
        if(!phone&&i===0){
          await page.keyboard.down('ArrowRight');
          await page.keyboard.down('ArrowRight');
          await page.keyboard.up('ArrowRight');
        }else await tap('.garden-signal');
        await buttonState(true);
        const reached=await advance(steps);
        assert.equal(reached.flags['epic.found.'+cover],undefined);
        assert.ok(await page.locator('.garden-signal.shelter').isVisible(),reached.note);
        await views(cover);
        if(phone&&i===1){
          await page.emulateMedia({reducedMotion:'reduce'});
          await advance(0);
          await shot('still');
          await page.emulateMedia({reducedMotion:'no-preference'});
          await advance(0);
        }
        if(i===1){
          await tap('.epic-night .notebook-open');
          assert.equal((await advance(240)).note,reached.note);
          await tap('.notebook-close');
          await page.waitForFunction(()=>!window.__app.scene.epic.reading);
          await page.keyboard.press('Escape');
          const paused=await advance(300);
          assert.ok(paused.paused);
          assert.equal(paused.note,reached.note);
          await page.keyboard.press('Escape');
        }
        if(phone)await tap('.garden-signal');
        else await page.keyboard.press(['Space','ArrowRight','Enter'][i]);
        await buttonState(false);
        if(phone)assert.match((await advance(0)).note,/foulée/);
        const still=await advance(36);
        assert.equal(still.flags['epic.found.'+cover],1,still.note);
        assert.match(still.note,/À couvert|In cover/);
        await shot(cover+'-safe');
        await advance(wait);
        await tap('.garden-signal');
        await advance(cross);
        await buttonState(false,true);
        const {open,home}=await passage(i);
        // On the computer the camera's framing at a gate is always the same: the leaf is seen to swing and to come home.
        if(!phone)assert.ok(open>14&&home<open/3,JSON.stringify({cover,open,home}));
      }
      const result=await advance(0);
      assert.equal(result.time,0);
      assert.equal(result.flags['epic.gardenWalk'],1);
      assert.equal(result.flags['epic.neighbor'],1);
      assert.equal(result.flags['epic.gardenNight'],3);
      await choose(/Décrocher|Pick up/i);
      await page.locator('.band-room[open]').waitFor();
      await shot('phone');
      for(let n=0;n<4;n++)await choose(/^(Suite|Next)$/i);
      assert.match(await page.locator('.tape-line').innerText(),/farine|flour/);
      assert.equal((await advance(0)).flags['epic.band.thanks'],3);
      assert.equal((await advance(0)).flags['epic.band.flour'],3);
      await choose(/Raccrocher|Hang up/i);
      await page.locator('.band-room').waitFor({state:'detached'});
      await dawn('home');
      console.log(lang,'three crossings, shelter discoveries, pause, notebook, answer and dawn OK');

      await enter(!phone);
      await play();
      await tap('.garden-signal');
      const audible=phone?240:196;
      assert.match((await advance(audible)).note,/entendent|hear his steps/i);
      await views('heard');
      await advance(285-audible);
      await buttonState(false,true);
      await views('retreat');
      await page.keyboard.press('ArrowRight');
      await advance(150);
      await buttonState(false);
      await tap('.garden-signal');
      for(let j=0;j<20&&await signal.count();j++)await advance(60);
      const lost=await advance(0);
      assert.equal(lost.flags['epic.gardenWalk'],2);
      assert.equal(lost.flags['epic.neighbor'],undefined);
      await dawn('fled');

      await enter(!phone);
      await choose(/Fermer le volet|Close the shutter/i);
      await choose(/Fermer pour la nuit|Shut it for the night/i);
      const shut=await advance(0);
      assert.equal(shut.flags['epic.gardenShut'],1);
      assert.equal(shut.flags['epic.gardenWalk'],undefined);
      // The leaves start against the wall, hold a moment on him, and leave a slit with his white jacket in it.
      assert.ok((await leaves()).open>1000,'the shutter starts closed');
      await advance(110);
      const [held,slit]=[await leaves(),(await advance(120),await leaves())];
      assert.ok(held.open>70&&held.open<150&&slit.open>15&&slit.open<50,JSON.stringify({held,slit}));
      for(const {middle,colours} of [held,slit])assert.ok(middle>660&&middle<760&&colours>150,JSON.stringify({held,slit}));
      await dawn('shut');
      console.log(lang,'retreat, second alert, refusal and both morning reports OK');
    } catch(error){await shot('failed'); console.error((await page.locator('body').innerText()).slice(-400),errors); throw error;}
    finally{await page.close();}
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
