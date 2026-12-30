// node tools/concert-check.mjs <Vite dev URL> [capture directory]
import {launch} from './browser.mjs';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';

const [url,dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const browser = await launch();
const errors = [];
try {
  for (const [lang, phone] of [['fr',true],['en',false]]) {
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
    const tap = node => phone ? node.tap() : node.click();
    const shot = name => dir && page.screenshot({path:dir+'/'+lang+page.viewportSize().width+'-'+name+'.png'});
    await page.evaluate(async () => {
      const {newCampaign} = await import('/src/core/game.ts');
      const {FinaleScene} = await import('/src/scenes/finale.ts');
      const app = window.__app;
      // Use reproducible frame times, with real controls and the stock song charts.
      window.concert = (mode, practice = false)=>{
        app.state = {...newCampaign(17),day:7,phase:'held',hoursLeft:0};
        const scene = new FinaleScene(app,{encore:true});
        app.swap(scene);
        scene.pickMode(mode);
        scene.advance();
        if (practice) return;
        scene.playPractice();
        const tick = scene.update.bind(scene);
        scene.update = () => {};
        window.frame = (time,dt=1/60) => {
          scene.startedAt = performance.now() - time*1000;
          tick(dt);
        };
        window.frame(0);
      };
    });
    const resize = async ([width,height]) => {
      await page.setViewportSize({width,height});
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    };
    const sizes = phone ? [[320,568],[390,844],[480,320],[568,320],[740,360],[844,390],[768,1024],[1024,768]] :
      [[1280,720],[960,540],[1440,900]];
    const score = () => page.locator('.jam-score b').textContent();
    const record = mode => page.evaluate(mode => JSON.parse(localStorage.getItem('putrid-swarm.jam.record.'+mode)), mode);
    const button = i => page.locator('.jam-keys button').nth(i);
    const strike = async i => {
      if (phone) return tap(button(i));
      const key = ['KeyQ','KeyW','KeyE','KeyR','KeyT','KeyY'][i];
      await page.keyboard.down(key);
      await page.keyboard.press('Space');
      await page.keyboard.up(key);
    };
    const nextNote = (offset=0) => page.evaluate(offset=>{
      const s=window.__app.scene, note=s.chart[s.jam.next];
      window.frame(note.time+offset,.12);
      return note.chord;
    },offset);
    const finish = async () => {
      await page.evaluate(()=>{
        window.frame(79);
        window.__app.scene.advance();
      });
      await page.locator('.end.dawn .jam-result').waitFor();
    };
    const issues = [];
    async function layouts(phase) {
      for (const size of sizes) {
        await resize(size);
        await shot(phase);
        const bad = await page.evaluate(phone=>{
          const nodes=[...document.querySelectorAll('.jam-meter, .jam-keys button, .jam-actions button:not(:disabled), .jam-hint.on')];
          const boxes=nodes.map(n=>n.getBoundingClientRect());
          const errors=[];
          for (const [i,r] of boxes.entries()) {
            const n=nodes[i];
            if (r.x < -1 || r.y < -1 || r.right > innerWidth+1 || r.bottom > innerHeight+1 ||
              (phone && n.matches('button') && (r.height<43.9 || r.width<43.9)) || n.scrollWidth > n.clientWidth+1)
              errors.push([n.innerText,r.toJSON(),n.scrollWidth,n.clientWidth]);
            for(let j=i+1;j<boxes.length;j++){
              const b=boxes[j];
              if(r.right>b.left+1&&b.right>r.left+1&&r.top<b.bottom-1&&b.top<r.bottom-1)
                errors.push(['overlap',n.innerText,nodes[j].innerText]);
            }
          }
          return errors;
        },phone);
        if(bad.length) issues.push({size,phase,bad});
      }
      await resize([width,height]);
    }
    await page.evaluate(()=>window.concert('soft',true));
    await page.waitForTimeout(600);
    for(const size of sizes){
      await resize(size);
      await shot('practice');
      assert.ok(await page.locator('.jam-practice').evaluate(n=>{
        const r=n.getBoundingClientRect();
        return r.left>=-1 && r.right<=innerWidth+1 && r.top>=-1 && r.bottom<=innerHeight+1 &&
          n.scrollHeight<=n.clientHeight+1 && n.scrollWidth<=n.clientWidth+1;
      }),String(size));
    }
    await resize([width,height]);
    await page.evaluate(()=>{
      window.concert('soft');
      for(let t=0;t<6;t+=.05) window.frame(t,.05);
    });
    assert.ok(Number(await page.locator('.jam-count b').textContent())>0);
    assert.equal(await score(),'0');
    await finish();
    assert.equal(await record('soft'),null);
    assert.equal(await page.locator('.jam-total b').innerText(),'0');
    assert.equal(await page.locator('.jam-record.first,.jam-record.beaten').count(),0);
    assert.ok(await page.locator('.band-revisit').isVisible());
    await page.waitForTimeout(1000);
    await shot('listening');

    await page.evaluate(()=>{
      localStorage.setItem('putrid-swarm.jam.record.soft',JSON.stringify({mown:1480,best:13}));
      window.concert('hard');
    });
    await strike(0);
    assert.equal(await score(),'0');
    for(let i=0;i<9;i++) await strike(await nextNote());
    assert.equal(await score(),'29');
    assert.match(await page.locator('.jam-reply').innerText(),/\+4/);
    await page.evaluate(()=>window.frame(window.__app.scene.now+.09,.09));
    await layouts('play');
    const due = await nextNote();
    await strike((due+1)%6);
    assert.equal(await score(),'29');
    assert.equal(await page.locator('.jam-combo b').innerText(),'0');
    await strike(due);
    assert.equal(await score(),'32');
    await strike(await nextNote(.12));
    assert.equal(await score(),'34');
    // A note nobody plays takes the streak with it and is seen to go: its colour leaves it on the lane, where it was.
    assert.equal(await page.locator('.jam-combo b').innerText(),'2');
    const gone=await page.evaluate(async()=>{
      const scene=window.__app.scene,{time}=scene.chart[scene.jam.next];
      window.frame(time+.15,.02);
      const before=scene.jam.missed;
      window.frame(time+.17,.02);
      window.frame(time+.3,.13);
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
      const lane=document.querySelector('canvas'),scale=lane.width/1280,ink=lane.getContext('2d');
      // The corner of the key as it slips, clear of its letter.
      const [r,g,b]=ink.getImageData((scene.fallen[0].x-41-13)*scale,(112-10)*scale,1,1).data;
      return {before,after:scene.jam.missed,left:scene.fallen.length,light:Math.max(r,g,b),colour:Math.max(r,g,b)-Math.min(r,g,b)};
    });
    assert.deepEqual([gone.before,gone.after,gone.left],[0,1,1]);
    if(!phone)assert.ok(gone.light>60&&gone.colour<40,JSON.stringify(gone));
    assert.equal(await page.locator('.jam-combo b').innerText(),'0');
    assert.equal(await score(),'34');
    await shot('let-go');
    await tap(page.locator('.jam-swap'));
    assert.equal(await page.locator('.jam-keys button').count(),3);
    assert.equal(await score(),'34');
    // Keep the new chart but play it entirely with the same musical input path.
    await page.evaluate(()=>{
      const s=window.__app.scene;
      while(s.chart[s.jam.next]?.time<60) {
        const n=s.chart[s.jam.next];
        window.frame(n.time,.04);
        s.hitStrings(n.chord);
      }
    });
    const high=Number(await score());
    assert.ok(high>34);
    await layouts('solo');
    await finish();
    const first = await record('soft');
    assert.equal(first.score,high);
    assert.ok(first.mown>=1480 && first.best>13);
    assert.equal(await record('hard'),null);
    assert.ok(await page.locator('.jam-record.first').isVisible());
    assert.equal(await page.locator('.jam-total b').innerText(),String(high));
    await page.evaluate(()=>window.concert('soft'));
    await strike(await nextNote());
    await finish();
    assert.deepEqual(await record('soft'),first);
    assert.ok((await page.locator('.jam-record').innerText()).includes(String(high)));
    await page.evaluate(()=>window.concert('hard'));
    await strike(await nextNote());
    await tap(page.locator('.jam-pause'));
    await tap(page.locator('.pause button').last());
    await page.locator('.jam-lines .early').waitFor();
    assert.equal((await record('hard')).score,3);
    assert.equal(await page.locator('.band-revisit').count(),0);
    await page.evaluate(()=>{
      window.concert('hard');
      const s=window.__app.scene;
      for(const n of s.chart){
        window.frame(n.time,.04);
        s.hitStrings(n.chord);
      }
      window.frame(s.now+.02);
    });
    await page.waitForTimeout(700);
    await layouts('last');
    const total = await score();
    await finish();
    await page.locator('.jam-record.beaten').waitFor();
    assert.equal((await record('hard')).score,Number(total));
    assert.equal(await page.locator('.jam-total b').innerText(),total);
    await page.waitForTimeout(1450);
    await shot('score');
    if(issues.length) errors.push({lang,issues});
    console.log(lang,'idle, legacy, strokes, switch, partial, last chord',high,total,JSON.stringify(issues));
    await page.close();
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
