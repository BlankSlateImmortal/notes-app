// Tests for the Music library (plan 2.1–2.3): lyrics timing, grooves, links and the MP3 tag reader. Made-up data only (public repo).
//   node --test tests/music.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLRC, lineAt, bands, needleRadius, youtubeId, fmtTime } from '../js/music-model.js';
import { readID3 } from '../js/id3.js';

test('LRC lines become timed lines, sorted, repeats expanded', () => {
  const s = parseLRC('[ar:Nobody]\n[00:05.50] second\n[00:01.00][00:09.25] made-up chorus\nno time here');
  assert.deepEqual(s, [[1, 'made-up chorus'], [5.5, 'second'], [9.25, 'made-up chorus']]);
  assert.equal(lineAt(s, 0.5), -1); assert.equal(lineAt(s, 5.5), 1); assert.equal(lineAt(s, 99), 2);
});

test('track 1 is the outside groove and the needle moves inward as it plays', () => {
  const b = bands(3);
  assert.equal(b[0][0], 395); assert.ok(b[0][1] > b[1][1]); assert.ok(Math.abs(b[2][1] - 128) < 1e-9);
  assert.ok(needleRadius(b[0], 0, 100) > needleRadius(b[0], 50, 100));
  assert.ok(needleRadius(b[0], 100, 100) > b[0][1]);
});

test('YouTube links give their video id', () => {
  assert.equal(youtubeId('https://youtu.be/abcdefghijk'), 'abcdefghijk');
  assert.equal(youtubeId('https://www.youtube.com/watch?list=x&v=ABCDEFGHIJK'), 'ABCDEFGHIJK');
  assert.equal(youtubeId('https://example.org/watch?v=abcdefghijk'), '');
  assert.equal(fmtTime(125), '2:05');
});

function frame(id, body) { const n = body.length; return [...Buffer.from(id), (n >> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255, 0, 0, ...body]; }
test('ID3v2.3 tags give title, artist, album, year and cover', () => {
  const txt = (s) => [3, ...Buffer.from(s)];
  const pic = [0, ...Buffer.from('image/png'), 0, 3, 0, 1, 2, 3];
  const frames = [...frame('TIT2', txt('Made-Up Song')), ...frame('TPE1', txt('Example Band')), ...frame('TALB', txt('Test Pressing')), ...frame('TYER', txt('2024')), ...frame('APIC', pic)];
  const n = frames.length;
  const head = [0x49, 0x44, 0x33, 3, 0, 0, (n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127];
  const t = readID3(new Uint8Array([...head, ...frames, 0, 0, 0, 0]));
  assert.equal(t.title, 'Made-Up Song'); assert.equal(t.artist, 'Example Band'); assert.equal(t.album, 'Test Pressing'); assert.equal(t.year, 2024);
  assert.equal(t.cover.mime, 'image/png'); assert.deepEqual([...t.cover.data], [1, 2, 3]);
  assert.equal(readID3(new Uint8Array([1, 2, 3])).title, '');
});
