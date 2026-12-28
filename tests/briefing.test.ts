import { expect, it } from 'vitest';
import { newCampaign } from '../src/core/game';
import { NightSim } from '../src/core/night';
import { briefingFor, nightBySector, type SectorCount } from '../src/core/shed';
import { lookoutFor } from '../src/core/radio';
import { approachCounts } from '../src/core/watch';
import { answerIncident, tonightPlan } from '../src/core/week';
import { deserialize, serialize } from '../src/core/save';
import { SECTOR_IDS, type GameState, type SectorId } from '../src/core/types';

const count = (rows: readonly SectorCount[], sector: SectorId, type: string) =>
  rows.find(r => r.sector === sector)?.kinds.find(k => k.type === type)?.count ?? 0;

it.each(['help','keep'] as const)('updates the baker, wire and first wave after choosing %s at the wicket', answer => {
  const state: GameState = { ...newCampaign(83), day: 5, intel: ['tonight'], shed: 'freed',
    flags: { 'week.version': 1, 'week.date.tracks': 5, 'siren:night': 5, 'siren:approach': 2 } };
  const answered = answerIncident(state,'tracks',answer)!;
  const s = deserialize(serialize(answered))!;
  const report = briefingFor(s);
  if (report?.kind !== 'tonight') throw Error('missing baker');
  const sector = answer === 'help' ? 'grange' : 'verger';
  const base = nightBySector(5);
  expect(count(report.sectors,sector,'runner')).toBe(count(base,sector,'runner') + 6);
  expect(count(report.sectors,'portail','runner')).toBe(count(base,'portail','runner') - 6);
  expect(count(report.sectors,'arriere','shambler')).toBe(count(base,'arriere','shambler') - 7);
  expect(count(report.sectors,'verger','shambler')).toBe(count(base,'verger','shambler') + 7);
  const gates = approachCounts(s);
  for (const id of SECTOR_IDS) {
    expect(gates(id,'wire')).toBe(count(report.sectors,id,'runner'));
    expect(gates(id,'chimes')).toBe(count(report.sectors,id,'dog'));
  }
  const sim = new NightSim(5,s.yard,s.seed,null,null,null,null,null,28,s);
  expect(sim.remainingSpawns()).toBe(report.sectors.reduce((n,r)=>n+r.total,0));
  for (let i=0;i<30*30;i++) sim.step(1/30);
  const waves = sim.drainEvents().filter(e=>e.type === 'spawn');
  expect(waves.filter(e=>e.enemy === 'runner').map(e=>e.sector)).toEqual(Array(6).fill(sector));
  expect(waves.filter(e=>e.enemy === 'shambler' && e.sector === 'verger')).toHaveLength(11);
});

it('applies the siren to the heard sectors without filling in the missing radio observations',()=>{
  const base = newCampaign(6);
  const s: GameState = { ...base, day:7, flags:{...base.flags,'siren:night':7,'siren:approach':2},
    radio:{...base.radio,stage:'done',answer:'stay',ending:'trusted',sighted:['verger','arriere'],
      call:{ caller:'ham',secret:false,at:.35,phase:0,news:.6,baker:null }} };
  const reports = lookoutFor(s)!;
  expect(reports.missed).toBe(2);
  expect(reports.rows.map(r=>r.sector).sort()).toEqual(['arriere','verger']);
  expect(count(reports.rows,'verger','shambler')).toBe(6);
  expect(count(reports.rows,'arriere','shambler')).toBe(6);
  expect(tonightPlan(7,s,'portail').siren).toBe('verger');
  expect(tonightPlan(6,s).siren).toBeNull();
  expect(nightBySector(7,{flags:{}})).toEqual(nightBySector(7));
});
