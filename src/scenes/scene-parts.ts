// What the painted search scenes are put together from (haul-board.ts, reach-board.ts, ring-board.ts, pin-board.ts): they
// share one frame, and everything in them is placed in its units.

import { svg } from '../engine/svg';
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
