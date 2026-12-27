// Run on a fresh Vite server: node tools/room-desk-check.mjs URL [capture directory]
// Check the real shop, garage, and search actions across live orientation changes.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launch } from './browser.mjs';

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
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await tap('.gate button');
  await page.waitForFunction(()=>window.__app && !window.__app.pendingScene && !document.querySelector('.loading'),null,{timeout:90000});

  async function visit(lang='fr',mode='shop') {
    await page.evaluate(async ({lang,mode})=>{
      const {newCampaign,travelTo}=await import('/src/core/game.ts');
      const {LocationScene}=await import('/src/scenes/location.ts');
      const {setLang}=await import('/src/engine/i18n.ts');
      const {makeNoise}=await import('/src/core/street-noise.ts');
      const {LOCATIONS,HARDWARE_SPRING_BIN:bin}=await import('/src/core/data/locations.ts');
      setLang(lang);
      const app=window.__app;
      const id=['boot','keys','load'].includes(mode)?'garage':'hardware';
      const trip=travelTo({...newCampaign(11),day:id==='hardware'?1:4,hoursLeft:4},id,60).value.state;
      let state={...trip,encounter:null,outing:{...trip.outing,major:true}};
      if (mode==='load') state={...state,flags:{...state.flags,'epic.garageKey':1}};
      if (mode==='boot') state=makeNoise({...state,flags:{...state.flags,'epic.loaded':1},
        outing:{...state.outing,trunk:{...state.outing.trunk,springs:11,wood:18}}},5);
      if (mode==='receipt') state={...state,hoursLeft:LOCATIONS.hardware.travelHours,springReceipt:'left',
        locations:{...state.locations,hardware:{...state.locations.hardware,searched:[0,bin],looted:[bin]}}};
      app.state=state;
      app.swap(new LocationScene(app,id,null));
      app.save();
      await document.fonts.ready;
    },{lang,mode});
    await page.waitForSelector('.place-desk');
  }
  const resize=async (width,height)=>{
    await page.setViewportSize({width,height});
    await page.waitForTimeout(125);
  };
  const measure=()=>page.evaluate(()=>{
    const rect=node=>node.getBoundingClientRect();
    const box=sel=>rect(document.querySelector(sel));
    const game=box('#game'), art=box('.place-art'), frame=box('.place-window');
    const bad=[];
    for(const k of ['x','y','width','height']) if(Math.abs(game[k]-art[k])>1) bad.push('alignment '+k);
    if(game.x<frame.x-1||game.y<frame.y-1||game.right>frame.right+1||game.bottom>frame.bottom+1||
      game.width<Math.min(frame.width,frame.height*16/9)-1) bad.push('painting outside frame');
    for(const node of document.querySelectorAll('.topbar,.location-readouts > *,.place-list,.loc-title,.loc-leave,.loc-leave button,.return-aim,.place-window')) {
      const b=rect(node);
      if(b.x< -1||b.y< -1||b.right>innerWidth+1||b.bottom>innerHeight+1||node.scrollWidth>node.clientWidth+1||
         b.height<1) bad.push(node.className+' overflow '+[b.x,b.y,b.width,b.height,node.scrollWidth]);
    }
    for(const node of document.querySelectorAll('.place-list-item,.conceal-button,.notebook-open,.loc-leave button')) {
      if(rect(node).height<43.9||node.scrollWidth>node.clientWidth+1) bad.push('button '+node.textContent);
    }
    if(box('.place-list').height<44) bad.push('short list');
    return bad;
  });
  const layouts=[[320,568],[360,740],[390,844],[600,900],[768,1024],[480,320],[568,320],[667,375],[844,390],[1024,768]];
  for(const lang of ['fr','en']) {
    for(const mode of ['shop','boot']) {
      await visit(lang,mode);
      for(const [w,h] of layouts) {
        await resize(w,h);
        await page.locator('.place-list').evaluate(list=>list.scrollTop=0);
        const name=lang+w+'-'+mode;
        if(lang==='fr'||w===844) await shot(name);
        assert.deepEqual(await measure(),[],name);
        if(w===844 && mode==='shop'){
          const overflow=await page.locator('.place-list').evaluate(list=>list.scrollHeight-list.clientHeight);
          assert.ok(overflow<=1,name+' shop actions exceed the list by '+overflow+'px');
        }
        const last=page.locator('.place-list-item').last();
        await last.scrollIntoViewIfNeeded();
        assert.ok(await last.evaluate(item=>{
          const r=item.getBoundingClientRect(), list=item.parentElement.getBoundingClientRect();
          return r.top>=list.top-1 && r.bottom<=list.bottom+1;
        }),name+' last row reachable');
      }
    }
    console.log(lang,layouts.length,'layouts, shop and loaded garage OK');
  }
  await resize(390,844);
  await page.locator('.place-extra').filter({hasText:'Inspect the moped'}).tap();
  await shot('boot-open');
  await tap('.garage-boot-actions button');
  await visit('fr','keys');
  await page.locator('.place-extra').filter({hasText:'Examiner la mob'}).tap();
  await page.locator('.garage-moped-memory').waitFor();
  await shot('keys');
  await visit('fr','load');
  await page.locator('.garage-load-button').waitFor();
  await shot('load');
  await tap('.garage-load-button');
  await tap('.garage-boot-actions button');
  assert.equal(await page.evaluate(()=>window.__app.state.flags['epic.loaded']),1);
  await visit();
  const hours=()=>page.evaluate(()=>window.__app.state.hoursLeft);
  const start=await hours();
  await tap('.place-list-item[data-line="0"]');
  await page.locator('.board-stack').waitFor();
  await resize(844,390);
  await tap('.salvage-back');
  assert.equal(await hours(),start);
  await tap('.place-art [data-spot="0"]');
  await tap('.salvage-back');
  await tap('.conceal-button');
  await shot('cover');
  await page.locator('.place-list-item.is-target').first().tap();
  assert.equal(await hours(),start-.25);
  assert.equal(await page.locator('.covered').count(),1);
  await visit('fr','receipt');
  await resize(360,740);
  await shot('receipt');
  const searched=page.locator('.place-list-item[data-line="0"]');
  assert.ok(await searched.isDisabled());
  assert.ok(await searched.locator('.place-thing-state').textContent());
  const bin=await page.locator('.has-receipt').getAttribute('data-line');
  const receipt=page.locator('.place-list-item[data-line="'+bin+'"]');
  const late=await hours();
  await receipt.tap();
  await shot('receipt-open');
  for(const [w,h] of [[360,740],[568,320],[844,390],[320,568]]) {
    await resize(w,h);
    const card=page.locator('.stash-note');
    assert.ok(await card.evaluate(node=>node.clientWidth>=280 && node.scrollWidth<=node.clientWidth+1));
    const collect=card.locator('.btn-primary');
    await collect.scrollIntoViewIfNeeded();
    const box=await collect.boundingBox();
    assert.ok(box.height>=43.9 && box.y+box.height<=h+1 && box.x+box.width<=w+1);
  }
  await tap('.stash-note .btn-primary');
  assert.equal(await hours(),late);
  assert.equal(await page.evaluate(()=>window.__app.state.springReceipt),'held');
  assert.ok(await receipt.isDisabled());
  await resize(1280,720);
  assert.equal(await page.locator('.place-list').isVisible(),false);
  assert.equal(await page.locator('#stage').evaluate(stage=>stage.style.getPropertyValue('--place-zoom')),'');
  await visit('fr','boot');
  await page.waitForFunction(()=>!document.querySelector('#subtitle.on'));
  await shot('desktop');
  assert.ok(await page.evaluate(()=>{
    const cargo=document.querySelector('.garage-loaded-moped').getBoundingClientRect();
    const foot=document.querySelector('.place-shelf').getBoundingClientRect();
    const inspect=document.querySelector('.garage-boot-inspect');
    const r=inspect.getBoundingClientRect();
    return foot.left>=cargo.left+cargo.width*.8 && inspect.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  }),'desktop cargo remains visible');
  await visit('fr','load');
  await shot('wide-load');
  await tap('.garage-load-button');
  await tap('.garage-boot-actions button');
  assert.equal(await page.evaluate(()=>window.__app.state.flags['epic.loaded']),1);
  await visit();
  const wideStart=await hours();
  await tap('.conceal-button');
  await page.locator('.place-art .cover-target').first().tap();
  assert.equal(await hours(),wideStart-.25,'a large touch screen can stash without a mouse');
  await visit();
  await page.evaluate(()=>window.__app.scene.focusSearch());
  await page.keyboard.press('Tab');
  assert.ok(await page.locator('.place-art .spot:focus').count(),'keyboard enters the painting');
  assert.deepEqual(errors,[]);
  console.log('Boot inspection, search on list and canvas, cover, receipt and desktop restore OK');
} finally { await browser.close(); }
