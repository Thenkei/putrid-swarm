// What the painted search scenes are put together from (haul-board.ts, reach-board.ts): they share one frame, and
// everything in them is placed in its units.

import { svg } from '../engine/svg';
import { prop, type PropName } from './search-props';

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

/** The floor of the place, darker so that what is played with stands out. */
export const floor = (ground: PropName): readonly SVGElement[] => [
  svg('image', { href: prop(ground), width: VIEW.width, height: VIEW.height, preserveAspectRatio: 'xMidYMid slice' }),
  svg('rect', { class: 'scene-dusk', width: VIEW.width, height: VIEW.height }),
];
export const shade = (rx: number, ry: number): SVGElement => svg('ellipse', { class: 'scene-shade', rx, ry });
