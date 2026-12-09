import { describe, expect, it } from 'vitest';
import { BOSS_NIGHT, LOCATIONS } from '../src/core/data/locations';
import { mailDayNote, mowerGoneNote, neighborDay } from '../src/core/neighbor-day';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';
import { scavengeEn } from '../src/i18n/scavenge-en';
import { scavengeFr } from '../src/i18n/scavenge-fr';

/** Everything the game writes, the recorded lines left out: their words cannot change. */
const written = (table: typeof fr): string => JSON.stringify(table, (key, value) => (key === 'voice' ? undefined : value));

describe('the mail carrier by name', () => {
  it('is la Factrice wherever a character is named: by day, on the banner, on her card, when she falls', () => {
    for (const table of [fr, en]) expect(table.enemy.mail).toBe(table.neighbor.mail.name);
    expect(fr.enemy.mail).toBe('La Factrice');
    expect(written(fr)).not.toContain('La Dernière Tournée');
    expect(written(en)).not.toContain('The Last Round');
  });

  it('says on her card that she waits for something at the gate, and not what comes of it', () => {
    expect(fr.neighbor.mail.boss).toContain('Au portail, après ses deux coups, elle attend quelque chose de vous.');
    expect(en.neighbor.mail.boss).toContain('she waits for something from you');
    expect(fr.neighbor.mail.boss).not.toMatch(/lettre|recommandé|pli|signature/i);
    expect(en.neighbor.mail.boss).not.toMatch(/letter|registered|signature/i);
  });
});

describe('the mail carrier’s days at the counter', () => {
  it('has a note of her own on each day before her last, and none outside them', () => {
    expect(LOCATIONS.post.unlockDay).toBe(2);
    expect([2, 3, 4].map(mailDayNote)).toEqual(['day2', 'day3', 'day4']);
    for (const day of [0, 1, BOSS_NIGHT.mail, 6, 7]) expect(mailDayNote(day)).toBeNull();
    // Her last day keeps the line every neighbour has for it.
    expect(neighborDay('mail', BOSS_NIGHT.mail).note).toBe('lastDay');
  });

  it('places the player at stop 13, after stop 12, and keeps the registered letter for the gate', () => {
    expect(fr.neighbor.mail.dayNote.day2).toContain('“13. Fenêtres clouées. Boîte accessible.”');
    expect(fr.neighbor.mail.dayNote.day3).toContain('arrêt 12');
    expect(fr.neighbor.mail.dayNote.day3).toContain('“Remis au voisin.”');
    expect(fr.neighbor.mail.dayNote.day4).toContain('“Pas au guichet. Au portail, en main propre.”');
    expect(fr.registeredLetter.notice).toContain('Tournée B, arrêt 13 et dernier.');
    // The sentence the notice is kept for stays whole. The narration says « tu » there, like the lines the slip has under it (tests/delivery-slip.test.ts).
    expect(fr.registeredLetter.notice.startsWith('La pluie a effacé le nom de l’expéditeur. Le tien est encore lisible.')).toBe(true);
    for (const key of ['day2', 'day3', 'day4'] as const) expect(en.neighbor.mail.dayNote[key].length).toBeGreaterThan(0);
    expect(en.registeredLetter.notice).toContain('stop 13');
  });
});

describe('who wrote the registered letter', () => {
  it('shows the Mower’s strip the morning after his night, and the two receipts from the next day on', () => {
    expect(mowerGoneNote(BOSS_NIGHT.mower + 1)).toBe('goneNextDay');
    for (let day = BOSS_NIGHT.mower + 2; day <= 7; day++) expect(mowerGoneNote(day)).toBe('gone');
    expect(fr.neighbor.mower.goneNextDay).toContain('file droit vers le chemin du lavoir');
    expect(fr.neighbor.mower.gone).toContain('deux accusés de réception signés de votre main');
    for (const key of ['goneNextDay', 'gone'] as const) {
      expect(fr.neighbor.mower[key].startsWith('La tondeuse n’est plus à sa place. Le rectangle propre sur le sol, si.')).toBe(true);
      expect(en.neighbor.mower[key].startsWith('The mower is no longer in its place.')).toBe(true);
    }
  });

  it('leaves him an edge to finish at the player’s, and two complaints in the town hall register', () => {
    expect(fr.neighbor.mower.escaped).toBe('Le Tondeur est reparti à l’aube. Il lui restait une bordure à finir : la vôtre.');
    expect(JSON.stringify(scavengeFr)).toContain('le registre des réclamations. Votre nom y figure deux fois, pour la tondeuse.');
    expect(JSON.stringify(scavengeEn)).toContain('Your name is in it twice, for the mower.');
  });

  it('keeps the letter itself as it is painted in the last scene: the hour, the third complaint, the signature', () => {
    expect(fr.registeredLetter.complaint).toContain('dimanche à 7 h 12');
    expect(fr.registeredLetter.complaint).toContain('troisième et dernière réclamation');
    expect(fr.registeredLetter.complaint.endsWith('Votre voisin.')).toBe(true);
  });
});

describe('the building at the bottom of the garden', () => {
  it('is a remise in everything the game narrates; what a character says keeps the recording’s cabane', () => {
    const { voice: _voice, radio, ...text } = fr;
    const { answer, ...radioText } = radio;
    expect(JSON.stringify(text)).not.toMatch(/cabane/i);
    expect(JSON.stringify(radioText)).not.toMatch(/cabane/i);
    // The answer button is Hugo's own sentence: it quotes what he is then heard to say.
    const quoted = Object.entries(answer).filter(([, line]) => /cabane/i.test(line)).map(([id]) => id);
    expect(quoted).toEqual(['shed']);
    expect(answer.shed).toMatch(/^«\s*Venez, mais dans la cabane\s*»$/);
    expect(fr.voice.vo_radio_camper_owes_shed).toContain('dans la cabane');
    expect(fr.radio.said.camper_owes.shed).toContain('dans la remise');
    expect(fr.radio.follow.guest).toContain('dans la remise');
    expect(fr.shed.title).toBe('La remise');
    expect(fr.chapter.shed.go).toBe('Aller à la remise');
    const recorded = Object.entries(fr.voice).filter(([, line]) => /cabane/i.test(line)).map(([id]) => id);
    expect(recorded.sort()).toEqual(['vo_cb_camper_owes_re_shed', 'vo_radio_camper_owes_shed']);
    // The Mower's place keeps its own word.
    expect(fr.location.shed.name).toBe('Le cabanon du Tondeur');
  });

  it('says in the morning how he got shut in and how the chain went on', () => {
    expect(fr.chapter.shed.note).toContain('La porte a claqué derrière lui et le loquet est retombé.');
    expect(fr.chapter.shed.note).toContain('Tu lui as passé le fer à la cheville');
    expect(fr.chapter.shed.note).not.toMatch(/boulanger|pétri|farine/i);
    // The latch dropping is heard that night too, since the morning of day 4 may have left it up (tests/bread-bags.test.ts).
    expect(fr.night.shedDoor).toBe('{sector} · La porte de la remise claque. Le loquet retombe.');
    expect(en.night.shedDoor).toContain('{sector}');
  });
});
