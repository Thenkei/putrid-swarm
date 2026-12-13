import type { Station, Thought } from '../core/journey';
import { line as L } from '../engine/i18n';
import type { VoiceId } from '../engine/voice';

export const frequency: Record<Station, string> = {
  rock: '96.7',
  dance: '98.4',
  town: '101.2',
  news: '103.5',
  pirate: '107.9',
  off: '—',
};

export function dialName(station: Station) {
  return {
    rock: 'Radio Rock',
    dance: L('Bal musette', 'Accordion Hour'),
    town: L('Radio Mairie', 'Town Hall FM'),
    news: L('Ici Région', 'County News'),
    pirate: L('Sans indicatif', 'Unidentified'),
    off: L('Éteint', 'Off'),
  }[station];
}

export function relay(station: Station, day: number): VoiceId | undefined {
  if (station === 'news') return day <= 2 ? 'vo_cb_news_2' : day <= 4 ? 'vo_cb_news_1' : 'vo_cb_news_3';
  if (station === 'pirate')
    return day < 3
      ? 'vo_cb_ham_call_1'
      : day < 6
        ? 'vo_cb_ham_call_2'
        : day === 6
          ? 'vo_cb_ham_call_3'
          : 'vo_cb_ham_gone';
  if (station === 'town') return day < 3 ? 'vo_cb_baker_1' : day < 5 ? 'vo_cb_baker_2' : 'vo_cb_baker_3';
}

export function bulletin(day: number) {
  if (day <= 2)
    return L(
      '« La mairie rappelle que le stationnement devant le corbillard gêne les départs. »',
      '“Town Hall reminds you that parking in front of the hearse delays departures.”',
    );
  if (day <= 4)
    return L(
      '« Mercredi, à midi, un seul coup de sirène. Prière de ne pas se rassembler. »',
      '“Wednesday at noon, one siren blast. Please do not assemble.”',
    );
  return L(
    '« Le scrutin de dimanche est maintenu. Une seule voix par personne. »',
    '“Sunday’s election will go ahead. One vote per person.”',
  );
}

// A blank first line leaves the opening bars to Hugo humming the waltz.
export const thoughts: Record<Thought, readonly [VoiceId | null, VoiceId?]> = {
  arm: ['vo_fm_arm', 'vo_fm_left'],
  bottle: ['vo_fm_bottle'],
  mail: ['vo_fm_mail', 'vo_fm_slower'],
  camper: ['vo_fm_camper', 'vo_fm_right'],
  sleep: ['vo_fm_sleep'],
  toll: ['vo_fm_toll', 'vo_fm_open'],
  shared: ['vo_fm_shared', 'vo_fm_before'],
  empty: ['vo_fm_empty'],
  drummer: ['vo_fm_drummer', 'vo_fm_chorus'],
  moped: ['vo_fm_moped'],
  dance: [null, 'vo_fm_dance'],
};
