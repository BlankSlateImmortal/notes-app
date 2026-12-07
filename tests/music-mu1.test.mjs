// Board MU1: Music is its own star; songs are moons; the ring fills by song stage; closer = most recently worked on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { starById, starOfVault, isMoon, moonHref, KIND } from '../js/stars/model.js';
import { circles, SONG_STAGES } from '../js/stars/cabinets.js';
import { musicExtras } from '../js/stars/yt-view.js';

test('Music is a star of its own and Hobbies no longer holds it', () => {
  assert.equal(starOfVault({ id: 'music', parent: 'writing' }), 'music');
  assert.ok(!starById('hobbies').orbits.some((o) => o.id === 'music'));
  assert.deepEqual(SONG_STAGES, ['idea', 'lyrics', 'demo', 'done']);
});

test('every song is a moon and opens in the studio; a playlist is not a moon', () => {
  const star = starById('music');
  assert.ok(isMoon({ meta: { kind: 'song' } }, star));
  assert.ok(!isMoon({ meta: { kind: 'playlist' } }, star));
  assert.equal(moonHref(star, { kind: KIND.CABINET }, { id: 's1' }), '#/v/music/s1/song');
});

test('a song at the demo stage shows two pips done and the third in progress', () => {
  assert.deepEqual(circles({ meta: { stage: 'demo' } }, 'music'), [2, 2, 1, 0]);
  assert.deepEqual(circles({ meta: { stage: 'done' } }, 'music'), [2, 2, 2, 2]);
});

test('musicExtras: rank by most recent work, studio minutes, songs moved a stage this week', () => {
  const at = (d, h = 12) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00`).getTime();
  const rings = [{ id: 'EP 01', name: 'EP 01', used: 1, shelved: 0, last: at('2026-12-08'), slots: [] }, { id: 'Singles', name: 'Singles', used: 1, shelved: 0, last: at('2026-12-09'), slots: [] }];
  const live = [{ id: 's1', title: 'Night bus', updatedAt: at('2026-12-09'), meta: { kind: 'song', stage: 'lyrics', log: [{ s: 'idea', at: at('2026-11-01') }, { s: 'lyrics', at: at('2026-12-08') }] } }];
  const events = [{ kind: 'focus', room: 'music', start: at('2026-12-08', 10), end: at('2026-12-08', 11) }];
  const x = musicExtras({ live, rings, events, today: '2026-12-09' });
  assert.equal(x.rank.find((r) => r.cab === 'Singles').rank, 1);
  assert.equal(x.studio.total, 60);
  assert.deepEqual(x.moved.map((m) => [m.title, m.to]), [['Night bus', 'LYRICS']]);
});
