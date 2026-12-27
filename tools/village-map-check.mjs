// Run against a dev server or production preview: node --import tsx tools/village-map-check.mjs URL [capture directory]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launch } from './browser.mjs';
import { newCampaign } from '../src/core/game.ts';

const [url, dir] = process.argv.slice(2);
if (dir) await mkdir(dir, {recursive:true});
const browser = await launch();
const sizes = [[390,844],[844,390],[320,568],[568,320],[480,320],[667,375],[375,667],
  [740,360],[412,915],[600,900],[768,1024],[1024,768],[1100,620],[1280,720]];
try {
  for (const lang of ['fr','en']) {
    const page = await browser.newPage({viewport:{width:390,height:844}, hasTouch:true, isMobile:true, reducedMotion:'reduce'});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(lang => {
      for (const [k,v] of Object.entries({lang,coach:'1',sound:'off',warned:'1'})) localStorage.setItem('putrid-swarm.'+k,v);
    },lang);
    const shot = async name => {
      if (dir) await page.screenshot({path:dir+'/'+lang+'-'+name+'.png'});
    };
    const tap = selector => page.locator(selector).tap();
    const open = async (day, hoursLeft, flags={}, needsWood=false) => {
      const state=newCampaign(11);
      if (needsWood) {
        state.yard.houseHp-=10;
        state.inventory={...state.inventory,wood:0};
        state.locations.shed={...state.locations.shed,searched:[0,4]};
        state.locations.grocery={...state.locations.grocery,searched:[1,4]};
      }
      await page.evaluate(game=>localStorage.setItem('putrid-swarm.save.v1',JSON.stringify(game)),
        {...state,day,hoursLeft,flags:{...state.flags,...flags}});
      await page.reload();
      await tap('.gate button');
      await tap('[data-menu-item=continue]');
      await tap('.take-car');
      await page.locator('.map-card').waitFor();
      await page.evaluate(()=>document.fonts.ready);
    };
    await page.goto(url);
    await open(1,3);
    await tap('[data-pin=hardware]');
    await tap('[data-adjust="-1"]');
    await tap('[data-adjust="-1"]');
    const checkLayouts = async clues => {
      for (const [width,height] of sizes) {
        await page.setViewportSize({width,height});
        await page.waitForTimeout(100);
        if (clues) assert.equal(await page.locator('[data-pin=hardware] .map-cache:visible').count(),2);
        else assert.equal(await page.locator('.return-time dd').innerText(),'18:00','rotation keeps the plan');
        await shot((clues?'clues-':'')+width+'x'+height);
        const failures = await page.evaluate(() => {
          const bad = [];
          const rect = el => el.getBoundingClientRect();
          const canvas = rect(document.querySelector('#game'));
          const map = rect(document.querySelector('.map-pins'));
          const desktop = document.querySelector('.map-desktop');
          const left = canvas.x + (desktop ? -72 : 12) * canvas.width / 1280;
          const top = canvas.y + (desktop ? 0 : 56) * canvas.height / 720;
          const h = desktop ? 720 : 652;
          if (Math.abs(map.x-left)>1 || Math.abs(map.y-top)>1 || Math.abs(map.width-h*canvas.width/853)>1 || Math.abs(map.height-h*canvas.height/720)>1)
            bad.push('painting out of register');
          for (const el of document.querySelectorAll('.topbar > *, .map-actions button, .map-searches button, .map-notes-back, .pin, .map-plan dd')) {
            const b = rect(el);
            if (!b.width) continue;
            const name = el.dataset.pin || el.className || el.textContent;
            if (b.x<-.5 || b.y<-.5 || b.right>innerWidth+.5 || b.bottom>innerHeight+.5) bad.push(name+' outside viewport');
            if (el.closest('.topbar') && b.bottom>rect(el.parentElement).bottom+1) bad.push(name+' below header');
            if (el.matches('button') && innerWidth<=1100 && (b.width<43.9 || b.height<43.9)) bad.push(name+' too small');
            if (!el.closest('.topbar') && !el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))) bad.push(name+' obscured');
          }
          for (const el of document.querySelectorAll('.topbar,.map-details,.map-card')) {
            if (el.scrollWidth>el.clientWidth+1) bad.push(el.className+' overflow');
          }
          for (const clue of document.querySelectorAll('.map-cache, .pin .tag')) {
            if (!rect(clue).width || clue.scrollWidth > clue.clientWidth + 1) bad.push('clipped lead ' + clue.innerText);
          }
          const tags = [...document.querySelectorAll('.pin .tag, .pin .dot')].map(rect).filter(b=>b.width);
          for (const [i,a] of tags.entries()) for (const b of tags.slice(i+1)) {
            if (a.x<b.right && b.x<a.right && a.y<b.bottom && b.y<a.bottom) bad.push('overlapping signs');
          }
          return bad;
        });
        if (failures.length) errors.push({width,height,clues,failures});
      }
    };
    await checkLayouts(false);
    await page.setViewportSize({width:390,height:844});
    await page.waitForTimeout(150);
    await tap('.map-notes-back');
    await tap('[data-route=shed]');
    assert.equal(await page.locator('.pin.sel').getAttribute('data-pin'),'shed');
    await tap('[data-pin=hardware]');
    assert.equal(await page.locator('.return-time dd').innerText(),'18:00');
    await tap('[data-pin=police]');
    assert.ok(await page.locator('.map-actions .btn-primary').isDisabled());
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.pin),'police');
    await open(2,8,{'camera:failingSeen':2,'shells:bookRead':1},true);
    await tap('[data-pin=hardware]');
    assert.match(await page.locator('.village-line').last().innerText(),/2 (planches|planks)/i);
    await checkLayouts(true);
    await page.setViewportSize({width:390,height:844});
    await open(4,1.5);
    for (const id of ['post','police','townhall','hardware','garage','shed','grocery']) {
      const late = ['post','police','townhall'].includes(id);
      const pin=page.locator('[data-pin="'+id+'"]');
      await pin.tap();
      assert.equal(await pin.getAttribute('aria-pressed'),'true');
      assert.equal(await pin.evaluate(el=>el.classList.contains('late')),late);
      assert.equal(await page.locator('.map-actions .btn-primary').isDisabled(),late);
      if (id==='townhall') {
        assert.match(await page.locator('.map-details').innerText(),/20:00.*19:00/);
        await shot('late');
      }
      if (id==='hardware') {
        assert.equal(await page.locator('.map-searches').count(),0);
        assert.equal(await page.locator('.return-time dd').innerText(),'19:00');
      }
    }
    await tap('.pin.home');
    await page.locator('.take-car').waitFor();
    assert.deepEqual(errors,[]);
    console.log(lang,sizes.length,'layouts with and without clues, rotation, notes, all destinations, dusk boundary and return OK');
    await page.close();
  }
} finally { await browser.close(); }
