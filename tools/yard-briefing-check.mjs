// Run against a Vite dev server. Exercise a full yard with overlapping story clues.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launch } from './browser.mjs';
const [url,dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const browser = await launch();
try {
  for (const [lang, width, height, phone] of [['fr',1366,768,false],['en',1280,720,false],['fr',390,844,true],['en',844,390,true]]) {
    const page = await browser.newPage({viewport:{width,height},isMobile:phone,hasTouch:phone,reducedMotion:width===1366?'no-preference':'reduce'});
    const errors=[];
    page.on('pageerror', e=>errors.push(e.message));
    await page.addInitScript(lang=>{
      for (const [key,value] of Object.entries({lang,coach:'1',sound:'off',warned:'1'})) localStorage.setItem('putrid-swarm.'+key,value);
    },lang);
    await page.goto(url);
    if (phone) await page.locator('.gate button').click();
    await page.waitForFunction(()=>window.__app && !window.__app.pendingScene && !document.querySelector('.loading'),null,{timeout:90000});
    const shot = async name=>{ if(dir) await page.screenshot({path:dir+'/'+lang+width+'-'+name+'.png'}); };
    const show = async (day,wire=false) => {
      await page.evaluate(async ({day,wire})=>{
        const {newGame}=await import('/src/core/game.ts');
        const {DayScene}=await import('/src/scenes/day.ts');
        const a=window.__app, base=newGame(89);
        const flags={'week.version':1,'week.date.parcel':2,'week.date.tracks':5,'week.date.rail':6,
          ...(day>=2 && {'road:crossing':1,'herd:watched':1}),
          ...(day>2 && {'week.answer.parcel':1}),
          ...(day>5 && {'week.answer.tracks':1}),
          ...(day>6 && {'week.answer.rail':1}),
          ...(day>=4 && {'siren:night':day,'siren:approach':1,'siren:hung':day,'siren:call':1}),
          ...(wire && {'rattle:night':day,'rattle:sector':4,'rattle:idea':1,'camera:failingSeen':day})};
        a.state={...base,day,flags,yard:{...base.yard,houseHp:day===1?100:75},
          ...(day>=5 && {shed:'freed',intel:['tonight','chief']}),
          ...(day===7 && {radio:{...base.radio,stage:'done',answer:'stay',sighted:['portail','grange','verger','arriere'],call:{caller:'ham'}}})};
        a.swap(new DayScene(a));
      },{day,wire});
      await page.evaluate(()=>document.fonts.ready);
      await page.waitForTimeout(100);
      return page.evaluate(()=>{
        const panel=document.querySelector('.tonight'), actions=document.querySelector('.day-actions');
        const doors=document.querySelector('.door-chips');
        const gap=(panel.getBoundingClientRect().top-doors.getBoundingClientRect().bottom)/document.querySelector('#stage').getBoundingClientRect().width*1280;
        return [panel.scrollHeight-panel.clientHeight,Math.round(gap),actions.scrollHeight-actions.clientHeight];
      });
    };
    const results=[];
    for (const day of [1,2,3,4,5,6,7]) {
      results.push(await show(day));
      if([2,5,7].includes(day)) await shot('day'+day);
      if (day===2) {
        const feed=page.locator('.yard-monitor canvas');
        await page.locator('.rattle-plan summary').click();
        await feed.waitFor();
        await page.waitForFunction(()=>window.__app.state.flags['camera:failingSeen']===2);
        await page.waitForTimeout(300);
        const first=await feed.evaluate(node=>node.toDataURL());
        assert.ok(first.length>50000,'orchard picture is painted');
        await shot('camera');
        const sheet = page.locator('.rattle-plan .held-sheet');
        assert.ok(await sheet.evaluate(el => el.scrollHeight <= el.clientHeight + 1), 'readable camera note at '+width);
        await page.waitForTimeout(450);
        assert.equal(await feed.evaluate(node=>node.toDataURL())===first,width!==1366,'reduce motion holds an exposure');
        await page.keyboard.press('Escape');
        await page.locator('.held-sheet[open]').waitFor({state:'hidden'});
        // Reading the camera writes a notebook entry. Neither next action
        // should be discarded or erase that entry when taken immediately.
        const rig = async () => {
          await page.locator('[data-watch=open]').click();
          await page.locator('[data-rig=wire][data-sector=grange]').click();
          await page.locator('[data-watch=wire]').waitFor({timeout:4000});
        };
        if (phone) await rig();
        await page.locator('[data-incident=parcel]').click();
        await page.locator('.week-picture').click();
        await page.locator('[data-answer=help]').click();
        await page.locator('.week-close').click();
        await page.locator('[data-incident=log]').waitFor({timeout:4000});
        if (!phone) await rig();
        const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('putrid-swarm.save.v1')));
        assert.equal(saved.flags['camera:failingSeen'],2);
        assert.equal(saved.flags['week.answer.parcel'],1);
        assert.ok(saved.flags['watch.2']);
      }
    }
    results.push(await show(2,true));
    await shot('wire');
    for (const [i,[notice, gap, actions]] of results.entries()) {
      const where = lang+' '+width+' '+(i===7?'wire':'day '+(i+1));
      assert.ok(notice<=1 && actions<=1, where+' clips a warning');
      assert.ok(gap>=8, where+' overlaps the exit controls');
    }
    if (width > height) {
      const wire = page.locator('[data-lying=wire] .yard-mark');
      for (let i=0; i<2; i++) {
        await wire.click({trial:true});
        const right = await page.locator('.yard-sidebar').evaluate(node=>node.getBoundingClientRect().left);
        assert.ok(await wire.evaluate((node,x)=>node.getBoundingClientRect().right<=x, right),'hedge hidden on side '+i);
        await page.keyboard.press('KeyR');
        await page.waitForTimeout(500);
      }
    }
    console.log(lang,width,'all notices visible, min gap',Math.min(...results.map(row=>row[1])));
    assert.deepEqual(errors,[]);
    await page.close();
  }
} finally { await browser.close(); }
