import parcelUrl from '../assets/yard-parcel.webp';
import type { MailboxPaper } from '../core/mailbox';
import { MAILBOX } from '../core/map';
import { pictureFor, warmPictures } from '../engine/assets';
import { project, type View } from './projection';
import { contactShadow } from './prop-paint';

/** The parcel rests beside the post. Its hit target turns with the painting. */
export function parcelPoint(view: View) {
  const post = project(view, MAILBOX.x + .5, MAILBOX.y + .5);
  return { x: post.x + (view.rot ? 18 : -18) * view.zoom, y: post.y - 7 * view.zoom };
}

/** To wait for before the yard shows: the parcel is there from the first frame. */
export const warmParcel = (): Promise<void> => warmPictures([parcelUrl]);

export function drawParcel(ctx: CanvasRenderingContext2D, view: View): void {
  const art = pictureFor(parcelUrl);
  if (!art.naturalWidth) return;
  const p = parcelPoint(view), z = view.zoom;
  // Drawn for its light alone (`glowing`, world.ts), it has no shadow on the ground: that would be lit too.
  if (!ctx.shadowBlur) contactShadow(ctx, p.x + 2 * z, p.y + 8 * z, 22 * z, 8 * z, .05, .85);
  // The frame tools/yard-parcel.py paints it in.
  ctx.drawImage(art, p.x - 18 * z, p.y - 13 * z, 36 * z, 28 * z);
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
