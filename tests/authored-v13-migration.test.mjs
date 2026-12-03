import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {previousPublicationFile, reconcileDraftPublication} from '../assets/js/draft-publication.mjs';
import {factionRulerName, normalizeData} from '../assets/js/model.mjs';
import {reconcileScenarioPublication} from '../assets/js/scenario-publication.mjs';

const read = name => JSON.parse(fs.readFileSync(new URL(`../assets/data/${name}`, import.meta.url), 'utf8'));

test('v13 resolves its own immutable baseline and uses scenario migration', () => {
  const previous = read('publication-v12.json');
  const published = structuredClone(previous);
  published.meta.publicationRevision = 'authored-estates-v13';
  published.factions[0].v13Probe = 'new field';
  assert.equal(previousPublicationFile(previous.meta), 'publication-v12.json');
  assert.equal(previousPublicationFile(published.meta), 'publication-v13.json');
  const result = reconcileDraftPublication(previous, published, previous);
  assert.equal(result.factions[0].v13Probe, 'new field');
  assert.equal(result.meta.publicationRevision, 'authored-estates-v13');
});

test('new canonical houses never bind missing or colliding author nobles', () => {
  const previous = {meta: {publicationRevision: 'authored-estates-v12'}, factions: [], nobles: [], locations: [], sources: []};
  const published = structuredClone(previous);
  published.meta.publicationRevision = 'authored-estates-v13';
  published.factions.push({id: 'house', leaderId: 'cornelius'});
  published.nobles.push({id: 'cornelius', name: 'Canonical', house: 'house'});
  const draft = structuredClone(previous);
  draft.nobles.push({id: 'cornelius', name: 'Author person'});
  const result = reconcileDraftPublication(draft, published, previous);
  assert.deepEqual(result.nobles, draft.nobles);
  assert.equal(result.factions.some(faction => faction.id === 'house'), false);
});

test('v12 custom titles matching an older author seed are not overwritten', () => {
  const previous = {meta: {publicationRevision: 'authored-estates-v12'}, factions: [{id: 'house', title: 'Old'}], nobles: [], locations: [], sources: []};
  const published = structuredClone(previous);
  published.meta.publicationRevision = 'authored-estates-v13';
  published.factions[0].title = 'New';
  const draft = structuredClone(previous);
  draft.factions[0].title = 'Personal';
  const seed = structuredClone(draft);
  const result = reconcileDraftPublication(draft, published, previous, seed);
  assert.equal(result.factions[0].title, 'Personal');
});

test('v12 first adoption ignores obsolete seed presence even with author lineage', () => {
  const previous = {meta: {publicationRevision: 'authored-estates-v12'}, factions: [{id: 'house'}], nobles: [{id: 'leader'}], locations: [{id: 'place', name: 'Place', type: 'town', x: 1, y: 1}], sources: []};
  const published = structuredClone(previous);
  published.meta.publicationRevision = 'authored-estates-v13';
  published.factions[0].leaderId = 'leader';
  const draft = structuredClone(previous);
  const seed = structuredClone(previous);
  seed.factions[0].leaderId = 'leader';
  seed.locations[0].x = 2;
  draft.locations[0].x = 2;
  const result = reconcileDraftPublication(draft, published, previous, seed);
  assert.equal(result.factions[0].leaderId, 'leader');
});

test('v12 real snapshot adopts synthetic leaders, a new noble and changed titles', () => {
  const previous = read('publication-v12.json');
  const published = structuredClone(previous);
  published.meta.publicationRevision = 'authored-estates-v13';
  published.factions.find(f => f.id === 'greymane').leaderId = 'noble-genn';
  published.factions.find(f => f.id === 'crowley').leaderId = 'noble-darius';
  const genn = published.nobles.find(n => n.id === 'noble-genn');
  genn.title = 'Synthetic v13 king title';
  const cornelius = {...structuredClone(genn), id: 'noble-cornelius-v13-test', name: 'Synthetic Cornelius'};
  published.nobles.push(cornelius);
  const draft = normalizeData(previous);
  const input = structuredClone(draft);
  const result = normalizeData(reconcileDraftPublication(draft, published, previous, read('publication-author-v5.json')));
  assert.deepEqual(draft, input);
  assert.deepEqual(result, normalizeData(published));
  assert.deepEqual(reconcileDraftPublication(result, published, published), result);
});

test('v13 preserves custom values and deleted nobles without dangling leader links', () => {
  const previous = read('publication-v12.json');
  const published = structuredClone(previous);
  published.meta.publicationRevision = 'authored-estates-v13';
  published.factions.find(f => f.id === 'greymane').leaderId = 'noble-genn';
  published.factions.find(f => f.id === 'crowley').leaderId = 'noble-darius';
  published.nobles.find(n => n.id === 'noble-genn').title = 'New title';
  published.nobles.find(n => n.id === 'noble-darius').title = 'Another title';
  const draft = structuredClone(previous);
  draft.factions.find(f => f.id === 'greymane').leaderId = null;
  draft.nobles.find(n => n.id === 'noble-genn').title = 'Custom title';
  draft.nobles = draft.nobles.filter(n => n.id !== 'noble-darius');
  const result = reconcileDraftPublication(draft, published, previous, read('publication-author-v5.json'));
  assert.equal(result.factions.find(f => f.id === 'greymane').leaderId, null);
  assert.equal(result.nobles.find(n => n.id === 'noble-genn').title, 'Custom title');
  assert.equal(Object.hasOwn(result.factions.find(f => f.id === 'crowley'), 'leaderId'), false);
  assert.equal(result.nobles.some(n => n.id === 'noble-darius'), false);
  normalizeData(result);
});

test('dependency eligibility reaches a fixed point across houses and nobles', () => {
  const previous = {meta: {publicationRevision: 'authored-estates-v12'}, factions: [], nobles: [], locations: [], sources: []};
  const published = structuredClone(previous);
  published.meta.publicationRevision = 'authored-estates-v13';
  published.factions = [{id: 'house-a', leaderId: 'leader-a'}, {id: 'house-b', leaderId: 'conflict'}];
  published.nobles = [{id: 'leader-a', house: 'house-b'}, {id: 'conflict', house: 'house-b'}];
  const draft = structuredClone(previous);
  draft.nobles.push({id: 'conflict', name: 'Author'});
  const result = reconcileDraftPublication(draft, published, previous);
  assert.deepEqual(result.factions, []);
  assert.deepEqual(result.nobles, draft.nobles);
});

test('deleted existing leaders and titles stay deleted in a future reconciliation', () => {
  const previous = {meta: {publicationRevision: 'authored-estates-v13'}, factions: [{id: 'house', leaderId: 'person'}], nobles: [{id: 'person', title: 'Old'}], locations: [], sources: []};
  const published = structuredClone(previous);
  published.meta.publicationRevision = 'future';
  published.nobles[0].title = 'New';
  const draft = structuredClone(previous);
  delete draft.factions[0].leaderId;
  delete draft.nobles[0].title;
  const result = reconcileScenarioPublication(draft, published, previous);
  assert.equal(Object.hasOwn(result.factions[0], 'leaderId'), false);
  assert.equal(Object.hasOwn(result.nobles[0], 'title'), false);
});

test('leader references preserve literal ids, not lookalikes', () => {
  const previous = {meta: {publicationRevision: 'authored-estates-v12'}, factions: [{id: 'house'}], nobles: [{id: 'Person'}], locations: [], sources: []};
  const published = structuredClone(previous);
  published.meta.publicationRevision = 'authored-estates-v13';
  published.factions[0].leaderId = 'person';
  const result = reconcileDraftPublication(previous, published, previous);
  assert.equal(Object.hasOwn(result.factions[0], 'leaderId'), false);
});

test('startup dispatch fetches the author seed for v13', async () => {
  const app = fs.readFileSync(new URL('../assets/js/app.mjs', import.meta.url), 'utf8');
  const start = app.indexOf('      let authorSeed;');
  const end = app.indexOf('      let next=reconcileDraftPublication', start);
  assert.ok(start >= 0 && end > start);
  const run = new Function('baseline', 'fetch', 'root', `return (async()=>{${app.slice(start, end)}return authorSeed;})();`);
  const requests = [];
  const seed = read('publication-author-v5.json');
  const result = await run({meta:{publicationRevision:'authored-estates-v13'}}, async (url, options) => {
    requests.push({url:String(url), options});
    return {ok:true, json:async()=>seed};
  }, new URL('https://example.org/atlas/'));
  assert.deepEqual(result, seed);
  assert.deepEqual(requests, [{url:'https://example.org/atlas/assets/data/publication-author-v5.json', options:{cache:'no-store'}}]);
});

test('v12 custom ruler survives actual v13 leader adoption', () => {
  const previous = read('publication-v12.json');
  const published = read('publication-v13.json');
  const draft = structuredClone(previous);
  draft.factions.find(f => f.id === 'raft').ruler = 'Особый правитель';
  const result = normalizeData(reconcileDraftPublication(draft, published, previous, read('publication-author-v5.json')));
  const faction = result.factions.find(f => f.id === 'raft');
  assert.equal(factionRulerName(result, faction), 'Особый правитель');
  assert.equal(Object.hasOwn(faction, 'leaderId'), false);
});

test('first leader adoption respects exact legacy ruler presence and values', () => {
  for (const [label, prior, current, adopt] of [
    ['unchanged text', {ruler: 'old'}, {ruler: 'old'}, true],
    ['changed text', {ruler: 'old'}, {ruler: 'custom'}, false],
    ['deleted text', {ruler: 'old'}, {}, false],
    ['cleared text', {ruler: 'old'}, {ruler: ''}, false],
    ['added text', {}, {ruler: 'custom'}, false],
    ['added empty text', {}, {ruler: ''}, false],
    ['both absent', {}, {}, true],
    ['null changed to absent', {ruler: null}, {}, false],
  ]) {
    const previous = {meta: {publicationRevision: 'authored-estates-v12'}, factions: [{id: 'house', ...prior}], nobles: [{id: 'canonical', name: 'Canonical'}], locations: [], sources: []};
    const published = structuredClone(previous);
    published.meta.publicationRevision = 'authored-estates-v13';
    published.factions[0].leaderId = 'canonical';
    published.factions[0].ruler = 'new publication ruler';
    const draft = structuredClone(previous);
    draft.factions[0] = {id: 'house', ...current};
    const input = structuredClone(draft);
    const result = reconcileDraftPublication(draft, published, previous);
    assert.equal(Object.hasOwn(result.factions[0], 'leaderId'), adopt, label);
    if (adopt) assert.equal(result.factions[0].leaderId, 'canonical', label);
    else {
      assert.equal(Object.hasOwn(result.factions[0], 'ruler'), Object.hasOwn(current, 'ruler'), label);
      assert.deepEqual(result.factions[0].ruler, current.ruler, label);
    }
    assert.deepEqual(draft, input, label);
  }
});

test('explicit leader choices win over newly published leader even with custom ruler', () => {
  for (const leaderId of ['personal', null, '']) {
    const previous = {meta: {publicationRevision: 'authored-estates-v12'}, factions: [{id: 'house', ruler: 'old'}], nobles: [{id: 'canonical'}, {id: 'personal'}], locations: [], sources: []};
    const published = structuredClone(previous);
    published.meta.publicationRevision = 'authored-estates-v13';
    published.factions[0].leaderId = 'canonical';
    const draft = structuredClone(previous);
    Object.assign(draft.factions[0], {leaderId, ruler: 'custom'});
    const result = reconcileDraftPublication(draft, published, previous);
    assert.equal(result.factions[0].leaderId, leaderId);
    assert.equal(result.factions[0].ruler, 'custom');
  }
});

test('actual v12 publication migrates to the actual v13 publication', () => {
  const previous = read('publication-v12.json');
  const published = read('publication-v13.json');
  const result = normalizeData(reconcileDraftPublication(normalizeData(previous), published, previous, read('publication-author-v5.json')));
  assert.deepEqual(result, normalizeData(published));
  assert.deepEqual(reconcileDraftPublication(result, published, published), result);
});
