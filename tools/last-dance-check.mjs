// node --import tsx tools/last-dance-check.mjs [capture directory]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { launch } from './browser.mjs';
import { arriveHome, leaveLocation, newCampaign, travelTo } from '../src/core/game.ts';
import { DANCE_TRACE, danceStage } from '../src/core/last-dance.ts';

const dir = process.argv[2];
if (dir) await mkdir(dir, {recursive:true});
const server = await createServer({server:{watch:null, host:'127.0.0.1', port:0, hmr:false, open:false}});
await server.listen();
const browser = await launch();
const errors = [];
function apply(result) {
  assert.ok(result.ok, JSON.stringify(result.error));
  return result.value.state;
}
function visit(state, place) {
  const home = state.outing ? apply(arriveHome(apply(leaveLocation(state)))) : state;
  return {...apply(travelTo(home, place)), encounter:null};
}
const start = day => visit({...newCampaign(54), day, orchard:'spared'}, 'townhall');
try {
  for (const [lang, phone] of [['fr',false],['en',true]]) {
    const viewport = phone ? {width:390,height:844} : {width:1280,height:720};
    const page = await browser.newPage({viewport, hasTouch:phone, isMobile:phone, reducedMotion:phone?'reduce':'no-preference'});
    page.setDefaultTimeout(7500);
    page.on('pageerror', e => errors.push(e.message));
    const key = 'putrid-swarm.save.v1';
    await page.addInitScript(({key,lang,first}) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(first));
      for (const [k,v] of Object.entries({lang,coach:'1',sound:'off',warned:'1'})) localStorage.setItem('putrid-swarm.'+k,v);
    }, {key,lang,first:start(4)});
    const save = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)),key);
    const click = selector => phone ? page.locator(selector).tap() : page.locator(selector).click();
    const enter = async state => {
      if (state) await page.evaluate(([k,s]) => localStorage.setItem(k,JSON.stringify(s)),[key,state]);
      if (page.url()==='about:blank') await page.goto(server.resolvedUrls.local[0]);
      else await page.reload();
      if (phone) await click('.gate button');
      await click('[data-menu-item=continue]');
      await page.locator('.loc-leave button').waitFor();
      if (await page.locator('.greeting').isVisible()) await click('.greeting .btn');
    };
    const inspect = async selector => {
      const line = await page.locator(selector).getAttribute('data-line');
      if (await page.locator('.place-list').isVisible()) await click('.place-list-item[data-line="'+line+'"]');
      else await click(selector);
    };
    const views = async name => {
      await page.locator('dialog[open]').evaluate(root => Promise.all(
        root.getAnimations({subtree:true}).filter(a => a.effect.getTiming().iterations !== Infinity).map(a => a.finished)));
      for (const [width,height] of [[1280,720],[320,568],[480,320],[390,844],[844,390]]) {
        await page.setViewportSize({width,height});
        await page.waitForTimeout(100);
        const issues = await page.locator('dialog[open]').evaluate(root => {
          const issues = [];
          for (const node of [root, ...root.querySelectorAll('header,article,button:enabled,.pink-stub,.fair-complaint')]) {
            if (node.closest('.sent .ticket-to-post')) continue;
            const r = node.getBoundingClientRect();
            const tag = node.className || node.tagName;
            if (r.left < -1 || r.right > innerWidth+1 || r.bottom > innerHeight+1 || r.top < -1) issues.push([tag,'outside']);
            if (node.scrollHeight > node.clientHeight+1 || node.scrollWidth > node.clientWidth+1)
              issues.push([tag,'overflow',node.scrollWidth-node.clientWidth,node.scrollHeight-node.clientHeight]);
            if (node.matches('button') && !node.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))) issues.push([tag,'covered']);
          }
          return issues;
        });
        if (issues.length) errors.push([lang,width,name,issues]);
        if (dir) await page.screenshot({path:dir+'/'+lang+width+'-'+name+'.png'});
      }
      await page.setViewportSize(viewport);
    };
    const unfold = async () => {
      await click('[data-station=poster]');
      await click('[data-dance=unfold]');
    };
    try {
      await enter();
      await inspect('[data-hall=door]');
      await unfold();
      assert.equal(danceStage(await save()),'read');
      await views('complaint');
      await click('[data-dance=turn]');
      await views('ticket');
      await click('[data-section=dance] article button:last-child');
      assert.equal(danceStage(await save()),'read');
      await unfold();
      await click('[data-dance=turn]');
      await click('[data-dance=take]');
      await enter();
      assert.equal(danceStage(await save()),'carried');
      await inspect('[data-hall=door]');
      await unfold();
      assert.equal(await page.locator('[data-dance=turn]').count(),0);
      await enter(visit(await save(),'post'));
      await inspect('[data-dance=ask]');
      await page.locator('.dance-reply').waitFor();
      await click('.greeting .btn');
      assert.equal(danceStage(await save()),'answered');
      await enter(visit(await save(),'shed'));
      await inspect('[data-dance=box]');
      await views('letterbox');
      await click('.letterbox-room .band-exit');
      assert.equal(danceStage(await save()),'answered');
      await inspect('[data-dance=box]');
      await click(phone ? '[data-dance=post]' : '.ticket-to-post');
      await page.locator('.letterbox-room .sent').waitFor();
      await views('posted');
      await click('.letterbox-room article .btn');
      await page.locator('[data-dance=box]').waitFor({state:'detached'});
      await enter();
      assert.equal(danceStage(await save()),'posted');
      assert.equal(await page.locator('[data-dance=box]').count(),0);
      const friday = {...(await save()),day:6};
      await enter(visit(friday,'shed'));
      await inspect('[data-dance=box]');
      await page.locator('.box-trace').waitFor();
      await views('trace');
      await click('.letterbox-room article .btn');
      await enter();
      assert.equal((await save()).flags[DANCE_TRACE],6);
      assert.equal(danceStage(await save()),'posted');
      assert.equal(await page.locator('[data-dance=box]').count(),0);
      const delivered = await save();
      await enter(start(6));
      await inspect('[data-hall=door]');
      await unfold();
      await click('[data-dance=turn]');
      assert.equal(await page.locator('[data-dance=take]').count(),0);
      assert.equal(danceStage(await save()),'read');
      // Take the same week's flags to Sunday. Use the actual end of the concert and the album.
      await page.evaluate(async delivered => {
        const {FinaleScene} = await import('/src/scenes/finale.ts');
        const {newCampaign} = await import('/src/core/game.ts');
        const app = window.__app;
        app.state = {...newCampaign(54), flags:delivered.flags, day:7, phase:'held', hoursLeft:0};
        const scene = new FinaleScene(app);
        app.swap(scene);
        scene.advance();
        scene.advance();
        scene.playPractice();
        scene.startedAt = performance.now()-79000;
        scene.update(1/60);
      },delivered);
      const coda = page.locator('.finale-swarm');
      await coda.waitFor();
      assert.match(await coda.innerText(),lang==='fr'?/sur les pieds/:/on her toes/);
      await coda.evaluate(node => Promise.all(node.getAnimations().map(anim => anim.finished)));
      for (const [width,height] of [[320,568],[480,320],[390,844],[1280,720]]) {
        await page.setViewportSize({width,height});
        await page.waitForTimeout(100);
        const legible = await coda.evaluate(root => {
          const scale = root.getBoundingClientRect().width / root.offsetWidth;
          return [...root.children].every(node => {
            const r = node.getBoundingClientRect();
            return r.x >= -1 && r.y >= -1 && r.right <= innerWidth+1 && r.bottom <= innerHeight+1
              && parseFloat(getComputedStyle(node).fontSize)*scale >= 13;
          });
        });
        if (!legible) errors.push([lang,width,'concert']);
        if (dir) await page.screenshot({path:dir+'/'+lang+width+'-concert.png'});
      }
      await page.setViewportSize(viewport);
      await click('.finale-next');
      const photos = page.locator('.band-roll[open] .band-strip button');
      await photos.first().waitFor();
      assert.match((await photos.evaluateAll(list => list.map(n=>n.getAttribute('aria-label')))).join(' '),
        lang==='fr'?/deux pas.*Pied gauche.*2009/:/two steps.*Left foot.*2009/);
      console.log(lang,'delivery, Friday trace, deadline, concert and album OK');
    } catch (error) {
      if (dir) await page.screenshot({path:dir+'/'+lang+'-failure.png'});
      console.log(errors);
      throw error;
    } finally { await page.close(); }
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
  await server.close();
}
