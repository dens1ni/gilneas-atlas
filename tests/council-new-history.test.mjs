import test from 'node:test';
import assert from 'node:assert/strict';
import { validateCouncilInfluence, appendInfluenceHistory, editInfluenceHistory } from '../assets/js/council-influence.mjs';
import { upsertCouncilMember } from '../assets/js/royal-council.mjs';
import { normalizeData, saveDraft } from '../assets/js/model.mjs';

const base = () => ({factions:[{id:'house',name:'House'}],nobles:[],locations:[],territories:[],sources:[],royalCouncil:{version:1,influence:{royalists:250,internationalists:50},members:[{id:'h',kind:'faction',refId:'house',party:'royalists',stance:'unknown',advisor:false,active:true,note:'',influence:{party:20,kingdom:10,extra:'keep'}},{id:'legacy',kind:'person',name:'Legacy',party:'neutral',stance:'unknown',advisor:false,active:true,note:''}]},unrelated:{keep:true}});

test('house ratings validate and history records immutable per-field changes', () => {
  const before = base(); const frozen = structuredClone(before);
  const changed = upsertCouncilMember(before, {...before.royalCouncil.members[0],influence:{party:25,kingdom:10,extra:'keep'}});
  changed.royalCouncil.influence.royalists = 240;
  const after = appendInfluenceHistory(before, changed, {reason:'Событие', timestamp:'2026-12-02T00:00:00.000Z'});
  assert.deepEqual(before, frozen);
  assert.deepEqual(after.royalCouncil.members[1], frozen.royalCouncil.members[1]);
  assert.deepEqual(after.unrelated, frozen.unrelated);
  assert.deepEqual(after.royalCouncil.history.map(({kind,targetId,field,oldValue,newValue,reason,timestamp}) => ({kind,targetId,field,oldValue,newValue,reason,timestamp})), [
    {kind:'house',targetId:'h',field:'party',oldValue:20,newValue:25,reason:'Событие',timestamp:'2026-12-02T00:00:00.000Z'},
    {kind:'pool',targetId:'royalists',field:'royalists',oldValue:250,newValue:240,reason:'Событие',timestamp:'2026-12-02T00:00:00.000Z'}]);
  assert.equal(after.royalCouncil.influence.internationalists,50);
  assert.equal(validateCouncilInfluence(after.royalCouncil),true);
});

test('editing history changes only the selected entry and requires valid metadata', () => {
  const before=base(); const changed=structuredClone(before); changed.royalCouncil.members[0].influence.party=55;
  const withHistory=appendInfluenceHistory(before,changed,{reason:'First',timestamp:'2026-12-02T00:00:00.000Z'});
  const original=structuredClone(withHistory); const id=withHistory.royalCouncil.history[0].id;
  const edited=editInfluenceHistory(withHistory,id,{reason:'Corrected',timestamp:'2026-12-03T00:00:00.000Z'});
  assert.equal(edited.royalCouncil.history[0].reason,'Corrected');
  assert.deepEqual(withHistory,original);
  assert.deepEqual(edited.royalCouncil.members,original.royalCouncil.members);
  assert.throws(()=>editInfluenceHistory(withHistory,id,{reason:''}),/причин/i);
  assert.throws(()=>appendInfluenceHistory(before,changed,{reason:'',timestamp:'2026-12-02T00:00:00.000Z'}),/причин/i);
});

test('real normalizer rejects malformed history and house ratings before storage', () => {
  const data=base(); data.version=1; data.meta={width:100,height:100}; data.factions[0].color='#123456'; data.factions[0].parent=null;
  assert.equal(normalizeData(data).royalCouncil.members[0].influence.party,20);
  const writes=[]; const storage={setItem(...args){writes.push(args);}};
  for (const patch of [
    council=>{ council.members[0].influence.party=101; },
    council=>{ council.history={}; },
    council=>{ council.history=[{id:'a',kind:'house',targetId:'h',field:'party',oldValue:20,newValue:30,reason:'',timestamp:'2026-12-02T00:00:00.000Z'}]; },
  ]) {
    const invalid=structuredClone(data); patch(invalid.royalCouncil);
    assert.throws(()=>saveDraft(storage,invalid));
    assert.deepEqual(writes,[]);
  }
});
