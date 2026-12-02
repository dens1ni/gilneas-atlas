import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {previousPublicationFile, reconcileDraftPublication} from '../assets/js/draft-publication.mjs';
import {normalizeData} from '../assets/js/model.mjs';

const read = name => JSON.parse(fs.readFileSync(new URL(`../assets/data/${name}`, import.meta.url), 'utf8'));

test('v12 removes only unchanged published objects and preserves edited and added draft objects', () => {
  const previous = read('publication-v11.json');
  const published = structuredClone(previous);
  published.meta.publicationRevision = 'authored-estates-v12';
  for (const location of published.locations) location.objects = [];
  const draft = structuredClone(previous);
  const first = draft.locations.find(location => location.objects.length >= 2) || draft.locations.find(location => location.objects.length);
  const original = structuredClone(first.objects[0]);
  first.objects[0].name += ' custom';
  first.objects.push({...original, id: 'author-created-object', name: 'Custom object'});
  const untouched = draft.locations.find(location => location.id !== first.id && location.objects.length);
  const before = structuredClone(draft);
  const result = reconcileDraftPublication(draft, published, previous);
  assert.deepEqual(draft, before);
  assert.deepEqual(result.locations.find(location => location.id === first.id).objects, first.objects.filter(object => object.id === original.id || object.id === 'author-created-object'));
  assert.deepEqual(result.locations.find(location => location.id === untouched.id).objects, []);
});

test('a v11 custom owner and grid equal to an older seed remain custom', () => {
  const previous = read('publication-v11.json');
  const published = structuredClone(previous);
  published.meta.publicationRevision = 'authored-estates-v12';
  const place = previous.locations.find(location => location.faction === 'marley');
  const newPlace = published.locations.find(location => location.id === place.id);
  newPlace.faction = 'frauli';
  newPlace.owner = 'New owner';
  published.territoryGrid.keys[6] = 'frauli';
  const draft = structuredClone(previous);
  const custom = draft.locations.find(location => location.id === place.id);
  custom.owner = 'User owner';
  draft.territoryGrid.cells[1000] = draft.territoryGrid.cells[1000] === 0 ? 1 : 0;
  const authorSeed = structuredClone(draft);
  const result = reconcileDraftPublication(draft, published, previous, authorSeed);
  assert.equal(result.locations.find(location => location.id === place.id).faction, 'frauli');
  assert.equal(result.locations.find(location => location.id === place.id).owner, 'User owner');
  assert.deepEqual(result.territoryGrid, draft.territoryGrid);
});

test('actual v11 published snapshot migrates exactly to v12', () => {
  const previous = read('publication-v11-current.json');
  const published = read('publication-v12.json');
  const seed = read('publication-author-v5.json');
  assert.equal(previousPublicationFile(previous.meta), 'publication-v11-current.json');
  assert.equal(previousPublicationFile(published.meta), 'publication-v12.json');
  const result = normalizeData(reconcileDraftPublication(normalizeData(previous), published, previous, seed));
  assert.deepEqual(result, normalizeData(published));
  assert.deepEqual(reconcileDraftPublication(result, published, published, seed), result);
});

test('actual v12 preserves edited and added objects, custom owners, deleted grid and custom council values', () => {
  const previous = read('publication-v11-current.json');
  const published = read('publication-v12.json');
  const seed = read('publication-author-v5.json');
  const draft = structuredClone(previous);
  const location = draft.locations.find(place => place.faction === 'marley' && place.objects.length);
  location.owner = 'Личный владелец';
  location.objects[0].name = 'Личная постройка';
  const edited = structuredClone(location.objects[0]);
  const added = {...edited, id: 'author-new-v12-object', modifiers: []};
  location.objects.push(added);
  delete draft.territoryGrid;
  const removedMember = draft.royalCouncil.members.find(member => !published.royalCouncil.members.some(next => next.id === member.id));
  removedMember.note = 'Личная заметка';
  draft.royalCouncil.influence.royalists = 17;
  const result = normalizeData(reconcileDraftPublication(normalizeData(draft), published, previous, seed));
  const migrated = result.locations.find(place => place.id === location.id);
  assert.equal(migrated.owner, location.owner);
  assert.deepEqual(migrated.objects.map(object => object.id), [edited.id, added.id]);
  assert.equal(migrated.objects[0].name, edited.name);
  assert.equal(Object.hasOwn(result, 'territoryGrid'), false);
  assert.equal(result.royalCouncil.members.find(member => member.id === removedMember.id).note, 'Личная заметка');
  assert.equal(result.royalCouncil.influence.royalists, 17);
});

test('actual v12 preserves a user-painted grid including custom keys and extensions', () => {
  const previous = read('publication-v11-current.json');
  const published = read('publication-v12.json');
  const draft = structuredClone(previous);
  draft.territoryGrid.cells[1000] = draft.territoryGrid.cells[1000] ? 0 : 1;
  draft.territoryGrid.authorNotes = {note: 'Custom'};
  const result = reconcileDraftPublication(draft, published, previous, read('publication-author-v5.json'));
  assert.deepEqual(result.territoryGrid, draft.territoryGrid);
});

test('future releases never use the v12 deletion rule on user-created objects', async () => {
  const {reconcileScenarioPublication} = await import('../assets/js/scenario-publication.mjs');
  const previous = read('publication-v12.json');
  const draft = structuredClone(previous);
  const object = {id: 'user-built', type: 'other', name: 'Personal', owner: '', modifiers: []};
  draft.locations[0].objects.push(object);
  // Even a future baseline containing the same ID cannot activate v12 cleanup.
  previous.locations[0].objects.push(structuredClone(object));
  const published = structuredClone(previous);
  published.meta.publicationRevision = 'authored-estates-v13';
  published.locations[0].objects = [];
  const result = reconcileScenarioPublication(draft, published, previous);
  assert.deepEqual(result.locations[0].objects, [object]);
});
