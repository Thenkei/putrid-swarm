// node tools/hero-run.mjs [--proof]
// Articulated run cycle cut from Hugo's painted clothes. All landmarks are
// in the 288 × 352 source cel, with right and left relative to the runner.
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const path = name => fileURLToPath(new URL('../' + name, import.meta.url));
const root = path('node_modules/hero-run-test/');
const proof = process.argv.includes('--proof');
if (proof) await mkdir(root, {recursive:true});

const poses = {};
async function pose(name, way, frame, one = false) {
  const source = path('art/cels/hero/walk_' + way + (one ? '_one_arm' : '') + '.png');
  poses[name] = await sharp(source).extract({left:576 * frame, top:0, width:576, height:704})
    .resize(288,352).png().toBuffer();
}
await pose('side','right',12);
await pose('near','left',8,true);
await pose('front','down',0,true);
await pose('toe','down',4);
await pose('back','up_left',0,true);
for (const [view,name,frame] of [['profile','profile',0],['sleeve','profile',3],['away','away',0],['short','away_short',0]]) {
  poses[view]=await sharp(path('art/raw/hugo_'+name+'.png')).extract({left:384*frame,top:0,width:384,height:512})
    .resize(264,352).extend({left:12,right:12,background:'#0000'}).png().toBuffer();
}

const svg = (width,height,content) => Buffer.from(`<svg width="${width}" height="${height}"
  xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${content}</svg>`);
const parts = {};
async function cut(name, source, d) {
  const mask=svg(288,352,`<path d="${d}"/>`);
  const seam=svg(288,352,`<path d="${d}" fill="none" stroke="#291c18" stroke-width="2.5"/>`);
  const png = await sharp(poses[source]).composite([
    {input:seam,blend:'atop'}, {input:mask,blend:'dest-in'}
  ]).png().toBuffer();
  const {data,info} = await sharp(png).trim({threshold:1}).png().toBuffer({resolveWithObject:true});
  parts[name]=`<image x="${-info.trimOffsetLeft}" y="${-info.trimOffsetTop}" width="${info.width}" height="${info.height}"
    xlink:href="data:image/png;base64,${data.toString('base64')}"/>`;
}
await cut('near','near','M84 9H155L168 60 167 78 165 91 172 100 177 121 184 149 161 160 148 161 134 165 118 160 108 164 105 170 100 151 110 112 102 89 92 70Z');
await cut('back','back','M70 18H160L179 67 179 103 173 116 188 164 163 186 112 199 107 119 103 104 92 92Z');
await cut('front','front','M100 8H161L178 60 174 94 173 114 185 157 160 161 138 164 104 160 100 148 111 116 90 64Z');
await cut('tie','front','M167 68Q176 66 180 72L189 65 197 80 192 94 181 90 174 95 167 88Z');
await cut('upper','sleeve','M110 109Q111 86 130 90Q142 92 144 110L148 133Q147 151 126 146L116 139Z');
await cut('fore','side','M101 104Q113 96 121 114L115 151Q107 159 95 152L89 139Z');
await cut('fist','sleeve','M171 146Q181 143 192 148L196 152 195 162 188 171 182 168 169 162Z');
// The two-pixel fingers need an ink accent to survive reduction to the
// night camera. Keep the thumb folded across the fingers at the grip.
parts.fist += `<path d="M182 150 Q193 151 194 155 M188 155 L194 158 M187 159 L193 162 M186 163 L190 165"
  stroke="#76402e" stroke-width="1.55" fill="none" stroke-linecap="round"/>
  <path d="M177 151 Q181 146 187 150L190 153 185 155 180 154Z" fill="#d29970"/>
  <path d="M181 154L187 155Q191 155 190 152" stroke="#8e5133" fill="none" stroke-width="1.25"/>`;
await cut('hip','side','M124 165L163 160 179 185 172 202 128 203 116 187Z');
await cut('thigh','side','M121 167Q140 169 143 163L160 162 169 196 170 218Q163 235 135 229L122 192Z');
await cut('calf','side','M133 210Q148 201 165 208L166 235 162 278Q148 282 130 275L128 232Z');
await cut('boot','side','M136 276L164 276 188 302 187 329 126 331 128 295Z');
await cut('toe','toe','M116 277L148 276 151 328H110Z');
await cut('elbow','away','M179 74Q192 72 201 91L218 143 178 148 176 104Z');
await cut('knot','short','M174 74L199 63V100L186 111 173 101Z');
await cut('sole','away','M140 270Q150 262 160 273L171 337H131Z');
await cut('profile','profile','M120 18H215L201 125 181 119 177 187 165 187 111 176 138 121 130 76Z');
await cut('away','away','M96 14H180L193 84 178 112 182 172 104 169 117 113 99 76Z');

const angle=(a,b)=>Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI;
const length=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
function piece(name,source,at,rotation=0,sx=1,sy=Math.abs(sx)) {
  return `<g transform="translate(${at}) rotate(${rotation}) scale(${sx} ${sy}) translate(${-source[0]} ${-source[1]})">${parts[name]}</g>`;
}
function joint(name, a,b, from,to, mirror=1, width=1) {
  const size=Math.max(.31,length(from,to)/length(a,b));
  return `<g transform="translate(${from}) rotate(${angle(from,to)-90}) scale(${mirror*width} ${size}) rotate(${90-angle(a,b)}) translate(${-a[0]} ${-a[1]})">${parts[name]}</g>`;
}

// Forward, height of the boot sole and toe pitch. At 0, 1 and 2 the
// planted sole travels back as far as the hips travel forward. At 5 and
// 11 both boots clear the ground and the upper body rises into the flight.
const gait = [[54,0,-6],[18,0,0],[-18,0,0],[-54,2,14],[-81,12,35],[-95,39,58],
              [-90,68,72],[-66,82,76],[-27,72,58],[16,57,38],[58,42,12],[75,20,-7]];
const headings = [
  ['near', .78,.626], ['near',-.78,.626], ['front',0,1],
  ['back', .78,-.626],['back',-.78,-.626], ['away',0,-1],
  ['profile',1,0],['profile',-1,0]
];
function drawing([view,fx,fy], i, one) {
  const sign=fx<0?-1:1;
  const hipZ=[148,141,139,145,153,158][i%6];
  const project=(f,z,d=0)=>[fx*f-fy*d, .48*(fy*f+fx*d)-z];
  function leg(side) {
    const [reach,lift,roll]=gait[(i+(side===1?0:6))%12];
    const ankleZ=lift+27+13*Math.sin(Math.max(0,roll)*Math.PI/180);
    const h=hipZ-ankleZ, span=Math.hypot(reach,h);
    const bend=Math.sqrt(Math.max(0,66**2-span**2/4))/span;
    const hip=project(0,hipZ,side*13);
    const knee=project(reach/2+h*bend,(hipZ+ankleZ)/2+reach*bend,side*17);
    const ankle=project(reach,ankleZ,side*17);
    const boot = fx===0 ? fy>0 ? piece('toe',[132,294],ankle,0,side)
      : piece('sole',[148,301],ankle,-3*side,side)
      : piece('boot',[149,295],ankle,sign*(roll+13*fy),sign);
    const thigh=joint('thigh',[144,172],[149,218],hip,knee,sign,.95);
    const calf=joint('calf',[148,221],[148,293],knee,ankle,sign);
    return fy>0 ? boot+calf+thigh : thigh+boot+calf;
  }
  // Register each shoulder to its own jacket before applying body lean.
  const [pivot, near, far, mirror, scale]={
    near:[[142,159],[164,81],[103,81],-sign,1],
    back:[[144,182],[108,111],[171,101],-sign,.94],
    front:[[143,161],[107,84],[175,83],1,1],
    away:[[145,165],[177,90],[107,90],1,1],
    profile:[[147,177],[141,104],[166,107],sign,1],
  }[view];
  const tilt=fx*((view==='near'?8:13)+1.8*Math.sin(i*Math.PI/3))+fy*2.7*Math.cos(i*Math.PI/6);
  function arm(side) {
    const pump=side*Math.cos(i*Math.PI/6-.3);
    const anchor=(side===sign ? near : far);
    const dx=(anchor[0]-pivot[0])*mirror*scale,dy=(anchor[1]-pivot[1])*scale;
    const theta=tilt*Math.PI/180;
    const shoulder=[fx+dx*Math.cos(theta)-dy*Math.sin(theta)-fx*4*pump, dx*Math.sin(theta)+dy*Math.cos(theta)-hipZ];
    if (view==='away') {
      // The folded left sleeve is on the viewer's left from behind.
      if (one && side===-1) return piece('knot',[183,82],shoulder,-13*pump,-1);
      return piece('elbow',[184,95],shoulder,side*(3-10*pump),side,.94+.2*pump);
    }
    if (one && side===-1) return piece('tie',[175,79],shoulder,-13*pump,fy<0?-1:1);
    const back=38*pump+7;
    const low=Math.sqrt(Math.max(1,54**2-back*back));
    const elbow=[shoulder[0]-fx*back-fy*side*8, shoulder[1]+low-fy*.41*back];
    const wrist=[elbow[0]+fx*low*.84+fy*side*11,elbow[1]-18+.69*back+fy*low*.21];
    const upper=joint('upper',[126,104],[133,133],shoulder,elbow,sign);
    const fore=joint('fore',[112,114],[104,151],elbow,wrist,sign);
    const hand=piece('fist',[173,155],wrist,angle(elbow,wrist)-(sign>0?16:164),sign);
    return pump>0&&fy>0 ? hand+fore+upper : upper+fore+hand;
  }
  const front=fx===0 ? (i>=3&&i<9?-1:1)*Math.sign(fy) : sign;
  const nearArm=fx===0?-front:front;
  const torso=piece(view,pivot,project(1,hipZ),tilt,mirror*scale,scale);
  const waist=piece('hip',[145,179],project(0,hipZ-6),tilt*.38,.95,1.08);
  const arms = view==='away'
    ? arm(1)+arm(-1)+torso
    : arm(-nearArm)+torso+arm(nearArm);
  return svg(448,448,`<g transform="scale(1.25) translate(179 315)">
    ${leg(-front)}${waist}${leg(front)}${arms}</g>`);
}

const cell=224;
const layers=[];
for(const [heading,way] of headings.entries()) for(const arm of [0,1]) {
  const row=heading*2+arm;
  for(let i=0;i<12;i++){
    const input=await sharp(drawing(way,i,arm)).resize(cell).png().toBuffer();
    layers.push({input,top:row*cell,left:i*cell});
  }
}
const filename=proof ? root+'hero_run.webp' : path('public/assets/sprites/hero_run.webp');
const sheet=sharp({create:{width:12*cell,height:16*cell,channels:4,background:'#0000'}});
const info=await sheet.composite(layers).webp({quality:93,smartSubsample:true,effort:5}).toFile(filename);
console.log(filename,info.width,info.height,info.size);
