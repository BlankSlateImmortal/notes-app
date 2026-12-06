// Board W3 on the shared parts: one watch list over TV + Movies, days watched, a voice actor's roles, what a lookup logs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { typeOf, daysWatched, lineOf, progressOf, initials, rolesOf, datesOf, toMeta } from '../js/watch-model.js';

const w = (title, meta, vaultId = 'tv') => ({ id: title, title, vaultId, meta: { kind: 'watch', ...meta } });

test('type: AniList is ANIME, a movie or the Movies vault is MOVIE, else TV', () => {
  assert.equal(typeOf(w('a', { source: { site: 'anime' }, format: 'MOVIE' })), 'ANIME');
  assert.equal(typeOf(w('b', {}, 'movies')), 'MOVIE');
  assert.equal(typeOf(w('c', { source: { site: 'tv' } })), 'TV');
});

test('list lines read like the board', () => {
  assert.equal(lineOf(w('Cowboy Bebop', { source: { site: 'anime' }, format: 'TV', year: 1998, status: 'completed' })), 'ANIME · TV · 1998 · COMPLETED');
  assert.equal(lineOf(w('Avatar', { source: { site: 'tv' }, year: 2005, status: 'completed', rewatches: 2 })), 'TV · 2005 · COMPLETED · REWATCHED 2×');
  assert.equal(progressOf(w('SA', { source: { site: 'anime' }, format: 'MOVIE', epsTotal: 1, runtime: 125 }, 'movies')), 'MOVIE · 2 H 05');
  assert.equal(progressOf(w('BB', { status: 'hold', eps: 31, epsTotal: 62 })), '31 / 62 EPS');
  assert.equal(progressOf(w('D2', { status: 'plan', eps: 0, epsTotal: 8 })), 'NOT STARTED');
  assert.equal(initials('Dune: Part Two'), 'DP'); assert.equal(initials('Frieren'), 'FR');
  assert.equal(datesOf(w('x', { started: '2026-11-02', finished: '2026-11-20' })), '02 NOV → 20 NOV');
});

test('days watched: episodes (and full rewatches) times their length; a movie once watched', () => {
  const list = [w('a', { source: { site: 'anime' }, eps: 26, epsTotal: 26, rewatches: 1, runtime: 24 }), w('m', { status: 'completed', runtime: 120 }, 'movies'), w('p', { status: 'plan', runtime: 120 }, 'movies')];
  assert.equal(daysWatched(list), Math.round(((52 * 24 + 120) / 1440) * 10) / 10);
});

test('a voice actor\'s roles across the list; the lookup logs mains only, dates and staff when ticked', () => {
  const list = [w('Bebop', { chars: [{ name: 'Spike', ja: 'Kōichi Yamadera', en: 'Steve Blum' }] }), w('Frieren', { chars: [{ name: 'Lügner', ja: 'Kōichi Yamadera' }] })];
  assert.deepEqual(rolesOf(list, 'kōichi yamadera').map((r) => [r.title, r.char, r.lang]), [['Bebop', 'Spike', 'JP'], ['Frieren', 'Lügner', 'JP']]);
  const d = { format: 'TV', chars: [{ name: 'A', role: 'MAIN', ja: 'x' }, { name: 'B', role: 'SUPPORTING' }], aired: ['1998-04-03', '1999-04-24'], staff: [{ role: 'Director', name: 'W' }], runtime: 24 };
  const m = toMeta('anime', 1, d, { chars: 'main', va: 'ja', dates: true, staff: true });
  assert.deepEqual(m.chars.map((c) => c.name), ['A']); assert.deepEqual(m.aired, d.aired); assert.deepEqual(m.staff, d.staff); assert.equal(m.runtime, 24);
  assert.equal(toMeta('anime', 1, d, { chars: true }).chars.length, 2);
});
