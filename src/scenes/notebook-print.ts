import { el, magnified } from '../engine/dom';
import { line as L } from '../engine/i18n';
import { closeSoftly } from '../engine/shade';
import type { EvidencePicture } from './scene-evidence';

/** Enlarge the exact part Hugo saw. Moving around a detail must not reveal the
 * rest of the painting, including clues he hasn't collected yet. */
export function enlargeable(figure: HTMLElement, label: string, crop?: EvidencePicture['crop'], backLabel = L('‹ Carnet', '‹ Notebook')) {
  figure.removeAttribute('role');
  const opener = el('button', { class: 'notebook-loupe', onClick: open });
  opener.setAttribute('aria-label', L('Agrandir · ', 'Enlarge · ') + label);
  opener.setAttribute('aria-haspopup', 'dialog');
  figure.append(opener);

  async function open() {
    const source = figure.querySelector('img, canvas');
    let width: number, height: number;
    if (source instanceof HTMLImageElement) {
      try { await source.decode(); } catch { return; }
      width = source.naturalWidth;
      height = source.naturalHeight;
    } else if (source instanceof HTMLCanvasElement) {
      width = source.width;
      height = source.height;
    } else return;
    if (!opener.isConnected || opener.disabled) return;
    opener.disabled = true;
    const [x,y,w,h] = crop ?? [0,0,1,1];
    const canvas = el('canvas');
    canvas.width = Math.round(width * w);
    canvas.height = Math.round(height * h);
    canvas.getContext('2d')!.drawImage(source, width*x, height*y, width*w, height*h, 0, 0, canvas.width, canvas.height);
    const stage = el('div', { class: 'notebook-detail' }, [canvas]);
    const back = el('button', { text: backLabel, onClick: () => closeSoftly(dialog) });
    const plus = el('button', { text: '+', onClick: () => zoom(level+1) });
    const minus = el('button', { text: '−', onClick: () => zoom(level-1) });
    const fit = el('button', { onClick: () => zoom(1) });
    plus.setAttribute('aria-label', L('Agrandir', 'Zoom in'));
    minus.setAttribute('aria-label', L('Réduire', 'Zoom out'));
    fit.setAttribute('aria-label', L('Voir en entier', 'Fit to screen'));
    const dialog = el('dialog', { class: 'notebook-viewer' }, [stage,
      el('footer', {}, [back, el('span', { text: label }), minus, fit, plus]),
    ]);
    dialog.setAttribute('aria-label', label);
    let level = 1;

    function zoom(next: number, cx = stage.clientWidth/2, cy = stage.clientHeight/2) {
      const px = (stage.scrollLeft + cx - canvas.offsetLeft) / Math.max(1, canvas.offsetWidth);
      const py = (stage.scrollTop + cy - canvas.offsetTop) / Math.max(1, canvas.offsetHeight);
      level = Math.min(3, Math.max(1, next));
      const scale = level * Math.min((stage.clientWidth-18)/canvas.width, (stage.clientHeight-18)/canvas.height);
      canvas.style.width = Math.round(canvas.width * scale) + 'px';
      canvas.style.height = Math.round(canvas.height * scale) + 'px';
      stage.scrollLeft = level === 1 ? 0 : canvas.offsetLeft + canvas.offsetWidth*px - cx;
      stage.scrollTop = level === 1 ? 0 : canvas.offsetTop + canvas.offsetHeight*py - cy;
      minus.disabled = level === 1;
      plus.disabled = level === 3;
      fit.textContent = '×' + level;
      stage.dataset.zoom = String(level);
    }

    let drag: { id: number; x: number; y: number; left: number; top: number } | undefined;
    let moved = false;
    stage.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0) return;
      moved = false;
      if (e.pointerType === 'touch' || level === 1) return;
      stage.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, left: stage.scrollLeft, top: stage.scrollTop };
    });
    stage.addEventListener('pointermove', e => {
      if (!drag || drag.id !== e.pointerId) return;
      const pixel = magnified(stage), dx = (drag.x - e.clientX) / pixel, dy = (drag.y - e.clientY) / pixel;
      if (!moved && Math.hypot(dx,dy) < 4) return;
      moved = true;
      stage.scrollLeft = drag.left + dx;
      stage.scrollTop = drag.top + dy;
    });
    stage.addEventListener('lostpointercapture', () => { drag = undefined; });
    stage.addEventListener('click', e => {
      if (moved) return;
      const rect = stage.getBoundingClientRect(), pixel = magnified(stage);
      zoom(level === 3 ? 1 : level+1, (e.clientX-rect.x) / pixel, (e.clientY-rect.y) / pixel);
    });
    dialog.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === '+' || e.key === '=') zoom(level+1);
      else if (e.key === '-') zoom(level-1);
      else if (e.key === '0') zoom(1);
      else if (e.key === 'ArrowRight') stage.scrollLeft += 70;
      else if (e.key === 'ArrowLeft') stage.scrollLeft -= 70;
      else if (e.key === 'ArrowUp') stage.scrollTop -= 70;
      else if (e.key === 'ArrowDown') stage.scrollTop += 70;
      else return;
      e.preventDefault();
    });
    const observer = new ResizeObserver(() => zoom(level));
    dialog.addEventListener('close', () => {
      observer.disconnect();
      dialog.remove();
      opener.disabled = false;
      opener.focus({ preventScroll: true });
    }, { once: true });
    // Keep the original scene open underneath, including its pause and focus.
    figure.closest('dialog')!.append(dialog);
    dialog.showModal();
    zoom(1);
    observer.observe(stage);
    back.focus();
  }
}
