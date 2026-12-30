// What the painted search scenes are put together from (haul-board.ts, reach-board.ts, ring-board.ts, pin-board.ts): they
// share one frame, and everything in them is placed in its units.

import { svg, type SvgAttrs } from '../engine/svg';
import { prop, type PropName } from './search-props';
import { roomFrame, type Room } from './search-rooms';

const VIEW = { width: 480, height: 168 } as const;

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** The frame itself. A sheet too low for it loses the space above, never the ground. */
export const view = (name: string, children: readonly SVGElement[]): SVGElement =>
  svg('svg', { class: name, viewBox: `0 0 ${VIEW.width} ${VIEW.height}`, preserveAspectRatio: 'xMidYMax slice', 'aria-hidden': 'true' }, children);

export const move = ({ x, y }: Point): string => `translate(${x.toFixed(1)} ${y.toFixed(1)})`;

export const picture = (href: string, x: number, y: number, width: number, height: number): SVGElement =>
  svg('image', { href, x, y, width, height, preserveAspectRatio: 'none' });
export const painted = (name: PropName, x: number, y: number, width: number, height: number): SVGElement => picture(prop(name), x, y, width, height);

/** Shows only what is inside that rectangle: a rod in its sleeve, a drawer in its till, a ring in its window. */
export const within = (x: number, y: number, width: number, height: number, children: readonly SVGElement[]): SVGElement =>
  svg('svg', { x, y, width, height, viewBox: `${x} ${y} ${width} ${height}` }, children);

/** Where in the frame a pointer is. */
export function pointIn(scene: SVGElement, { clientX, clientY }: Pick<PointerEvent, 'clientX' | 'clientY'>): Point {
  const placed = (scene as SVGSVGElement).getScreenCTM();
  return placed ? new DOMPoint(clientX, clientY).matrixTransform(placed.inverse()) : { x: 0, y: 0 };
}

/** The floor of the place, darker so that what is played with stands out. */
export const floor = (ground: PropName): readonly SVGElement[] => [
  svg('image', { href: prop(ground), width: VIEW.width, height: VIEW.height, preserveAspectRatio: 'xMidYMid slice' }),
  svg('rect', { class: 'scene-dusk', width: VIEW.width, height: VIEW.height }),
];
/** The room a scene is set in, darker too, or a piece of its floor while the painting is missing. */
export function setting(room: Room | null, ground: PropName): readonly SVGElement[] {
  if (!room) return floor(ground);
  const { x, y, width, height } = roomFrame(room, VIEW);
  return [
    within(0, 0, VIEW.width, VIEW.height, [picture(room.painting.href, x, y, width, height)]),
    svg('rect', { class: 'scene-dusk scene-room', width: VIEW.width, height: VIEW.height }),
  ];
}
export const shade = (rx: number, ry: number): SVGElement => svg('ellipse', { class: 'scene-shade', rx, ry });

let sticks = 0;
/**
 * A thing drawn in chalk where it will be put down. The ink lines of its own painting are gone over with the stick,
 * its rim as well, and some dust lies between them; the grain of the wood shows through all of it. As a mere pale
 * silhouette it read as a piece of the picture that was missing.
 */
export function inChalk(thing: SVGElement, transform: string): SVGElement {
  const id = `chalk-${++sticks}`;
  const part = (tag: string, attrs: SvgAttrs, children: readonly SVGElement[] = []): SVGElement => svg(tag, attrs, children);
  return svg('g', { class: 'scene-wanted', transform }, [
    svg('filter', { id, x: '-10%', y: '-10%', width: '120%', height: '120%', 'color-interpolation-filters': 'sRGB' }, [
      // Black ink is worth a full stroke, anything lighter than a dark brown none.
      part('feColorMatrix', { in: 'SourceGraphic', type: 'matrix', values: '0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  -1.5 -2.4 -.8 1.5 0', result: 'ink' }),
      part('feMorphology', { in: 'SourceAlpha', operator: 'erode', radius: '.8', result: 'inner' }),
      part('feComposite', { in: 'SourceAlpha', in2: 'inner', operator: 'out', result: 'rim' }),
      part('feMerge', { result: 'lines' }, [part('feMergeNode', { in: 'ink' }), part('feMergeNode', { in: 'rim' })]),
      part('feTurbulence', { type: 'fractalNoise', baseFrequency: '.42 .5', numOctaves: '2', seed: '7', result: 'noise' }),
      part('feDisplacementMap', { in: 'lines', in2: 'noise', scale: '1.6', xChannelSelector: 'R', yChannelSelector: 'G', result: 'drawn' }),
      part('feColorMatrix', { in: 'noise', type: 'matrix', values: '0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 5 0 -1.55', result: 'grain' }),
      part('feComposite', { in: 'drawn', in2: 'grain', operator: 'in', result: 'strokes' }),
      part('feColorMatrix', { in: 'noise', type: 'matrix', values: '0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 2.4 0 0 -1', result: 'smear' }),
      part('feComposite', { in: 'smear', in2: 'SourceAlpha', operator: 'in', result: 'dust' }),
      part('feFlood', { 'flood-color': '#f4ead0', result: 'stick' }),
      part('feComposite', { in: 'stick', in2: 'strokes', operator: 'in', result: 'white' }),
      part('feComposite', { in: 'stick', in2: 'dust', operator: 'arithmetic', k1: '.32', result: 'haze' }),
      part('feMerge', {}, [part('feMergeNode', { in: 'haze' }), part('feMergeNode', { in: 'white' })]),
    ]),
    svg('g', { filter: `url(#${id})` }, [thing]),
  ]);
}
