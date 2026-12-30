// node tools/answerphone-check.mjs http://127.0.0.1:5173/ [screenshot directory]
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { launch } from './browser.mjs';

const [url,dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const browser=await launch();
const errors=[];
try {
  for(const [lang,touch] of [['fr',true],['en',false]]) {
    const [width,height]=touch ? [390,844]:[1280,720];
    const page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,
      reducedMotion:touch?'reduce':'no-preference'});
    page.setDefaultTimeout(7500);
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(lang=>{
      for(const [key,value] of Object.entries({lang,coach:'1',sound:lang==='fr'?'off':'on',volume:'0.01',warned:'1'}))localStorage.setItem('putrid-swarm.'+key,value);
    },lang);
    const tap=selector=>page.locator(selector)[touch?'tap':'click']();
    const choose=name=>page.getByRole('button',{name}).first()[touch?'tap':'click']();
    const shot=async label=>{
      if(dir&&[1280,320,480,390,900,820,844].includes(page.viewportSize().width))await page.screenshot({path:dir+'/'+lang+page.viewportSize().width+'-'+label+'.png'});
    };
    await page.goto(url,{timeout:60000});
    if(touch)await tap('.gate button');
    await page.waitForFunction(()=>window.__app&&!window.__app.pendingScene&&!document.querySelector('.loading'),null,{timeout:90000});
    await page.evaluate(async()=>{
      const {newCampaign}=await import('/src/core/game.ts');
      const {DayScene}=await import('/src/scenes/day.ts');
      const {serialize,deserialize}=await import('/src/core/save.ts');
      const app=window.__app;
      window.visitDesk=(day,home,flags)=>{
        const state={...newCampaign(11),day,orchard:'spared'};
        if(home)state.flags['epic.neighbor']=1;
        app.state=day ? {...state,flags:{...state.flags,...flags}} : deserialize(serialize(app.state));
        app.swap(new DayScene(app));
      };
    });
    const desk=async(day,home=false,flags={})=>{
      await page.evaluate(args=>window.visitDesk(...args),[day,home,flags]);
      await page.locator('.band-desk').waitFor();
      // Lettered like the game's titles, not in whatever serif the browser falls back on.
      assert.match(await page.locator('.band-desk').evaluate(n=>getComputedStyle(n).fontFamily),/Rockwell/);
      await tap('.band-desk');
      await page.locator('.band-room[open]').waitFor();
      await page.evaluate(()=>document.fonts.ready);
    };
    const resize=async([width,height])=>{
      await page.setViewportSize({width,height});
      await page.waitForTimeout(100);
    };
    const banner=()=>page.locator('.band-desk .tape-unread').allTextContents();
    const keys=()=>page.locator('.tape-list button').evaluateAll(nodes=>nodes.map(n=>n.dataset.memory));
    const active=()=>page.evaluate(()=>document.activeElement?.dataset.memory);
    const flag=key=>page.evaluate(k=>window.__app.state.flags['epic.band.'+k],key);
    const leave=async()=>{
      await tap('.band-exit');
      await page.locator('.phone-room').waitFor({state:'detached'});
    };
    const problems=[];
    const layout=async label=>{
      const issues=await page.evaluate(()=>{
        const issues=[];
        const rect=n=>n.getBoundingClientRect();
        const dialog=rect(document.querySelector('.phone-room'));
        const visible=[...document.querySelectorAll('.phone-room button, .phone-room article, .phone-room .band-view, .phone-room .band-print')];
        for(const node of visible){
          const box=rect(node), name=node.className+' '+node.innerText.slice(0,20);
          if(box.x<dialog.x-1||box.right>dialog.right+1||box.top<dialog.top-1||box.bottom>dialog.bottom+1)issues.push([name,'outside']);
          if(node.matches('button:not(.band-point)')&&(box.height<44||box.width<44))issues.push([name,'small',box.width,box.height]);
          if(node.matches('button:enabled')&&!node.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)))issues.push([name,'obstructed']);
        }
        for(const node of document.querySelectorAll('.phone-room, .tape-transcript, .tape-copy, .tape-list, .phone-room article, .phone-room .btn')) {
          if(node.scrollHeight>node.clientHeight+1||node.scrollWidth>node.clientWidth+1)
            issues.push([node.className,node.scrollWidth-node.clientWidth,node.scrollHeight-node.clientHeight]);
        }
        return issues;
      });
      if(issues.length)problems.push([label,page.viewportSize().width,issues]);
    };
    const views=async label=>{
      const desktop=[[860,601],[900,645],[1024,768],[1080,720],[1280,720],[1920,1080]];
      for(const size of [...(touch?[[320,568],[390,844],[480,320],[568,320],[844,390],[768,1024],[360,640],[667,375],[960,540]]:[[1280,640],[1024,600],[320,568],[480,320],[740,360],[820,820]]),...desktop]){
        await resize(size);
        await layout(label);
        await shot(label);
      }
      await resize([width,height]);
    };
    try {
      // A call interrupted before Hugo's reply stays unheard, including after reload.
      const objects='.tape-tabs button:last-child', messages='.tape-tabs button:first-child';
      const count=async expected=>assert.equal(await page.locator('.tape-count').innerText(),expected);
      const record=key=>tap('.tape-list [data-memory='+key+']');
      const next=()=>tap('.tape-controls .btn:last-child');
      const pickUp=()=>tap('.band-phone .band-point:first-of-type');
      await desk(1);
      assert.deepEqual(await keys(),['message']);
      await views('sunday');
      await pickUp();
      await count('1 / 2');
      await views('message');
      const replay='.tape-controls .btn:nth-child(2)';
      await page.keyboard.down('F1');
      const guideKeys=await page.locator('.key-guide dd kbd').allTextContents();
      assert.equal(guideKeys.includes('R'),await page.locator(replay).isEnabled(),'only offer Replay with sound');
      assert.ok(guideKeys.includes('→')&&!guideKeys.includes('←'),'first excerpt only allows going forward');
      await page.keyboard.up('F1');
      if(touch)assert.ok(await page.locator(replay).isDisabled());
      else {
        const playing='.tape-progress .now[style]';
        await page.locator(playing).waitFor();
        const original=await page.locator(playing).elementHandle();
        await tap(replay);
        await page.locator(playing).waitFor();
        assert.equal(await original.evaluate(node=>node.isConnected),false);
        const replayed=await page.locator(playing).elementHandle();
        await page.keyboard.press('r');
        await page.locator(playing).waitFor();
        assert.equal(await replayed.evaluate(node=>node.isConnected),false);
        assert.ok(await page.evaluate(async()=>(await import('/src/engine/audio.ts')).audio.speaking));
      }
      await count('1 / 2');
      await page.keyboard.press('Escape');
      assert.equal(await flag('message'),undefined);
      assert.equal(await active(),'message');
      await leave();
      assert.deepEqual(await banner(),['1']);
      await desk(0);
      assert.equal(await page.locator('.tape-list .unheard').count(),1);
      await record('message');
      await next();
      await count('2 / 2');
      await next();
      await tap(objects);
      assert.deepEqual(await keys(),['box','date','car']);
      await leave();
      assert.deepEqual(await banner(),[]);
      await desk(0);
      assert.equal(await flag('message'),1);
      assert.equal(await page.locator('.tape-unread').count(),0);
      await leave();

      // No callback if he did not get home, and no dance before Saturday.
      await desk(7,false,{'epic.gardenWalk':2});
      assert.deepEqual(await keys(),['convoy','pane','message']);
      await leave();
      await desk(4,true,{'epic.band.thanks':3});
      assert.deepEqual(await keys(),['thanks','pane','message']);
      assert.equal(await page.locator('.unheard').count(),2);
      await pickUp();
      await count('1 / 3');
      await next();
      assert.match(await page.locator('.tape-line').innerText(),/quatrième|fourth/);
      assert.equal(await flag('pane'),undefined);
      await next();
      assert.equal(await flag('pane'),4);
      await views('pane');
      await next();
      await pickUp();
      await page.locator('.tape-player[data-recording=message]').waitFor();
      await tap('.band-exit');
      await leave();

      await desk(7,true);
      assert.deepEqual(await keys(),['dance','convoy','thanks','pane','message']);
      await views('inbox');
      if(!touch) {
        await page.locator('.band-phone .band-point[data-item=date]').hover();
        await shot('desk-hover');
        await page.mouse.move(0,0);
      }
      await page.keyboard.press('ArrowDown');
      assert.equal(await active(),'convoy');
      await page.keyboard.press('End');
      assert.equal(await active(),'message');
      await page.keyboard.press('Home');
      assert.equal(await active(),'dance');
      await page.keyboard.press('ArrowRight');
      assert.equal(await active(),'box');
      await page.keyboard.press('ArrowLeft');
      assert.equal(await active(),'dance');
      assert.equal(await flag('box'),undefined);
      assert.equal(await flag('dance'),undefined);
      await tap(objects);
      assert.deepEqual(await keys(),['box','date','car','bike']);
      await views('items');
      // What the Cook wrote is on the back of the photograph. Its front is seen first, unless nothing is to move.
      await page.evaluate(()=>{
        window.turns=[];
        new MutationObserver(records=>records.forEach(({target,oldValue})=>
          target.matches('.band-in-hand')&&window.turns.push(oldValue+'>'+target.dataset.side)))
          .observe(document.body,{subtree:true,attributeFilter:['data-side'],attributeOldValue:true});
      });
      const showing=side=>page.waitForFunction(side=>{
        const leaf=document.querySelector('.band-leaf');
        return leaf&&new DOMMatrix(getComputedStyle(leaf).transform).m11*side>.999;
      },side==='front'?1:-1);
      for(const [index,key] of ['box','date','car','bike'].entries()) {
        if(index<3)await tap('.band-phone .band-point:nth-of-type('+(index+2)+')');
        else await record(key);
        assert.equal(await flag(key),7);
        if(key==='car') {
          assert.deepEqual(await page.locator('.band-leaf > div').allInnerTexts(),['',lang==='fr'?'Les deux qui restent':'The two who stayed']);
          await showing('back');
          await shot('photo-back');
          await tap('.band-turn');
          await showing('front');
          await shot('photo-front');
          await page.keyboard.press('Enter');
          await showing('back');
          assert.deepEqual(await page.evaluate(()=>window.turns),[...(quiet?[]:['front>back']),'back>front','front>back']);
        }
        await views(key);
        await tap('.tape-keepsake .btn');
        assert.equal(await active(),key);
        assert.equal(await page.locator('.tape-list .seen').count(),index+1);
        assert.equal(await page.locator('.band-phone .band-point.seen').count(),Math.min(index+1,3));
        assert.equal(await page.locator(objects).getAttribute('aria-pressed'),'true');
      }
      await shot('inspected');
      await tap(messages);
      await record('dance');
      await count('1 / 4');
      await page.keyboard.down('ArrowRight');
      await page.keyboard.down('ArrowRight');
      await page.keyboard.up('ArrowRight');
      await count('2 / 4');
      await page.keyboard.press('ArrowLeft');
      await count('1 / 4');
      assert.ok(await page.locator('.tape-controls .btn:first-child').isDisabled());
      await next();
      await next();
      assert.equal(await flag('dance'),undefined);
      await tap('.band-exit');
      assert.equal(await active(),'dance');
      await pickUp();
      await count('1 / 4');
      for(let i=0;i<3;i++)await next();
      assert.equal(await flag('dance'),7);
      await tap('.tape-controls .btn:first-child');
      await count('3 / 4');
      await next();
      await next();
      assert.equal(await page.locator('.tape-list .unheard').count(),4);
      await pickUp();
      await page.locator('.tape-player[data-recording=convoy]').waitFor();
      await next();
      await views('convoy');
      await next();
      for(const [key,n] of [['thanks',5],['pane',3],['message',2]]) {
        await pickUp();
        await page.locator('.tape-player[data-recording='+key+']').waitFor();
        for(let i=0;i<n;i++)await next();
        assert.equal(await flag(key),7);
      }
      assert.equal(await page.locator('.band-phone.has-mail').count(),0);
      await views('read');
      await page.keyboard.press('Escape');
      await page.locator('.phone-room').waitFor({state:'detached'});
      assert.deepEqual(await banner(),[]);
      await desk(0);
      assert.equal(await page.locator('.unheard').count(),0);
      assert.deepEqual(await page.evaluate(()=>[window.__app.state.day,window.__app.state.hoursLeft]),[7,12]);
      assert.deepEqual(problems,[]);
      console.log(lang,'messages, hot spots, keepsakes, progress, layout, save and return OK');
    } catch(error) {
      await shot('failed');
      console.error((await page.locator('body').innerText()).slice(-450),errors);
      throw error;
    } finally {await page.close();}
  }
  assert.deepEqual(errors,[]);
} finally {await browser.close();}
