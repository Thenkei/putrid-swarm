// node --import tsx tools/search-resume-check.mjs <preview URL> [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { newCampaign, prepareSearch, searchAttemptKey, travelTo } from '../src/core/game.ts';
import { makeNoise, streetNoise } from '../src/core/street-noise.ts';
import { bookRead } from '../src/core/shell-trail.ts';
import { circuitFreeTurns, circuitTiles, spotRng, traceCircuit, turnTile } from '../src/core/scavenge.ts';
import { PUZZLE_CURVE } from '../src/core/difficulty.ts';
import { launch } from './browser.mjs';
import { aimRecord, leadCow, slipPath } from './route-hands.mjs';
import { finishRings, rollRing, setPins } from './lock-hands.mjs';
import { bringOne } from './reach-hand.mjs';
import { bagBoth, bagBox, boxes, loudBoxes, quietBoxes, shakeBox } from './rummage-hands.mjs';
import { drawHaul, dropTimber, fillTimberOrder, liftTimber } from './timber.mjs';
import { endsInFullLines } from './last-lines.mjs';

const [url = 'http://127.0.0.1:5173/', dir] = process.argv.slice(2);
if (dir) await mkdir(dir, {recursive:true});
const browser = await launch();
const key = 'putrid-swarm.save.v1';
async function tour(lang, width, height) {
  const page = await browser.newPage({locale:lang, viewport:{width,height}, reducedMotion:lang==='fr'?'reduce':'no-preference'});
  page.setDefaultTimeout(13000);
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
  const click = selector => page.locator(selector).click();
  const read = () => page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  const shot = async name => {
    if (!dir) return;
    await page.waitForFunction(()=>document.querySelector('#ui').style.opacity==='1');
    await page.screenshot({path:dir+'/'+lang+'-'+name+'.png'});
  };
  const again = async selector => {
    const before = await read();
    await page.reload();
    await page.locator('[data-menu-item=continue]').waitFor();
    if (before.paidSearch) assert.match(await page.locator('.crt-note').innerText(),/fouille|search/i);
    await click('[data-menu-item=continue]');
    await page.locator(selector).waitFor();
    const after = await read();
    for (const field of ['hoursLeft','rng','flags','locations','paidSearch','totals','outing'])
      assert.deepEqual(after[field],before[field],field+' changed on reload');
    assert.equal(await page.locator('.search-cost.paid').count(),before.paidSearch ? 1 : 0);
    if (before.paidSearch) {
      const bad = await page.locator('.search-cost,.search-return,.salvage-back,.salvage-status').evaluateAll(nodes =>
        nodes.filter(el=>el.scrollHeight>el.clientHeight+2 || el.scrollWidth>el.clientWidth+2).map(el=>el.className));
      assert.deepEqual(bad,[],before.paidSearch.move.kind+' overflow '+bad);
      await endsInFullLines(page,'.salvage-caption small, .salvage-note');
    }
    await page.waitForFunction(()=>document.querySelector('#ui').style.opacity==='1');
  };
  const open = async (id, index, day=1, noise=0, hoursLeft=6, noTimeForDoor=false) => {
    const visit = travelTo({...newCampaign(11),day,hoursLeft},id,60);
    assert.ok(visit.ok);
    const base = makeNoise(visit.value.state,noise);
    const game = {...base,encounter:null,outing:{...base.outing,major:true}};
    if (id==='hardware' && noTimeForDoor) Object.values(game.yard.barricades)[0].hp=1;
    if (id==='grocery') game.flags = {...game.flags,'epic.familySeen':day};
    await page.evaluate(({key,game})=>localStorage.setItem(key,JSON.stringify(game)),{key,game});
    const selector = '[data-spot="'+index+'"]';
    await again(selector);
    await click(selector);
    await page.locator('.salvage-case').waitFor();
    return game;
  };
  const collected = async (id,index) => {
    await page.locator('.scavenge').waitFor({state:'detached'});
    const state = await read();
    assert.equal(state.paidSearch,undefined);
    assert.deepEqual(state.locations[id].searched,[index]);
    return state;
  };
  // Weighs things one by one, as a player does, until two known ones make the load; or puts on two that are too much.
  const weigh = async (correct,reload) => {
    const target = parseInt(await page.locator('.scale-target').textContent());
    const goods = page.locator('.scale-goods button');
    const chalk = () => goods.evaluateAll(nodes => nodes.map(n=>Number(n.dataset.known)));
    const n = await goods.count();
    for (let i = 0; i < n; i++) {
      await goods.nth(i).click();
      if (reload && i === 0) {
        const known = await chalk();
        await again('.scale-goods button[aria-pressed=true]');
        assert.deepEqual(await chalk(),known);
        assert.equal(await goods.nth(0).getAttribute('aria-pressed'),'true');
        await shot('scale');
      }
      await goods.nth(i).click();
    }
    const weights = await chalk();
    const fits = (a,b) => a!==b && (correct ? weights[a]+weights[b]===target : weights[a]+weights[b]>target);
    const a = weights.findIndex((_,i)=>weights.some((_,j)=>fits(i,j)));
    const b = weights.findIndex((_,j)=>fits(a,j));
    await goods.nth(a).click();
    await goods.nth(b).click();
  };
  const pieces = () => page.locator('.stack-piece').evaluateAll(nodes=>nodes.map(b=>b.ariaLabel+b.disabled));
  const lift = async (correct,reload) => {
    if (reload) {
      await liftTimber(page);
      const left = await pieces(), counter = await page.locator('.salvage-status').innerText();
      await again('.board-stack');
      assert.equal(await page.locator('.stack-piece:disabled').count(),1);
      assert.deepEqual(await pieces(),left);
      assert.equal(await page.locator('.salvage-status').innerText(),counter);
      await shot('pile');
    }
    await (correct ? fillTimberOrder(page) : dropTimber(page));
  };
  try {
    await page.addInitScript(lang=>{
      for (const [k,v] of Object.entries({lang,coach:'1',sound:'off',warned:'1'})) localStorage.setItem('putrid-swarm.'+k,v);
    },lang);
    await page.goto(url);
    const last = await open('hardware',0,1,0,2);
    await click('.salvage-hint');
    assert.equal((await read()).paidSearch,undefined);
    await lift(true,true);
    const result = await collected('hardware',0);
    assert.equal(result.hoursLeft,.75);
    assert.deepEqual(result.outing.trunk,prepareSearch(last,0).value.graded('clean').state.outing.trunk);
    const start = await open('hardware',0);
    await lift(false,false);
    await click('.salvage-retry');
    await again('.board-stack');
    const retry = prepareSearch(prepareSearch(start,0).value.failure,0).value;
    await lift(true,true);
    const second = await collected('hardware',0);
    assert.equal(second.hoursLeft,retry.paid.hoursLeft);
    assert.deepEqual(second.outing.trunk,retry.graded('rough').state.outing.trunk);
    console.log(lang,'last search, retry and reduced haul OK');

    // Paid at 13:59. The final weighing costs two minutes, so Gérard has left by collection.
    const load = await open('garage',2,1,0,6 + 1/60);
    await weigh(true,true);
    const weighed = await collected('garage',2);
    assert.deepEqual(weighed.outing.trunk,prepareSearch(load,2).value.graded('clean').state.outing.trunk);
    assert.equal(Math.round(weighed.hoursLeft * 60), 299);
    assert.equal(weighed.flags['bills:supplies'], load.flags['bills:supplies']);
    console.log(lang,'scale tag kept on its pan, no invoice after 14:00 OK');

    // One snag through, let go, reload: the wire lies where it was left.
    const mesh = await open('hardware',1);
    const beforeGrip = await read();
    await click('.board-haul .scene-actions button:last-child');
    assert.deepEqual(await read(), beforeGrip, 'previewing a grip spends no daylight');
    assert.equal(await page.locator('.board-haul .scene-actions button:last-child').getAttribute('aria-pressed'), 'true');
    await click('.board-haul .scene-actions button:last-child');
    const hold = page.locator('.hold-button');
    await hold.focus();
    const hands = { grip:()=>page.keyboard.down('Space'), release:()=>page.keyboard.up('Space') };
    await drawHaul(page,{...hands,until:async()=>/[1-9] \/ \d/.test(await page.locator('.salvage-status').innerText())});
    const drawn = (await read()).paidSearch.move, tally = await page.locator('.salvage-status').innerText();
    assert.equal(drawn.kind,'haul');
    assert.equal((await read()).hoursLeft, beforeGrip.hoursLeft - .5);
    assert.ok(drawn.position>0 && drawn.pulls>0);
    await again('.hold-button');
    assert.deepEqual((await read()).paidSearch.move,drawn);
    assert.equal(await page.locator('.salvage-status').innerText(),tally);
    await shot('haul');
    await hold.focus();
    await drawHaul(page,hands);
    assert.deepEqual((await collected('hardware',1)).outing.trunk,prepareSearch(mesh,1).value.graded('clean').state.outing.trunk);
    console.log(lang,'haul picked up past its first snag OK');

    const wire = await open('hardware',5,1,0,2.25,true);
    const warning = /réparer la porte|repair the door/i;
    assert.doesNotMatch(await page.locator('.search-return').innerText(),warning);
    const board = circuitTiles(spotRng(wire.seed,'hardware','detector',searchAttemptKey(wire)),PUZZLE_CURVE[0].circuit);
    const cells = page.locator('.wire-grid button');
    const wires = () => cells.evaluateAll(nodes=>nodes.map(b=>b.ariaLabel));
    for(let i=0;i<circuitFreeTurns(board)+2;i++) await cells.nth(i%9).click();
    assert.match(await page.locator('.search-return').innerText(),warning);
    const labels = await wires(), counter = await page.locator('.salvage-status').innerText();
    await again('.wire-grid');
    assert.deepEqual(await wires(),labels);
    assert.equal(await page.locator('.salvage-status').innerText(),counter);
    assert.match(await page.locator('.search-cost').innerText(),/32 min/);
    assert.match(await page.locator('.search-return').innerText(),warning);
    await shot('circuit');
    await cells.first().click();
    await page.keyboard.press('Escape');
    await again('.loc-leave button');
    assert.equal((await read()).paidSearch,undefined);
    assert.ok(Math.abs((await read()).hoursLeft-wire.hoursLeft+.55)<1e-8);
    console.log(lang,'circuit, paid rotations and Escape OK');

    const detector = await open('hardware',5);
    const puzzle = circuitTiles(spotRng(detector.seed,'hardware','detector',searchAttemptKey(detector)),PUZZLE_CURVE[0].circuit);
    function solve(i) {
      if (traceCircuit(puzzle).complete) return [];
      if (i===puzzle.tiles.length) return;
      for(let n=0;n<4;n++) {
        const path=solve(i+1);
        if(path) return Array(n).fill(i).concat(path);
        puzzle.tiles[i]=turnTile(puzzle.tiles[i]);
      }
    }
    for (const i of solve(0)) await cells.nth(i).click();
    await click('.board-circuit > button');
    await again('.salvage-reveal');
    await click('.salvage-reveal button');
    await collected('hardware',5);

    // One pin set and the rest to do: the lock comes back so, and the wire goes on from there.
    const chain = await open('hardware',3);
    const buttons = () => page.locator('.pin-row button').evaluateAll(nodes=>nodes.map(b=>b.ariaLabel));
    await setPins(page,1);
    const pins = await buttons(), pushes = await page.locator('.salvage-status').innerText();
    assert.equal(await page.locator('.pin-set').count(),1);
    await again('.pin-set');
    assert.deepEqual(await buttons(),pins);
    assert.equal(await page.locator('.salvage-status').innerText(),pushes);
    await shot('pins');
    await setPins(page);
    assert.deepEqual((await collected('hardware',3)).outing.trunk,prepareSearch(chain,3).value.graded('clean').state.outing.trunk);

    // One ring home, another only leaning: the digits and the play come back as they were.
    const drawers = await open('shed',3);
    const digits = () => page.locator('.ring-roll').evaluateAll(nodes=>nodes.map(b=>b.ariaValueNow));
    await rollRing(page,0);
    await rollRing(page,1,1);
    const shown = await digits(), clicks = await page.locator('.salvage-status').innerText();
    await again('.ring-stage');
    assert.deepEqual(await digits(),shown);
    assert.equal(await page.locator('.salvage-status').innerText(),clicks);
    await shot('rings');
    await finishRings(page);
    assert.deepEqual((await collected('shed',3)).outing.trunk,prepareSearch(drawers,3).value.graded('clean').state.outing.trunk);
    console.log(lang,'pins and rings picked up where they were left OK');

    const till = await open('hardware',4);
    await bringOne(page);
    await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).paidSearch.move.brought===1,key);
    const passes = await page.locator('.salvage-status').innerText();
    assert.match(passes,/1 \/ 2/);
    await again('.reach-scene');
    assert.equal(await page.locator('.salvage-status').innerText(),passes);
    await shot('reach');
    await bringOne(page);
    await page.locator('.till-drawer[data-stage=choose]').waitFor();
    await again('.till-drawer[data-stage=choose]');
    assert.equal(await page.evaluate(()=>document.activeElement.tagName),'H3');
    await click('.till-book');
    await page.locator('.cash-book').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.till-entry').waitFor();
    await click('[data-gauge="16"]');
    assert.match(await page.locator('.search-cost').innerText(),/45 min/);
    await again('.till-drawer[data-stage=retry]');
    await click('[data-gauge="12"]');
    await again('.till-drawer[data-stage=found]');
    assert.match(await page.locator('.search-cost').innerText(),/45 min/);
    await shot('till');
    await click('.till-drawer button');
    const paid = await collected('hardware',4);
    assert.ok(bookRead(paid));
    assert.equal(paid.hoursLeft,till.hoursLeft-.75);
    assert.equal(paid.outing.shells,prepareSearch(till,4).value.graded('clean').shells);
    console.log(lang,'reach, gauge and uncollected shells OK');

    await open('shed',2);
    const note = page.locator('.salvage-note');
    const cue = page.locator('.salvage-stakes');
    await page.keyboard.press('h');
    await note.waitFor();
    const beforeShake = [await note.innerText(), await cue.innerText()];
    assert.equal((await read()).paidSearch,undefined);
    await shakeBox(page,quietBoxes(page).first());
    const afterShake = [await note.innerText(), await cue.innerText()];
    assert.notEqual(afterShake[0],beforeShake[0]);
    assert.notEqual(afterShake[1],beforeShake[1]);
    await again('.rummage-box:not([data-state=unknown])');
    assert.ok(!await note.isVisible());
    await page.keyboard.press('?');
    assert.deepEqual([await note.innerText(), await cue.innerText()],afterShake);
    await shot('bench-hint');
    await click('.salvage-back');
    console.log(lang,'drawer hint follows the first shake and survives a reload');

    const garage = await open('garage',3,2,2);
    for(const box of await quietBoxes(page).all()) await shakeBox(page,box);
    await shakeBox(page,loudBoxes(page).first());
    await bagBox(page,boxes(page,'good').first());
    assert.equal(streetNoise(await read()),3);
    await again('.rummage-kept span');
    await shot('rummage');
    await bagBoth(page);
    const found = await collected('garage',3);
    assert.equal(streetNoise(found),3);
    assert.deepEqual(found.outing.trunk,prepareSearch(garage,3).value.success.state.outing.trunk);
    console.log(lang,'rummage, noise and retained box OK');

    await open('grocery',5,2,2);
    await click('[data-cover="1"]');
    await again('.record-aisle');
    await aimRecord(page, 'rim');
    await again('.record-aisle[data-landing=rim]');
    await shot('aim');
    await click('.record-release');
    await again('.record-take');
    assert.equal(streetNoise(await read()),3);
    assert.equal(await page.locator('.record-aisle').getAttribute('data-landing'),'rim');
    await click('.record-take');
    assert.equal(streetNoise(await collected('grocery',5)),3);
    await open('grocery',5,2,2);
    await click('[data-cover="0"]');
    await aimRecord(page, 'inside');
    await click('.record-release');
    await again('.record-take');
    assert.equal(await page.locator('.record-aisle').getAttribute('data-landing'),'inside');
    await click('.record-take');
    assert.equal(streetNoise(await collected('grocery',5)),2);
    await open('post',5,2);
    await click('.directory-keys button');
    await again('.directory-screen[data-page=index]');
    const path = await slipPath(page);
    for (const [step,i] of path.entries()) {
      await page.locator('.post-map button').nth(i).click();
      if (step === 1) await again('.post-map button.post-last');
    }
    await shot('route');
    await click('.post-send');
    await again('.directory-screen[data-page=address]');
    assert.ok(!await page.locator('.salvage-hint').isVisible());
    assert.match(await page.locator('.directory-keys').innerText(),/B .*12/);
    await click('.directory-keys button');
    await collected('post',5);
    console.log(lang,'record throw and Minitel address OK');

    await open('grocery',6,2);
    await page.locator('.vachette-controls button').last().click();
    await leadCow(page);
    await click('.vachette-controls button');
    await again('.vachette-gate[data-state=closed]');
    await leadCow(page);
    await click('.vachette-controls button');
    await leadCow(page);
    await click('.vachette-controls button');
    await again('.vachette-controls button');
    assert.equal(await page.locator('.vachette-gate[data-state=closed]').count(),3);
    assert.ok(!await page.locator('.salvage-hint').isVisible());
    await click('.vachette-controls button');
    await collected('grocery',6);
    await open('grocery',6,2);
    await page.locator('.vachette-controls button').first().click();
    await page.waitForFunction(()=>{
      if(!document.querySelector('.vachette-arena[data-centred=true]')) return false;
      document.querySelector('.vachette-controls button').click();
      return true;
    });
    assert.equal((await read()).paidSearch.move.steady, true);
    await again('.vachette-gate[data-state=closed]');
    await page.waitForTimeout(3000);
    await shot('fair');
    await page.getByRole('button',{name:/reprendre|resume/i}).click();
    assert.equal(await page.locator('.vachette-brake').getAttribute('data-steady'), 'true');
    await click('.salvage-back');
    assert.equal((await read()).paidSearch,undefined);
    assert.deepEqual(errors,[]);
    console.log(lang,'fairground timed and untimed OK');
  } catch(e) {
    if(dir) await page.screenshot({path:dir+'/'+lang+'-error.png'});
    throw e;
  } finally { await page.close(); }
}
try {
  await Promise.all([tour('fr',1280,720), tour('en',1366,768)]);
} finally { await browser.close(); }
