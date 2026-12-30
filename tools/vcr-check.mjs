// node --import tsx tools/vcr-check.mjs [dev | URL] [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { launch } from './browser.mjs';
import { newGame } from '../src/core/game.ts';

const [path, dir] = process.argv.slice(2);
if (dir) await mkdir(dir, {recursive:true});
const dev = !path || path === 'dev';
const host = '127.0.0.1';
const server = dev ? await createServer({server:{host,port:4976,hmr:false,open:false}})
  : null;
if (dev) await server.listen();
const url = server ? server.resolvedUrls.local[0] : path;
const browser = await launch();
const errors = [];
const key = 'putrid-swarm.save.v1';
const start = {...newGame(54), day:4, orchard:'spared', hoursLeft:2, flags:{'road:crossing':1,'road:camper':1}};
const jam = { ...start, day:5, hoursLeft:.25, flags:{'epic.tapeOutcome':2,'epic.vhsPlayed':1} };

async function run(lang, touch) {
  const size = touch ? [390,844] : [1280,720];
  const screens = !dev ? [size] : touch
    ? [[320,568],[360,640],[768,1024],[480,320],[568,320],[844,390],size]
    : [[640,360],[900,540],[1920,1080],size];
  const page = await browser.newPage({viewport:{width:size[0],height:size[1]},hasTouch:touch,isMobile:touch,
    reducedMotion:touch?'reduce':'no-preference'});
  page.setDefaultTimeout(14000);
  page.on('pageerror', e => errors.push(e.message));
  const read = () => page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  const act = q => touch ? page.locator(q).tap() : page.locator(q).click();
  const shot = async label => { if(dir) await page.screenshot({path:dir+'/'+lang+page.viewportSize().width+'-'+label+'.png'}) };
  const resume = async s => {
    if(s) await page.evaluate(({key,s})=>localStorage.setItem(key,JSON.stringify(s)),{key,s});
    await page.reload();
    if(touch) await act('.gate button');
    await act('[data-menu-item=continue]');
  };
  try {
    await page.addInitScript(lang=>{
      for(const [k,v] of Object.entries({warned:'1',sound:'off',coach:'1',lang}))localStorage.setItem('putrid-swarm.'+k,v);
    },lang);
    await page.goto(url);

    const d=page.locator('.tv-room');
    const corner='.house-room[data-room=tape]';
    const close='.tv-room .lived-leave';
    const spool=page.locator('.tv-spool');
    const sizeCheck=async label=>{
      for(const [width,height] of screens){
        await page.setViewportSize({width,height});
        await page.waitForTimeout(touch?150:450);
        const issues=await page.evaluate(()=>{
          const root=document.querySelector('.sleeve-view')??document.querySelector('.tv-room,.find-dialog');
          const issues=[];
          if(root.matches('.sleeve-view')){
            const cover = root.querySelector('.sleeve-front').getBoundingClientRect();
            const footer = root.querySelector('footer').getBoundingClientRect();
            if(cover.bottom > footer.top + 1) issues.push('cover overlaps bonus');
          }
          for (const n of root.querySelectorAll('header,.lived-top button,header .room-clock,.lived-story button,.work-progress button,.sleeve-view button,.sleeve-frames figure,.sleeve-back p,.sleeve-view footer,.snack-papers button,.tv-spool,.tv-instruction,.find-insert')) {
            if(!n.getClientRects().length || getComputedStyle(n).visibility==='hidden')continue;
            const b=n.getBoundingClientRect();
            const top=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
            if(b.x < -1 || b.y < -1 || b.right > innerWidth+1 || b.bottom > innerHeight+1
              || n.scrollWidth > n.clientWidth+2 || n.scrollHeight>n.clientHeight+2
              || (n.tagName==='BUTTON' && !n.contains(top))) issues.push([n.className,n.innerText, Math.round(b.x),Math.round(b.y),top?.className]);
          }
          return issues;
        });
        if(issues.length) errors.push({label,lang,width,issues});
        await shot(label);
      }
    };
    const open=async()=>{
      await act(corner);
      await d.locator('.room-painting > img').evaluate(img=>img.decode());
    };
    const waitSave=async()=>await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).flags['epic.tapeFreed']===5,key);
    await resume(start);
    await open();
    await act('.tv-objects button:first-child');
    if(!touch)for(const [width,height] of [[1920,1080],[1536,730],size]){
      // The card lies at the foot of the painting: leaning in on it brings it whole above the words.
      await page.setViewportSize({width,height});
      await page.waitForTimeout(700);
      const [card,words]=await d.evaluate(room=>[room.querySelector('.room-shape').getBoundingClientRect().bottom,
        room.querySelector('.lived-note').getBoundingClientRect().top]);
      assert.ok(card>200&&card<=words+1,'the words cut the card '+JSON.stringify({width,height,card,words}));
    }
    await act(close);
    await act('.take-car');
    await act('[data-pin=post]');
    await act('.map-trolley');
    if(dev && touch){
      // Hold the real Wednesday caption across rotations, irrespective of how
      // long it took to walk from the TV to the map on the test machine.
      await page.evaluate(async()=>{
        const {showSubtitle}=await import('/src/engine/voice.ts');
        const {S}=await import('/src/engine/i18n.ts');
        showSubtitle(S().voice.vo_siren_noon,10);
      });
      for(const [width,height] of screens){
        await page.setViewportSize({width,height});
        await page.waitForTimeout(140);
        const caption=await page.locator('#subtitle').boundingBox();
        const pins=await page.locator('.map-pins').boundingBox();
        const plan=await page.locator('.map-card').boundingBox();
        assert.ok(caption.height>=20 && caption.y>=-1 && caption.y+caption.height<=Math.min(pins.y,plan.y)+1,
          JSON.stringify({width,height,caption,pins,plan}));
        await shot('caption');
      }
    }
    await page.locator('#subtitle.on').waitFor({state:'hidden'});
    await shot('post');
    await act('.map-actions .btn-primary');
    await act('.travel-skip');
    const spot=page.locator('.epic-find[data-find=vhs]');
    await spot.waitFor();
    await page.waitForTimeout(600);
    const ok=page.getByRole('button',{name:'OK',exact:true});
    if(await ok.isVisible())await ok.click();
    assert.equal((await read()).outing.yardMinutes,0);
    await act(touch ? '.place-list-item[data-line="'+await spot.getAttribute('data-line')+'"]' : '.epic-find[data-find=vhs]');
    await act('.snack-papers button:first-child');
    assert.equal(await page.locator('.find-actions button').count(),0);
    await act('.snack-papers button:last-child');
    await sizeCheck('read');
    await act('.find-actions button');
    await act('.sleeve-open');
    const back=page.locator('.sleeve-view');
    await back.waitFor();
    await back.locator('.sleeve-front img').evaluate(img=>img.decode());
    assert.match(await back.locator('footer').innerText(),/400/);
    const distinct=await back.locator('canvas').evaluateAll(nodes=>new Set(nodes.map(n=>n.toDataURL())).size);
    assert.equal(distinct,4);
    await sizeCheck('sleeve');
    await act('.sleeve-frames figure:nth-child(2) button');
    await page.locator('.notebook-viewer').waitFor();
    await shot('cinema');
    await page.keyboard.press('Escape');
    await act('.sleeve-view .lived-leave');
    await back.waitFor({state:'detached'});
    await act('.find-dialog .lived-leave');
    await act('.loc-leave button');
    await act('.travel-skip');
    await page.locator(corner).waitFor();
    await resume();
    await open();
    assert.equal((await read()).hoursLeft,0);
    assert.equal((await read()).flags['epic.vhs'],1);
    assert.match(await d.locator('.lived-note').innerText(),/le facteur|the postman/);
    await sizeCheck('tv');
    await act('.tv-objects button:nth-child(2)');
    assert.doesNotMatch(await d.locator('.lived-note').innerText(),/sans jaquette|no sleeve/);
    await act('.tv-objects button:nth-child(2)');
    await act('.tv-strip .sleeve-open');
    await back.waitFor();
    await page.keyboard.press('Escape');
    await back.waitFor({state:'detached'});
    await act(close);

    await resume({...jam,hoursLeft:12});
    await open();
    await page.waitForTimeout(650);
    await shot('morning');
    await act('.tv-objects button');
    await spool.waitFor();
    const count=async()=>page.locator('.tv-instruction b').innerText();
    await page.keyboard.press('ArrowUp');
    assert.equal(await count(),'1 / 4');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await count(),'0 / 4');
    await act('.tv-spool');
    assert.equal(await count(),'1 / 4');
    await act('.tv-room .room-wide');
    await act(close);
    assert.equal((await read()).hoursLeft,12);
    assert.equal((await read()).flags['epic.tapeFreed'],undefined);

    // A continuous full turn commits once, even when the last step
    // removes the cassette before the player releases the pointer.
    await open();
    await act('.tv-objects button');
    const rect=await spool.boundingBox();
    const cdp=touch ? await page.context().newCDPSession(page) : null;
    const trace=async i=>{
      const a=i*Math.PI/16;
      const x=rect.x+rect.width*(.5+.34*Math.cos(a));
      const y=rect.y+rect.height*(.5+.34*Math.sin(a));
      if(cdp)await cdp.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[{x,y}]});
      else {
        await page.mouse.move(x,y);
        if(!i)await page.mouse.down();
      }
    };
    for(let i=0;i<=33;i++)await trace(i);
    if(cdp) {
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await cdp.detach();
    } else await page.mouse.up();
    await waitSave();
    assert.equal((await read()).hoursLeft,11.75);
    await act(close);

    await resume(jam);
    await page.locator('.day-actions').waitFor();
    if(await page.locator('.yard-jumps').isVisible())await act('.yard-jumps button:last-child');
    await act('.day-actions > button:last-child');
    await page.locator('[data-task=tape]').waitFor();
    await shot('dusk');
    await act('[data-task=tape]');
    await act('.tv-objects button');
    await spool.waitFor();
    await sizeCheck('pencil');
    if(touch){
      await spool.tap();
      await spool.tap();
    }else{
      const b=await spool.boundingBox();
      const p=a=>[b.x+b.width*(.5+.34*Math.cos(a)),b.y+b.height*(.5+.34*Math.sin(a))];
      await page.mouse.move(...p(0));
      await page.mouse.down();
      for(let i=1;i<=17;i++)await page.mouse.move(...p(i*Math.PI/16));
      await page.mouse.up();
    }
    assert.equal(await count(),'2 / 4');
    await shot('winding');
    assert.equal((await read()).hoursLeft,.25);
    await act('.tv-room .notebook-open');
    await page.locator('.field-notebook').waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await count(),'2 / 4');
    await page.keyboard.press('ArrowDown');
    assert.equal(await count(),'3 / 4');
    await act('.tv-room .lived-choices button');
    await waitSave();
    assert.equal((await read()).hoursLeft,0);
    await d.locator('[data-stage=ready]').waitFor();
    await shot('ready');
    await act(close);
    await resume();
    await open();
    assert.equal(await spool.count(),0);
    assert.equal(await d.locator('[data-stage=ready]').count(),1);
    await act(close);
    await resume({...jam,day:6,hoursLeft:.2});
    await open();
    await act('.tv-objects button');
    assert.ok(await spool.isDisabled());
    await shot('late');
    console.log(lang,'OK sleeve without paid search, four stills, reload, pencil, timing, dusk and tape saved');
  } catch(e) { await shot('error');console.log(JSON.stringify(errors));throw e; }
  finally {await page.close()}
}
try {
  await run('fr',true);
  await run('en',false);
  assert.deepEqual(errors,[]);
} finally { await browser.close(); if(server) await server.close(); }
