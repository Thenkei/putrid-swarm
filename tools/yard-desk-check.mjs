// node tools/yard-desk-check.mjs http://127.0.0.1:5173/ [screenshot directory]
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { launch } from './browser.mjs';

const [url, dir] = process.argv.slice(2);
if (dir) await mkdir(dir, {recursive:true});
const browser = await launch();
try {
  const formats = [[480,320,'fr'], [844,390,'fr'], [568,320,'fr'], [740,360,'en'], [667,375,'en'], [1024,768,'en'],
    [390,844,'fr'], [320,568,'fr'], [360,740,'en'], [768,1024,'en']];
  for (const [width, height, lang] of formats) {
    const page = await browser.newPage({viewport:{width,height}, hasTouch:true, isMobile:true,
      reducedMotion:width === 320 ? 'reduce' : 'no-preference'});
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(lang => {
      for (const [key,v] of Object.entries({lang,coach:'1',sound:'off',warned:'1'})) localStorage.setItem('putrid-swarm.'+key,v);
    }, lang);
    await page.goto(url, {timeout:30000});
    await page.locator('.gate button').tap();
    await page.waitForFunction(()=>window.__app && !window.__app.pendingScene && !document.querySelector('.loading'),null,{timeout:90000});
    await page.evaluate(async longDate => {
      const {newCampaign} = await import('/src/core/game.ts');
      const {DayScene} = await import('/src/scenes/day.ts');
      const a = window.__app, base = newCampaign(11);
      const yard = base.yard;
      a.state = {...base,day:longDate ? 4 : 2,hoursLeft:longDate ? 11.5 : 12,inventory:{...base.inventory,wood:18,scrap:18},
        yard:{...yard,houseHp:78,devices:[],barricades:{...yard.barricades,portail:{level:0,hp:120},arriere:{level:0,hp:0}}}};
      a.swap(new DayScene(a));
      await document.fonts.ready;
    }, [480, 740, 320, 360].includes(width)); // Wednesday and a half hour are the longest labels.
    const shot = async name => {
      await page.waitForTimeout(140);
      if (dir) await page.screenshot({path:dir+'/'+width+'-'+name+'.png'});
    };
    const tap = async selector => page.locator(selector).tap();
    const layout = async () => {
      const issues = await page.evaluate(() => {
        const issues = [];
        const rect = selector => document.querySelector(selector).getBoundingClientRect();
        const canvas = rect('.yard-frame'), note = rect('.info-card');
        // All controls remain clear of the picture and of one another in either orientation.
        const fixed = ['.topbar','.yard-frame','.view-tools','.info-card','.yard-jumps','.yard-scroll'];
        for (const [i, selector] of fixed.entries()) {
          const a = rect(selector);
          if (!a.width || !a.height || a.left < -1 || a.right > innerWidth+1 || a.top < -1 || a.bottom > innerHeight+1)
            issues.push(['offscreen',selector,a.toJSON()]);
          for (const other of fixed.slice(i+1)) {
            const b = rect(other);
            if (a.right > b.left+1 && b.right > a.left+1 && a.bottom > b.top+1 && b.bottom > a.top+1)
              issues.push(['overlap',selector,other]);
          }
        }
        const time = document.querySelector('.topbar .muted'), timeBox = time.getBoundingClientRect();
        if (time.scrollWidth > time.clientWidth+1 || timeBox.right > rect('.topbar button').left ||
            timeBox.top < rect('.topbar').top || timeBox.bottom > rect('.topbar .cost').top+1)
          issues.push(['countdown',time.innerText,timeBox.toJSON()]);
        const strip = rect('.view-tools');
        for (const key of document.querySelectorAll('.view-tools button')) {
          const r = key.getBoundingClientRect();
          if (r.left < strip.left-1 || r.right > strip.right+1 || r.top < strip.top-1 || r.bottom > strip.bottom+1)
            issues.push(['toolbar overflow',key.className]);
        }
        if (Math.abs(canvas.width/canvas.height - 976/652) > .001) issues.push('distorted');
        for (const x of [.05,.5,.95]) for (const y of [.05,.5,.95]) {
          const hit = document.elementFromPoint(canvas.x + x*canvas.width,canvas.y + y*canvas.height);
          if (hit !== window.__app.canvas) issues.push(['blocked',x,y,hit?.className]);
        }
        for (const node of document.querySelectorAll('.yard-scroll,.topbar,.dev-card,.yard-jumps button,.tool-row button,.build-panel .repairs-open,.door-chips button,.day-actions button,.view-tools button,.topbar button,.crowd-warning,.yard-free')) {
          const r = node.getBoundingClientRect();
          if (!r.width) continue;
          if (node.matches('button') && (r.width < 43.5 || r.height < 43.5))
            issues.push(['small',node.className,r.width,r.height]);
          if (r.left < -1 || r.right > innerWidth+1 || node.scrollWidth > node.clientWidth+1)
            issues.push(['clipped',node.className,node.scrollWidth-node.clientWidth]);
          if (node.matches('.crowd-warning') && (Math.abs(r.top-note.top)>1 || Math.abs(r.left-note.left)>1 || node.scrollHeight > node.clientHeight+1))
            issues.push('warning');
        }
        return issues;
      });
      assert.deepEqual(issues,[],width+' '+JSON.stringify(issues));
    };
    const jump = async i => {
      await page.locator('.yard-jumps button').nth(i).tap();
      await shot(['cards','home','doors','actions'][i]);
      assert.equal(await page.locator('.yard-jumps button').nth(i).getAttribute('aria-current'),'location');
      await layout();
    };
    const current = () => page.evaluate(() => {
      const {state:s,scene} = window.__app;
      return {day:s.day,hours:s.hoursLeft,stock:s.inventory,doors:s.yard.barricades,house:s.yard.houseHp,
        traps:s.yard.devices,mode:scene.mode};
    });
    console.log('Checking',width,height);
    const start = await current();
    await shot('open');
    // A small desktop window can also use the right-click menu.
    const picture = await page.locator('.yard-frame').boundingBox();
    await page.mouse.click(picture.x + picture.width*.85, picture.y + picture.height*.3, {button:'right'});
    await page.locator('.wheel-piece').nth(1).hover();
    const price = page.locator('.wheel-preview');
    await price.waitFor();
    await shot('wheel');
    const dial = await page.locator('.build-wheel').boundingBox(), tag = await price.boundingBox();
    for (const r of [dial,tag]) {
      assert.ok(r.width >= 180 && r.x >= -1 && r.y >= -1 && r.x+r.width <= width+1 && r.y+r.height <= height+1, JSON.stringify(r));
    }
    assert.ok(dial.y+dial.height <= tag.y || dial.x+dial.width <= tag.x);
    assert.match(await price.innerText(),lang==='fr'?/Pieux/i:/Stakes/i);
    await page.keyboard.press('Escape');
    await page.locator('.build-wheel').waitFor({state:'detached'});
    assert.deepEqual(await current(),start);
    for (const i of [1,2,3,0]) await jump(i);
    assert.deepEqual(await current(),start);
    for (const i of [1,3,4,5,6,7,2]) {
      await tap('.dev-card[title="'+i+'"]');
      await layout();
      assert.equal(await page.locator('.dev-card.sel').getAttribute('title'),String(i));
      assert.equal((await current()).hours,start.hours);
    }
    await shot('spikes');
    await tap('.yard-help');
    const guide = page.locator('.yard-guide-piece');
    assert.match(await guide.innerText(),lang==='fr'?/Pieux/i:/Stakes/i);
    assert.ok(await guide.evaluate(el => el.scrollWidth <= el.clientWidth+1 && el.querySelector('img')?.naturalWidth > 0));
    await shot('guide');
    await tap('.yard-guide-sheet button');
    if (width === 390) {
      const before = await current();
      await page.setViewportSize({width:844,height:390});
      await shot('landscape');
      await layout();
      assert.deepEqual(await current(),before);
      await page.setViewportSize({width,height});
      await page.waitForTimeout(150);
      await layout();
      assert.deepEqual(await current(),before);
    }
    await tap('.yard-turn');
    await page.evaluate(()=>Object.assign(window.__app.scene,{cx:8.5,cy:3.5,zoom:1.35}));
    const box = await page.locator('.yard-frame').boundingBox();
    await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
    await shot('placed');
    const placed = await current();
    assert.deepEqual(placed.traps.map(d=>[d.type,d.x,d.y]),[['spikes',8,3]]);
    assert.equal(placed.hours,start.hours-.5);
    await tap('.yard-free');
    assert.equal((await current()).mode.kind,'idle');
    await tap('.tool-row + .tool-row button');
    assert.deepEqual(await current(),start);
    await jump(2);
    const gate = '[data-door=portail] .icon-btn';
    await tap(gate);
    const mended = await current();
    assert.equal(mended.doors.portail.hp,160);
    assert.equal(mended.stock.wood,start.stock.wood-1);
    assert.equal(mended.hours,start.hours-.25);
    await shot('repaired');
    await layout();
    assert.equal(await page.locator('.yard-jumps button').nth(2).getAttribute('aria-current'),'location');
    assert.match(await page.locator(gate).innerText(),lang==='fr'?/Renforcer/i:/Reinforce/i);
    await tap(gate);
    const reinforced = await current();
    assert.equal(reinforced.doors.portail.level,1);
    assert.equal(reinforced.stock.scrap,mended.stock.scrap-3);
    await tap('.house-repair .icon-btn');
    assert.equal((await current()).house,93);
    const saved = await page.evaluate(()=>window.__app.loadSave());
    assert.deepEqual(saved.yard.barricades,reinforced.doors);
    assert.equal(saved.yard.houseHp,93);
    await jump(3);
    await tap('.day-actions > button:last-child');
    await page.locator('[aria-labelledby="wait-night-question"]').waitFor();
    await shot('wait');
    assert.ok(await page.locator('#toast').isHidden());
    assert.deepEqual(errors,[]);
    console.log(width,'placement, undo, doors and house OK');
    await page.close();
  }
} finally { await browser.close(); }
