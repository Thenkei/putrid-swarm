import { audio } from '../engine/audio';
import { el, putAway } from '../engine/dom';
import './prompt-told.css';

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
export function replacePrompts(layer: HTMLElement, nodes: HTMLElement[], fallback: HTMLElement, showLegend = true): void {
  const active = document.activeElement;
  const id = active instanceof HTMLElement && layer.contains(active) ? active.dataset['promptFocus'] : undefined;
  // One more thing to do, or one less, is no reason for the others to come in again.
  const there = new Set([...layer.children].filter(node => !node.classList.contains('put-away')).map(node => (node as HTMLElement).dataset['promptFocus']));
  for (const node of nodes) node.classList.toggle('stays', there.has(node.dataset['promptFocus']));
  layer.replaceChildren(...nodes);
  if (showLegend) tell(nodes, fallback);
  if (id) (layer.querySelector<HTMLElement>(`[data-prompt-focus="${CSS.escape(id)}"]`) ?? fallback).focus({ preventScroll: true });
}

/** Things to say come and go together: once one is said, or the moment has passed, they dissolve. Others that come meanwhile take their place at once. */
export function replaceAnswers(layer: HTMLElement, nodes: HTMLElement[], fallback: HTMLElement): void {
  if (nodes.length) return replacePrompts(layer, nodes, fallback, false);
  const focused = layer.contains(document.activeElement);
  for (const said of [...layer.children] as HTMLElement[]) if (!said.classList.contains('put-away')) putAway(said);
  if (focused) fallback.focus({ preventScroll: true });
}

/**
 * What the prompts ask for is told at the foot of the film, in the dark under the picture, as the gestures of the
 * house are told at the foot of their scene: on the picture a prompt is only its key, where the thing is, and an
 * answer to give has nothing there at all. Each line of the foot can be pressed like the key it names.
 */
function tell(nodes: readonly HTMLElement[], root: HTMLElement): void {
  let told = root.querySelector<HTMLElement>(':scope > .qte-told');
  if (!told) {
    told = el('div', { class: 'qte-told' });
    // The prompts keep their own names for whoever does not see them: the foot is what they look like.
    told.setAttribute('aria-hidden', 'true');
    root.append(told);
  }
  told.replaceChildren(...nodes.flatMap(node => {
    const what = node.querySelector<HTMLElement>('.what');
    if (!what) return [];
    const words = [...what.childNodes].filter(child => child.nodeType === Node.TEXT_NODE).map(child => child.textContent ?? '').join('').trim();
    const how = what.querySelector('small')?.textContent ?? '';
    const keys = [...node.querySelectorAll('kbd')].map(key => el('kbd', { text: key.textContent ?? '' }));
    const line = el('span', { class: `qte-tell${node.classList.contains('ask') ? ' ask' : ''}` }, [...keys, el('b', { text: words }), how ? el('small', { text: how }) : null]);
    if (node instanceof HTMLButtonElement) {
      line.classList.add('pressable');
      line.addEventListener('pointerdown', event => {
        event.preventDefault();
        node.dispatchEvent(new PointerEvent('pointerdown', { pointerId: event.pointerId, isPrimary: event.isPrimary, button: event.button, bubbles: true, cancelable: true }));
      });
      node.addEventListener('focus', () => line.classList.add('is-focus'));
      node.addEventListener('blur', () => line.classList.remove('is-focus'));
    }
    return [line];
  }));
}
