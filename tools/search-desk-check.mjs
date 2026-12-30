// Run on a fresh Vite server: node tools/search-desk-check.mjs URL [capture directory]
// Open the real puzzle boards over a live shop. Check the narrowest shapes on
// the hardest setting, then play paid and unpaid attempts against a saved game.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launch } from './browser.mjs';
import { aimRecord, slipPath } from './route-hands.mjs';
import { jamRings, snapWire } from './lock-hands.mjs';
import { boxes } from './rummage-hands.mjs';
import { dropTimber, liftTimber } from './timber.mjs';

const [url, dir] = process.argv.slice(2);
if (dir) await mkdir(dir, {recursive:true});
const browser = await launch();
const errors = [];
try {
  const page = await browser.newPage({viewport:{width:844,height:390}, isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(12000);
  page.on('pageerror', e=>errors.push(e.message));
  await page.addInitScript(()=>{
    for (const [k,v] of Object.entries({lang:'fr',coach:'1',sound:'off',warned:'1'})) localStorage.setItem('putrid-swarm.'+k,v);
  });
  const tap = selector=>page.locator(selector).tap();
  const shot = async name=>{ if(dir) await page.screenshot({path:dir+'/'+name+'.png'}); };
  await page.goto(url);
  await tap('.gate button');
  await page.waitForFunction(()=>window.__app && !window.__app.pendingScene && !document.querySelector('.loading'),null,{timeout:90000});

  const shop = (lang='fr',id='hardware',key)=>page.evaluate(async ({lang,id,key})=>{
    const {newCampaign,travelTo}=await import('/src/core/game.ts');
    const {LocationScene}=await import('/src/scenes/location.ts');
    const {setLang}=await import('/src/engine/i18n.ts');
    setLang(lang);
    const app=window.__app;
    const {LOCATIONS}=await import('/src/core/data/locations.ts');
    const visit=travelTo({...newCampaign(11),day:id==='hardware'?1:3,hoursLeft:4},id,60).value.state;
    app.state={...visit,encounter:null,outing:{...visit.outing,major:true}};
    app.swap(new LocationScene(app,id,null));
    app.save();
    await document.fonts.ready;
    return LOCATIONS[id].spots.findIndex(s=>s.key===key);
  },{lang,id,key});
  const resize = async (width,height)=>{
    await page.setViewportSize({width,height});
    await page.waitForTimeout(100);
  };

  for (const lang of ['fr','en']) {
    await shop(lang);
    const examples=await page.evaluate(async ()=>{
      const {LOCATIONS}=await import('/src/core/data/locations.ts');
      const {spotRng}=await import('/src/core/scavenge.ts');
      const {ScavengePanel}=await import('/src/scenes/scavenge.ts');
      const {makeNoise}=await import('/src/core/street-noise.ts');
      const {S}=await import('/src/engine/i18n.ts');
      const scene=window.__app.scene, s=S();
      const examples={};
      const all=[];
      for (const [id,place] of Object.entries(LOCATIONS)) {
        for (const spot of place.spots) {
          const game=s.scavenge.spots[id][spot.key];
          const kind=spot.fatalMiss || game.motion || game.kind;
          examples[kind] ??= all.length;
          all.push({id,place,spot,game});
        }
      }
      const base=window.__app.state;
      const yard={...base.yard,barricades:{...base.yard.barricades}};
      const sector=Object.keys(yard.barricades)[0];
      yard.barricades[sector]={...yard.barricades[sector],hp:1};
      const last=makeNoise({...base,yard,hoursLeft:1.25},5);
      window.showPuzzle=(i,noisy=false)=>{
        window.__app.state=noisy ? last : base;
        const {id,place,spot,game}=all[i];
        scene.puzzle?.close();
        const noop=()=>{};
        const panel=new ScavengePanel(game,s.spot[id][spot.key],spot,place.plate,spotRng(7,id,spot.key),2,
          noop,noop,noop,noop,noop,{forecast:scene.searchForecast(noisy ? .75 : 1)});
        scene.puzzle=panel;
        scene.overlay.append(panel.root);
        scene.updateNoiseGauge();
        panel.focus();
        return id+'/'+spot.key;
      };
      return {kinds:examples,count:all.length};
    });
    for (const [width,height] of [[844,390],[390,844],[320,568],[450,320],[480,320],[568,320],[667,375],[768,1024],[1024,768],[1280,720],[1920,1080]]) {
      await resize(width,height);
      const failures=await page.evaluate(count=>{
        const bad=[];
        const subtitle = document.querySelector('#subtitle');
        subtitle.textContent = 'Noon. Wednesday. The test. Nobody left to hear it, but it’s on time.';
        subtitle.classList.add('on');
        for (let i=0;i<count;i++) {
          const label=window.showPuzzle(i);
          const root=document.querySelector('.scavenge');
          const rect=el=>el.getBoundingClientRect();
          for(const node of root.querySelectorAll('.salvage-case,.salvage-back,.search-return,.search-cost,.salvage-status,.street-noise')){
            const r=rect(node);
            if (!r.width || r.x<-.5 || r.y<-.5 || r.right>innerWidth+.5 || r.bottom>innerHeight+.5)
              bad.push([label,'out of view',node.className]);
          }
          for(const node of root.querySelectorAll('.salvage-brief,.salvage-board,.salvage-main,.salvage-play,.salvage-case,.salvage-photo,.vachette-cost,button')){
            if(node.clientWidth && node.scrollWidth>node.clientWidth+1)
              bad.push([label,'too wide',node.className,node.scrollWidth-node.clientWidth]);
          }
          for(const b of root.querySelectorAll('button:not(:disabled)')){
            const r=rect(b);
            if (innerWidth<=1100 && (r.width<43.9 || r.height<43.9)) bad.push([label,'small',b.className,Math.round(r.width),Math.round(r.height)]);
          }
          const back=root.querySelector('.salvage-back'), br=rect(back);
          if (innerWidth <= 420 && innerHeight > innerWidth) {
            const play = rect(root.querySelector('.salvage-play'));
            if (play.bottom > br.top + 1) bad.push([label,'play area below footer',Math.round(play.bottom-br.top)]);
          }
          if(!back.contains(document.elementFromPoint(br.x+br.width/2,br.y+br.height/2))) bad.push([label,'exit covered']);
          // A pointer-transparent subtitle can obscure a control without intercepting a click.
          const words = rect(subtitle);
          for (const node of root.querySelectorAll('.salvage-status,.salvage-back,.salvage-board')) {
            const r = rect(node);
            if (r.width && r.height && words.right > r.left && words.left < r.right && words.bottom > r.top && words.top < r.bottom)
              bad.push([label,'subtitle over',node.className]);
          }
          // On a PC it is read at a glance under the open sheet, not in a column beside it.
          if (innerWidth >= 1025) {
            const text = document.createRange();
            text.selectNodeContents(subtitle);
            const lines = new Set([...text.getClientRects()].map(line => Math.round(line.top))).size, box = text.getBoundingClientRect();
            if (lines > 2 || box.top < rect(root.querySelector('.salvage-case')).bottom || box.bottom > innerHeight) bad.push([label,'subtitle not under the sheet',lines]);
          }
          const warning=root.querySelector('.salvage-danger');
          if (warning) {
            for(const node of [warning,root.querySelector('.hold-button')]) {
              const box=rect(node);
              if (box.y<0 || box.bottom>br.top+1 || !node.contains(document.elementFromPoint(box.x+box.width/2,box.y+2)))
                bad.push([label,'lift warning or action clipped']);
            }
          }
          const hint=root.querySelector('.salvage-hint');
          if (hint) {
            hint.click();
            if(innerWidth===1280 && (hint.scrollHeight>hint.clientHeight+1 || rect(root.querySelector('.salvage-case')).height>innerHeight))
              bad.push([label,'hint overflow',hint.scrollHeight,hint.clientHeight]);
            if(root.querySelector('.search-cost.paid')) bad.push([label,'paid for hint']);
          }
        }
        subtitle.classList.remove('on');
        subtitle.textContent = '';
        // Last hour, damaged door, and noise one dot short of losing another search.
        for (let i=0;i<count;i++) {
          const label=window.showPuzzle(i,true);
          const root=document.querySelector('.scavenge');
          const brief=root.querySelector('.salvage-brief');
          const clock=root.querySelector('.search-return').getBoundingClientRect();
          const back=root.querySelector('.salvage-back').getBoundingClientRect();
          if (innerWidth <= 420 && innerHeight > innerWidth) {
            const play=root.querySelector('.salvage-board').getBoundingClientRect();
            if (play.bottom>back.top+1) bad.push([label,'noisy board under footer', Math.round(play.bottom-back.top)]);
          }
          if (innerWidth<=1100 && (brief.clientHeight<60 || clock.bottom>back.top)) bad.push([label,'no room to read',brief.clientHeight]);
        }
        return bad;
      },examples.count);
      if(failures.length) {
        console.log(lang,width,'failures',failures.length,JSON.stringify(failures.slice(0,5)));
        errors.push(lang+width+': '+failures.length);
      }
      if(dir && lang==='fr' && [844,390,480,320].includes(width)) {
        await page.evaluate(i=>window.showPuzzle(i,true),examples.kinds.circuit);
        await shot(width+'-last');
        await page.evaluate(i=>window.showPuzzle(i,true),examples.kinds.vachette);
        await shot(width+'-fair-last');
        for(const [name,index] of Object.entries(examples.kinds)) {
          await page.evaluate(i=>window.showPuzzle(i),index);
          await shot(width+'-'+name);
        }
      }
    }
    console.log(lang,examples.count,'spots, 11 layouts');
  }
  await resize(844,390);
  await shop();
  const save=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('putrid-swarm.save.v1')));
  const start=await save();
  await tap('[data-spot="0"]');
  await tap('.salvage-hint');
  await shot('hint');
  await tap('.salvage-back');
  assert.deepEqual(await save(),start);
  await tap('[data-spot="0"]');
  const touch=locator=>locator.tap();
  await liftTimber(page,touch);
  assert.equal((await save()).hoursLeft,start.hoursLeft-.5);
  await resize(390,844);
  assert.match(await page.locator('.search-cost').innerText(),/décomptées/);
  assert.equal(await page.locator('.stack-piece.lifted').count(),1);
  await shot('paid');
  await dropTimber(page,touch);
  assert.match(await page.locator('.search-return').innerText(),/Nouvel essai/);
  await shot('retry');
  await tap('.salvage-retry');
  assert.equal((await save()).hoursLeft,start.hoursLeft-1);
  await liftTimber(page,touch);
  await tap('.salvage-back');
  assert.equal((await save()).hoursLeft,start.hoursLeft-1,'no double charge on the first move after retry');
  console.log('Free hint, paid first move, rotation, retry and cancel OK');
  for(const [id,key] of [['grocery','records'],['grocery','vachette'],['post','minitel']]) {
    const index=await shop('fr',id,key);
    const before=await save();
    if (await page.locator('.modal.met').isVisible()) await tap('.modal.met .btn-primary');
    await tap('.place-list-item[data-line="'+index+'"]');
    if(key==='records') {
      await page.locator('.record-albums button').first().tap();
      await aimRecord(page, 'baskets', true);
      for (const art of ['cart','sacks']) assert.match(await page.locator('.record-'+art+' image').getAttribute('href'), new RegExp('record-'+art));
      await shot('targets');
      await tap('.record-release');
      await tap('.record-take');
    } else if(key==='vachette') {
      await page.locator('.vachette-controls button').last().tap();
      for(let gate=0;gate<3;gate++) {
        const band = await page.locator('.vachette-gate[data-state=active]').boundingBox();
        await page.touchscreen.tap(band.x+band.width/2,band.y+band.height/2);
        await page.locator('.vachette-arena[data-in-band=true]').waitFor();
        await tap('.vachette-controls button');
      }
      await tap('.vachette-controls button');
    } else {
      await tap('.directory-keys button');
      for (const i of await slipPath(page)) await page.locator('.post-map button').nth(i).tap();
      await tap('.post-send');
      await shot('directory');
      await tap('.directory-keys button');
    }
    await page.locator('.scavenge').waitFor({state:'detached'});
    const after=await save();
    assert.equal(after.hoursLeft,before.hoursLeft-.5,key);
    assert.ok(after.locations[id].searched.includes(index),key);
  }
  console.log('Records, untimed fairground and directory collected in portrait');

  // Inspect the exact missed choice. No redeal, payment or extra noise while studying a mistake.
  for(const [id,key] of [['grocery','records'],['grocery','vachette'],['post','minitel'],['hardware','shelves'],['shed','drawers'],['shed','bench']]) {
    const index=await shop('fr',id,key);
    if(await page.locator('.modal.met').isVisible()) await tap('.modal.met .btn-primary');
    await tap('.place-list-item[data-line="'+index+'"]');
    if(key==='records') {
      await page.locator('.record-albums button').first().tap();
      await aimRecord(page, 'window',true);
      await tap('.record-release');
      assert.match(await page.locator('.review-noise').innerText(),/\+3.*−1/);
    } else if(key==='vachette') {
      await page.locator('.vachette-controls button').first().tap();
      await page.locator('.review-inspect').waitFor();
    } else if(key==='minitel') {
      await tap('.directory-keys button');
      for (const i of await slipPath(page,false)) await page.locator('.post-map button').nth(i).tap();
      await tap('.post-send');
    } else if(key==='shelves') {
      await snapWire(page);
    } else if(key==='drawers') {
      await jamRings(page);
    } else {
      const wrong=await page.evaluate(async () => {
        const { Rummage } = await import('/src/core/rummage.ts');
        const { spotRng } = await import('/src/core/scavenge.ts');
        const { searchAttemptKey } = await import('/src/core/game.ts');
        const { PUZZLE_CURVE, puzzleLevel } = await import('/src/core/difficulty.ts');
        const state=window.__app.state;
        const pile=new Rummage(spotRng(state.seed,'shed','bench',searchAttemptKey(state)),PUZZLE_CURVE[puzzleLevel(state)].rummage);
        return pile.order.findIndex(item=>!pile.reveal(item).good);
      });
      await boxes(page).nth(wrong).tap();
      await page.locator('.rummage-actions button').last().tap();
    }
    await page.locator('.search-review').waitFor();
    const saved=await save();
    await tap('.review-inspect');
    await page.locator('.attempt-frozen').waitFor();
    assert.equal(await page.locator('.salvage-board button:enabled').count(),0,key);
    if(['bench','minitel','records'].includes(key)) assert.equal(await page.locator('.missed-choice').count(),1,key);
    await shot('review-'+key);
    await tap('.salvage-back');
    await page.locator('.search-review').waitFor();
    assert.deepEqual(await save(),saved,key);
    await tap('.salvage-back');
  }
  assert.deepEqual(errors,[]);
  console.log('Record, course, directory, padlock and rummage misses reviewed without extra cost');
} finally { await browser.close(); }
