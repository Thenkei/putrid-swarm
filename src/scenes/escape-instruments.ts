import { CB, PUMP, type EscapeGear } from '../core/escape';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import './escape-instruments.css';

type Adjust = (gear: EscapeGear) => void;

export function fuelPump(fill: HTMLButtonElement, oneArm: boolean, start: number, save: Adjust) {
  const { target, max } = PUMP;
  const stroke = oneArm ? 2 : 3;
  const name = L('Pomper +', 'Pump +') + stroke;
  const needle = el('i');
  const dial = el('div', { class: 'fuel-dial' }, [needle]);
  dial.setAttribute('aria-hidden', 'true');
  const value = el('b');
  const hint = el('span');
  const status = el('output', {}, [value, hint]);
  status.setAttribute('aria-atomic', 'true');
  const handle = el('button', { text: name, onClick: () => adjust(stroke) });
  const valve = el('button', { text: L('Purger −1', 'Bleed −1'), onClick: () => adjust(-1) });
  const panel = el('div', { class: 'escape-pump' }, [dial, status, handle, valve]);
  const tag = el('span');
  const pump = el('button', { class: 'fuel-handle', onClick: () => {
    adjust(stroke);
    panel.scrollIntoView({ block: 'nearest' });
  } }, [tag]);

  let pressure = start;
  function adjust(delta: number) {
    pressure = Math.min(max, Math.max(0, pressure + delta));
    const primed = pressure === target;
    fill.disabled = !primed;
    handle.disabled = pump.disabled = primed || pressure === max;
    valve.disabled = primed || !pressure;
    const state = primed ? 'ready' : pressure > target ? 'high' : 'low';
    pump.dataset.state = panel.dataset.state = state;
    needle.style.transform = 'rotate(' + ((pressure - 4) * 18) + 'deg)';
    value.textContent = pressure + ' / ' + target + ' bar';
    hint.textContent = primed ? L('Pompe amorcée', 'Pump primed')
      : pressure > target ? L('Purger ', 'Bleed ') + (pressure - target) + ' bar'
      : L('Monter à 5 bar', 'Raise to 5 bar');
    tag.textContent = primed ? '✓ 5 bar' : pressure ? pressure + ' bar' : '+' + stroke + ' bar';
    pump.setAttribute('aria-label', name + ' · ' + value.textContent + ' · ' + hint.textContent);
    if (!delta) return;
    audio.play(delta > 0 ? 'fuel_stroke' : 'fuel_valve', 1, .84 + pressure * .05);
    if (primed) audio.play('fuel_prime');
    save({ pressure });
  }
  adjust(0);
  return { panel, pump };
}

export function receipt(channel: number) {
  const line = el('b'), note = el('span'), flip = el('small');
  const paper = el('button', { class: 'fuel-receipt' }, [line, note, flip]);
  // The initial two-minute action has already turned it over. Looking again is free.
  const show = (back: boolean) => {
    paper.dataset.side = back ? 'back' : 'front';
    line.textContent = back ? L('Bac du convoi · 11 h', 'Convoy ferry · 11 am')
      : L('Chez Fernand · Sam. 06:12', 'Fernand’s · Sat. 06:12');
    note.textContent = back ? 'CB  ' + channel : L('GAZOLE    84 L', 'DIESEL    84 L');
    flip.textContent = back ? L('↻ Recto', '↻ Front') : L('↻ Verso', '↻ Back');
  };
  show(true);
  paper.onclick = () => {
    show(paper.dataset.side !== 'back');
    audio.play('probe_feel', .38);
  };
  return paper;
}

export function receiver(channel: number, conductor: boolean, ticket: boolean, start: number, save: Adjust) {
  const readout = el('b');
  const message = el('div');
  message.setAttribute('aria-live', 'polite');
  const tuner = el('input');
  tuner.type = 'range';
  tuner.min = String(CB.first);
  tuner.max = String(CB.last);
  tuner.setAttribute('aria-label', L('Canal CB', 'CB channel'));
  const tune = (dial: number, sound: boolean) => {
    tuner.value = String(dial);
    const locked = dial === channel;
    readout.textContent = 'CB  ' + dial;
    readout.classList.toggle('tuned', locked);
    message.textContent = locked
      ? L('« Au bruit du train, descendez sous les rails. Ignorez la voix qui dit bienvenue. »',
        '“When you hear the train, go down under the tracks. Ignore the voice saying welcome.”')
      : conductor ? L('Léonie montre son ticket. « Essaie le ', 'Léonie points at her ticket. “Try channel ') + channel + L('. »', '.”')
      : ticket ? L('Du souffle. Le canal est au dos du ticket.', 'Static. The channel is on the back of the receipt.')
      : L('Du souffle. Balayer les canaux de 12 à 24.', 'Static. Scan channels 12 to 24.');
    if (sound) audio.play(locked ? 'radio_squelch' : 'radio_knob', locked ? .5 : .32);
  };
  const commit = () => save({ dial: tuner.valueAsNumber });
  tuner.oninput = () => tune(tuner.valueAsNumber, true);
  tuner.onchange = commit;
  const knob = (n: number) => {
    const b = el('button', { text: n < 0 ? '−' : '+', onClick: () => {
      const next = tuner.valueAsNumber + n;
      tune(next < CB.first ? CB.last : next > CB.last ? CB.first : next, true);
      commit();
    } });
    b.setAttribute('aria-label', n < 0 ? L('Canal précédent', 'Previous channel') : L('Canal suivant', 'Next channel'));
    return b;
  };
  tune(start, false);
  return el('div', { class: 'escape-cb' }, [knob(-1), readout, knob(1), tuner, message]);
}
