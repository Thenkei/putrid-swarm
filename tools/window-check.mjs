// node --import tsx tools/window-check.mjs [dev | URL] [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { launch } from './browser.mjs';
import { newGame } from '../src/core/game.ts';
import { markEpic } from '../src/core/epics.ts';

const [path, dir] = process.argv.slice(2);
if (dir) await mkdir(dir, {recursive:true});
const dev = !path || path === 'dev';
const host = '127.0.0.1';
const server = dev ? await createServer({server:{host,port:4974,hmr:false,open:false}})
  : null;
if (dev) await server.listen();
const url = server ? server.resolvedUrls.local[0] : path;
const browser = await launch();
const errors = [];
const key = 'putrid-swarm.save.v1';
const start = {...newGame(54), day:3, orchard:'spared', hoursLeft:2, flags:{'road:crossing':1,'road:mail':1}};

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

    const d = page.locator('.study-room');
    const strip = d.locator('.window-progress');
    const points = d.locator('.room-point');
    const pair = page.locator('.print-compare');
    const layout = async label=>{
      for(const [width,height] of screens) {
        await page.setViewportSize({width,height});
        await page.waitForTimeout(touch?160:440);
        const issues = await page.evaluate(()=>{
          const root=document.querySelector('.print-compare')??document.querySelector('.study-room,.find-dialog');
          const issues=[];
          for (const n of root.querySelectorAll('header,.lived-top button,header .room-clock,.lived-story button,.work-progress,.print-compare button,.print-sill,.print-message,.snack-papers button,.snack-hours,.room-point,.window-print:not([inert]),.find-insert')) {
            if(!n.getClientRects().length || getComputedStyle(n).visibility==='hidden')continue;
            const b=n.getBoundingClientRect();
            const top=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
            if(b.x < -1 || b.y < -1 || b.right > innerWidth+1 || b.bottom > innerHeight+1
              || (!n.matches('.print-sill,.window-print,.print-flip') && (n.scrollWidth>n.clientWidth+1 || n.scrollHeight>n.clientHeight+1))
              || (n.tagName==='BUTTON' && !n.contains(top))) issues.push([n.className,n.innerText, Math.round(b.x),Math.round(b.y),top?.className]);
          }
          return issues;
        });
        if(issues.length) errors.push({label,lang,width,issues});
        await shot(label);
      }
    };
    const close = async () => {
      await act('.study-room > .lived-top .lived-leave');
      await d.waitFor({state:'detached'});
    };
    const enter = async () => {
      await act('.house-room[data-room=lamp]');
      await d.locator('.room-painting > img').evaluate(img=>img.decode());
    };
    const see = async (label, lit) => {
      await pair.waitFor();
      assert.equal(await pair.locator('.room-painting').getAttribute('data-window-light'), String(lit));
      assert.equal(await pair.locator('.mark-plectrum').count(),1);
      assert.equal(await pair.locator('.room-point').count(),0);
      await pair.locator('.print-flip img').evaluate(img=>img.decode());
      await shot(label);
    };
    // On desktop, read the print, leave it in the shop, then come back
    // after a save. Allow for that extra round trip and no searches.
    await resume(touch ? start : { ...start, hoursLeft:3.5 });
    await enter();
    if(!touch)for(const [width,height] of [[1920,1080],size]){
      // The painting is square, far from both sides of the screen: the words start where it does, and it has no bare edge.
      await page.setViewportSize({width,height});
      await page.waitForTimeout(440);
      const [picture,words,soft]=await d.evaluate(room=>{
        const board=room.querySelector('.room-board');
        return [board.getBoundingClientRect().left,room.querySelector('.lived-note').getBoundingClientRect().left,
          parseFloat(getComputedStyle(board,'::before').backgroundSize)];
      });
      assert.ok(picture>200&&Math.abs(words-picture)<2&&soft>40,JSON.stringify({width,picture,words,soft}));
    }
    assert.equal(await strip.count(),0);
    assert.equal(await d.locator('.window-print').count(),0);
    await points.first().click();
    await close();
    await act('.take-car');
    await act('[data-pin=grocery]');
    assert.equal(await page.locator('.map-window').count(),1);
    assert.equal(await page.locator('.map-snack b').count(),2);
    await act('.map-snack');
    assert.equal(await page.locator('.map-snack').getAttribute('aria-pressed'),'true');
    await shot('map');
    await act('.map-actions .btn-primary');
    await act('.travel-skip');
    const spot = page.locator('.epic-find[data-find=photo]');
    await spot.waitFor();
    await page.waitForTimeout(600);
    const ok=page.getByRole('button',{name:'OK',exact:true});
    if(await ok.isVisible())await ok.click();
    assert.equal((await read()).outing.yardMinutes,touch?30:120);
    assert.ok(await spot.evaluate(n=>n.classList.contains('snack-lead')));
    await act(touch ? '.place-list-item[data-line="'+await spot.getAttribute('data-line')+'"]' : '.epic-find[data-find=photo]');
    await act('.snack-papers button:first-child');
    assert.equal(await page.locator('.find-actions button').count(),0);
    await act('.snack-papers button:last-child');
    await layout('take');
    if (!touch) {
      await act('.find-dialog .lived-leave');
      await act('.loc-leave button');
      await act('.travel-skip');
      await page.locator('.take-car').waitFor();
      await resume();
      await act('.take-car');
      await act('[data-pin=grocery]');
      assert.match(await page.locator('.map-window').innerText(),/laissé son tirage|left his print/i);
      await act('.map-snack');
      await act('.map-actions .btn-primary');
      await act('.travel-skip');
      await spot.waitFor();
      await page.waitForTimeout(600);
      assert.equal((await read()).outing.yardMinutes,30);
      if(await ok.isVisible())await ok.click();
      await spot.click();
      assert.equal(await page.locator('.snack-papers button:last-child').getAttribute('data-read'),'true');
      await act('.snack-papers button:last-child');
    }
    await act('.find-actions button');
    await page.locator('.snack-hours').waitFor();
    assert.match(await page.locator('.snack-hours').innerText(),/15 min/);
    await shot('home-time');
    await act('.find-dialog .lived-leave');
    await act('.loc-leave button');
    await act('.travel-skip');
    await enter();
    assert.equal((await read()).hoursLeft,.5);
    assert.equal(await strip.getAttribute('data-stage'),'on-time');
    await d.locator('.window-print img').evaluate(img=>img.decode());
    await layout('pane');
    await act('.window-print');
    await see('compare',false);
    await act('.print-flip');
    await layout('message');
    await page.keyboard.press('Escape');
    await pair.waitFor({state:'detached'});
    assert.ok(await d.locator('.window-print').evaluate(n=>document.activeElement===n));
    await points.nth(3).click();
    for(let i=0;i<2;i++) await act('.lived-choices button');
    assert.equal((await read()).hoursLeft,.25);
    assert.equal((await read()).flags['epic.lampWrong.window'],1);
    await close();
    await resume();
    await page.locator('.day-actions').waitFor();
    if(await page.locator('.yard-jumps').isVisible()) await act('.yard-jumps button:last-child');
    await act('.day-actions > button:last-child');
    await page.locator('[data-task=lamp]').waitFor();
    await shot('dusk');
    await act('[data-task=lamp]');
    assert.equal((await read()).flags['epic.lamp'],undefined);
    await points.nth(1).click();
    const go = d.locator('.lived-choices button');
    if(touch) await go.tap(); else await go.press('Enter');
    assert.equal(await go.locator('.is-made').count(),1);
    await layout('gesture');
    await act('.window-progress');
    await see('paused',false);
    await act('.print-flip');
    assert.equal(await pair.locator('.print-message').isVisible(),true);
    await act('.print-zoom');
    assert.equal(await pair.locator('.print-flip img').isVisible(),true);
    await page.waitForTimeout(320);
    await shot('zoom');
    await act('.print-compare .lived-leave');
    await pair.waitFor({state:'detached'});
    assert.equal(await go.locator('.is-made').count(),1);
    assert.equal((await read()).hoursLeft,.25);
    if(touch) await go.tap(); else await page.keyboard.press('ArrowDown');
    await d.locator('[data-stage=ready]').waitFor();
    assert.equal((await read()).hoursLeft,0);
    assert.equal((await read()).flags['epic.lamp'],1);
    await page.waitForTimeout(touch?150:1550);
    await shot('lit');
    await act('.window-progress');
    await see('signal',true);
    await act('.print-compare .lived-leave');
    await close();
    await resume();
    await enter();
    assert.equal(await strip.getAttribute('data-stage'),'ready');
    await close();
    await resume(markEpic({...start,hoursLeft:.1},'photo'));
    const plaque=page.locator('.house-room[data-room=lamp]');
    assert.equal(await plaque.evaluate(n=>n.classList.contains('house-room-calls')),false);
    assert.match(await plaque.textContent(),/trop tard|too late/i);
    await enter();
    assert.equal(await strip.getAttribute('data-stage'),'short');
    await points.nth(1).click();
    assert.equal(await go.isDisabled(),true);
    await shot('late');
    console.log(lang,'OK window photo, timing, dusk, gesture, light and reload');
  } catch(e) { await shot('error');console.log(JSON.stringify(errors));throw e; }
  finally {await page.close()}
}
try {
  await run('fr',true);
  await run('en',false);
  assert.deepEqual(errors,[]);
} finally { await browser.close(); if(server) await server.close(); }
