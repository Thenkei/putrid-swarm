import { acquaintance, splitLot, units } from '../core/encounters';
import { RESOURCE_IDS, type Dispute, type Encounter, type GameState, type GroupId, type RivalId } from '../core/types';
import { assetUrl } from '../engine/assets';
import { el } from '../engine/dom';
import guardedCamperUrl from '../assets/camper-guarded.webp';
import plasterUrl from '../assets/dealer-plaster.webp';
import tagUrl from '../assets/dealer-tag.webp';
import washerUrl from '../assets/tin-washer.webp';

// The marks live in the coordinates of the original paintings. All the
// information they illustrate (including the price) remains in the dialogue.
function drawing(view: string, marks: string) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', view);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.innerHTML = marks;
  return svg;
}

type Dab = readonly [x: number, y: number, width: number];

/** Strokes of the brush, closed and to be filled: each is as wide at a dab as that dab says, and lifts as the painter's do. */
function strokes(...lines: readonly (readonly Dab[])[]): string {
  const at = (...n: number[]) => n.map(v => v.toFixed(1)).join(' ');
  return lines.map(dabs => {
    const side = (way: 1 | -1) => dabs.map(([x, y, width], i) => {
      const [ax, ay] = dabs[i - 1] ?? [x, y], [bx, by] = dabs[i + 1] ?? [x, y];
      const reach = way * width / 2 / (Math.hypot(bx - ax, by - ay) || 1);
      return [x - (by - ay) * reach, y + (bx - ax) * reach] as const;
    });
    // One smooth line through every point of a side.
    const along = (points: ReturnType<typeof side>) => points.map((b, i) => {
      const a = points[i - 1];
      if (!a) return at(...b);
      const [x0, y0] = points[i - 2] ?? a, [x3, y3] = points[i + 1] ?? b;
      return 'C' + at(a[0] + (b[0] - x0) / 6, a[1] + (b[1] - y0) / 6, b[0] - (x3 - a[0]) / 6, b[1] - (y3 - a[1]) / 6, ...b);
    }).join('');
    return `<path d="M${along(side(1))}L${along(side(-1).reverse())}Z"/>`;
  }).join('');
}

function portrait(key: string, guarded: boolean, style: string) {
  const img = el('img', { class: style });
  img.alt = '';
  const src = guarded ? guardedCamperUrl : assetUrl(key);
  if (src) img.src = src;
  return img;
}

// Three throws, three washers on the lid of her biscuit tin. When she
// refuses to play there is nothing to rattle. The ticket stays in her bag:
// the lip of the bag hides its foot, and all of it until it is taken out.
function dealer(plays: boolean, fought: boolean) {
  return drawing('0 0 305 360', `
    ${fought ? `<image href="${plasterUrl}" x="-12.5" y="-5" width="25" height="10" transform="translate(199 122) rotate(13)"/>` : ''}
    ${plays ? [[90,237.6],[112.6,246],[136.4,250.6]].map(([x,y]) => `
      <g transform="translate(${x} ${y}) rotate(19) scale(1 .5)">
        <g class="tin-washer"><image href="${washerUrl}" x="-13" y="-13.5" width="26" height="29"/></g>
      </g>`).join('') : ''}
    <clipPath id="dealer-bag"><path d="M150 180H300V262L257 263 254 269 248 276 240 282.4 232 287.4 222 292 212 296 200 299 190 301H150Z"/></clipPath>
    <g clip-path="url(#dealer-bag)">
      <g class="dealer-ticket" transform="rotate(-14 235 282)"><image href="${tagUrl}" x="214" y="224" width="42" height="58"/></g>
    </g>
    <g class="spec-glint" fill="#fffdf0">${strokes(
      [[188,83.6,.5],[184.4,90,3.2],[180.6,96.8,.8]], [[192.6,83.2,.4],[189.4,90,1.5],[186.4,96.4,.4]], [[217.6,81.6,.4],[215.4,85.6,2],[213.8,89.8,.5]])}</g>`);
}

/** The lamp on his chest is lit, inside its own rim. */
const lampGlint = (x: number, y: number, r: number) => `
  <g class="lamp-glint" transform="translate(${x} ${y}) scale(${r})">
    <circle r="2.1" fill="#fff3bd" opacity=".38" filter="blur(.6px)"/>
    <circle r="1" fill="#fff3bd" filter="blur(.1px)"/>
    <circle r=".62" fill="#fffef4" filter="blur(.1px)"/>
  </g>`;

function camper(guarded: boolean) {
  return guarded
    ? drawing('0 0 407 480', lampGlint(241, 264, 10))
    : drawing('0 0 311 360', `
      <path class="camper-ink" d="M173 233l13 7 11 22 17 -16 10 -15 12 1 18 -17"
        stroke="#a42f1b" stroke-width="3.5" pathLength="100"/>
      <circle class="camper-ink" cx="254" cy="215" r="7" stroke="#a42f1b" stroke-width="3"/>
      ${lampGlint(177.4, 203, 8)}`);
}

// The strokes she counts with, written on her sheet: along its top, then down its side.
const TALLY: readonly (readonly Dab[])[] = [
  [[26,52,2],[24.6,60,5],[23,74,4.6],[20.6,88,1.6]], [[40.5,50,1.6],[39.4,61,4.6],[37.6,76,5],[36.4,87,2]],
  [[55.4,53,2.4],[53.6,62,5.2],[52.4,75,4.4],[50,90,1.4]], [[69.6,51,1.8],[68.6,63,4.6],[66.6,77,5],[65.6,88.4,2]],
  [[84,52,2.2],[82,64,5],[81.4,77,4.6],[79,89,1.4]],
];

function committee(toll: number) {
  return drawing('0 0 414 360', `
    <g transform="translate(184.7 215.3) rotate(12) scale(.556)" fill="#3a2a26">
      ${toll <= TALLY.length ? TALLY.slice(0, toll).map(mark => `<g class="toll-mark">${strokes(mark)}</g>`).join('') : ''}
      <g class="toll-stamp" fill="#a13122">${strokes([[38,66,2],[45,75,6],[53,87,7],[57,86,6],[70,70,6.4],[90,50,5.4],[108,36,1.6]])}</g>
    </g>
    <g class="tin-rattle" fill="#fff6dc">${strokes([[332.2,293,.5],[333,296.6,1.4],[330.8,301.3,.5]],
      [[335.8,287.4,.6],[338.7,291.6,1.8],[339,297,2],[337,302.4,1.6],[332.7,307.4,.5]],
      [[342.4,286,.6],[345.4,291.6,1.9],[345.7,298,2.1],[343.3,304.6,1.7],[338.4,310.6,.5]])}</g>`);
}

function van() {
  return drawing('0 0 401 360', `
    <g class="bar-glint" fill="#ffeccb">${strokes([[250.5,253.4,.6],[262,242.4,2.4],[275.6,230,.7]], [[279.4,226.2,.5],[293,213.4,2.6],[307.4,200.4,.8]],
      [[311,197.2,.5],[319,190,2],[327.4,181.6,.6]], [[349.6,158.4,.6],[361,148,2.4],[374.6,134.8,.6]], [[362,125.8,.4],[374,123,1.9],[386,129.6,.5]])}</g>
    <g class="copper-glint" fill="#fff0c4">${strokes([[127.2,279,.6],[120.4,298,2.6],[113,315.6,.8]], [[107.4,277,.5],[105,297,1.6],[103,312,.5]],
      [[165.4,280,.6],[168.4,299,2.6],[172,316,.8]], [[146.6,288,.5],[152.4,303,1.6],[160,317.4,.5]])}</g>
    <g class="clack" fill="#ffeabb">${strokes([[97,313,.8],[91.4,316,2.2],[83.6,319,.6]], [[103,321.6,.8],[100.4,327.6,2.2],[96,334.6,.6]],
      [[114.4,321.6,.8],[117.4,327.4,2.2],[122,334,.6]])}</g>`);
}

export function meetingFigure(who: RivalId | GroupId, state: GameState, arrival: Encounter | null, guarded: boolean) {
  const group = arrival?.kind === 'ambush' ? arrival : null;
  const lead = portrait((group ? 'por_group_' : 'por_rival_') + who, guarded, 'meeting-face');
  const figure = el('span', { class: 'meeting-figure portrait' });
  figure.setAttribute('aria-hidden', 'true');
  // A rival absent from this roadblock (at the refuge, for example)
  // stays absent even if Hugo knows them. Keep this same face on the result.
  if (group?.member) {
    const witness = portrait('por_rival_' + group.member, group.member === 'camper' && group.memberStanding === 'grudge', 'meeting-witness');
    witness.dataset.standing = group.memberStanding;
    figure.append(witness);
  }
  if (!lead.src) return figure;
  const marks = who === 'committee' ? committee(group?.toll ?? 0)
    : who === 'van' ? van() : who === 'camper' ? camper(guarded)
    : dealer(state.encounter?.kind === 'dispute' && state.encounter.plays && state.encounter.stage === 'open', acquaintance(state, who).fought);
  if (who === 'dealer' || who === 'camper') {
    figure.dataset.standing = acquaintance(state, who).standing;
  }
  figure.style.aspectRatio = `${marks.viewBox.baseVal.width} / ${marks.viewBox.baseVal.height}`;
  figure.append(lead, marks);
  if (state.encounter?.kind === 'dispute') {
    const lot = meetingLot(state.encounter);
    if (lot) figure.append(lot);
  }
  return figure;
}

// The physical split must agree with the ledger even for mixed or odd
// lots. Each piece moves back into its place when the pointer leaves.
function meetingLot(dispute: Dispute) {
  const box = assetUrl('icons_crate');
  // The illustration has room for four pairs. Keep the text alone on
  // older/custom saves with a larger lot rather than depicting a subset.
  if (!box || units(dispute.lot) > 8) return null;
  const crate = el('span', { class: 'meeting-lot', style: { backgroundImage: `url("${box}")` } });
  crate.setAttribute('aria-hidden', 'true');
  const split = splitLot(dispute.lot);
  const items = RESOURCE_IDS.flatMap(id => Array.from({ length: dispute.lot[id] ?? 0 }, (_, i) =>
    ({ id, ours: i < (split.yours[id] ?? 0) })));
  items.sort((a,b) => Number(a.ours) - Number(b.ours));
  items.forEach(({ id, ours }, i) => {
    const icon = assetUrl('icons_' + id);
    if (!icon) return;
    const piece = el('img', { data: { piece: id, side: ours ? 'hugo' : 'rival' } });
    piece.src = icon;
    piece.alt = '';
    piece.style.left = `${(i % 2) * 27 + 17 + (i % 3) * 3}%`;
    piece.style.bottom = `${46 + Math.floor(i / 2) * 11 - (i % 2) * 4}%`;
    crate.append(piece);
  });
  return crate;
}

// Both roadside illustrations are 1280 × 853, cropped centrally to the stage.
// The spare track is on the other side of the van from the committee's gate.
// It lights up in its own two ruts, from the road to where they are lost.
const RUTS: Readonly<Record<GroupId, readonly (readonly Dab[])[]>> = {
  van: [
    [[284,384,36],[274,346,32],[267,306,24],[258,276,16],[245,250,12],[231,238,15],[230,228,14],[248,215,11],[282,203,8],[330,194,5],[366,189,2]],
    [[338,382,38],[327,346,34],[314,306,28],[298,274,22],[278,251,18],[268,236,15],[283,220,11],[312,208,8],[346,198,5],[378,191,2]],
  ],
  committee: [
    [[1026,376,26],[1066,356,25],[1112,334,22],[1130,308,19],[1124,276,17],[1104,250,16],[1092,226,14],[1104,206,12],[1136,190,10],[1180,174,8],[1226,160,6],[1274,151,3]],
    [[1120,384,24],[1164,362,26],[1194,334,24],[1200,306,21],[1186,274,18],[1162,246,15],[1150,224,13],[1160,206,11],[1188,190,9],[1226,175,7],[1274,163,3]],
  ],
};

export function roadGesture(group: GroupId, plate: string) {
  const layer = el('span', { class: 'meeting-road' });
  layer.setAttribute('aria-hidden', 'true');
  const painting = assetUrl(plate);
  layer.append(drawing('0 66.5 1280 720', `
    ${painting ? `
      <mask id="road-ruts"><g fill="#fff" filter="blur(3px)">${strokes(...RUTS[group])}</g></mask>
      <g class="meeting-track"><image href="${painting}" width="1280" height="853" mask="url(#road-ruts)"/></g>` : ''}
    ${group === 'van' ? `
      <g class="van-light" fill="#fff3bd">
        <ellipse cx="900" cy="346" rx="26" ry="24" opacity=".42" filter="blur(7px)"/>
        <path d="M891.6 339.4L896 338 896.2 357 891.8 358.6Z" opacity=".55" filter="blur(.7px)"/>
        <path d="M898 337.4L904.4 334.2 905.4 348.6 899.6 357.4 897.6 352Z" filter="blur(.7px)"/>
        <path d="M899.4 339.6L903.4 337.4 903.8 347.6 900 353Z" fill="#fffef2" filter="blur(.7px)"/>
      </g>` : ''}`));
  return layer;
}
