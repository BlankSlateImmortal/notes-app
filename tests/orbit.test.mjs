// Tests for cabinets and activity (plan 8.1). Made-up data only (this repo is public).
//   node --test tests/orbit.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { groupCabinets, placeVault, cabinetIdOf, lastActive, agoLabel, glowOf, MAX_FOLDERS, DAY } from '../js/cabinet/orbit.js';

const F = (id, extra = {}) => ({ id, name: id, children: [], ...extra });
const NOW = Date.UTC(2026, 11, 2);

test('Epitaph gets its own cabinet, everything else starts in Life', () => {
  assert.equal(cabinetIdOf({ id: 'epitaph' }), 'epitaph');
  assert.equal(cabinetIdOf({ id: 'writing' }), 'life');
  assert.equal(cabinetIdOf({ id: 'x', cabinet: 'cab-3' }), 'cab-3');
});

test('folders group into cabinets; the one opened last is the inner orbit', () => {
  const folders = [F('epitaph'), F('business'), F('youtube'), F('writing'), F('school')];
  const cabs = groupCabinets(folders, { openedAt: { epitaph: NOW - DAY, writing: NOW - 3 * DAY } });
  assert.deepEqual(cabs.map((c) => c.id), ['epitaph', 'life']);
  assert.deepEqual(cabs.map((c) => c.rank), [0, 1]);
  assert.deepEqual(cabs[1].folders.map((f) => f.id), ['business', 'youtube', 'writing', 'school']);
  assert.equal(cabs[1].last, NOW - 3 * DAY);
});

test('opening a cabinet without opening a folder still moves it inward', () => {
  const cabs = groupCabinets([F('epitaph'), F('writing')], { openedAt: { writing: 5, 'cab:epitaph': 9 } });
  assert.deepEqual(cabs.map((c) => c.id), ['epitaph', 'life']);
});

test('with nothing opened yet, the default order holds (Life first)', () => {
  const cabs = groupCabinets([F('epitaph'), F('writing')]);
  assert.deepEqual(cabs.map((c) => c.id), ['life', 'epitaph']);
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
  const life = cabs.filter((c) => c.id.startsWith('life'));
  assert.deepEqual(life.map((c) => c.folders.length), [MAX_FOLDERS, 2]);
  assert.equal(life[1].name, 'Life 2');
  assert.ok(cabs.every((c) => c.folders.length <= MAX_FOLDERS));
});

test('a new vault goes in the first cabinet with room, never Epitaph, else a new cabinet', () => {
  const base = [{ id: 'epitaph' }, { id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'm', parent: 'a' }];
  assert.equal(placeVault(base), 'life');
  assert.equal(placeVault([...base, { id: 'd' }]), 'cab-3');
  assert.equal(placeVault([...base, { id: 'd' }, { id: 'e', cabinet: 'cab-3' }]), 'cab-3');
});

test('labels and glow', () => {
  assert.equal(agoLabel(NOW - 2 * 3600e3, NOW), 'TODAY');
  assert.equal(agoLabel(NOW - 6.5 * DAY, NOW), '6D');
  assert.equal(agoLabel(NOW - 120 * DAY, NOW), 'DORMANT');
  assert.equal(agoLabel(0, NOW), 'DORMANT');
  assert.ok(glowOf(NOW, NOW) > glowOf(NOW - 20 * DAY, NOW));
  assert.equal(glowOf(0, NOW), 0.4);
});
