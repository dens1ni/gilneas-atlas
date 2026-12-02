import test from 'node:test';
import assert from 'node:assert/strict';
import { updateNoble, removeNoble } from '../assets/js/noble-editor.mjs';
import { deriveNobleProfile } from '../assets/js/noble-profile.mjs';
import { normalizeData, serializeSnapshot, deserializeSnapshot } from '../assets/js/model.mjs';
import fs from 'node:fs';

const snapshot = () => ({ factions:[{id:'house',name:'Дом'}], nobles:[{id:'king',name:'Генн'},{id:'lord',name:'Лорд',extra:{value:7}}], locations:[], sources:[], meta:{other:true} });
test('detached noble update retains unrelated fields and stores a selected overlord and salutation', () => {
  const data=snapshot(); const before=structuredClone(data);
  const result=updateNoble(data,'lord',{name:'Новое имя',house:'house',socialStatus:'Лорд',overlordId:'king',salutation:'Король'});
  assert.deepEqual(data,before);
  assert.deepEqual(result.nobles[1],{id:'lord',name:'Новое имя',house:'house',socialStatus:'Лорд',overlord:{id:'king',name:'Генн',relation:'Король'},extra:{value:7}});
  assert.deepEqual(result.meta,before.meta);
});
test('deletion rejects linked nobles rather than corrupting references', () => {
 const data=snapshot(); data.nobles[1].overlord={id:'king',name:'Генн',relation:'Король'};
 assert.throws(()=>removeNoble(data,'king'), /ссыл/i);assert.equal(data.nobles.length,2);
 const result=removeNoble(data,'lord');assert.deepEqual(result.nobles,[data.nobles[0]]);
});
test('rejects invalid faction, self and missing linked nobles', () => {
 const data=snapshot(); const before=structuredClone(data);
 for(const patch of [{house:'missing'}, {overlordId:'lord'}, {overlordId:'missing'}, {relations:[{nobleId:'missing'}]}]) assert.throws(()=>updateNoble(data,'lord',patch));
 assert.deepEqual(data,before);
});
test('rejects unknown sources and malformed relationship collections', () => {
 const data=snapshot();
 assert.throws(()=>updateNoble(data,'lord',{sources:[987]}),/источник/i);
 assert.throws(()=>updateNoble(data,'lord',{relations:{bad:true}}),/связ/i);
});
test('created noble roundtrips through the real full snapshot serializer', () => {
 const data=normalizeData(JSON.parse(fs.readFileSync(new URL('../assets/data/atlas.json',import.meta.url))));
 const before=structuredClone(data),target=data.nobles.find(n=>n.id==='noble-genn');
 const out=updateNoble(data,null,{name:'Тестовый человек',house:data.factions[0].id,title:'Лорд',overlordId:target.id,salutation:'Король'});
 const result=deserializeSnapshot(serializeSnapshot(out));
 assert.deepEqual(data,before);assert.equal(result.nobles.at(-1).overlord.id,target.id);
 assert.equal(result.nobles.at(-1).overlord.relation,'Король');assert.deepEqual(result.nobles.slice(0,-1),before.nobles);
 assert.deepEqual(result.locations,before.locations);assert.deepEqual(result.royalCouncil,before.royalCouncil);
});
test('profile prefers authored salutation and live linked noble name over inferred faction hierarchy', () => {
 const data=snapshot(); data.factions[0].parent=null; data.nobles[1].house='house';
 data.nobles[1].overlord={id:'king',name:'Старое имя',relation:'Король'};
 assert.equal(deriveNobleProfile(data,'lord').overlordDisplay,'Король Генн');
});
