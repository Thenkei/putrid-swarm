import { acquaintance, splitLot, units } from '../core/encounters';
import { RESOURCE_IDS, type Dispute, type Encounter, type GameState, type GroupId, type RivalId } from '../core/types';
import { assetUrl } from '../engine/assets';
import { el } from '../engine/dom';
import guardedCamperUrl from '../assets/camper-guarded.webp';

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

function portrait(key: string, guarded: boolean, style: string) {
  const img = el('img', { class: style });
  img.alt = '';
  const src = guarded ? guardedCamperUrl : assetUrl(key);
  if (src) img.src = src;
  return img;
}

// Three throws, three washers on the lid of her biscuit tin. When she
// refuses to play there is nothing to rattle. The ticket stays in her bag.
function dealer(plays: boolean, fought: boolean) {
  return drawing('0 0 305 360', `
    ${fought ? `<g transform="translate(178 110) rotate(-23)">
      <rect x="-12" y="-4" width="24" height="8" rx="3" fill="#e1ae78" stroke="#7d4025"/>
      <path d="M-5 -3V3M5 -3V3" stroke="#a56f48"/>
    </g>` : ''}
    ${plays ? [[91,239],[113,245],[136,251]].map(([x,y]) => `
      <g transform="translate(${x} ${y}) rotate(19) scale(1 .52)">
        <g class="tin-washer">
          <circle cy="3" r="8" stroke="#432411" stroke-width="8"/>
          <circle r="8" stroke="#402816" stroke-width="8"/>
          <circle r="8" stroke="#9e8c75" stroke-width="5"/>
          <path d="M-9 0A9 9 0 0 1 4 -8" stroke="#ffedc5" stroke-width="3"/>
        </g>
      </g>`).join('') : ''}
    <g class="dealer-ticket" transform="rotate(-16 233 281)" stroke="#4d2814" stroke-width="2">
      <path d="M216 279V232L224 223H250V276Q231 280 216 279" fill="#efd398"/>
      <circle cx="224" cy="232" r="3" fill="#815b36"/>
      <path d="M222 249H241M221 254H235M223 259H239M222 267H243"/>
    </g>
    <path class="spec-glint" d="M179 86L175 92M188 84L181 94M210 78L207 83" stroke="#fff4c8" stroke-width="3"/>`);
}

function camper(guarded: boolean) {
  return guarded
    ? drawing('0 0 407 480', '<path class="lamp-glint" d="M232 257Q243 245 252 256" stroke="#fff4cc" stroke-width="5"/>')
    : drawing('0 0 311 360', `
      <path class="camper-ink" d="M173 233l13 7 11 22 17 -16 10 -15 12 1 18 -17"
        stroke="#a42f1b" stroke-width="3.5" pathLength="100"/>
      <circle class="camper-ink" cx="254" cy="215" r="7" stroke="#a42f1b" stroke-width="3"/>
      <path class="lamp-glint" d="M169 200Q175 191 183 199" stroke="#fff4cc" stroke-width="4"/>`);
}

function committee(toll: number) {
  return drawing('0 0 414 360', `
    <g transform="translate(189 225) rotate(12)">
      <path d="M-2 0H63L62 46L46 58H-2Z" fill="#dcc090" stroke="#5b381d" stroke-width="2"/>
      <path d="M2 9H55M1 14H43M0 42H55" stroke="#96683f" stroke-width="2"/>
      ${Array.from({ length: toll <= 5 ? toll : 0 }, (_, i) =>
        `<path class="toll-mark" d="M${9+i*9} 21l-3 15" stroke="#4f3020" stroke-width="4"/>`).join('')}
      <path class="toll-stamp" d="M10 33L20 41L48 13" stroke="#a13122" stroke-width="6"/>
    </g>
    <path class="tin-rattle" d="M341 283Q350 299 340 311M352 276Q365 298 350 319"
      stroke="#fff2cb" stroke-width="3"/>`);
}

function van() {
  return drawing('0 0 401 360', `
    <path class="bar-glint" d="M250 253L330 178M360 146L378 131" stroke="#ffdeb3" stroke-width="4"/>
    <path class="copper-glint" d="M111 275L104 314M151 288L167 321M119 310L129 297" stroke="#ffe0a6" stroke-width="4"/>
    <path class="clack" d="M90 318L77 324M99 328L94 343M115 328L123 339" stroke="#f6db9d" stroke-width="4"/>`);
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
export function roadGesture(group: GroupId) {
  const layer = el('span', { class: 'meeting-road' });
  layer.setAttribute('aria-hidden', 'true');
  const path = group === 'van' ? 'M316 393C283 309 182 305 235 241S356 207 356 139'
    : 'M1063 382C1128 303 1045 294 1108 235S1198 168 1266 160';
  layer.append(drawing('0 66.5 1280 720', `
    <g class="meeting-track" stroke-dasharray="6 14">
      <path d="${path}" stroke="#603515" stroke-width="8"/>
      <path d="${path}" stroke="#f6d393" stroke-width="4"/>
    </g>
    ${group === 'van' ? `
      <g class="van-light" fill="#fff5c3">
        <ellipse cx="898" cy="346" rx="8" ry="12"/>
        <ellipse cx="898" cy="346" rx="24" ry="24" opacity=".42" filter="blur(7px)"/>
      </g>` : ''}`));
  return layer;
}
