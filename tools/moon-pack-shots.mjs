// node tools/moon-pack-shots.mjs <preview URL> <capture directory> [noise|track|keys|idle|retour|hesitate|run|hostile|caught|day1|day6]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tsImport } from 'tsx/esm/api';
import { launch } from './browser.mjs';
const [url,out,only]=process.argv.slice(2);
await mkdir(out,{recursive:true});
const {newGame}=await tsImport('../src/core/game.ts',import.meta.url);
const {build}=await tsImport('../src/core/yard.ts',import.meta.url);
const browser=await launch();
const errors=[];
async function run(mode) {
  const phone=mode==='track';
  const page=await browser.newPage({locale:'fr-FR',viewport:phone?{width:390,height:844}:{width:1280,height:720},isMobile:phone,hasTouch:phone,reducedMotion:phone?'reduce':'no-preference'});
  page.on('pageerror',e=>errors.push(e.message));
  const shot=key=>page.screenshot({path:join(out,mode+'-'+key+'.png')});
  const button=name=>page.getByRole('button',{name,exact:true});
  const click=el=>phone?el.tap():el.click();
  const resume=()=>click(page.getByRole('button',{name:/^(▶ )?Continuer$/}));
  // A lost night goes dark on its last picture: once that one is up, the desk is not to be seen again.
  const watchDesk=()=>page.evaluate(()=>{
    const ui=document.getElementById('ui');
    window.deskSeen=0;
    const look=()=>{
      const last=ui.querySelector('.moon-screen')?.closest('.epic-night');
      if(ui.querySelector('.night-desk')&&ui.style.opacity!=='0'&&(!last||last.classList.contains('put-away')))window.deskSeen++;
      requestAnimationFrame(look);
    };
    look();
  });
  const deskHidden=async()=>assert.equal(await page.evaluate(()=>window.deskSeen),0,'the desk shows between the lost night and its end');
  try {
    let state={...newGame(54),day:mode==='day1'?1:6,hoursLeft:0};
    const waitAtDoor=mode==='track'||mode==='keys';
    if(waitAtDoor) {
      const trap=build({...state,hoursLeft:1},'spikes',16,3);
      assert.ok(trap.ok);
      state={...trap.value,hoursLeft:0};
    }
    if(['noise','keys','track'].includes(mode)) {
      // These routes check the saved reunion at dawn, with nobody operating traps after the rescue.
      for (const door of Object.values(state.yard.barricades)) door.hp=100000;
      state.yard.houseHp=100000;
    }
    await page.addInitScript(state=>{
      if(sessionStorage.getItem('started'))return;
      sessionStorage.setItem('started','1');
      for(const [k,v] of Object.entries({lang:'fr',warned:'1',coach:'1',sound:'off','save.v1':JSON.stringify(state)}))localStorage.setItem('putrid-swarm.'+k,v);
    },state);
    await page.goto(url);
    if(phone)await click(page.locator('.gate button'));
    await resume();
    await button('Attendre la nuit').waitFor();
    await page.waitForTimeout(900);
    await shot('terrain');
    if(mode.startsWith('day'))return;
    await click(button('Attendre la nuit'));await click(button('Prendre le poste'));
    const scene=page.locator('.moon-screen');
    await scene.waitFor({timeout:100000});
    if(waitAtDoor){await page.waitForTimeout(6400);await shot('etendoir');}
    await page.getByText(/Une queue claire traverse la cour/).waitFor({timeout:45000});
    await page.waitForTimeout(950);await shot('poursuite');
    const stairs=button('Descendre de la maison');
    await stairs.waitFor({timeout:35000});
    assert.equal(await page.locator('.epic-actions button:visible').count(),0);
    if(mode==='caught'){
      await page.getByText(/Une main racle la porte/).waitFor();
      await shot('passage');await page.keyboard.press('Space');
      await scene.locator('..').locator('[data-outcome=outside]').waitFor();
      await page.getByText(/Le rôdeur te saisit/).waitFor();
      await page.waitForTimeout(550);await shot('attaque');await watchDesk();
      const end=page.getByRole('heading',{name:'À deux pas du perron'});
      await end.waitFor();await deskHidden();await page.waitForTimeout(1000);await shot('fin');
      await page.reload();await resume();await end.waitFor();
      await click(button('Rejouer cette nuit'));await button('Prendre le poste').waitFor();return;
    }
    if(mode==='idle'){
      await scene.locator('..').locator('[data-outcome=neutral]').waitFor({timeout:45000});
      await shot('neutre'); await scene.waitFor({state:'detached'});return;
    }
    await shot('descente');
    if(waitAtDoor){
      await page.getByText('Le petit saute la palissade.',{exact:true}).waitFor({timeout:22000});
      await shot('saut');
      await page.getByText(/Il a quitté la cour/).waitFor({timeout:20000});
      await shot('seuil');
    }
    if(!waitAtDoor){
      await page.getByText(/Une main racle la porte/).waitFor();
      if(mode==='noise'){await page.getByText(/Le bruit des pas s’éloigne/).waitFor();await shot('accalmie');}
      else await page.getByText(/Il a quitté la cour/).waitFor();
    }
    assert.equal(await stairs.locator('kbd').textContent(),'Espace');
    assert.equal(await stairs.locator('kbd').isVisible(),!phone);
    if(mode==='keys'){
      await button('Carnet de terrain').focus();await page.keyboard.press('Space');
      await page.getByText(/Une main a raclé ma porte en passant/).waitFor();
      await click(button('Refermer'));await page.locator('.field-notebook').waitFor({state:'detached'});await stairs.focus();
    }
    if(phone)await click(stairs);else await page.keyboard.press(mode==='keys'?'Space':'ArrowUp');
    await page.locator('[data-phase=emerge]').waitFor();
    await page.waitForTimeout(1000);await shot('sortie');
    await button('Aller au break').waitFor();await shot('perron');
    if(mode==='retour'){await page.keyboard.press('ArrowDown');await page.locator('[data-outcome=neutral]').waitFor();await shot('neutre');return;}
    if(mode==='keys')await page.keyboard.press('ArrowLeft');
    else await click(button(mode==='noise'?'Aller au break':'Suivre le louveteau'));
    const local=button(mode==='noise'?'Frapper la boîte en métal':'Entrer dans le bois');
    await local.waitFor();await shot('sur-place');if(mode==='keys')await page.keyboard.press('ArrowUp');else await click(local);
    if(mode==='noise'){await page.waitForTimeout(410);await shot('boite');}
    assert.equal(await page.locator('.epic-actions button:visible').count(),0);
    // The clearing is shown, and what to do in it said, on a page he turns himself.
    await page.locator('[data-phase=arrive]').waitFor({timeout:15000});
    await page.getByText(mode==='noise'?/Un coup chaque fois que le premier s’arrête/:/Dès que le dernier détourne la tête/).waitFor();
    await page.waitForTimeout(1700);await shot('arrivee');
    const next=button('Suite');
    if(phone)await click(next);else await page.keyboard.press('Space');
    await page.locator('[data-phase=forest]').waitFor();
    if(mode==='hostile'||mode==='hesitate'||mode==='run'){
      await page.locator('[data-phase=warning]').waitFor({timeout:20000});
      await page.getByText(/Trop tard. Ils viennent sur moi/).waitFor();
      await page.waitForTimeout(2600);
      await shot('avertissement');
      if(mode==='hesitate'||mode==='run'){
        if(mode==='run')await click(button('Courir jusqu’à la maison'));
        await page.locator('[data-phase=walk]').waitFor({timeout:6000});
        await page.locator('[data-outcome=neutral]').waitFor({timeout:12000});
        await shot('neutre');
        return;
      }
      await click(button('Leur barrer le passage et les rabattre sur le creux'));
      await page.locator('[data-outcome=hostile]').waitFor();
      await page.waitForTimeout(1500);await shot('cri');
      await page.waitForTimeout(2600);await shot('yeux');
      await page.locator('.moon-screen[data-phase=revenge]').waitFor();
      await page.waitForTimeout(3000);await shot('parents');await watchDesk();
      await page.getByRole('heading',{name:'Ils ont retrouvé ta porte'}).waitFor();await deskHidden();
      await shot('fin');
      await page.reload();await resume();
      await page.getByRole('heading',{name:'Ils ont retrouvé ta porte'}).waitFor();
      return;
    }
    const gest=button(mode==='noise'?'Frapper le seau':'Appeler le petit au creux du chêne');
    const opening=page.locator('[data-phase=forest][data-window=open]');
    const won=()=>page.locator('[data-outcome=allied]').count();
    await opening.waitFor();
    await shot('foret');
    if(mode==='noise'){
      // Three strikes, each while the leader listens: a strike on their footsteps is wasted.
      for(let struck=0;struck<3&&!(await won());struck++){
        await opening.waitFor();
        await click(gest);
        if(struck===1){await page.waitForTimeout(450);await shot('appat');}
        await page.waitForTimeout(820);
      }
    }else{
      // The call is held only while the last one has his back turned, and it takes more than one opening.
      let cdp;
      const touch=async()=>{
        const box=await gest.boundingBox();assert.ok(box);
        cdp??=await page.context().newCDPSession(page);
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]});
      };
      if(!phone)await gest.focus();
      for(let held=0;held<4&&!(await won());held++){
        await opening.waitFor();
        if(phone)await touch();else await page.keyboard.down('Space');
        await page.waitForTimeout(1050);
        if(held===0)await shot('appel');
        if(phone)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});else await page.keyboard.up('Space');
        if(held===0){
          assert.equal(await won(),0);
          await page.locator('[data-phase=forest][data-window=closed]').waitFor();
        }
      }
    }
    await page.locator('[data-outcome=allied]').waitFor({timeout:3200});
    assert.equal(await button('Reprendre la veille').count(),0);
    await page.waitForTimeout(1050);await shot('charge');
    await page.waitForTimeout(1500);await shot('melee');
    await page.waitForTimeout(1600);await shot('hurlement');
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).moonPrints?.some(p=>p.camera===2));
    await shot('famille');
    await button('Reprendre la veille').waitFor();
    await page.getByText(/Tous trois ont disparu derrière le chêne/).waitFor();
    await shot('meute');
    await click(button('Carnet de terrain'));
    await page.getByText(/Le petit s’abrite entre les racines/).waitFor();
    await click(button('Refermer'));await click(button('Reprendre la veille'));
    const arrival=page.locator('.night-beat footer button');
    await arrival.waitFor({timeout:90000});
    if(mode==='keys'){
      const shot=page.getByRole('dialog',{name:'Le Chef de la Police',exact:true});
      await shot.waitFor();
      await shot.locator('.beat-text').filter({hasText:'filet'}).waitFor();
      await page.locator('.shot-caption[data-ordered=true]').waitFor();
      await page.keyboard.press('Enter');
      await shot.waitFor({state:'detached'});
      assert.equal(await page.locator('.shot-monitor').count(),0);
    }else{
      while(await arrival.isVisible())await click(arrival);
    }
    if(await page.evaluate(()=>Boolean(window.__app))) await page.keyboard.press('F4');
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).phase==='morning',null,{timeout:260000});
    assert.ok(await page.evaluate(()=>JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).moonPrints.some(p=>p.camera===2)));
    await shot('matin');
  } catch(e){await shot('debug');console.error(mode,(await page.locator('body').innerText()).slice(-900));throw e;}
  finally{await page.close();}
}
try{for(const mode of only?[only]:['day1','day6','caught','noise','track','keys','idle','retour','hesitate','run','hostile']){await run(mode);console.log(mode+' OK');}assert.deepEqual(errors,[]);}
finally{await browser.close();}
