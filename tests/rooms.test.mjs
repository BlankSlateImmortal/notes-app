// Tests for the Writing canvas and the TV / Movies watch lists (plans 1.1–1.5). Made-up data only (this repo is public).
//   node --test tests/rooms.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { canvasText, frameOrder, route } from '../js/canvas-model.js';
import { rankSort, fmtScore, toMeta, statusOf } from '../js/watch-model.js';

const card = (id, type, x, y, extra = {}) => ({ id, type, x, y, w: 100, h: 80, ...extra });

test('frames play by group left to right, then left to right inside it', () => {
  const c = { cards: [
    card('g2', 'group', 600, 0, { w: 400, h: 300 }), card('g1', 'group', 0, 0, { w: 400, h: 300 }),
    card('b', 'frame', 200, 20), card('a', 'frame', 20, 20), card('c', 'frame', 620, 20), card('s', 'sticky', 50, 50),
  ] };
  assert.deepEqual(frameOrder(c).map((f) => f.id), ['a', 'b', 'c']);
});

test('arrows leave the side facing the other card', () => {
  const a = card('a', 'text', 0, 0); const right = card('b', 'text', 300, 10); const below = card('c', 'text', 10, 300);
  const r1 = route(a, right);
  assert.equal(r1.h, true); assert.equal(r1.x1, 100); assert.equal(r1.x2, 300);
  const r2 = route(a, below);
  assert.equal(r2.h, false); assert.equal(r2.y1, 80); assert.equal(r2.y2, 300);
  const r3 = route(right, a); // pointing back left
  assert.equal(r3.x1, 300); assert.equal(r3.x2, 100);
});

test('canvas text collects every card for search', () => {
  const t = canvasText({ cards: [card('1', 'text', 0, 0, { text: 'Bell at night' }), card('2', 'check', 0, 0, { title: 'Shots', items: [{ t: 'wide' }] }), card('3', 'frame', 0, 0, { line: 'Close on the bell', shot: 'CLOSE' })] });
  assert.match(t, /Bell at night/); assert.match(t, /Shots wide/); assert.match(t, /Close on the bell CLOSE/);
});

test('watch list sorts by score, unscored last, ties by date finished', () => {
  const n = (id, score, finished, updatedAt = 0) => ({ id, updatedAt, meta: { score, finished } });
  const sorted = rankSort([n('none', null), n('low', 6.1), n('tieOld', 8.7, '2026-01-01'), n('tieNew', 8.7, '2026-11-20'), n('top', 9.4)]);
  assert.deepEqual(sorted.map((x) => x.id), ['top', 'tieNew', 'tieOld', 'low', 'none']);
  assert.equal(fmtScore(7), '7.0'); assert.equal(fmtScore(null), '–');
  assert.equal(statusOf({ meta: {} }), 'plan');
});

test('a lookup saves only what was ticked, voice actors as chosen', () => {
  const d = { title: 'Example Show', year: 2001, format: 'TV', episodes: 12, genres: ['Drama'], synopsis: 'Words.', studio: 'Studio X', url: 'https://example.org/1',
    chars: [{ name: 'Hero', role: 'MAIN', img: '', ja: 'JP Actor', en: 'EN Actor' }] };
  const all = toMeta('anime', 1, d, { year: true, episodes: true, genres: true, synopsis: true, studio: true, chars: true, va: 'both' });
  assert.equal(all.epsTotal, 12); assert.equal(all.chars[0].ja, 'JP Actor'); assert.equal(all.chars[0].en, 'EN Actor');
  const jp = toMeta('anime', 1, d, { chars: true, va: 'ja' });
  assert.equal(jp.chars[0].ja, 'JP Actor'); assert.equal('en' in jp.chars[0], false); assert.equal('synopsis' in jp, false);
  const none = toMeta('anime', 1, d, { chars: false, va: 'none' });
  assert.equal(none.chars, undefined); assert.equal(none.kind, 'watch'); assert.equal(none.source.site, 'anime');
});
