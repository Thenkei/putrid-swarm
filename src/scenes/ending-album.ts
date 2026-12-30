import type { EndingId } from '../core/endings';
import type { GameState } from '../core/types';
import { markWatched, watched, readReplay, replayIds, type Replay } from '../engine/replays';
import { assetUrl } from '../engine/assets';
import { edition } from './gazette';
import valley from '../assets/escape-valley.webp';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { fmt, line as L, S } from '../engine/i18n';
import { endingsTally, issues, seenEndings } from '../engine/progress';
import { closeOnAnswer, closeSoftly } from '../engine/shade';
import './ending-album.css';
import { endingNames } from './escape-story';

function captions(): Record<EndingId, string> {
  const { end, orchard, shed, radio } = S();
  const escape = endingNames();
  return {
    'orchard.spared': L('Le lapin dans la brume', 'The rabbit in the mist'),
    'orchard.maimed': orchard.ending.maimed.title,
    'orchard.throat': end.fate.throat.title,
    'orchard.turned': end.fate.turned.title,
    'orchard.bled': end.fate.bled.title,
    'shed.freed': shed.ending.freed.title,
    'shed.finished': shed.ending.finished.title,
    'shed.chained': shed.ending.chained.title,
    'shed.emptied': shed.ending.emptied.title,
    'shed.bitten': end.fate.bitten.title,
    'radio.trusted': radio.ending.trusted.title,
    'radio.bargained': radio.ending.bargained.title,
    'radio.lied': radio.ending.lied.title,
    'radio.refused': radio.ending.refused.title,
    'radio.silence': radio.ending.silence.title,
    'radio.off': radio.ending.off.title,
    'finale.desk': end.lostTitle,
    'finale.rampage': '',
    'finale.dawn': end.dawn.title,
    'finale.chord': L('Le dernier accord', 'The last chord'),
    'moon.outside': end.fate.outside.title,
    'moon.parents': end.fate.werewolves.title,
    'town.lift': end.fate.lift.title,
    'town.horn': end.fate.horn.title,
    'town.charred': end.fate.charred.title,
    'escape.detour': escape.detour,
    'escape.cold': escape.cold,
    'escape.bus': escape.bus,
    'escape.survivors': escape.survivors,
    'escape.sunday': escape.sunday,
  };
}

type ReplayAction = (id:Replay,state:GameState)=>void;

export function albumButton(place:'crt'|'end', replay?:ReplayAction): HTMLButtonElement|null {
  const {seen,total}=endingsTally();
  if (!seen && place==='crt') return null;
  const count=fmt(place==='crt'?S().title.endings:S().end.seen,{n:seen,total});
  const button=el('button',{class:place==='crt'?'crt-endings':'end-seen',text:count,onClick:()=>{
    const known=seenEndings(), names=captions(), pool=issues(known);
    const paper=L('Le Courrier de la Vallée','The Valley Gazette');
    const dialog=el('dialog',{class:'ending-album'});
    const close=el('button',{class:'press-close',text:S().title.back,onClick:()=>closeSoftly(dialog)});
    const feature=el('article');
    const open=(id:EndingId,n:number)=>{
      if(id==='finale.rampage') return;
      const [plate,hint,copy]=edition(id);
      const found=known.includes(id);
      const image=found && assetUrl(plate);
      feature.replaceChildren();
      const landscape = id==='escape.bus' ? 'left bottom' : id==='escape.survivors' ? 'right top' : id==='escape.detour' ? 'left top' : '';
      if(found && landscape) {
        feature.append(el('div',{class:'press-photo',style:{backgroundImage:'url("'+valley+'")',backgroundPosition:landscape}}));
      } else if(image) {
        const illustration=el('img');
        illustration.src=image;
        illustration.alt='';
        feature.append(illustration);
      }
      feature.append(el('div',{},[
        el('small',{text:'N° '+String(n+1).padStart(2,'0')+'   /   '+(found?'ARCHIVES':L('INDICE','CLUE'))}),
        el('h3',{text:found?names[id]:L('Sous presse','In press')}),
        el('p',{text:found?copy:hint}),
      ]));
      dialog.scrollTop=0;
    };
    feature.setAttribute('aria-live','polite');
    const list=el('ol',{},pool.map((id,i)=>{
      const found=known.includes(id);
      return el('li',{class:found?'seen':''},[
        el('button',{class:'issue',onClick:()=>{open(id,i); audio.play('letter_fold');}},[
          el('b',{text:String(i+1).padStart(2,'0')}),
          el('span',{text:found?names[id]:L('Voir un indice','Reveal a clue')}),
        ]),
      ]);
    }));
    const skip=el('input'); skip.type='checkbox'; skip.checked=watched('skip');
    skip.addEventListener('change',()=>markWatched('skip',skip.checked));
    dialog.append(el('header',{},[el('h2',{text:paper}),close]),feature,
      el('div',{class:'press-tools'},[el('strong',{text:count}),el('label',{},[
        skip,import.meta.env.MODE === 'demo' ? L(' Passer l’intro déjà vue',' Skip the intro once watched')
          : L(' Passer l’intro et les scènes du convoi déjà vues',' Skip the intro and convoy scenes already watched'),
      ])]));
    if(replay) {
      const labels:Record<Replay,string>={orchard:L('Verger','Orchard'),shed:L('Remise','Shed'),radio:'CB',escape:L('Convoi','Convoy'),finale:L('Concert','Concert')};
      const nav=el('nav',{},[el('b',{text:L('Rejouer sans modifier la partie','Replay without changing the campaign')})]);
      for(const id of replayIds) {
        if (import.meta.env.MODE === 'demo' && id !== 'orchard') continue;
        const snapshot=readReplay(id);
        if(snapshot) nav.append(el('button',{text:labels[id],data:{replay:id},onClick:()=>{
          closeOnAnswer(dialog,()=>replay(id,snapshot));
        }}));
      }
      if(nav.children.length>1) dialog.append(nav);
    }
    dialog.append(list);
    const latest=known.filter(id=>pool.includes(id)).at(-1);
    if(latest) open(latest,pool.indexOf(latest));
    dialog.setAttribute('aria-label',paper);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    dialog.addEventListener('keydown',e=>e.stopPropagation());
    document.body.append(dialog);
    dialog.showModal();
    audio.play('letter_fold');
  }});
  button.setAttribute('aria-haspopup','dialog');
  return button;
}
