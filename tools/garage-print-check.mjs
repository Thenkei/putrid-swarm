// Run against a Vite dev server. Step the live night only between real inputs.
import { launch } from './browser.mjs';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

const [url,dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const browser = await launch();
const errors = [];
const sizes = [[320,568],[390,844],[480,320],[568,320],[640,360],[844,390],[768,1024],[1024,768],[1280,720]];
try {
  for (const [lang,phone] of [['fr',true],['en',false]]) {
    const [width,height] = phone ? [390,844] : [1280,720];
    const page = await browser.newPage({viewport:{width,height},hasTouch:phone,isMobile:phone,
      reducedMotion:phone?'reduce':'no-preference'});
    page.setDefaultTimeout(11000);
    page.on('pageerror', e=>errors.push(e.message));
    await page.addInitScript(lang=>{
      for (const [k,v] of Object.entries({warned:'1',sound:'off',coach:'1',lang})) localStorage.setItem('putrid-swarm.'+k,v);
    },lang);
    await page.goto(url,{timeout:60000});
    if (phone) await page.locator('.gate button').tap();
    await page.waitForFunction(()=>window.__app&&!window.__app.pendingScene&&!document.querySelector('.loading'),null,{timeout:90000});
    const tap = selector=>phone ? page.locator(selector).tap() : page.locator(selector).click();
    const shot = async label=>{
      if(dir) await page.screenshot({path:dir+'/'+lang+page.viewportSize().width+'-'+label+'.png'});
    };
    const advance = frames=>page.evaluate(n=>window.advancePrint(n),frames);
    const resize = async ([width,height])=>{
      await page.setViewportSize({width,height});
      await page.waitForTimeout(100);
    };
    const views = async label=>{
      for(const size of sizes){
        await resize(size);
        await shot(label);
        const issues = await page.evaluate(()=>{
          const issues=[];
          const visible = sel=>[...document.querySelectorAll(sel)].filter(n=>n.checkVisibility({visibilityProperty:true}));
          const nodes=visible('.garage-print-paper, .garage-print-strip, .garage-print-guide, .garage-print-status, .garage-print-sheet, .epic-pause, .epic-night .lived-leave, .held-sheet[open] .held-back');
          for(const node of nodes){
            const r=node.getBoundingClientRect();
            const parent=node.closest('.lived-story, .lived-picture, .held-sheet')?.getBoundingClientRect();
            if(r.left<-.5||r.top<-.5||r.right>innerWidth+.5||r.bottom>innerHeight+.5
                ||(parent&&(r.top<parent.top-1||r.bottom>parent.bottom+1))
                ||node.scrollWidth>node.clientWidth+1) issues.push('cut '+node.className);
            if(node.tagName==='BUTTON'&&(r.height<43.9||r.width<43.9)) issues.push('small '+node.className);
            if(node.matches('button, .garage-print-sheet')&&!node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))
              issues.push('covered '+node.className);
          }
          const mask=visible('.garage-print-window')[0]?.getBoundingClientRect();
          if(mask){
            for(const canvas of visible('.garage-print-window .garage-ring-key canvas')){
              const r=canvas.getBoundingClientRect();
              if(r.top<mask.top-3||r.bottom>mask.bottom+3||r.left<mask.left-3||r.right>mask.right+3) issues.push('cropped key');
            }
          }
          return issues;
        });
        assert.deepEqual(issues,[],lang+' '+label+' '+size.join('x')+' '+issues.join(', '));
      }
      await resize([width,height]);
    };
    await page.evaluate(async ()=>{
      const {newCampaign,startNight,concludeNight,startNextDay} = await import('/src/core/game.ts');
      const {serialize,deserialize} = await import('/src/core/save.ts');
      const {NightScene} = await import('/src/scenes/night.ts');
      const {DayScene} = await import('/src/scenes/day.ts');
      const a=window.__app;
      window.darkroom=(held=0)=>{
        let state=newCampaign(54);
        if(held) state.flags['epic.garageHeldKey']=held;
        a.state=startNight({...state,orchard:'spared',day:3}).value;
        a.swap(new NightScene(a));
        const scene=a.scene,sim=scene.sim;
        const update=scene.update.bind(scene);
        scene.update=()=>{};
        window.advancePrint=frames=>{
          for(let i=0;i<frames;i++) update(1/30);
          return {time:sim.time,paused:scene.paused,flags:a.state.flags,cam:scene.cam,
            stage:document.querySelector('.garage-print-status')?.dataset.stage,
            progress:document.querySelector('.garage-print-strip')?.style.getPropertyValue('--position')};
        };
        // Finish only the combat, preserving the actual darkroom result through dawn and save/load.
        window.atHome=()=>{
          sim.dawnAt=0;
          sim.step(1/60);
          const day=startNextDay(concludeNight(a.state,sim));
          a.state=deserialize(serialize({...day,flags:{...day.flags,'epic.garageHeldKey':2}}));
          if(a.state.phase!=='day'||a.state.day!==4) throw Error(a.state.phase+' '+a.state.day);
          a.swap(new DayScene(a));
        };
        window.advancePrint(300);
      };
    });
    const develop=async held=>{
      await page.evaluate(held=>window.darkroom(held),held);
      const pick=page.getByRole('button',{name:/Développer le cliché|Develop the print/i}).first();
      if(phone) await pick.tap(); else await pick.click();
      await page.locator('.garage-print-paper:enabled').waitFor();
    };
    const paper='.garage-print-paper', zoom='.garage-print-inspect', back='.epic-night .lived-leave';
    const slots=()=>page.locator('.garage-print-sheet .garage-ring-key').evaluateAll(nodes=>nodes.map(n=>n.dataset.slot));
    const atHome=async()=>{
      await tap(back);
      await page.locator('.epic-night').waitFor({state:'detached'});
      const time=(await advance(0)).time;
      assert.ok((await advance(2)).time>time);
      await page.evaluate(()=>window.atHome());
      await page.locator('.day-actions').waitFor();
    };
    try {
      // The middle key was off the ring when this photo was taken.
      // One darkroom from the bath to the photograph: its painting keeps its width.
      const widths=[];
      const width=async()=>widths.push(await page.locator('.epic-night .room-board').last().evaluate(n=>Math.round(n.getBoundingClientRect().width)));
      await develop(1);
      await width();
      const start=await advance(0);
      assert.equal(start.stage,'ready');
      // The paper has let its last drops fall. Nothing of their ripples stays on the bath while it waits.
      await advance(40);
      assert.equal(await page.evaluate(()=>{
        const water=document.querySelector('.garage-print-water');
        return water ? water.getContext('2d').getImageData(0,0,water.width,water.height).data.filter((v,i)=>i%4===3&&v).length : 0;
      }),0);
      if(phone){
        await tap(paper);
        await tap(paper);
      }else{
        assert.ok(await page.locator(paper).evaluate(n=>n===document.activeElement));
        await page.keyboard.down('Enter');
        await page.keyboard.down('Enter');
        await page.keyboard.up('Enter');
      }
      assert.equal((await advance(16)).stage,'wet');
      await views('wet');
      await advance(32);
      await tap('.epic-night .notebook-open');
      const reading=await advance(180);
      assert.equal(reading.stage,'wet');
      assert.equal(reading.flags['epic.found.pocket'],undefined);
      await tap('.notebook-close');
      await page.waitForFunction(()=>!window.__app.scene.epic.reading);
      if(!phone) await page.locator(paper).focus();
      const sharp=await advance(43);
      assert.equal(sharp.stage,'sharp');
      await width();
      assert.equal(sharp.flags['epic.found.pocket'],1);
      await views('sharp');
      await page.keyboard.press('Escape');
      const paused=await advance(140);
      assert.ok(paused.paused);
      assert.equal(paused.progress,sharp.progress);
      await page.keyboard.press('Escape');
      const later=await advance(45);
      assert.equal(later.stage,'sharp');
      assert.ok(parseFloat(later.progress)>parseFloat(sharp.progress));
      if(phone)await tap(paper);else await page.keyboard.press('Space');
      const done=await advance(32);
      assert.equal(done.time,start.time);
      assert.equal(done.flags['epic.garagePrint'],1);
      assert.equal(done.flags['epic.garagePrintHeld'],1);
      assert.deepEqual(await slots(),['0','2']);
      // It comes from the bath to the eyes: measured once it is held still.
      await page.locator('.garage-print-sheet').evaluate(n=>Promise.all(n.getAnimations({subtree:true}).map(a=>a.finished)));
      await views('saved');
      await width();
      if(!phone)assert.equal(new Set(widths).size,1,'the darkroom changes width '+widths.join(' '));
      await tap(zoom);
      assert.equal(await page.locator(zoom).getAttribute('aria-pressed'),'true');
      await views('detail');
      await tap(zoom);
      await atHome();
      await tap('.yard-thing:has(.garage-print-sheet) summary');
      await page.locator('.held-sheet[open] .garage-print-sheet').waitFor();
      assert.deepEqual(await slots(),['0','2']);
      await tap(zoom);
      await views('yard');
      await tap('.held-sheet[open] .held-back');
      console.log(lang,'sharp, held key, zoom, notebook, pause, return, morning and saved photograph OK');
      // Too early gives no hint. A blackened sheet leaves only the memory in the notebook.
      for(const [kind,frames] of [['early',36],['spoiled',220]]){
        await develop(0);
        await tap(paper);
        await advance(frames);
        if(kind==='early')await tap(paper);
        const result=await advance(30);
        assert.equal(result.flags['epic.garagePrint'],undefined);
        assert.equal(result.flags['epic.found.pocket'],kind==='early'?undefined:1);
        assert.equal(await page.locator('.garage-print-sheet').getAttribute('data-outcome'),kind);
        assert.equal(await page.locator(zoom).count(),0);
        await shot(kind);
        await atHome();
        assert.equal(await page.locator('.garage-print-sheet').count(),0);
      }
      console.log(lang,'early and overexposed sheets OK');
    }catch(error){await shot('failed'); console.error(errors); throw error;}
    finally{await page.close();}
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
