import { expect, it, onTestFinished, vi } from 'vitest';
import { moves, route, type Move } from '../src/core/escape';
import { newGame } from '../src/core/game';
import { DANCE } from '../src/core/last-dance';
import { deserialize, serialize } from '../src/core/save';
import type { GameState } from '../src/core/types';
import { setLang } from '../src/engine/i18n';
import { account, labels } from '../src/scenes/escape-story';

const saturday: GameState = { ...newGame(3), day: 7, hoursLeft: 11 };
const packed = ['goodbye', 'load'] as const;
const leonie = [...packed, 'leonie', 'can', 'tracks'] as const;
const marcel = [...packed, 'marcel', 'can', 'tracks', 'siding', 'rush'] as const;

function scene(log: readonly Move[], state = saturday) {
  const r = route(state.hoursLeft, log, state)!;
  return { ...r, text: account(r, log), options: moves(r), labels: labels(r) };
}

it('shows the rescued family as people at the Pines and only recognises them after the grocery meeting', () => {
  const helped = { ...saturday, flags: { 'epic.moonPact': 1 } };
  const known = { ...saturday, flags: { ...helped.flags, 'epic.familySeen': 3 } };
  expect(scene(leonie).text).not.toMatch(/couple|épicerie/);
  expect(scene(leonie).options).not.toContain('packAid');
  const forest = scene(leonie, helped);
  expect(forest.text).toContain('mèche claire');
  expect(forest.text).not.toMatch(/épicerie|loup/);
  expect(forest.labels.packAid).toContain('famille');
  expect(scene(leonie, known).text).toContain('famille de l’épicerie');
  const station = scene([...leonie, 'packAid'], known);
  expect(station.minutes).toBe(forest.minutes + 8);
  expect(station.text).toContain('parents');
});

it('makes the pilot’s question depend on the rescue and keeps the old route clear of the Pines', () => {
  expect(scene([...leonie, 'rescue', 'rush', 'vouch', 'rail']).text).toContain('Ton père est au gué');
  expect(scene([...leonie, 'leave', 'rush', 'pass', 'rail']).text).toContain('Vous avez vu mon père');
  expect(scene(['pack', 'alone', 'tracks', 'rush', 'pass', 'rail']).text).not.toMatch(/père|Pins/);
});

it('pays off the second ticket only if Léonie has ridden in the wagon', () => {
  expect(scene([...leonie, 'rescue', 'rush']).text).not.toContain('Tu devais rester au dépôt');
  const kept = scene([...leonie, 'rescue', 'rush', 'vouch', 'rail', 'cross', 'silence']);
  const left = scene([...leonie, 'leave', 'rush', 'pass', 'rail', 'cross', 'silence']);
  const alone = scene([...packed, 'alone', 'tracks', 'leave', 'rush', 'pass', 'rail', 'cross', 'silence']);
  expect(kept.text).toContain('poinçon');
  expect(left.text).toContain('siège vide');
  expect(alone.text).not.toMatch(/Léonie|ticket/);
});

it('keeps Marcel lucid until nightfall and remembers whether Hugo knew what he was signing', () => {
  const crossing = ['vouch', 'rail', 'cross'] as const;
  expect(scene(marcel).text).not.toContain('Morsure');
  expect(scene([...marcel, 'ledger']).text).toContain('Vendredi, 23 h');
  expect(scene([...marcel, 'ledger', 'drop']).text).toContain('dire au revoir');
  expect(scene([...marcel, ...crossing]).text).toContain('se couche à quelle heure');
  const blind = scene([...marcel, ...crossing, 'silence']);
  const aware = scene([...marcel, 'ledger', ...crossing, 'silence']);
  for (const story of [blind, aware]) {
    expect(story.ending).toBe('cold');
    expect(story.text).toContain('tombée de la nuit');
  }
  expect(blind.text).toContain('Deux trous');
  expect(aware.text).toContain('remercier');
  expect(scene([...marcel, 'vouch', 'stone']).text).toContain('loquet');
});

it('leaves the seats of stopped neighbours empty in the cemetery film', () => {
  const bus = [...marcel, 'vouch', 'wait'] as const;
  const stopped = { ...saturday, flags: { 'stopped.mail': 1, 'stopped.mechanic': 1 } };
  expect(scene(bus).week?.bus).toEqual(['mail', 'mechanic', 'mayor']);
  expect(scene(bus, stopped).week?.bus).toEqual(['mayor']);
  expect(scene(bus, stopped).text).toContain('Marcel aussi');
  expect(scene([...marcel, 'drop', 'wait'], stopped).text).toContain('La Maire monte seule');
});

it('remembers who holds the pink dance ticket on the last bus, including after a reload', () => {
  const solo = [...packed, 'alone', 'tracks', 'leave', 'rush', 'pass', 'wait'] as const;
  const read = { ...saturday, flags: { [DANCE.read]: 4 } };
  const carried = { ...read, flags: { ...read.flags, [DANCE.carried]: 4 } };
  const answered = { ...carried, flags: { ...carried.flags, [DANCE.answered]: 5 } };
  const posted = { ...answered, flags: { ...answered.flags, [DANCE.posted]: 5 } };
  const restored = deserialize(serialize({ ...posted, phase: 'escape', escape: solo }))!;
  expect(scene(solo, read).text).toBe(scene(solo).text);
  expect(scene(solo, carried).text).toContain('Cette fois, la première\u00a0?');
  expect(scene(solo, answered).text).toContain('son «\u00a0Oui\u00a0» dans la poche');
  const reunion = scene(restored.escape!, restored);
  expect(reunion.text).toContain('souliers pleins d’herbe');
  expect(reunion.text).toContain('Ils dansent encore');
  expect(reunion.text).not.toContain('poche');
  const withoutHim = scene(solo, { ...posted, flags: { ...posted.flags, 'stopped.mower': 1 } });
  expect(withoutHim.text).toContain('sa sacoche sur le siège voisin');
  expect(withoutHim.text).not.toMatch(/billet rose|souliers/);
  const withoutHer = scene(solo, { ...posted, flags: { ...posted.flags, 'stopped.mail': 1 } });
  expect(withoutHer.text).toBe(scene(solo).text);
  expect(scene([...marcel, 'vouch', 'wait'], posted).text).toContain('Marcel aussi');
  expect(scene([...leonie, 'rescue', 'rush', 'vouch', 'wait'], posted).text).toContain('Léonie serre la main');
});

it('leaves the fourth tap to Hugo and brings the guitar in after four only on the return', () => {
  const home = { ...saturday, flags: { 'epic.neighbor': 1 } };
  const rehearsed: GameState = { ...home, orchard: 'maimed', flags: { ...home.flags, 'epic.band.mix': 4, 'epic.band.pane': 3 } };
  const ridge = [...leonie, 'rescue', 'rush', 'vouch', 'rail', 'cross', 'silence'] as const;
  expect(scene(['goodbye']).text).toContain('reste noire');
  expect(scene(['goodbye'], home).text).toContain('attend le quatrième');
  expect(scene(ridge).options).toEqual([]);
  expect(scene(ridge, home).text).not.toMatch(/2009|dis-moi qui/);
  expect(scene(ridge, rehearsed).text).toContain('prise 4 de 2009');
  expect(scene(ridge, rehearsed).text).toContain('dis-moi qui');
  expect(scene(ridge, home).labels.turn).toContain('quatrième coup');
  const song = scene([...ridge, 'turn'], rehearsed);
  expect(song.text).toContain('C’est moi, ducon');
  expect(song.text).toContain('deuxième ticket');
  expect(song.text).toContain('sol ouvert');
  expect(song.text).toContain('jusqu’à quatre');
  expect(scene([...ridge, 'stayOut'], rehearsed).text).not.toContain('guitare');
  vi.stubGlobal('document', { documentElement: {} });
  onTestFinished(() => { setLang('fr'); vi.unstubAllGlobals(); });
  setLang('en');
  expect(scene(ridge, rehearsed).text).toContain('take four');
  expect(scene([...ridge, 'turn'], rehearsed).text).toContain('counts to four');
});
