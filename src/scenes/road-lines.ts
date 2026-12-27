import { dayPeriod } from '../core/day-rhythm';
import type { Station, Thought } from '../core/journey';
import { SHED_TIME } from '../core/shed-time';
import type { GameState, ShedChapter } from '../core/types';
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

type Broadcast = Pick<GameState, 'day' | 'hoursLeft' | 'radio' | 'shed'>;

export function relay(station: Station, { day, hoursLeft, radio, shed }: Broadcast): VoiceId | undefined {
  if (station === 'news') return day <= 2 ? 'vo_cb_news_2' : day <= 4 ? 'vo_cb_news_1' : 'vo_cb_news_3';
  if (station === 'pirate') {
    // “It was only the wind” belongs to a call that went unanswered.
    if (radio.call?.caller === 'ham' && radio.answer) return;
    return day < 3
      ? 'vo_cb_ham_call_1'
      : day < 6
        ? 'vo_cb_ham_call_2'
        : day === 6
          ? 'vo_cb_ham_call_3'
          : 'vo_cb_ham_gone';
  }
  // The same man as on Saturday's CB. He can resume his round only if Hugo let him go.
  if (station === 'town' && day > SHED_TIME.night && shed === 'freed') {
    const period = dayPeriod(hoursLeft);
    if (period === 'early' || period === 'morning') return 'vo_cb_baker_1';
    return period === 'noon' ? 'vo_cb_baker_2' : 'vo_cb_baker_3';
  }
}

/** Hugo, after the village bell. No word about the shed before Thursday. */
export function missingRound(shed: ShedChapter) {
  if (shed === 'chained')
    return L('C’est l’heure du boulanger. Même ici, j’entends sa chaîne.', 'The baker’s slot. Even here I can hear his chain.');
  if (shed === 'finished' || shed === 'emptied')
    return L('C’est l’heure du boulanger. J’ai monté le son. Quel con.', 'The baker’s slot. I turned the volume up. Idiot.');
  return L('D’habitude, après la cloche, le boulanger annonce sa tournée.', 'Usually, after the bell, the baker calls out his round.');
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
