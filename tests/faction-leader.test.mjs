import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeData, upsertFaction, serializeSnapshot, deserializeSnapshot } from '../assets/js/model.mjs';
import { deriveNobleProfile } from '../assets/js/noble-profile.mjs';
import { removeNoble } from '../assets/js/noble-editor.mjs';

const fixture = () => ({version:1,meta:{width:100,height:100},factions:[{id:'house',name:'Дом',color:'#123456',parent:null,ruler:'Старый правитель'}],nobles:[{id:'noble-exact',name:'Новое имя'}],locations:[],territories:[],sources:[],extension:{x:1}});

test('faction assignment persists exact noble ID without changing legacy ruler or unrelated data', () => {
  const before=normalizeData(fixture()), snapshot=structuredClone(before);
  const result=deserializeSnapshot(serializeSnapshot(upsertFaction(before,{id:'house',leaderId:'noble-exact'})));
  assert.equal(result.factions[0].leaderId,'noble-exact');
  assert.equal(result.factions[0].ruler,'Старый правитель');
  assert.deepEqual(before,snapshot);
  assert.deepEqual(result.extension,snapshot.extension);
  for(const invalid of ['missing',' noble-exact','',42,false,{},[]]) {
    assert.throws(()=>upsertFaction(before,{id:'house',leaderId:invalid}),/лидер|правител/i);
  }
});

test('linked authority follows ID, not stale ruler name, and displays current suzerain name', () => {
  const data=normalizeData(fixture());
  data.factions[0].leaderId='noble-exact';
  data.nobles[0].house='house';
  data.nobles.push({id:'impostor',name:'Старый правитель',house:'house'});
  assert.equal(deriveNobleProfile(data,'noble-exact').isSovereign,true);
  assert.equal(deriveNobleProfile(data,'impostor').isSovereign,false);
  data.factions.push({id:'child',name:'Дочерний дом',color:'#345678',parent:'house',leaderId:'child-person',ruler:'Старое имя'});
  data.nobles.push({id:'child-person',name:'Дочь',house:'child'});
  assert.equal(deriveNobleProfile(data,'child-person').suzerain.ruler,'Новое имя');
});

test('a noble leading a faction cannot be deleted until unassigned', () => {
  const data=normalizeData(fixture());data.factions[0].leaderId='noble-exact';
  assert.throws(()=>removeNoble(data,'noble-exact'),/ссыл/i);
  data.factions[0].leaderId=null;
  assert.equal(removeNoble(data,'noble-exact').nobles.length,0);
});
