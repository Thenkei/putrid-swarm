import type { MailboxPaper } from '../core/mailbox';
import { MAILBOX } from '../core/map';
import { project, type View } from './projection';

/** The parcel rests beside the post. Its hit target turns with the painting. */
export function parcelPoint(view: View) {
  const post = project(view, MAILBOX.x + .5, MAILBOX.y + .5);
  return { x: post.x + (view.rot ? 18 : -18) * view.zoom, y: post.y - 7 * view.zoom };
}

export function drawParcel(ctx: CanvasRenderingContext2D, view: View): void {
  const p = parcelPoint(view);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(view.zoom, view.zoom);
  ctx.fillStyle = '#28190c88';
  ctx.beginPath();
  ctx.ellipse(1, 8, 19, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#4b2b15';
  ctx.lineJoin = 'round';
  const face = (color: string, corners: [number, number][]) => {
    ctx.beginPath();
    for (const [x, y] of corners) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.stroke();
  };
  face('#b87a3d', [[-16, -5], [2, 1], [2, 13], [-16, 7]]);
  face('#855028', [[2, 1], [16, -5], [16, 7], [2, 13]]);
  face('#dfad68', [[-16, -5], [-2, -11], [16, -5], [2, 1]]);
  ctx.strokeStyle = '#f2d794';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-7, 10); ctx.lineTo(-7, -2); ctx.lineTo(7, -8);
  ctx.moveTo(-9, -8); ctx.lineTo(9, -2); ctx.lineTo(9, 10);
  ctx.stroke();
  ctx.transform(1, .32, 0, 1, -15, -3);
  ctx.fillStyle = '#fff0bd';
  ctx.fillRect(0, 0, 7, 6);
  ctx.fillStyle = '#b43821';
  ctx.fillRect(1, 1, 3, 3);
  ctx.restore();
}

/** The exposed end of the envelope, measured from the painted mailbox post in each view. */
export function mailboxPaper(view: View) {
  const post = project(view, MAILBOX.x + .5, MAILBOX.y + .5);
  return {
    x: post.x + (view.rot ? 5 : -20) * view.zoom,
    y: post.y - 37 * view.zoom,
    width: 21 * view.zoom,
    height: 13 * view.zoom,
  };
}

/** One paper in the slot. The slip is a stamped envelope; her note is a bread bag folded in four, kraft and unstamped, tucked behind it. */
export function drawMailboxPaper(ctx: CanvasRenderingContext2D, view: View, kind: MailboxPaper = 'slip'): void {
  const paper = mailboxPaper(view);
  const bag = kind === 'breadNote';
  ctx.save();
  ctx.translate(paper.x + (view.rot ? paper.width : 0), paper.y);
  ctx.scale(view.rot ? -view.zoom : view.zoom, view.zoom);
  // The bag was there first: it sits a little further in and higher, so both corners show when the slip joins it.
  if (bag) ctx.translate(-3.5, -3);
  ctx.beginPath();
  ctx.moveTo(9, 0);
  ctx.lineTo(21, 2.5);
  ctx.lineTo(13, 13);
  ctx.lineTo(0, 9);
  ctx.closePath();
  const stock = ctx.createLinearGradient(13, 1, 7, 12);
  stock.addColorStop(0, bag ? '#70432a' : '#98764f');
  stock.addColorStop(.42, bag ? '#b88450' : '#d8b576');
  stock.addColorStop(1, bag ? '#d2a363' : '#f4dea9');
  ctx.shadowColor = '#230f08bd';
  ctx.shadowBlur = 1.5 * view.zoom;
  ctx.shadowOffsetY = 2 * view.zoom;
  ctx.fillStyle = stock;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = .85;
  ctx.strokeStyle = bag ? '#5c4326' : '#68543c';
  ctx.stroke();
  ctx.beginPath();
  if (bag) {
    // Folded in four: the two creases.
    ctx.moveTo(4.5, 4.5);
    ctx.lineTo(17, 7.7);
    ctx.moveTo(15, 1.2);
    ctx.lineTo(6.5, 11);
  } else {
    ctx.moveTo(0, 9);
    ctx.lineTo(11, 6);
    ctx.lineTo(13, 13);
  }
  ctx.strokeStyle = bag ? '#8a6a3c' : '#ad9168';
  ctx.stroke();
  if (!bag) {
    ctx.fillStyle = '#963e32';
    ctx.fillRect(14, 4, 3, 2);
  }
  ctx.restore();
}
