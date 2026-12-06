// Plan S12 / board UI1: which screens get the header card, in which star's colour, and the way back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { roomHeader, cardHtml, lookOf } from '../js/shell.js';

test('a room gets its star, its name and ◂ STAR back to that star', () => {
  const h = roomHeader('writing', { vault: { id: 'tv', name: 'TV shows', parent: 'writing' } });
  assert.equal(h.star, 'hobbies');
  assert.equal(h.back.href, '#/s/hobbies');
  assert.equal(roomHeader('youtube', { vault: { id: 'youtube', name: 'YouTube' } }).star, 'youtube');
  assert.equal(roomHeader('music', { vault: { id: 'music', name: 'Music', parent: 'writing' } }).star, 'music');
});

test('School keeps its pages; the sky, the private space and star pages draw no shell card', () => {
  assert.equal(roomHeader('unf', {}), null);
  assert.equal(roomHeader('grades', {}), null);
  assert.equal(roomHeader('private', {}), null);
  assert.equal(roomHeader('drawer', {}), null);
  assert.equal(roomHeader('writing', { vault: { id: 'school', name: 'School' } }), null);
});

test('the card carries the board parts and the star colour', () => {
  const html = cardHtml({ star: 'music', title: 'Music', meta: 'Vaults // star page' });
  for (const part of ['ui-tc-ht', 'ui-tc-sl', 'ui-tc-gl', 'ui-br a', 'ui-tc-t', 'REC · VAULTS // STAR PAGE']) assert.ok(html.includes(part), part);
  assert.ok(html.includes(`--c:${lookOf('music').c}`));
  assert.equal(lookOf('youtube').c, '#e3102b');
});
