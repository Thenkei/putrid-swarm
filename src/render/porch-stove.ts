import rigUrl from '../assets/porch-rig.webp';
import { HOUSE_CENTER } from '../core/map';
import { DOOR_OUTWARD, THRESHOLDS, VISIBLE_DOORS } from '../house-layout';
import { depthOf, project, type View } from './projection';

/** The stove with its bottle strapped on: its size in the yard at a zoom of one, where it meets the ground, and the loose end of its hose. */
const ART = { w: 122, h: 220, tall: 58, foot: [66, 211], hose: [3, 117] } as const;
/** It stands at the foot of the wall, to the right of the front steps as the yard shows them: from the door's sill, in yard pixels at a zoom of one. */
const BESIDE = { x: 47, y: 36 } as const;

let painting: HTMLImageElement | undefined;
function porchRig() {
  if (!painting) {
    painting = new Image();
    painting.src = rigUrl;
  }
  return painting;
}

/** Where the stove is in a picture of the yard whose front-door sill is at `sill`: its box, and the end of the hose that hangs from its bottle. */
export function porchStoveAt(sill: { readonly x: number; readonly y: number }, zoom: number) {
  const scale = ART.tall * zoom / ART.h;
  const x = sill.x + BESIDE.x * zoom - ART.foot[0] * scale, y = sill.y + BESIDE.y * zoom - ART.foot[1] * scale;
  return { x, y, w: ART.w * scale, h: ART.h * scale, hose: { x: x + ART.hose[0] * scale, y: y + ART.hose[1] * scale } };
}

/**
 * The stove pushed out on the porch on day 2, where it stays: beside the front door in every picture of the
 * yard that shows that door, by day and by night. Seen from the other side, the house hides it.
 */
export function porchStoveDrawable(ctx: CanvasRenderingContext2D, view: View) {
  if (!VISIBLE_DOORS[view.rot].includes('portail')) return null;
  const sill = THRESHOLDS.portail, [dx, dy] = DOOR_OUTWARD.portail;
  const at = porchStoveAt(project(view, sill.gx, sill.gy), view.zoom);
  // The house is one painting with a depth of its own: what stands against its wall is drawn just in front of it.
  const wall = depthOf(view.rot, HOUSE_CENTER.x, HOUSE_CENTER.y) + 1.34;
  return { depth: Math.max(wall, depthOf(view.rot, sill.gx + dx * .35, sill.gy + dy * .35)), draw: () => {
    const art = porchRig();
    if (!art.complete || !art.naturalWidth) return;
    ctx.save();
    // It stands against the wall: its shade falls on the ground under it and up the plaster to its right, as the barrel's does.
    ctx.fillStyle = '#1a130d70';
    ctx.beginPath(); ctx.ellipse(at.x + at.w * .6, at.y + at.h * .95, at.w * .52, at.h * .075, -.18, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1a130d38';
    ctx.beginPath(); ctx.ellipse(at.x + at.w * .98, at.y + at.h * .68, at.w * .16, at.h * .3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.drawImage(art, at.x, at.y, at.w, at.h);
    ctx.restore();
  } };
}
