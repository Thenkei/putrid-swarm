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
    // The first page of a server that has just been started.
    page.setDefaultNavigationTimeout(90000);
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
    // One that is replaced on the way by the next has its promise refused: it is over as well.
    const settled = () => page.locator('dialog[open]').evaluate(root => Promise.allSettled(
      root.getAnimations({subtree:true}).filter(a => a.effect.getTiming().iterations !== Infinity).map(a => a.finished)).then(() => {}));
    // What the letterbox shows once nothing moves on it any more.
    const shows = async () => {
      await settled();
      return page.locator('.letterbox-room').evaluate(root => ['.box-shut','.box-raised','.box-chalk','.ticket-to-post','.box-scrap'].filter(name => {
        const node = root.querySelector(name), look = node && getComputedStyle(node);
        return look && look.visibility==='visible' && look.opacity!=='0';
      }));
    };
    const views = async name => {
      await settled();
      for (const [width,height] of [[1280,720],[320,568],[480,320],[390,844],[844,390]]) {
        await page.setViewportSize({width,height});
        await page.waitForTimeout(100);
        const issues = await page.locator('dialog[open]').evaluate(root => {
          const issues = [];
          for (const node of [root, ...root.querySelectorAll('header,.lived-story,button:enabled,.pink-stub,.fair-complaint')]) {
            // What lies behind a paper held in the hand is out of reach.
            if (node.closest('.sent .ticket-to-post, [inert]')) continue;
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
      // The view that is left lies over the one that comes for the time of the move.
      await page.locator('.hall-gone').waitFor({state:'detached'});
      await click('[data-station=poster]');
      await click('.hall-turn');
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
      await click('[data-section=dance] .lived-choices button:last-child');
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
      assert.deepEqual(await shows(),['.box-shut','.ticket-to-post']);
      // One move only brings the ticket up to the slot: he can still take it back, and keep it.
      const choice = '[data-dance=post]';
      await click(phone ? '.ticket-to-post' : choice);
      assert.deepEqual(await shows(),['.box-raised','.box-chalk','.ticket-to-post']);
      if (!phone) {
        await page.keyboard.press('ArrowLeft');
        assert.deepEqual(await shows(),['.box-shut','.ticket-to-post']);
      }
      await click('.letterbox-room .lived-leave');
      await page.locator('.letterbox-room').waitFor({state:'detached'});
      assert.equal(danceStage(await save()),'answered');
      await inspect('[data-dance=box]');
      await page.evaluate(async () => {
        const {audio} = await import('/src/engine/audio.ts');
        const play = audio.play.bind(audio);
        window.heard = [];
        audio.play = (name,...args) => { if (['letter_fold','shed_latch'].includes(name)) window.heard.push(name); play(name,...args); };
      });
      // The second lets go of it, with the arrows alone or by a finger on the ticket and on its line.
      if (phone) { await click('.ticket-to-post'); await click(choice); }
      else for (const key of ['ArrowUp','ArrowUp']) await page.keyboard.press(key);
      await page.locator('.letterbox-room.sent').waitFor();
      assert.equal(danceStage(await save()),'posted');
      assert.deepEqual(await shows(),['.box-shut','.box-chalk']);
      // The paper goes in, then the flap is heard once, as it meets its frame.
      assert.deepEqual(await page.evaluate(() => window.heard),['letter_fold','shed_latch']);
      await views('posted');
      if (phone) await click('.letterbox-room .lived-choices .btn');
      else await page.keyboard.press('ArrowDown');
      await page.locator('[data-dance=box]').waitFor({state:'detached'});
      await enter();
      assert.equal(danceStage(await save()),'posted');
      assert.equal(await page.locator('[data-dance=box]').count(),0);
      const friday = {...(await save()),day:6};
      await enter(visit(friday,'shed'));
      await inspect('[data-dance=box]');
      await page.locator('.box-trace').waitFor();
      assert.deepEqual(await shows(),['.box-raised','.box-chalk','.box-scrap']);
      await views('trace');
      await click('.letterbox-room .lived-choices .btn');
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
      console.log(JSON.stringify(errors));
      throw error;
    } finally { await page.close(); }
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
  await server.close();
}
