// Tests for cabinets and activity (plan 8.1). Made-up data only (this repo is public).
//   node --test tests/orbit.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { groupCabinets, placeVault, cabinetIdOf, lastActive, agoLabel, glowOf, MAX_FOLDERS, DAY } from '../js/cabinet/orbit.js';

const F = (id, extra = {}) => ({ id, name: id, children: [], ...extra });
const NOW = Date.UTC(2026, 11, 2);

test('Hobbies holds YouTube, Writing, Epitaph; Work holds Business; Lies holds School', () => {
  assert.equal(cabinetIdOf({ id: 'epitaph' }), 'hobbies');
  assert.equal(cabinetIdOf({ id: 'writing' }), 'hobbies');
  assert.equal(cabinetIdOf({ id: 'business' }), 'work');
  assert.equal(cabinetIdOf({ id: 'school' }), 'lies');
  assert.equal(cabinetIdOf({ id: 'x', cabinet: 'cab-3' }), 'cab-3');
  assert.equal(cabinetIdOf({ id: 'x', cabinet: 'life' }), 'hobbies'); // renamed
});

test('Lies is left out unless asked for', () => {
  const folders = [F('epitaph'), F('business'), F('youtube'), F('writing'), F('school')];
  assert.deepEqual(groupCabinets(folders).map((c) => c.id), ['hobbies', 'work']);
  const all = groupCabinets(folders, { showHidden: true });
  assert.deepEqual(all.map((c) => c.id), ['hobbies', 'work', 'lies']);
  assert.deepEqual(all.find((c) => c.id === 'lies').folders.map((f) => f.id), ['school']);
});

test('the cabinet opened last is the inner orbit', () => {
  const folders = [F('epitaph'), F('business'), F('youtube'), F('writing')];
  const cabs = groupCabinets(folders, { openedAt: { business: NOW - DAY, writing: NOW - 3 * DAY } });
  assert.deepEqual(cabs.map((c) => c.id), ['work', 'hobbies']);
  assert.deepEqual(cabs.map((c) => c.rank), [0, 1]);
  assert.deepEqual(cabs[1].folders.map((f) => f.id), ['epitaph', 'youtube', 'writing']);
  assert.equal(cabs[1].last, NOW - 3 * DAY);
});

test('opening a cabinet without opening a folder still moves it inward', () => {
  const cabs = groupCabinets([F('business'), F('writing')], { openedAt: { writing: 5, 'cab:work': 9 } });
  assert.deepEqual(cabs.map((c) => c.id), ['work', 'hobbies']);
});

test('with nothing opened yet, the default order holds', () => {
  const cabs = groupCabinets([F('business'), F('writing')]);
  assert.deepEqual(cabs.map((c) => c.id), ['hobbies', 'work']);
});

test('activity counts sub-vault openings and note edits', () => {
  const f = F('writing', { children: [F('music'), F('tv')] });
  assert.equal(lastActive(f, { writing: 5, music: 9 }, { tv: 7 }), 9);
  assert.equal(lastActive(f, {}, { tv: 7 }), 7);
  assert.equal(lastActive(f), 0);
});

test('a cabinet never shows more than 4 folders; extras spill into a second one', () => {
  const folders = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => F(id));
  const cabs = groupCabinets(folders);
  const hob = cabs.filter((c) => c.id.startsWith('hobbies'));
  assert.deepEqual(hob.map((c) => c.folders.length), [MAX_FOLDERS, 2]);
  assert.equal(hob[1].name, 'Hobbies 2');
  assert.ok(cabs.every((c) => c.folders.length <= MAX_FOLDERS));
});

test('a new folder goes in the first cabinet with room, never Lies, else a new cabinet', () => {
  const base = [{ id: 'epitaph' }, { id: 'youtube' }, { id: 'writing' }, { id: 'business' }, { id: 'school' }, { id: 'm', parent: 'writing' }];
  assert.equal(placeVault(base), 'hobbies');
  const full = [...base, { id: 'a' }, { id: 'b', cabinet: 'work' }, { id: 'c', cabinet: 'work' }, { id: 'd', cabinet: 'work' }];
  assert.equal(placeVault(full), 'cab-4');
});

test('labels and glow', () => {
  assert.equal(agoLabel(NOW - 2 * 3600e3, NOW), 'TODAY');
  assert.equal(agoLabel(NOW - 6.5 * DAY, NOW), '6D');
  assert.equal(agoLabel(NOW - 120 * DAY, NOW), 'DORMANT');
  assert.equal(agoLabel(0, NOW), 'DORMANT');
  assert.ok(glowOf(NOW, NOW) > glowOf(NOW - 20 * DAY, NOW));
  assert.equal(glowOf(0, NOW), 0.4);
});
