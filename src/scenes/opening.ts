import { STAGE_H, STAGE_W, type App } from '../engine/app';
import './opening.css';

type Shot = 'desk' | 'news' | 'smoke' | 'later';

/** Keep the glass, the post-it and the painted switches on the same transform.
 * Only the controls are typeset in native pixels. The rest of the game gets
 * its ordinary stage (including its original pointer mapping) on exit. */
export function openingFrame(app: App, shot: () => Shot) {
  const stage = app.ui.parentElement;
  function fit() {
    if (!stage) return;
    const w = innerWidth, h = innerHeight;
    const scene = shot();
    const scale = Math.min(w / STAGE_W, h / STAGE_H);
    if (scale >= (matchMedia('(pointer: coarse)').matches ? 1.4 : .85)) {
      clear();
      return;
    }
    const stacked = w < h * 1.16;
    let width = w, height = h;
    if (scene === 'desk') {
      if (stacked) height -= Math.min(h * .65, Math.max(306, Math.min(490, h * .53)));
      else width -= Math.max(218, Math.min(420, w * .39));
    }
    // Never crop the power switch or either end of the news banner.
    const zoom = scene === 'later' ? Math.max(w / STAGE_W, h / STAGE_H)
      : scene === 'smoke' ? Math.min(w / 465, Math.max(w / STAGE_W, h / STAGE_H))
      : Math.min(width / 640, Math.max(width / STAGE_W, height / STAGE_H));
    const centre = scene === 'smoke' ? 510 : 604;
    const x = Math.min(0, Math.max(width - STAGE_W * zoom, width / 2 - centre * zoom));
    // Keep the tube clear of captions, especially on a very short landscape phone.
    const y = scene === 'news' && stacked ? Math.max(0, (height - STAGE_H * zoom) * .28)
      : scene === 'news' ? Math.min(0, (height - STAGE_H * zoom) * .35)
      : (height - STAGE_H * zoom) / 2;
    stage.dataset.opening = scene === 'desk' ? (stacked ? 'below' : 'beside') : scene;
    const style = stage.style;
    style.setProperty('--shot-x', x + 'px');
    style.setProperty('--shot-y', y + 'px');
    style.setProperty('--shot-zoom', String(zoom));
    style.setProperty('--panel-x', (scene === 'desk' && !stacked ? width : 0) + 'px');
    style.setProperty('--panel-y', (scene === 'desk' && stacked ? height : 0) + 'px');
  }
  function clear() {
    if (!stage) return;
    delete stage.dataset.opening;
    for (const name of ['shot-x', 'shot-y', 'shot-zoom', 'panel-x', 'panel-y']) stage.style.removeProperty('--' + name);
  }
  fit();
  if (stage) window.addEventListener('resize', fit);
  return { fit, close() { window.removeEventListener('resize', fit); clear(); } };
}
