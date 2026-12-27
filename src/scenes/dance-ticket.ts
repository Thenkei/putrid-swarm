import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import { danceStage } from '../core/last-dance';
import { neighborsStopped } from '../core/game';
import type { GameState } from '../core/types';

export const danceInvite = () => L('Cette fois, la première ?', 'The first dance this time?');
export const danceAnswer = () => L('Oui. Même si vous me marchez sur les pieds.', 'Yes. Even if you step on my toes.');

/** The last few seconds of the concert. Leave the audience unnamed if either of them fell. */
export function danceCoda(state: GameState, finished: boolean): string | null {
  const stage = danceStage(state);
  if (stage !== 'answered' && stage !== 'posted') return null;
  if (!finished) return L('Le moteur se tait. Tu lui avais promis de jouer jusqu’au bout.',
    'The engine cuts out. You promised her you’d play the whole song.');
  if (stage === 'answered') return L('Tu as tenu jusqu’à la dernière note. Contre ton cœur, le billet que tu n’as jamais posté.',
    'You made it to the last note. Against your heart, the ticket you never posted.');
  const fallen = neighborsStopped(state);
  if (fallen.includes('mail') || fallen.includes('mower')) return L(
    'Tu laisses sonner la dernière note. Les deux pas qu’elle t’a appris au guichet te reviennent.',
    'You let the last note ring. You remember the two steps she taught you at the counter.');
  return L('Ils avancent tous. Sauf deux, qui tournent encore. Il baisse les yeux pour ne pas lui marcher sur les pieds.',
    'They all close in except two, still turning together. He keeps looking down, careful not to step on her toes.');
}

/** One flower sketched in the margin. The writing on the reverse is in the carrier's blue ink. */
export function danceTicket(answer = false) {
  const daisy = el('span', { class: 'ticket-daisy' }, Array.from({ length: 14 }, (_, i) =>
    el('i', { style: { transform: 'rotate(' + (i * 360 / 14) + 'deg)' } })));
  daisy.setAttribute('aria-hidden', 'true');
  return el('div', { class: 'pink-stub' + (answer ? ' answered' : '') }, [
    el('div', { class: 'stub-edge', text: L('Grand bal', 'Village dance') }),
    el('div', { class: 'stub-body' }, [
      el('b', { text: L('Samedi · 21 h', 'Saturday · 9 pm') }),
      el('em', { text: answer ? danceAnswer() : danceInvite() }),
      answer ? el('span', { text: L('Salle des fêtes', 'Village hall') })
        : el('span', {}, [L('Tournée ', 'Round '), el('b', { class:'round-b', text:'B' })]),
    ]),
    daisy,
  ]);
}
