// node tools/meeting-gestures-check.mjs [screenshots directory]
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { launch } from './browser.mjs';

const dir = process.argv[2];
if (dir) await mkdir(dir, {recursive:true});
const saves = JSON.parse(execFileSync(process.execPath,['--import','tsx','tools/encounter-saves.ts'],{encoding:'utf8'}));
const server = await createServer({ server: { host:'127.0.0.1', port:4947, strictPort:true, hmr:false, open:false } });
await server.listen();
const browser = await launch();
const errors = [];

async function run(lang, width, height, reducedMotion) {
  const page = await browser.newPage({ viewport:{width,height}, reducedMotion });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.text().includes('[app] frame failed')) errors.push(m.text()); });
  page.setDefaultTimeout(10000);
  await page.addInitScript(lang => {
    for (const [k,v] of Object.entries({warned:'1',sound:'off',coach:'1',lang})) localStorage.setItem('putrid-swarm.'+k,v);
  },lang);
  const card = page.locator('.meeting .card.met');
  const clock = card.locator('.meeting-time b');
  const reply = id => card.locator('[data-choice="'+id+'"]');
  const shot = async label => {
    if (!dir) return;
    await page.waitForTimeout(330);
    await page.screenshot({path:dir+'/'+lang+'-'+label+'.png'});
  };
  const save = () => page.evaluate(() => JSON.stringify(window.__app.state));
  const meet = async (id, patch={}) => {
    await page.mouse.move(1,1);
    await page.evaluate(async ({save,patch}) => {
      const {deserialize} = await import('/src/core/save.ts');
      const {LocationScene} = await import('/src/scenes/location.ts');
      const {AmbushScene} = await import('/src/scenes/encounter.ts');
      const app = window.__app, base = deserialize(save);
      app.state = {...base,...patch};
      app.swap(base.where==='road'?new AmbushScene(app):new LocationScene(app,base.where,null));
      await document.fonts.ready;
    },{save:saves[id],patch});
    if(id==='camper'){
      const greeting=page.getByRole('dialog',{name:lang==='fr'?'Devant l’épicerie':'Outside the grocery'});
      await greeting.getByRole('button',{name:'OK',exact:true}).waitFor();
      // They have come out: the street in front of the shop is the whole screen, painted, and the shop is behind it.
      await page.waitForFunction(()=>{
        const street=document.querySelector('.greeting .street'), {width,height}=street;
        return street.getContext('2d').getImageData(width>>1,height>>1,1,1).data[3]===255;
      });
      const [street,stage]=await Promise.all(['.greeting .street','#game'].map(shown=>page.locator(shown).boundingBox()));
      for(const side of ['x','y','width','height'])assert.ok(Math.abs(street[side]-stage[side])<1,'the street covers the stage: '+side);
      await shot('greeting-family');
      await page.keyboard.press('Enter');
      // The camper takes focus straight from the family, with no keyboard input to the room.
      assert.equal(await page.locator('.place-hud[inert]').count(),1);
      assert.ok(await card.evaluate(node=>node===document.activeElement));
    }
    await card.locator('.choices').waitFor();
    await card.locator('.meeting-face').evaluate(img=>img.decode());
    // They are alive over their painting, or the painting itself for whoever asked for less motion: never both.
    await page.waitForFunction(alive=>{
      const face=document.querySelector('.meeting .meeting-face');
      return face.nextElementSibling.hidden!==alive && (getComputedStyle(face).visibility==='hidden')===alive;
    },reducedMotion!=='reduce');
    await page.waitForTimeout(280);
    const bad = await card.locator('.meeting-figure,.meeting-witness,.meeting-lot,.body,.choice,.meeting-return').evaluateAll(nodes =>
      nodes.filter(node => {
        const r = node.getBoundingClientRect();
        return r.width < 1 || r.height < 1 || r.left < -1 || r.right > innerWidth+1 || r.top < -1 || r.bottom > innerHeight+1
          || (node.matches('.choice,.meeting-return') && node.scrollWidth > node.clientWidth+1);
      }).map(node=>[node.className,node.getBoundingClientRect().toJSON()]));
    assert.deepEqual(bad,[],lang+' '+id+' layout '+JSON.stringify(bad));
  };
  const gesture = async (id, selector) => {
    // Reopening a meeting can put the cursor on a different choice.
    await page.mouse.move(1,1);
    await card.focus();
    const before = await save();
    const original = await clock.innerText();
    await reply(id).hover();
    assert.equal(await card.getAttribute('data-reply'), id);
    const forecast = reply(id).locator('.choice-return');
    if (await forecast.count()) assert.equal(await clock.innerText(),await forecast.innerText());
    if (selector) assert.equal(await card.locator(selector).evaluate(node=>getComputedStyle(node).opacity),'1');
    await page.mouse.move(1,1);
    assert.equal(await clock.innerText(),original);
    const position = await reply(id).evaluate(node=>[...node.closest('.meeting').querySelectorAll('button:not(:disabled)')].indexOf(node));
    for(let i=0;i<=position;i++)await page.keyboard.press('Tab');
    assert.ok(await reply(id).evaluate(node=>node.matches(':focus-visible')),id+' keyboard highlight');
    assert.equal(await card.getAttribute('data-reply'),id);
    assert.equal(await save(),before);
    if (reducedMotion==='reduce') assert.equal(await card.evaluate(node=>node.getAnimations({subtree:true}).length),0);
    await shot(id+'-'+await card.getAttribute('data-speaker'));
  };
  try {
    await page.goto(server.resolvedUrls.local[0],{timeout:60000});
    await page.waitForFunction(()=>window.__app && !window.__app.pendingScene && !document.querySelector('.loading'),null,{timeout:90000});
    for (const [id,day,key] of [['shed',1,'Enter'],['post',2,'Space'],['townhall',4,'Escape']]) {
      await page.evaluate(async ({id,day})=>{
        const {newGame,travelTo}=await import('/src/core/game.ts');
        const {LocationScene}=await import('/src/scenes/location.ts');
        const trip=travelTo({...newGame(11),day},id).value;
        const app=window.__app;
        app.state=trip.state;
        app.swap(new LocationScene(app,id,trip.meeting));
      },{id,day});
      await page.locator('.greeting .btn-primary:focus').waitFor();
      assert.equal(await page.locator('.place-hud[inert]').count(),1);
      const greetingState=await save();
      for (const action of ['Tab','Shift+Tab','c','n','Digit1']) await page.keyboard.press(action);
      assert.equal(await page.locator('.scavenge, .field-notebook, .stash[open]').count(),0);
      assert.equal(await page.locator('.greeting .btn-primary:focus').count(),1);
      await shot('greeting-'+id);
      await page.keyboard.press(key);
      await page.locator('.greeting').waitFor({state:'detached'});
      assert.equal(await page.locator('.place-hud:focus:not([inert])').count(),1);
      assert.equal(await save(),greetingState);
    }
    await meet('dispute');
    assert.equal(await card.locator('.tin-washer').count(),3);
    // The washers and the ticket are pictures: without them the lid and the bag would be bare.
    await card.locator('.meeting-figure image').evaluateAll(nodes=>Promise.all(nodes.map(node=>Object.assign(new Image(),{src:node.href.baseVal}).decode())));
    const before = await save();
    const bounds = await reply('share').boundingBox();
    await page.evaluate(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {
      code:'Numpad1', key:'End', bubbles:true, cancelable:true,
    })));
    assert.equal(await save(),before,'keypad End cannot take the first deal');
    assert.ok(await reply('share').isVisible());
    await page.keyboard.press('ArrowDown');
    assert.ok(await reply('share').evaluate(n=>n===document.activeElement));
    assert.equal(await card.locator('.reply-tip').innerText(),await reply('share').locator('.what small').textContent());
    await page.keyboard.press('ArrowUp');
    assert.ok(await reply('concede').evaluate(n=>n===document.activeElement));
    assert.deepEqual(await reply('share').boundingBox(),bounds,'preview does not move the choices');
    await page.keyboard.press('Escape');
    await card.waitFor({state:'detached'});
    assert.equal(await save(),before,'looking around is free');
    await page.locator('.spot.claimed').click();
    await card.locator('.choices').waitFor();
    await gesture('play','.spec-glint');
    await reply('play').hover();
    // She is as she was painted while a reply is held: what is drawn on her falls in place.
    await page.waitForFunction(()=>{
      const marks=[...document.querySelectorAll('.meeting-figure [data-on]')];
      return marks.length && marks.every(mark=>{
        const [,,,,x,y]=(mark.getAttribute('transform')||'1 0 0 1 0 0').match(/-?[\d.]+/g).map(Number);
        return Math.hypot(x,y)<3;
      });
    });
    await gesture('share');
    assert.equal(await card.locator('[data-side=hugo]').count(),2);
    await reply('trade').hover();
    assert.equal(await card.getAttribute('data-reply'),'');
    await reply('share').click();
    await card.locator('[data-transfer=gained]').waitFor();
    await meet('dispute',{people:{dealer:{standing:'owes',met:1,fought:false}},springReceipt:'held'});
    assert.equal(await card.locator('.choice').count(),7);
    assert.ok(await card.locator('.body').evaluate(n=>n.scrollHeight<=n.clientHeight+1),'all replies and actions fit');
    assert.ok((await card.locator('.meeting-figure').boundingBox()).height>height*.29,'character stays visible');
    await gesture('favor');
    await gesture('showReceipt');
    await meet('camper',{flags:{'camper:pocketDay':3}});
    await gesture('share','path.camper-ink');
    await meet('camper',{people:{camper:{standing:'grudge',met:1,fought:true}}});
    await gesture('threaten','.lamp-glint');
    assert.equal(await card.locator('.camper-ink').count(),0);
    for (const id of ['committee','van']) {
      await meet(id);
      assert.ok(await page.locator('.road-ambush .topbar').evaluate(top=>{
        const title=top.querySelector('.place-name').getBoundingClientRect();
        return top.querySelector('.yard-clock').getBoundingClientRect().right<title.left &&
          top.querySelector('.cargo-stock').getBoundingClientRect().left>title.right;
      }),'road clock and boot flank the title');
      assert.equal(await card.locator('.meeting-witness').getAttribute('data-standing'),id==='van'?'grudge':'owes');
      if (id==='committee') {
        assert.equal(await card.locator('.toll-mark').count(),4);
        const ink=()=>card.locator('.toll-mark path').first().evaluate(mark=>getComputedStyle(mark).fill);
        const written=await ink();
        await reply('pay').hover();
        assert.notEqual(await ink(),written,'her strokes turn red when they are paid');
        await gesture('favor');
      }
      await gesture('detour');
      // The way round is the painting of that very road, lit.
      assert.match(await card.locator('.meeting-track image').getAttribute('href'),id==='van'?/plate_van/:/plate_roadblock/);
      await gesture('bargain');
      await reply('bargain').click();
      await page.locator('.meeting [data-outcome=bargained]').waitFor();
      await shot('bargain-result-'+id);
      await meet(id);
      await reply('pay').click();
      await card.locator('.pay').waitFor();
      await shot('pay-'+id);
      if (id==='committee') {
        const before = await save();
        await card.locator('[data-pay-adjust$=":-1"]:enabled').first().click();
        assert.equal(await card.locator('.toll-mark.missing').count(),1);
        assert.equal(await save(),before);
      }
      await page.keyboard.press('Escape');
      await reply('defend').click();
      await gesture('grab');
    }
    await meet('committee',{encounter:{...JSON.parse(saves.committee).encounter,member:null}});
    assert.equal(await card.locator('.meeting-witness').count(),0);
    await meet('committee',{day:7,hoursLeft:9});
    const snapshot = await save();
    await reply('detour').click();
    await page.locator('.convoy-choice[open]').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.convoy-choice').waitFor({state:'detached'});
    assert.equal(await save(), snapshot);
    await reply('detour').click();
    await page.locator('.convoy-choice .btn:last-child').click();
    assert.ok(JSON.parse(await save()).hoursLeft < 9);
    assert.deepEqual(errors,[]);
    console.log(lang,width,height,'four encounters, previous standings, offers, gestures, keyboard, costs and combat OK');
  } catch (e) {
    await shot('error');
    throw e;
  } finally { await page.close(); }
}

try {
  await run('fr',1280,720,'no-preference');
  await run('en',1920,1080,'reduce');
} finally { await browser.close(); await server.close(); }
