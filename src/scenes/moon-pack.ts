import { canGrab, GRAB_REACH, porchTraffic, CUB_LEAVES_LINE, CUB_REACHES_WOOD, CORNERED_SECONDS, HOLLOW_OPENINGS, HOLLOW_SECONDS, HOLLOW_START, hollowGaze, hollowOpen, hollowStage, hollowWon, STRIKE_RECOVERY, strikePail, trailSeconds, watchHollow, type CubPose, type Hollow, type PackChoice } from '../core/moon-pack';
import { CLOTHESLINE } from '../core/map';
import { smoothstep } from '../core/math';
import { epicFlag } from '../core/epics';
import { wireRang } from '../core/rattle';
import type { App } from '../engine/app';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import { blend, closing, cubCrossing, DEN, drawAtTheDoor, drawGivenUp, drawStandoff, drawWatchers, fallingBack, framed, HAND, moonlitHand, nearGrass, onScreen, PAIL, stragglers, tremor, vignette, wash, WIDE, type Body, type Shot, type Spot } from '../render/moon-hollow';
import { drawRescue, drawReunion, PACK_GONE_AT, RESCUE, rescueBlows, rescueMoment, rescueShot, REUNION_AT, type RescueStart } from '../render/pack-rescue';
import { MOON_HOWL } from '../render/pack-howl';
import { cubSpoor, easeLens, lotLens, lotView, tinPoint, trackPoint, trackExit, walkRoute, type MoonCamera, type MoonLot } from '../render/moon-yard';
import type { Enemy } from '../core/night';
import { actCel, footfalls, footstepSound, heroApproachShot, leadAfter, sampleApproach, SETTLE, STEP_OFF, strideAt, stridePlan, TIN_KEYS, type ApproachingHero, type Stride, type StridePlan } from '../render/hero-approach';
import { project, unproject, type Point, type View } from '../render/projection';
import { RUN_STRIDE } from '../render/hero-run';
import { HeroWatch } from '../render/hero-watch';
import { THRESHOLDS } from '../house-layout';
import { say } from '../engine/voice';
import { S } from '../engine/i18n';
import { oneArmed } from './common';
import { HOUSE_MAX_HP } from '../core/data/devices';
import { calmMotion } from '../render/lighting';
import forestUrl from '../assets/moon-hollow.webp';
import leavesUrl from '../assets/night-leaves.webp';
import houseUrl from '../assets/moon-outside-barn.webp';
import reunionUrl from '../render/epic-moon-reunion.webp';
import { drawWhip } from '../render/whip';
import { Atmosphere, drawArm } from './atmosphere';
import { notebookButton } from './field-notebook';
import { discover } from './scene-evidence';
import './moon-pack.css';

type Phase = 'yard' | 'stairs' | 'emerge' | 'attack' | 'porch' | 'walk' | 'tin' | 'strike' | 'trail' | 'arrive' | 'forest' | 'warning' | 'result' | 'revenge';
const STAIRS_AT = CUB_LEAVES_LINE + 8;
// A key already down when the stragglers turn must not choose for him.
const CORNERED_GRACE = .45;
/** The arm goes up, the tin rings, the yard turns round: then he runs. */
const TIN = { rings: .34, turns: .55, runs: 1.6 } as const;
/**
 * When each painted key of his gesture at the tin is reached (see actCel): turned to the can, the hand up, the slap
 * as the tin rings, then back up and round to the yard, standing before he runs.
 */
const TIN_KEY_TIMES = [0, .12, .24, TIN.rings, .5, .82, 1.12, 1.4] as const;
function tinKey(time:number):number {
  const i=TIN_KEY_TIMES.findIndex(at=>at>time);
  if(i<0)return TIN_KEY_TIMES.length-1;
  if(i===0)return 0;
  const from=TIN_KEY_TIMES[i-1]!, to=TIN_KEY_TIMES[i]!;
  return i-1+(time-from)/(to-from);
}
/** One picture slides out and the next slides in: a turn of the head, not a cut. */
const WHIP = .26;
/** The atmosphere is laid out for the 1280-wide stage. */
const AIR = 900 / 1280;
interface Hunt {
  age(): number;
  cub(): CubPose|null;
  cubAt(age:number): CubPose|null;
  setLive(live:boolean): void;
  decide(result: PackChoice): void;
  caughtAtDoor():void;
  leave(): void;
}
export function moonWatch(field: HTMLElement, note: HTMLElement, actions: HTMLElement, app: App, camera: MoonCamera, hunt: Hunt) {
  const canvas = el('canvas'); canvas.width=900; canvas.height=420;
  const ctx = canvas.getContext('2d')!;
  const title = el('strong',{class:'moon-feed-id'});
  const subtitle = el('span',{class:'moon-caption'});
  subtitle.setAttribute('role','status');
  const picture=el('div',{class:'moon-picture'},[canvas]);
  const screen = el('div',{class:'moon-screen'},[picture,title,subtitle]);
  screen.tabIndex=-1;
  const speech=el('span',{class:'moon-line'});
  speech.setAttribute('role','status');
  const book = notebookButton(app,'moon',open => {
    reading = open; wanting = false;
    if (yardLive) hunt.setLive(!open);
  });
  const remaining = el('div',{class:'moon-deadline'});
  const meter = el('span');
  remaining.setAttribute('aria-hidden','true');
  remaining.append(meter);
  const forest = new Image(); forest.src=forestUrl;
  const house = new Image(); house.src=houseUrl;
  const reunion = new Image(); reunion.src=reunionUrl;
  const leaves = new Image(); leaves.src=leavesUrl;
  const approach=heroApproachShot(0,oneArmed(app.state),app.state!.yard.houseHp/HOUSE_MAX_HP);
  const sill=THRESHOLDS[approach?.start==='grange'?'grange':'portail'];
  const door={x:sill.gx,y:sill.gy};
  const outsideAt=(approach?.intro??1.3)+.55;
  const chalked=epicFlag(app.state!,'trail')>0;
  const porchSeconds=trailSeconds(app.state!);
  const landing=approach?.walk[0]?.from??{x:door.x,y:door.y+1.25};
  const spoor=cubSpoor(hunt.cubAt);
  // The doorstep, the tracks and the wagon in one frame: the three ways he can go.
  const crossroads=unproject(lotView,372,284);
  const porchLens:View={...lotView,cx:crossroads.gx,cy:crossroads.gy,zoom:1.12};
  const air=new Atmosphere({mist:3,leaves:7,leafSheet:leaves});
  let crowd:readonly Enemy[]=[];
  const attention=new HeroWatch();
  let nextBreath=0;
  let attack:MoonLot['attack'], exitTime=0, impact=false;
  let sawCrowd=false,lastClose=0;
  let hero:ApproachingHero|null=null, elapsed=0, yardLive=true, heldAt=0, struck:number|null=null, voiceUntil=0, stageLine='';
  let steps:Point[]=[], walked:Point[]=[landing], walkEnd:'tin'|'trail'|'home'|'wood'='trail', lastStep=0;
  let running=false;
  // The painted strides of the route he is on, how long he stands lifting a boot before he sets off, and the
  // last cel a footstep was listened for on.
  let plan:StridePlan|undefined, setOff=0, heard:Stride|undefined, heardOn:'door'|'route'='door';
  let heroFoot=landing;
  let phase: Phase='yard', route:'noise'|'track'='track', outcome:PackChoice='neutral';
  let time=0, reading=false, finished=false, flashUntil=0, feedback='', spotted=false, yardPrint=false;
  let nextPulse=0, resultFrom:Phase='forest', faced=0;
  let gesture:HTMLButtonElement | undefined;
  // The lot camera, the three stretches of the trail going cold, and whatever is pinned to the ground.
  let lens:View=lotView, jolt=0, joltAt=0;
  const fresh:[number,number,number]=[1,1,1];
  let pins:{hit:HTMLButtonElement;p:Point;lift:number}[]=[];
  // The hollow: its rule, what the picture has caught up with, and the camera of the clearing.
  let hollow:Hollow=HOLLOW_START, shownClock=0, shownGain=0, wanting=false, woodClock=0, pawStep=0;
  let cam:Shot=WIDE, kick=0, kickAt=0, heardAt=-9, struckAt=-9, struckHeard=false, handReach=0;
  let cornerFrom:readonly Body[]=[], givenUp:readonly Body[]=[], rescue:RescueStart|null=null, rescueFrom:Shot=WIDE;
  let whipIn=0, rescueDrawnAt=0;
  const played=new Set<string>();

  const still=()=>calmMotion();
  const clamp=(value:number,low:number,high:number)=>Math.max(low,Math.min(high,value));
  /** A sound tied to a moment of the current shot plays once, however the frames fall. */
  function once(key:string, due:boolean, play:()=>void) { if(!due||played.has(key))return; played.add(key); play(); }
  const whine=(level:number)=>audio.play('cub_whine',level);
  const howl=(level:number,rate:number,from=0)=>audio.play('wolf_howl',level,rate,from);

  function view(next: Phase, heading: string, text: string) {
    phase=next; time=0; flashUntil=0; nextPulse=0; gesture=undefined; wanting=false; pins=[]; played.clear();
    screen.dataset.phase=phase; delete screen.dataset.window; delete screen.dataset.urgent;
    picture.replaceChildren(canvas);
    screen.replaceChildren(picture,title,subtitle,speech,book);
    if (next==='porch' || next==='tin' || next==='trail' || next==='forest' || next==='warning') {
      screen.append(remaining);
    }
    title.textContent=heading; note.textContent=''; subtitle.textContent='';
    stageLine=text; speech.textContent=elapsed<voiceUntil?S().voice.vo_moon_threshold:text;
    actions.replaceChildren();
    screen.focus({preventScroll:true});
  }
  function pressure(left:number, total:number, dt:number) {
    meter.style.transform='scaleX('+Math.max(0,Math.min(1,left/total))+')';
    screen.dataset.urgent=String(left<3);
    nextPulse-=dt;
    if(nextPulse<=0) {
      const urgency=1-Math.max(0,left/total);
      audio.play('heartbeat',.18+.43*urgency);
      nextPulse=1.05-.56*urgency;
    }
  }
  function cue(hit:HTMLButtonElement, label:string, hold=false) {
    hit.classList.add('moon-prompt');
    const key=el('kbd',{text:hold?L('Espace','Space'):'↵'});
    key.setAttribute('aria-hidden','true');
    const name=el('span',{class:'moon-prompt-label',text:label});
    name.append(key);hit.append(name);
    if(hold) hit.setAttribute('aria-description',L('Maintenir le bouton ou la barre d’espace.','Hold the button or the space bar.'));
  }
  function target(label:string, x:number, y:number, click?:()=>void) {
    const hit=el('button',{class:'moon-material',title:label});
    if(click) hit.addEventListener('click',click);
    hit.setAttribute('aria-label',label); hit.style.left=x+'%'; hit.style.top=y+'%';
    picture.append(hit); return hit;
  }
  const keyLabels:Record<string,string>={ArrowDown:'↓',ArrowUp:'↑',ArrowLeft:'←',ArrowRight:'→',Space:L('Espace','Space')};
  function choice(label:string, x:number,y:number, key:string, click:()=>void, short=label) {
    const hit=target(label,x,y,click); cue(hit,short);
    hit.dataset.key=key;
    const badge=hit.querySelector('kbd')!;
    badge.textContent=keyLabels[key]??key;
    hit.setAttribute('aria-keyshortcuts',key==='Space'?'Space ArrowUp':key);
    return hit;
  }
  // Keys are read where they sit on the keyboard, whatever is printed on them.
  const pressed=(e:KeyboardEvent)=>e.code==='NumpadEnter'?'Enter':e.code;
  const callKey=(code:string)=>phase==='forest'&&route==='track'&&(code==='Space'||code==='Enter');
  screen.addEventListener('keydown',e=>{
    const code=pressed(e);
    if(document.querySelector('dialog[open]'))return;
    if(callKey(code)){
      if(e.target instanceof HTMLButtonElement && e.target!==gesture)return;
      e.preventDefault(); if(!e.repeat)wanting=true;
      return;
    }
    const hit=Array.from(picture.querySelectorAll<HTMLButtonElement>('[data-key]')).find(b=>b.getAttribute('aria-keyshortcuts')?.split(' ').includes(code));
    if(!hit)return;
    if(code==='Space' && e.target instanceof HTMLButtonElement && e.target!==hit)return;
    e.preventDefault(); if(!e.repeat)hit.click();
  });
  screen.addEventListener('keyup',e=>{
    if(!callKey(pressed(e)))return;
    e.preventDefault(); wanting=false;
  });
  function place() {
    for(const {hit,p,lift} of pins){
      const pos=project(lens,p.x,p.y);
      // A way out that has left the frame stays on its edge, pointing where it lies.
      hit.style.left=clamp(pos.x/9,7,93).toFixed(2)+'%'; hit.style.top=clamp((pos.y-lift*1.25)/4.2,16,88).toFixed(2)+'%';
    }
  }
  function yardChoice(label:string,p:Point,lift:number,key:string,click:()=>void,short=label){
    const hit=choice(label,50,50,key,click,short);
    pins.push({hit,p,lift}); place();
    return hit;
  }
  function photo(camera:number) {
    const small=el('canvas'); small.width=640; small.height=299;
    small.getContext('2d')!.drawImage(canvas,0,0,640,299);
    app.state={...app.state!,moonPrints:[...(app.state!.moonPrints??[]).filter(p=>p.camera!==camera),{camera,image:small.toDataURL('image/webp',.77)}]};
    app.save();
  }
  function caption(value:string) { if(subtitle.textContent!==value) subtitle.textContent=value; }
  function holdYard() {
    if(!yardLive)return;
    yardLive=false; heldAt=elapsed; hunt.setLive(false);
    // From the wood, something answers the cub.
    howl(.3,.94);
  }
  /** The lot camera goes to a framing. With movement reduced it only cuts when its subject is about to leave the frame. */
  function aim(to:View, dt:number, rate:number, subject?:Point) {
    if(!still()){
      // Once it has all but arrived the camera stops dead: what is pinned to the ground must hold still under a finger.
      const settled=Math.abs(to.cx-lens.cx)<.004&&Math.abs(to.cy-lens.cy)<.004&&Math.abs(to.zoom-lens.zoom)<.002;
      lens=settled?to:easeLens(lens,to,1-Math.exp(-rate*dt));return;
    }
    const kept=subject&&project(lens,subject.x,subject.y);
    if(!kept||Math.abs(to.zoom-lens.zoom)>.12||kept.x<190||kept.x>710||kept.y<110||kept.y>330)lens=to;
  }
  /** A knock to the lot camera. It dies away on the scene's own clock. */
  function shove(strength:number) { jolt=strength; joltAt=elapsed; }
  function yard() {
    const shake=still()?{x:0,y:0}:tremor(elapsed,jolt*Math.exp(-(elapsed-joltAt)*7));
    const seen=shake.x||shake.y?lotLensShifted(shake):lens;
    // At a halt he draws breath more sharply as a walker closes in.
    if(hero && !still()){
      const focus=attention.sample(elapsed,heroFoot,seen,crowd);
      hero={...hero,clock:elapsed,...focus,fatigue:running?1:0};
      if((hero.stride?.halt??0)>=6 && focus.alert>.48 && elapsed>=nextBreath && !audio.speaking && !attack){
        audio.play('effort_breath',.3+.32*focus.alert,.94+.21*focus.alert);
        nextBreath=elapsed+2.25-.6*focus.alert;
      }
    }
    crowd=camera(canvas,'grange',undefined,{view:seen,hero,held:!yardLive||struck!==null,elapsed,struck,...(attack&&{attack}),
      spoor,cubAge:yardLive?hunt.age():CUB_REACHES_WOOD,fresh})??[];
    place();
  }
  function lotLensShifted(shake:Spot):View {
    const centre=unproject(lens,lens.w/2-shake.x,lens.h/2-shake.y);
    return {...lens,cx:centre.gx,cy:centre.gy};
  }
  /** The run of the picture across the frame at the seam between two shots. */
  function whip(offset:number, seconds=WHIP) {
    if(!still())drawWhip(ctx,900,420,offset,seconds);
  }
  function near(point:Point,radius:number) {
    return crowd.some(e=>canGrab(e) && Math.hypot(e.x-point.x,e.y-point.y)<=radius);
  }
  function onSteps(t:number) {
    // Out of the door and onto the landing, where he stops and stands.
    return approach?sampleApproach(approach,t,true):null;
  }
  /**
   * A heel comes down at each contact of the painted stride passed since the last cel listened to, whichever
   * way the cycle runs (he backs into the hall the way he came out of it), and the trailing boot once it is set
   * down beside the other at a halt. The cycles of the doorway and of a route do not count from the same
   * place, so going from one to the other only starts listening again.
   */
  function treads(next:Stride|undefined,on:'door'|'route',sound:'step_shed'|'step_grass'|'step_gravel',volume:number){
    if(on!==heardOn){heardOn=on;heard=undefined;}
    if(next && heard){
      if(Math.floor(2*next.phase+1e-9)!==Math.floor(2*heard.phase+1e-9))audio.play(sound,volume);
      if(next.halt!==undefined && next.halt>=6.5 && (heard.halt??0)<6.5)audio.play(sound,volume*.8);
    }
    heard=next;
  }
  function caught(point:Point,started:number) {
    exitTime=started;
    const attackers=crowd.filter(e=>canGrab(e) && Math.hypot(e.x-point.x,e.y-point.y)<=3);
    attack={attackers:new Map(attackers.map(e=>[e.id,{...e}])),point,age:0};
    holdYard(); hunt.caughtAtDoor();
    voiceUntil=0;audio.stopVoice();
    view('attack',L('Sur les marches','On the steps'),L('La porte accroche ma manche… Lâche-moi !','My sleeve’s caught on the door… Get off me!'));
    screen.dataset.outcome='outside';
  }
  function pose(p:Point,fx:number,fy:number,frame:number,stride?:Stride) {
    heroFoot=p;
    if(approach) hero={shot:approach,position:p,opening:0,lift:0,frame,left:fx<fy,...(stride&&{stride}),run:running};
  }
  function emerge(){
    audio.play('moped_door',.65);
    if(near(landing,GRAB_REACH)){caught(landing,0);return;}
    view('emerge',L('Le perron','The doorstep'),'');
  }
  function move(end:typeof walkEnd, waypoints:Point[]) {
    walkEnd=end; steps=[heroFoot,...waypoints]; lastStep=0;
    // He approaches quietly, then breaks into a run to reach the cub or
    // escape the clearing. Keep the route and the time available unchanged.
    running=end==='wood'||(end==='home'&&(phase==='forest'||phase==='warning'||phase==='arrive'));
    // From standing he lifts a boot on the spot first; turned back mid-stride he is already on his way. Into the
    // wood he walks on out of the picture; anywhere else the last step brings him to a stop.
    const standing=hero?.stride?.halt!==undefined;
    setOff=standing&&approach?.cycle?STEP_OFF:0;
    plan=approach?.cycle?stridePlan(steps,{lead:leadAfter(hero?.stride),halts:end!=='wood',
      ...(running&&{strideCells:RUN_STRIDE})}):undefined;
    view('walk',L('La cour','The yard'),'');
    if(end==='tin'||end==='trail'){
      // Keep the way back under the player's hand as the door moves out of the picture.
      choice(L('Rentrer à la maison','Go back inside'),50,84,'ArrowDown',()=>{
        const passed=[steps[0]!];
        let distance=Math.max(0,time-setOff)*4.4;
        for(let i=1;i<steps.length;i++){
          distance-=Math.hypot(steps[i]!.x-steps[i-1]!.x,steps[i]!.y-steps[i-1]!.y);
          if(distance<0)break;
          passed.push(steps[i]!);
        }
        move('home',passed.reverse());
      },L('Reculer','Back away'));
    }
  }
  function retreat(){
    if(phase==='arrive'||phase==='forest'||phase==='warning'){
      heroFoot=trackPoint;walked=[landing,...trailWay];
      audio.setMusic('night'); whipIn=elapsed;
      lens=lotLens(trackPoint,1.3);
    }
    move('home',walked.slice(0,-1).reverse());
  }
  const trailWay=[{x:10.5,y:14.7},{x:10.5,y:16.8},trackPoint];
  function porch(){
    heroFoot=landing;walked=[landing];
    if(voiceUntil>elapsed){audio.stopVoice();voiceUntil=0;}
    view('porch',L('En bas du perron','At the foot of the steps'),
      (chalked?L('Le pas du cabanon, celui que j’ai marqué à la craie. ','The print from the shed, the one I chalked. '):'')+
      // The tins are his reversing radar (core/rattle.ts): if they rang on a wire on the night of the orchard, he knows how far they carry.
      (wireRang(app.state!)
        ? L('Sa piste part à gauche. Près du break, mes boîtes. La nuit du verger, je les entendais du bureau. Eux aussi, ils entendent.',
          'His tracks go left. By the wagon, my tins. On the night of the orchard I could hear them from the desk. So can they.')
        : L('Sa piste part à gauche. Près du break, ces vieilles boîtes… ça ferait un sacré boucan.',
          'His tracks go left. Those old tins by the wagon… they’d make a hell of a racket.')));
    yardChoice(L('Suivre le louveteau','Follow the cub'),trackPoint,2,'ArrowLeft',()=>move('trail',trailWay),L('Vers les traces','To the tracks')).focus({preventScroll:true});
    yardChoice(L('Aller au break','Go to the wagon'),tinPoint,18,'ArrowRight',
      ()=>move('tin',approach?.walk.map(s=>s.to)??[tinPoint]),L('Vers le break','To the wagon'));
    yardChoice(L('Rentrer à la maison','Go back inside'),door,12,'ArrowDown',retreat,L('Rentrer','Go inside'));
  }
  function atPlace(){
    const noise=walkEnd==='tin';
    view(noise?'tin':'trail',noise?L('Le break','The wagon'):L('Les empreintes','The pawprints'),
      noise?L('Si je tape là-dessus, ils vont venir sur moi.','One hit and they’ll come for me.')
        :L('Ça file entre les arbres. Je peux encore le rattraper.','Through those trees. I can still catch him.'));
    yardChoice(noise?L('Frapper la boîte en métal','Strike the tin'):L('Entrer dans le bois','Enter the woods'),
      noise?tinPoint:trackPoint,noise?12:2,'ArrowUp',()=>{
        route=noise?'noise':'track';screen.dataset.route=route;
        if(noise){view('strike',L('Le break','The wagon'),'');return;}
        discover(app,'cubSpoor');
        move('wood',[trackExit]);
        speech.textContent=L('Tiens bon, petit.','Hang on, little one.');
      },noise?L('Frapper','Strike'):L('Suivre','Follow')).focus({preventScroll:true});
    yardChoice(L('Rentrer à la maison','Go back inside'),door,12,'ArrowDown',retreat,L('Rentrer','Go inside'));
  }
  const noisy=()=>route==='noise';
  /** Seconds the clearing has been in sight: they walk into it meanwhile. With movement reduced they are there. */
  const entered=()=>still()?Infinity:woodClock;
  const hollowLine=()=>noisy()
    ? L('Le seau est à portée. Un coup chaque fois que le premier s’arrête pour écouter. Il faut qu’ils viennent jusqu’à moi.',
      'The pail is within reach. One strike each time the leader stops to listen. I need them to come all the way to me.')
    : L('Dès que le dernier détourne la tête, je l’appelle tout doucement. Il faut qu’il vienne jusqu’à moi.',
      'When the last one looks away, I’ll call softly. I need to keep him coming.');
  /** The clearing is shown, and what to do in it said, before its clock starts. */
  function enterWood() {
    holdYard();
    hollow=HOLLOW_START; shownClock=0; shownGain=0; woodClock=0; cam=WIDE; heardAt=struckAt=-9; handReach=0; faced=0;
    audio.setMusic('orchard');
    view('arrive',L('Le chêne creux','The hollow oak'),hollowLine());
    whipIn=elapsed;
    choice(S().beat.next,50,76,'Space',standOff).focus({preventScroll:true});
    discover(app,'cubHollow');
  }
  function standOff() {
    if(phase!=='arrive')return;
    view('forest',L('Le chêne creux','The hollow oak'),'');
    choice(L('Rentrer à la maison','Go back inside'),90,88,'ArrowDown',retreat,L('Reculer','Back away'));
    const windowButton=target(noisy()?L('Frapper le seau','Strike the pail'):L('Appeler le petit au creux du chêne','Call the cub at the hollow'),noisy()?12:50,noisy()?46:88,noisy()?strike:undefined);
    gesture=windowButton;
    windowButton.classList.add('moon-timed');
    cue(windowButton,noisy()?L('Frapper','Strike'):L('Appeler · maintenir','Call · hold'),!noisy());
    if(noisy()){
      windowButton.dataset.key='Space';
      windowButton.querySelector('kbd')!.textContent=keyLabels.Space!;
      windowButton.setAttribute('aria-keyshortcuts','Space Enter ArrowUp');
    } else bindCall(windowButton);
    windowButton.focus({preventScroll:true});
  }
  function corner() {
    if(phase!=='forest') return;
    cornerFrom=stragglers(route,HOLLOW_SECONDS,noisy()?shownGain:0);
    hollow={...hollow,time:HOLLOW_SECONDS,calling:false}; faced=0;
    audio.setMusic('panic'); audio.play('groan',.85); whine(.5);
    // His own stake comes first: the hollow is only offered once they are on him.
    view('warning',L('Ils se retournent','They turn round'),
      L('Trop tard. Ils viennent sur moi. Si je leur barre le passage, ils se rabattent sur le creux et ils m’oublient. Le petit est dedans.',
        'Too late. They’re coming for me. If I block their path they fall back on the hollow and forget me. The cub is in there.'));
    choice(L('Leur barrer le passage et les rabattre sur le creux','Block their path and turn them back onto the hollow'),68,72,'ArrowRight',
      ()=>{if(time>=CORNERED_GRACE)settle('hostile');},L('Barrer le passage','Block their path')).focus({preventScroll:true});
    choice(L('Courir jusqu’à la maison','Run for the house'),40,72,'ArrowDown',retreat,L('Courir','Run'));
  }
  function strike() {
    if(phase!=='forest'||!noisy()) return;
    const next=strikePail(hollow);
    if(next===hollow) return;
    struckHeard=next.strikes>hollow.strikes; hollow=next; struckAt=woodClock;
    audio.play('tin',struckHeard?1:.36,struckHeard?1:.84);
    if(struckHeard){audio.play('groan',.62); kick=.05; kickAt=woodClock;}
    else {feedback=L('Il ne t’a pas entendu. Il écoute entre deux pas.','He missed it. He listens between steps.'); flashUntil=time+.95;}
  }
  /** Heard: nobody moves, the cub gives ground, they are a second nearer. */
  function startled() {
    heardAt=woodClock; kick=.07; kickAt=woodClock; wanting=false;
    audio.play('hedge_twig',.9); audio.play('groan',.7); whine(.45);
    feedback=L('Le rôdeur regarde encore. Le petit se plaque au sol.','The straggler is still looking. The cub crouches.');
    flashUntil=time+1.3;
  }
  function bindCall(hit:HTMLButtonElement) {
    const cancel=()=>{wanting=false;};
    hit.onpointerdown=e=>{
      if(e.button!==0||!e.isPrimary) return;
      hit.setPointerCapture(e.pointerId); wanting=true;
    };
    hit.onpointerup=hit.onpointercancel=hit.onlostpointercapture=cancel;
    hit.onblur=cancel;
    // Assistive technology may activate a native button without pointer or key events: it then calls until activated again.
    hit.addEventListener('click',e=>{if(e.detail===0) wanting=!wanting;});
  }
  function leave() {
    if(finished) return;
    finished=true;
    if(app.state?.phase!=='lost') audio.setMusic('night');
    hunt.leave();
  }
  function settle(result:PackChoice) {
    if(phase==='result'||phase==='revenge') return;
    const wood=phase==='forest'||phase==='warning';
    if(result==='allied'){
      rescue={bodies:stragglers(route,shownClock,noisy()?shownGain:0),cub:noisy()?{...DEN,scale:.72}:cubCrossing(1)};
      rescueFrom=cam;
    }
    if(result==='hostile') givenUp=closing(cornerFrom,faced);
    if(wood&&result!=='neutral') audio.setMusic('none');
    resultFrom=phase;voiceUntil=0;
    outcome=result; hunt.setLive(false); hunt.decide(result);
    view('result',result==='allied'?L('La meute répond','The pack answers'):result==='neutral'?L('Le bois se referme','The woods fall quiet'):L('Un cri sous les racines','A cry beneath the roots'),
      result==='allied'?''
      :result==='neutral'?L('Les traces se perdent dans les feuilles. La meute garde ses distances. La veille continue.',
        'The tracks vanish in the leaves. The pack keeps its distance. The watch continues.')
      :L('Les rôdeurs se pressent contre le chêne. Le petit se tait. Un hurlement, puis un autre, beaucoup plus près de la maison.',
        'The stragglers crowd the oak. The cub falls silent. One howl, then another, much closer to the house.'));
    screen.dataset.outcome=result;
    if(result==='neutral') howl(.22,.9);
  }
  /** The camera of the clearing goes to a framing; with movement reduced it cuts. */
  function frameOn(to:Shot, dt:number, rate:number) { cam=still()?to:blend(cam,to,1-Math.exp(-rate*dt)); }
  /** Mist behind, long grass and falling leaves in front, and the dark closing with the clock. */
  function dress(dread:number, grass=1) {
    ctx.save(); ctx.scale(AIR,AIR); air.drawBack(ctx,(WIDE.x-cam.x)*.5); ctx.restore();
    if(grass>0)nearGrass(ctx,cam,still()?0:woodClock,grass);
    vignette(ctx,dread);
    ctx.save(); ctx.scale(AIR,AIR); air.drawFront(ctx,(WIDE.x-cam.x)*.8); ctx.restore();
  }
  /** Leaves and mud thrown up where a blow lands, placed through the camera of that instant. */
  function burst(at:Spot, shot:Shot, strength:number) {
    const p=onScreen(shot,at);
    air.spray(p.x/AIR,p.y/AIR,Math.round(16*strength),'#75603f',{speed:360*strength,spread:5.6,size:4.4,gravity:900,life:.9});
    air.spray(p.x/AIR,(p.y+20)/AIR,Math.round(12*strength),'#2a2019',{speed:300*strength,spread:3.2,size:3.6,gravity:1300,life:.7});
    air.puff(p.x/AIR,(p.y+26)/AIR,88*strength,'rgba(150, 160, 164, 0.42)',0,-14);
    air.gust(1.4*strength);
  }
  function standoffShot():Shot {
    const closer=smoothstep(0,HOLLOW_SECONDS,shownClock);
    const base=noisy()?blend({x:444,y:226,zoom:1.04},{x:440,y:236,zoom:1.14},closer):blend({x:476,y:226,zoom:1.05},{x:516,y:238,zoom:1.2},closer);
    return {...base,zoom:base.zoom+kick*Math.exp(-(woodClock-kickAt)*6)};
  }
  /** His own hand in the frame: open towards the cub, or down on the rim of the pail. No longer wanted, it goes back the way it came. */
  function hand(dt:number, wanted:boolean) {
    const art=moonlitHand();
    if(noisy()){
      const hitSince=woodClock-struckAt;
      const up=hitSince<.07?1-hitSince/.07:smoothstep(.16,STRIKE_RECOVERY,hitSince);
      const rim=onScreen(cam,PAIL);
      handReach+=((wanted?.92:0)-handReach)*(1-Math.exp(-9*dt));
      drawArm(ctx,art,{x:rim.x+6,y:rim.y-58*up},{height:300,lean:.72,reach:handReach,travel:340});
      if(struckHeard&&hitSince<.4&&!still()){
        ctx.save(); ctx.strokeStyle='#e9dcb4'; ctx.lineWidth=2;
        for(const ring of [0,.12]){
          const grow=(hitSince-ring)/.4;
          if(grow<=0)continue;
          ctx.globalAlpha=.7*(1-grow); ctx.beginPath(); ctx.ellipse(rim.x,rim.y,26+74*grow,12+30*grow,0,0,Math.PI*2); ctx.stroke();
        }
        ctx.restore();
      }
    } else {
      const calling=hollow.calling;
      const reach=!wanted?0:calling?1:hollowOpen(hollow.time)?.5:.2;
      handReach+=(reach-handReach)*(1-Math.exp(-(calling?14:7)*dt));
      const palm=onScreen(cam,{x:HAND.x-52,y:HAND.y+8});
      const beckon=calling&&!still()?3.2*Math.sin(woodClock*10.5):0;
      drawArm(ctx,art,{x:palm.x,y:palm.y+beckon},{height:290,lean:1.02,reach:handReach,travel:330});
    }
  }
  /** The stand-off, and the moment it turns on him. */
  function wood(dt:number) {
    const cornered=phase==='warning', calling=hollow.calling;
    const t=still()?0:woodClock, gaze=hollowGaze(hollow.time);
    const lured=noisy()?shownGain:0;
    const bodies=cornered?closing(cornerFrom,faced):stragglers(route,shownClock,lured,entered());
    const crossing=noisy()?{...DEN,scale:.72}:cubCrossing(shownGain);
    const nearest=Math.min(...bodies.map(b=>Math.hypot(b.x-crossing.x,b.y-crossing.y)));
    const crouch=noisy()?1-.75*shownGain:calling?0:cornered||gaze<.5?1:.4;
    frameOn(cornered?{x:436,y:232,zoom:1.03}:standoffShot(),dt,cornered?1.8:3);
    const since=woodClock-heardAt, hitSince=woodClock-struckAt;
    const rattle=still()?0:5.5*Math.exp(-since*7)+(struckHeard?4:1.4)*Math.exp(-hitSince*9)+(cornered?2.6*smoothstep(3.2,CORNERED_SECONDS,faced):0);
    framed(ctx,cam,tremor(woodClock,rattle),()=>drawStandoff(ctx,forest,{route,bodies,cub:crossing,cubFace:-1,cubMoving:calling,crouch,
      shiver:still()?0:crouch>.5&&(nearest<170||since<.9)?1:0,clock:t,watched:cornered?0:smoothstep(2.5,5,woodClock)*.75}));
    dress(.16+.3*smoothstep(0,HOLLOW_SECONDS,shownClock)+(cornered?.3*faced/CORNERED_SECONDS:0));
    hand(dt,!cornered);
    if(cornered){
      // In the last seconds his own arm comes up between them and him.
      const guard=smoothstep(3.1,CORNERED_SECONDS-.4,faced);
      if(guard>0)drawArm(ctx,moonlitHand(),{x:236,y:286},{height:340,lean:.5,reach:guard,travel:380});
    }
    if(since<.5&&!still())wash(ctx,'#dfe8ee',.16*Math.exp(-since*12));
  }

  field.replaceChildren(screen);
  view('yard',L('Bordure du terrain','Yard perimeter'),
    L('Vague deux. Ils tournent tous le dos à la maison. Qu’est-ce qu’ils ont entendu là-bas ?', 'Wave two. They all have their backs to the house. What did they hear out there?'));
  yard();
  return (dt:number) => {
    if(finished||reading) return;
    time+=dt; elapsed+=dt;
    if(voiceUntil && elapsed>=voiceUntil){voiceUntil=0;speech.textContent=stageLine;}
    if(voiceUntil>elapsed){
      const line=voiceUntil-elapsed>3.65
        ?L('Ils l’ont tous suivi. Si je fais rien, ce petit loup va mourir.','They’ve all gone after him. That little wolf will die if I do nothing.')
        :L('Et moi… est-ce que j’ai envie de mourir ce soir ?','And me… do I want to die tonight?');
      if(speech.textContent!==line)speech.textContent=line;
    }
    if(yardLive && hunt.age()>=CUB_REACHES_WOOD)holdYard();
    if(phase==='yard'){
      const age=hunt.age(), cub=hunt.cub();
      // The whole lot, then the sheet, then the run: the camera goes where the wave is looking.
      if(age<1.6||!cub)aim(lotView,dt,2);
      else if(age<CUB_LEAVES_LINE)aim(lotLens({x:CLOTHESLINE.x-.5,y:CLOTHESLINE.y+1},1.5+.3*smoothstep(3,CUB_LEAVES_LINE,age),486,188),dt,1.5,CLOTHESLINE);
      else {
        const ahead=hunt.cubAt(age+.7)??cub;
        aim(lotLens({x:(cub.x+ahead.x)/2,y:(cub.y+ahead.y)/2},1.36),dt,age<CUB_LEAVES_LINE+.6?8:3.6,cub);
      }
      once('stir',age>=3.6,()=>audio.play('hedge_leaves',.55));
      once('twig',age>=6.1,()=>audio.play('hedge_twig',.6));
      once('whine',age>=7.5,()=>whine(.5));
      once('bolt',age>=CUB_LEAVES_LINE,()=>{audio.play('rabbit_bolt',.95);audio.play('groan',.7);shove(4);speech.textContent='';stageLine='';});
      once('vault',(cub?.lift??0)>20,()=>audio.play('hedge_leaves',.7));
      yard();
      caption(age<CUB_LEAVES_LINE?L('Les pas convergent vers l’étendoir. Le bas du drap se soulève.','Footsteps converge on the clothesline. The bottom of the sheet lifts.')
        :L('Une queue claire traverse la cour. Les infectés bifurquent derrière elle.','A pale tail darts across the yard. The infected turn after it.'));
      if(age>CUB_LEAVES_LINE+1&&!yardPrint){yardPrint=true; photo(1); discover(app,'cubLine');}
      if(age>=STAIRS_AT){
        voiceUntil=elapsed+say('vo_moon_threshold',{interrupt:true,subtitle:false});
        view('stairs',L('Le perron','The doorstep'),'');
        yardChoice(L('Descendre de la maison','Go downstairs'),door,18,'Space',emerge,L('Sortir','Step outside')).focus({preventScroll:true});
      }
    } else if(phase==='stairs'){
      const cub=yardLive?hunt.cub():null, waited=elapsed-heldAt;
      // The door keeps its place in the frame; the camera opens to hold the cub in it, then closes on the step and what is left of the trail.
      if(cub){
        const away=Math.hypot(cub.x-landing.x,cub.y-landing.y);
        aim(lotLens(landing,clamp(1.5-away*.05,.98,1.42),560,190),dt,2.2,landing);
      } else aim(lotLens(landing,1.4,620,196),dt,1.6,landing);
      if(!yardLive){
        fresh[0]=1-waited/porchSeconds;
        if(!remaining.isConnected)screen.append(remaining);
        pressure(porchSeconds-waited,porchSeconds,dt);
      }
      yard();
      const passage=porchTraffic(crowd,landing);
      if(passage==='near' && screen.dataset.passage!=='near' && elapsed-lastClose>.8)audio.play('step_gravel',.48);
      if(passage!=='clear')lastClose=elapsed;
      if(passage==='occupied' && screen.dataset.passage!=='occupied'){audio.play('door',.5);shove(2.2);}
      screen.dataset.passage=passage;
      if(!yardLive && waited>=porchSeconds){settle('neutral');return;}
      if(passage==='occupied'){
        if(!sawCrowd)discover(app,'cubSteps');
        sawCrowd=true;caption(L('Une main racle la porte. Ils passent sur les marches.','A hand scrapes the door. They’re crossing the steps.'));
      }else if(!yardLive && passage==='clear'){
        caption(L('Il a quitté la cour. Ses empreintes sont encore fraîches.','He’s left the yard. His tracks are still fresh.'));
      }else if(hunt.cub()?.vault==='fence' && (hunt.cub()?.lift??0)>20)caption(L('Le petit saute la palissade.','The cub vaults the palisade.'));
      else if(passage==='near')caption(L('Des pas tout près, dans le gravier.','Footsteps on the gravel, close by.'));
      else caption(sawCrowd && elapsed-lastClose>.8?L('Le bruit des pas s’éloigne.','The footsteps fade.'):'');
    } else if(phase==='emerge'){
      hero=onSteps(time);heroFoot=hero?.position??landing;
      if(hero?.stride)treads(hero.stride,'door','step_shed',.65);
      else if(lastStep===0 && time>.7){audio.play('step_shed',.65);lastStep=1;}
      aim(lotLens(landing,1.62,450,236),dt,3.4,landing);
      yard();
      if(time>=(approach?.intro??1.3)*.76 && near(heroFoot,GRAB_REACH)){
        caught(heroFoot,time);return;
      }
      if(time>=outsideAt)porch();
    } else if(phase==='attack' && attack){
      const intro=approach?.intro??1.3, contact=Math.max(.18,intro-exitTime);
      hero=onSteps(exitTime+time);
      if(hero && time>=contact)hero={...hero,position:attack.point,opening:1,fall:Math.min(1,(time-contact)/.58),fallen:time-contact};
      attack.age=time;
      if(!impact && time>=contact){impact=true;audio.play('bite',.85);audio.play('body_fall',.75);shove(7);
        caption(L('Le rôdeur te saisit avant que tu puisses refermer.','The walker grabs you before you can close the door.'));}
      // The camera is thrown at the step as the hand closes.
      aim(lotLens(attack.point,time<contact?1.7:2.05,450,240),dt,time<contact?5:9,attack.point);
      yard();
      if(time>=contact+2.3)leave();
    } else if(phase==='porch'||phase==='tin'||phase==='trail'){
      if(phase==='porch'){
        aim(porchLens,dt,3);
        fresh[1]=1-time/porchSeconds;
      } else {
        const spot=phase==='tin'?{x:(tinPoint.x+heroFoot.x)/2-.5,y:(tinPoint.y+heroFoot.y)/2+.2}:{x:trackPoint.x-.4,y:trackPoint.y-.9};
        aim(lotLens(spot,1.46),dt,3,heroFoot);
        fresh[2]=1-time/porchSeconds;
        // Arrived, he brings the trailing boot down beside the other and stands.
        if(plan && hero?.stride){hero={...hero,stride:strideAt(plan,plan.length,time)};treads(hero.stride,'route',footstepSound(heroFoot),.35);}
      }
      yard(); pressure(porchSeconds-time,porchSeconds,dt);
      if(time>=porchSeconds)retreat();
    } else if(phase==='strike'){
      // He turns from the wagon to the can, slaps it as it rings and comes back up facing the yard, standing as the
      // down-left walk's halt stands him, which is where he sets off from. Without the painting, the older crouch.
      if(approach?.tin){
        const key=still()?(time<TIN.rings?0:TIN_KEYS):tinKey(time);
        if(key>=TIN_KEYS)pose(heroFoot,1,0,2,{way:'left',phase:0,halt:7,row:0});
        else{pose(heroFoot,1,0,2);if(hero)hero={...hero,act:actCel(key)};}
      }else pose(heroFoot,1,0,time<TIN.rings?7:time<TIN.rings+.5?5:2);
      if(time>=TIN.rings && struck===null){
        struck=elapsed;audio.play('tin',1);discover(app,'cubMetal');shove(5);
        speech.textContent=L('Hé ! Par ici !','Hey! Over here!');
      }
      once('heads',time>=TIN.turns,()=>audio.play('groan',.8));
      once('more',time>=TIN.turns+.45,()=>audio.play('groan',.6,.9));
      // In on the arm going up; out, once it has rung, to the whole yard turning round.
      if(time<TIN.turns)aim(lotLens({x:tinPoint.x-.3,y:tinPoint.y+.1},1.78),dt,5,tinPoint);
      else aim({...porchLens,zoom:1.02},dt,3.2,tinPoint);
      yard();
      if(time>=TIN.runs)move('wood',[...walked.slice(1,-1).reverse(),...trailWay,trackExit]);
    } else if(phase==='walk'){
      const speed=4.4, distance=Math.max(0,time-setOff)*speed;
      const point=walkRoute(steps,distance), ahead=walkRoute(steps,distance+2.4);
      const length=plan?.length??steps.slice(1).reduce((n,p,i)=>n+Math.hypot(p.x-steps[i]!.x,p.y-steps[i]!.y),0);
      // The painted stride follows the ground he covers; the four older cels keep their own beat as the fallback.
      pose(point,point.fx,point.fy,Math.floor(distance/.54)%4,plan&&strideAt(plan,distance,0,time<setOff?time:undefined));
      if(!point.done){heard=hero?.stride;heardOn='route';}
      // A step sounds where a painted heel comes down, on the ground under it (as on the way to the car): the grass
      // and the path deal their four recordings, the lone gravel one is pitched a little each time. None once he stops.
      for(const fall of plan?footfalls(plan,lastStep,distance):[]){
        const sound=footstepSound(fall);
        const pitch=sound==='step_gravel'?1+.06*Math.sin((fall.x+fall.y)*11):1;
        audio.play(sound,running?.52:.35,pitch*(running?1.12:1));
      }
      lastStep=distance;
      if(running) {
        // The branches brush his jacket on the way through in either direction.
        once('brush',walkEnd==='home'||distance>=length-1.6,()=>audio.play('hedge_leaves',.46,1.14));
        if(struck!==null&&walkEnd==='wood')once('pursuit',distance>1&&near(point,3),()=>{
          audio.play('groan',.52,1.07);shove(1.7);
        });
      }
      // Running from a yard he has just woken, the camera stays back enough to keep them in the frame.
      aim(lotLens({x:clamp((point.x+ahead.x)/2,5.5,17.5),y:clamp((point.y+ahead.y)/2,5,18)},walkEnd==='wood'&&struck!==null?1.08:1.3),dt,3,point);
      if(point.done){
        if(walkEnd==='home'){
          const backTime=time-setOff-length/speed;
          // The trailing boot comes down at the foot of the steps; then he backs up them into the hall.
          if(plan && backTime<SETTLE){pose(point,point.fx,point.fy,0,strideAt(plan,plan.length,backTime));treads(hero?.stride,'route',footstepSound(point),.35);}
          else{hero=onSteps(Math.max(0,outsideAt-backTime));if(hero?.stride)treads(hero.stride,'door','step_shed',.5);}
          if(backTime>=outsideAt){yard();audio.play('door',.55);settle('neutral');return;}
        }else if(walkEnd==='wood'){enterWood();return;}
        else {walked=steps;atPlace();}
      }
      yard();
      // He turns his head to the wood as he reaches it, and from it when he runs.
      if(walkEnd==='wood')whip(900*clamp(1-(length/speed+setOff-time)/WHIP,0,1)**2);
      else if(walkEnd==='home')whip(900*(1-clamp((elapsed-whipIn)/WHIP,0,1))**2);
    } else if(phase==='arrive'){
      woodClock+=dt; air.update(dt);
      // In on the cub between the roots, then back to all of it: who is coming, and from where.
      frameOn(time<2.3?blend(WIDE,{x:646,y:236,zoom:1.52},smoothstep(.15,1.5,time)):noisy()?{x:444,y:226,zoom:1.04}:{x:476,y:226,zoom:1.05},dt,time<2.3?6:2);
      const bodies=stragglers(route,0,0,entered());
      once('whine',time>=.7,()=>whine(.55));
      once('steps',time>=1.5,()=>audio.play('groan',.5));
      framed(ctx,cam,{x:0,y:0},()=>drawStandoff(ctx,forest,{route,bodies,cub:{...DEN,scale:.72},cubFace:-1,cubMoving:false,crouch:1,
        shiver:still()?0:1,clock:still()?0:woodClock,watched:0}));
      dress(.2);
      whip(-900*(1-clamp((elapsed-whipIn)/WHIP,0,1))**2);
    } else if(phase==='forest'||phase==='warning'){
      woodClock+=dt; air.update(dt);
      const before=hollow;
      hollow=watchHollow(hollow,dt,phase==='forest'&&!noisy()&&wanting);
      if(hollow.heard>before.heard)startled();
      const follow=still()?1:1-Math.exp(-8*dt);
      shownClock+=(Math.min(hollow.time,HOLLOW_SECONDS)-shownClock)*follow;
      shownGain+=((phase==='warning'&&!noisy()?0:hollow.gained)-shownGain)*(still()?1:1-Math.exp(-(phase==='warning'?5:6.5)*dt));
      if(phase==='warning'){
        faced=Math.min(CORNERED_SECONDS,faced+dt);
        pressure(CORNERED_SECONDS-faced,CORNERED_SECONDS,dt);
        once('close',faced>=3.2,()=>audio.play('groan',.9));
        caption(L('Ils ont lâché le creux. Dix pas entre eux et toi.','They have left the hollow. Ten paces between them and you.'));
      } else pressure(HOLLOW_SECONDS-hollow.time,HOLLOW_SECONDS,dt);
      if(hollow.calling){
        if(!before.calling)audio.play('hedge_leaves',.42);
        pawStep-=dt;
        if(pawStep<=0){audio.play('step_grass',.24,1.7);pawStep=.21;}
      }
      wood(dt);
      if(phase==='forest'){
        const open=hollowOpen(hollow.time);
        screen.dataset.window=open?'open':'closed';
        gesture?.style.setProperty('--called',String(hollow.gained));
        caption(hollow.calling?L('Il avance vers toi…','He’s coming to you…'):time<flashUntil?feedback:
          hollow.time>=HOLLOW_OPENINGS[HOLLOW_OPENINGS.length-1]![1]?L('Une tête se tourne de ton côté. Puis les deux autres.','One head turns your way. Then the other two.'):
          noisy()?(open?L('Il s’arrête. Maintenant.','He stops. Now.'):L('Leurs pas couvrent le métal.','Their footsteps drown out the metal.'))
          :open&&hollow.gained>0?L('Il s’arrête. Encore un peu…','He stops. A little longer…')
          :(open?L('Il détourne la tête. Le petit se redresse.','He looks away. The cub stands up.'):L('Le petit se tasse sous les racines.','The cub crouches under the roots.')));
        if(hollowWon(hollow)){settle('allied');return;}
        if(hollowStage(hollow.time)!=='standoff')corner();
      } else if(faced>=CORNERED_SECONDS)retreat();
    } else if(phase==='result'){
      if(resultFrom==='walk'||resultFrom==='stairs'){
        // The trail goes cold under his eyes and the camera gives the yard back.
        for(let i=0;i<3;i++)fresh[i]=Math.max(0,fresh[i]!-dt/1.1);
        aim(lotView,dt,.9);
        yard();
        if(time>=3.2) leave();
      } else if(outcome==='allied' && rescue){
        woodClock+=dt; air.update(dt);
        const m=rescueMoment(time,still()), blows=rescueBlows(rescue);
        const shot=rescueShot(rescue,m,rescueFrom);
        once('growl',m>=.08,()=>audio.play('snarl',.36,.72));
        once('leap',m>=RESCUE.leap,()=>audio.play('hedge_leaves',.8));
        once('hit',m>=RESCUE.hit,()=>{audio.play('hit',1);audio.play('wolf_lunge',1);heardAt=woodClock;burst(blows.first,shot,1);});
        once('fall',m>=RESCUE.hit+.2,()=>audio.play('body_fall',.7));
        once('second',m>=RESCUE.second,()=>{audio.play('hit',.9,1.18);audio.play('snarl',.8,.8);audio.play('kill',.85);struckAt=woodClock;burst(blows.second,shot,.8);});
        once('flee',m>=RESCUE.second+.35,()=>audio.play('groan',.7));
        once('call',m>=RESCUE.gather,()=>audio.play('epic_pack',.8));
        // A recording runs on while the night is paused or the notebook open: his voice comes back where his mouth is.
        const now=performance.now(), sung=m-MOON_HOWL.voice;
        if(now-rescueDrawnAt>600&&played.has('moon')&&sung<3&&!still()){audio.fadeOut('wolf_howl',.05);howl(.9,1,sung);}
        rescueDrawnAt=now;
        once('moon',m>=(still()?MOON_HOWL.held:MOON_HOWL.voice),()=>howl(.9,1));
        once('owl',m>=RESCUE.close+1.7,()=>audio.play('owl_call',.4));
        once('slip',m>=RESCUE.look+.8,()=>audio.play('hedge_leaves',.5));
        once('far',m>=RESCUE.gone-.3,()=>howl(.24,1.06));
        if(m>=RESCUE.close && m<RESCUE.wide){
          const push=smoothstep(RESCUE.close,RESCUE.wide,m);
          drawReunion(ctx,reunion,still()?.45:push);
          once('breath',m>=RESCUE.close+.9,()=>air.puff(446/AIR,196/AIR,54,'rgba(226, 232, 236, 0.4)',10,-18));
          once('breath2',m>=RESCUE.close+2.1,()=>air.puff(452/AIR,206/AIR,46,'rgba(226, 232, 236, 0.36)',-8,-16));
          vignette(ctx,.3);
          ctx.save(); ctx.scale(AIR,AIR); air.drawFront(ctx); ctx.restore();
          whip(m<RESCUE.close+WHIP/2?900*(1-(m-RESCUE.close)/(WHIP/2))**2:m>RESCUE.wide-WHIP/2?-900*((m-RESCUE.wide+WHIP/2)/(WHIP/2))**2:0,WHIP/2);
        } else {
          cam=shot;
          const rattle=still()?0:9*Math.exp(-(woodClock-heardAt)*6.5)+6*Math.exp(-(woodClock-struckAt)*7.5);
          framed(ctx,shot,tremor(woodClock,rattle),()=>drawRescue(ctx,forest,rescue!,m,still()?0:woodClock));
          // The grass goes down and his hand comes back, out of the way of what is about to leap; they rise again behind it.
          const back=RESCUE.second+.4;
          dress(m<RESCUE.gather?.3:.2,still()?Number(m>=back):Math.max(1-smoothstep(0,.35,time),smoothstep(back,back+.6,m)));
          if(!still()&&handReach>.02)hand(dt,noisy()&&woodClock-struckAt<.16);
          if(!still())wash(ctx,'#dfe8ee',.34*Math.exp(-(woodClock-heardAt)*16)+.22*Math.exp(-(woodClock-struckAt)*18));
          whip(m<RESCUE.close?-900*clamp((m-RESCUE.close+WHIP/2)/(WHIP/2),0,1)**2:900*(1-clamp((m-RESCUE.wide)/(WHIP/2),0,1))**2,WHIP/2);
        }
        if(time>=REUNION_AT && !spotted){
          spotted=true; photo(2);
        } else if(time>=PACK_GONE_AT && !gesture){
          speech.textContent=L('Tous trois ont disparu derrière le chêne. Il reste le Chef et sa file.','All three have slipped behind the oak. The Chief and his column are still coming.');
          gesture=choice(L('Reprendre la veille','Back to the desk'),50,78,'ArrowDown',leave,L('Rentrer','Go home'));
          gesture.focus({preventScroll:true});
        }
      } else {
        woodClock+=dt; air.update(dt);
        // Three backs close over the roots; then the wood goes black, and what was watching opens its eyes.
        frameOn({x:668,y:238,zoom:1.6},dt,1.5);
        once('whine',time>=.95,()=>whine(.7));
        once('cry',time>=1.75,()=>whine(.95));
        once('cut',time>=2.02,()=>audio.fadeOut('cub_whine',.1));
        once('howl',time>=3.05,()=>howl(.7,.93));
        once('nearer',time>=4.25,()=>howl(1,1.05));
        framed(ctx,cam,tremor(woodClock,still()?0:3*smoothstep(1.2,1.9,time)*(1-smoothstep(1.95,2.3,time))),
          ()=>drawGivenUp(ctx,forest,fallingBack(givenUp,time),time,still()?0:woodClock));
        dress(.3+.5*smoothstep(0,1.8,time));
        wash(ctx,'#04070b',.96*smoothstep(1.95,2.3,time));
        if(time>=2.4)drawWatchers(ctx,still()?3:time-2.4);
        if(time>=5.6) {
          view('revenge',L('Avant l’aube','Before dawn'),L('Tu refermes derrière toi. De l’autre côté de la porte, deux souffles.','You shut the door behind you. On the other side, two breaths.'));
          audio.play('door',.7);
        }
      }
    } else {
      woodClock+=dt; air.update(dt);
      once('breath',time>=2.9,()=>air.puff(206/AIR,196/AIR,40,'rgba(226, 232, 236, 0.4)',12,-14));
      once('breath2',time>=3.3,()=>air.puff(262/AIR,200/AIR,40,'rgba(226, 232, 236, 0.4)',-12,-14));
      once('growl',time>=3.1,()=>audio.play('wolf_lunge',.5,.8));
      once('door',time>=3.9,()=>audio.play('door',.9));
      framed(ctx,still()?{x:300,y:250,zoom:1.3}:blend(WIDE,{x:236,y:262,zoom:1.44},smoothstep(0,4.4,time)),tremor(woodClock,still()?0:5*Math.exp(-Math.max(0,time-3.9)*8)*(time>=3.9?1:0)),
        ()=>drawAtTheDoor(ctx,house,time,still()?0:woodClock,still()));
      vignette(ctx,.25+.3*smoothstep(0,4,time));
      ctx.save(); ctx.scale(AIR,AIR); air.drawFront(ctx); ctx.restore();
      if(time>=4.7) leave();
    }
  };
}
