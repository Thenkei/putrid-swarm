import { audio } from '../engine/audio';
import { el } from '../engine/dom';

/** Capture held gestures on the layer because advancing the scene replaces its prompt buttons. */
export function promptLayer(stopHolding: () => void): HTMLElement {
  const layer = el('div', { class: 'qte-layer' });
  const release = (event: PointerEvent) => {
    if (event.target === layer) stopHolding();
  };
  layer.addEventListener('pointerup', release);
  layer.addEventListener('pointercancel', release);
  layer.addEventListener('lostpointercapture', release);
  return layer;
}

export function bindPromptButton(button: HTMLButtonElement, layer: HTMLElement, id: string, hold: boolean, press: (key?: string) => void): void {
  button.dataset['promptFocus'] = id;
  button.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    audio.unlock();
    if (hold) layer.setPointerCapture(event.pointerId);
    // No focus here: a focused prompt takes Space and Enter for itself (below), and those are the scene's
    // own keys for whoever plays with the pointer. Only a prompt reached by Tab answers to them.
    press();
  });
  button.addEventListener('keydown', event => {
    if (event.code !== 'Enter' && event.code !== 'Space') return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) {
      audio.unlock();
      press(event.code);
    }
  });
  if (!hold) button.addEventListener('click', event => {
    if (event.detail === 0) {
      audio.unlock();
      press();
    }
  });
}

/** Timed scenes can replace their controls between a press and its release. */
export function replacePrompts(layer: HTMLElement, nodes: HTMLElement[], fallback: HTMLElement): void {
  const active = document.activeElement;
  const id = active instanceof HTMLElement && layer.contains(active) ? active.dataset['promptFocus'] : undefined;
  layer.replaceChildren(...nodes);
  if (id) (layer.querySelector<HTMLElement>(`[data-prompt-focus="${CSS.escape(id)}"]`) ?? fallback).focus({ preventScroll: true });
}
