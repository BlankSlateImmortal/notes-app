// Tests for stars, orbits, moons and cabinets (plan docs/plans/stars-intentions.md, phase 1). Made-up data only (this repo is public).
//   node --test tests/stars.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { orbitChoices, putOnOrbit, projectFields, STARS, MIGRATION, KIND, starOfVault, orbitOfNote, isMoon, buildSky, cabinetOf, hrefOfMoon, tagsForNew, partsOf, isHiddenStar } from '../js/stars/model.js';

const V = (id, extra = {}) => ({ id, name: id, ...extra });
const N = (id, vaultId, meta = {}, extra = {}) => ({ id, vaultId, title: id, meta, updatedAt: 100, ...extra });
const vaults = [V('epitaph'), V('business'), V('youtube'), V('writing'), V('music', { parent: 'writing' }), V('tv', { parent: 'writing' }), V('movies', { parent: 'writing' }), V('school')];

test('every star has parts that are always four (or none), and a unique id', () => {
  assert.equal(new Set(STARS.map((s) => s.id)).size, STARS.length);
  STARS.forEach((s) => assert.ok(!s.parts || s.parts.length === 4, s.id));
  assert.deepEqual(partsOf('youtube'), ['Script', 'Canvas', 'Recordings', 'Thumbnails']);
  assert.equal(STARS[0].id, 'life');
});

test('vaults map to their stars; sub-vaults follow their parent; unknown vaults go to Hobbies', () => {
  assert.equal(starOfVault(V('youtube')), 'youtube');
  assert.equal(starOfVault(V('epitaph')), 'writing');
  assert.equal(starOfVault(V('business')), 'business');
  assert.equal(starOfVault(V('school')), 'school');
  assert.equal(starOfVault(V('music', { parent: 'writing' })), 'music'); // Music is its own star (board MU1, 2026-12-06)
  assert.equal(starOfVault(V('unf-grades', { parent: 'school' })), 'school');
  assert.equal(starOfVault(V('my-own')), 'hobbies');
  assert.equal(starOfVault(V('x', { star: 'business' })), 'business');
});

test('old cabinet ids migrate to stars', () => {
  assert.equal(starOfVault(V('x', { cabinet: 'work' })), 'business');
  assert.equal(starOfVault(V('x', { cabinet: 'hobbies' })), 'hobbies');
  assert.equal(starOfVault(V('x', { cabinet: 'lies' })), 'school');
  assert.equal(starOfVault(V('x', { cabinet: 'cab-3' })), 'hobbies'); // unknown custom cabinet falls back
  assert.ok(Object.values(MIGRATION).every((id) => STARS.some((s) => s.id === id)));
});

test('a note is on the orbit its tag names; untagged writing notes count as Stories', () => {
  assert.equal(orbitOfNote(N('a', 'youtube', { channel: 'Anovelty' }), 'youtube'), 'Anovelty');
  assert.equal(orbitOfNote(N('b', 'youtube'), 'youtube'), 'Scribbles'); // first cabinet orbit
  assert.equal(orbitOfNote(N('c', 'writing'), 'writing'), 'Stories');
  assert.equal(orbitOfNote(N('d', 'writing', { orbit: 'Scripting' }), 'writing'), 'Scripting');
  assert.equal(orbitOfNote(N('e', 'writing', { orbit: 'Poems' }), 'writing'), 'Poems'); // the user's own orbit
  assert.equal(orbitOfNote(N('f', 'x'), 'hobbies'), null);
});

test('moons: videos in YouTube (not loose ideas); only promoted projects elsewhere', () => {
  assert.ok(isMoon(N('v', 'youtube', { stage: 'script' }), 'youtube'));
  assert.ok(!isMoon(N('v', 'youtube', { loose: true }), 'youtube'));
  assert.ok(!isMoon(N('s', 'writing'), 'writing'));
  assert.ok(isMoon(N('s', 'writing', { cabinet: true }), 'writing'));
  assert.ok(!isMoon(N('v', 'youtube', {}, { deleted: true }), 'youtube'));
});

test('the sky leaves School out unless asked; Life comes first', () => {
  const sky = buildSky({ vaults, notes: [] });
  assert.deepEqual(sky.map((s) => s.id), ['life', 'youtube', 'writing', 'business', 'music', 'hobbies']);
  assert.ok(isHiddenStar('school'));
  assert.deepEqual(buildSky({ vaults, notes: [], showHidden: true }).map((s) => s.id).slice(-1), ['school']);
});

test('moons land on their orbits, newest first; custom orbits are added', () => {
  const notes = [N('v1', 'youtube', { channel: 'Scribbles' }, { updatedAt: 5 }), N('v2', 'youtube', { channel: 'Scribbles' }, { updatedAt: 9 }),
    N('loose', 'youtube', { loose: true }), N('p', 'writing', { orbit: 'Poems', cabinet: true }, { updatedAt: 7 })];
  const sky = buildSky({ vaults, notes });
  const yt = sky.find((s) => s.id === 'youtube').orbits.find((o) => o.id === 'Scribbles');
  assert.deepEqual(yt.moons.map((m) => m.id), ['v2', 'v1']);
  assert.equal(yt.last, 9);
  const w = sky.find((s) => s.id === 'writing');
  assert.ok(w.orbits.some((o) => o.id === 'Poems' && o.custom));
  assert.deepEqual(w.orbits.find((o) => o.id === 'Poems').moons.map((m) => m.id), ['p']);
});

test('room orbits have one moon each that opens the room; Epitaph is an external link', () => {
  const sky = buildSky({ vaults, notes: [N('t', 'tv')] });
  const hob = sky.find((s) => s.id === 'hobbies');
  const tv = hob.orbits.find((o) => o.id === 'tv');
  assert.equal(tv.moons.length, 1);
  assert.equal(tv.moons[0].href, '#/v/tv');
  const epi = sky.find((s) => s.id === 'writing').orbits.find((o) => o.id === 'epitaph');
  assert.equal(epi.moons[0].external, true);
  assert.equal(epi.kind, KIND.ROOM);
});

test('activity: a star is as recent as its newest orbit, or when it was opened', () => {
  const sky = buildSky({ vaults, notes: [N('v', 'youtube', {}, { updatedAt: 40 })], openedAt: { 'star:business': 90 } });
  assert.equal(sky.find((s) => s.id === 'youtube').last, 40);
  assert.equal(sky.find((s) => s.id === 'business').last, 90);
});

test('a cabinet is the star\'s four parts in order', () => {
  const c = cabinetOf('youtube', { id: 'v1', name: 'A video' });
  assert.deepEqual(c.parts.map((p) => p.name), ['Script', 'Canvas', 'Recordings', 'Thumbnails']);
  assert.deepEqual(c.parts.map((p) => p.index), [0, 1, 2, 3]);
  assert.equal(cabinetOf('hobbies', { id: 'x', name: 'y' }).parts.length, 0);
});

test('moon links and new-item tags', () => {
  assert.equal(hrefOfMoon('youtube', { id: 'v 1' }), '#/v/youtube/v%201/video'); // an item opens its own page (board Y3)
  assert.equal(hrefOfMoon('hobbies', { id: 'tv', href: '#/v/tv' }), '#/v/tv');
  assert.deepEqual(tagsForNew('youtube', 'Anovelty'), { channel: 'Anovelty' });
  assert.deepEqual(tagsForNew('writing'), { orbit: 'Stories' });
  assert.deepEqual(tagsForNew('hobbies'), {});
});

test('an empty custom orbit made with + ORBIT is kept; it only applies to stars with note orbits', () => {
  const sky = buildSky({ vaults, notes: [], customOrbits: { writing: ['Poems', 'Stories'], hobbies: ['Chess'] } });
  const w = sky.find((s) => s.id === 'writing').orbits;
  assert.equal(w.filter((o) => o.id === 'Stories').length, 1); // not doubled
  assert.ok(w.some((o) => o.id === 'Poems' && o.custom && o.moons.length === 0));
  assert.ok(!sky.find((s) => s.id === 'hobbies').orbits.some((o) => o.id === 'Chess'));
});

test('orbit choices: the table\'s cabinet orbits plus the user\'s own, no room orbits, none for stars without note orbits', () => {
  assert.deepEqual(orbitChoices('writing', ['Poems']), ['Stories', 'Scripting', 'Poems']); // Epitaph is a room, not a choice
  assert.deepEqual(orbitChoices('writing', ['Stories']), ['Stories', 'Scripting']);
  assert.deepEqual(orbitChoices('business'), ['Operations', 'Clients', 'Money']);
  assert.deepEqual(orbitChoices('hobbies'), []);
  assert.deepEqual(putOnOrbit('writing', 'Scripting'), { orbit: 'Scripting' });
  assert.deepEqual(projectFields(true), { cabinet: true });
  assert.equal(projectFields(false).cabinet, false);
  assert.equal(isMoon(N('x', 'writing', projectFields(false)), 'writing'), false);
});
