import type { SectorId } from '../core/types';
import { SECTOR_IDS } from '../core/types';
import { el } from '../engine/dom';
import { S } from '../engine/i18n';
import { applyCctv, calmMotion, drawRetune, drawSignalKnock } from '../render/lighting';
import { cameraView, type View } from '../render/projection';

type Paint = (ctx: CanvasRenderingContext2D, view: View) => void;

/** The failing channel uses the yard the player has actually built. Keep one
 * exposure for the tiny screen. Only sample a moving picture while held. */
export function yardCamera(sector: SectorId, paint: Paint) {
  const screen = el('canvas', { class: 'camera-screen' });
  screen.width = 100;
  screen.height = 72;
  const picture = el('canvas');
  picture.width = 640;
  picture.height = 280;
  const view = cameraView(sector, { x: 0, y: 0, w: picture.width, h: picture.height }, .95);
  const channel = 'CAM ' + String(SECTOR_IDS.indexOf(sector) + 1).padStart(2, '0');
  const monitor = el('div', { class: 'yard-monitor' }, [
    picture, el('span', { text: channel + '   /   ' + S().sector[sector] }),
  ]);
  const ctx = picture.getContext('2d');
  const thumb = screen.getContext('2d');
  let last = -Infinity;
  let openedAt: number | null = null;
  let still = false;

  function expose(time: number, open: boolean) {
    if (!ctx) return;
    if (!open && last !== -Infinity && openedAt === null) return;
    const calm = calmMotion();
    if (!open) openedAt = null;
    else if (openedAt === null) openedAt = time;
    else if (calm === still && (calm || time - last < .12)) return;
    still = calm;
    last = time;
    ctx.clearRect(0,0,picture.width,picture.height);
    paint(ctx,view);
    applyCctv(ctx,view,time);
    if (openedAt !== null) {
      // A brief loss of horizontal sync. Never move the surrounding HUD.
      const phase = (time - openedAt) % 4.8;
      drawSignalKnock(ctx,view,phase - 1.15);
      drawRetune(ctx,view,phase - 1.4);
    } else {
      thumb?.drawImage(picture,125,0,390,280,0,0,screen.width,screen.height);
    }
  }
  return { screen, monitor, expose };
}
