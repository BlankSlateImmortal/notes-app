// Tests for the intentions gate and lock (plan docs/plans/stars-intentions.md, phase 2). Made-up data only (this repo is public).
//   node --test tests/intent.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkIntention, checkList, newSession, statusAt, markDone, sessionEnded, breakSeal, isOrbitOpen, isStarOpen, isVaultOpen, isNoteVisible,
  reviewOf, windowFromClock, applyFrameLink, framesDone, nextEnd, leftLabel, endOf, pickable, WAIT_MS, WINDOWS,
} from '../js/intent/model.js';
import { buildSky } from '../js/stars/model.js';

const H = 3600000;
const T0 = Date.UTC(2026, 11, 4, 12, 0, 0);
const good = (extra = {}) => ({ text: 'Finish the 5-6 s section of the video edit', star: 'youtube', orbit: 'Scribbles', windowMins: 180, ...extra });

test('a specific line passes', () => {
  const r = checkIntention(good());
  assert.equal(r.ok, true, r.reasons.join('|'));
});

test('too short is bounced with a reason', () => {
  const r = checkIntention(good({ text: 'edit video' }));
  assert.equal(r.ok, false);
  assert.match(r.reasons[0], /at least 6 words/);
});

test('needs an action or a number', () => {
  assert.equal(checkIntention(good({ text: 'The long quiet afternoon with my video project' })).ok, false);
  assert.equal(checkIntention(good({ text: 'Frames 7-12 of the opening storyboard sequence' })).ok, true); // a range alone is specific
  assert.equal(checkIntention(good({ text: 'Write 600 words of the new story' })).ok, true);
});

test('vague phrases are refused', () => {
  for (const t of ['Work on the video edit for the whole afternoon', 'Edit some of the video before dinner tonight', 'Try to finish the script for the video today']) {
    const r = checkIntention(good({ text: t }));
    assert.equal(r.ok, false, t);
    assert.ok(r.reasons.some((x) => /vague/.test(x)), t);
  }
});

test('a window must be picked, and an orbit', () => {
  assert.equal(checkIntention(good({ windowMins: undefined })).ok, false);
  assert.equal(checkIntention(good({ windowMins: 45 })).ok, false); // typed, not picked
  assert.equal(checkIntention(good({ windowMins: 45, byClock: true })).ok, true); // from a clock time
  assert.equal(checkIntention(good({ star: '', orbit: '' })).ok, false);
  assert.equal(checkIntention(good(), { orbits: ['writing/Stories'] }).ok, false);
  assert.ok(WINDOWS.every((w) => checkIntention(good({ windowMins: w })).ok));
});

test('the list needs 3 to 5 good lines', () => {
  const a = good(), b = good({ text: 'Write 600 words of the new story', star: 'writing', orbit: 'Stories' }), c = good({ text: 'Invoice the three open clients for May', star: 'business', orbit: 'Clients' });
  assert.equal(checkList([a, b]).ok, false);
  assert.equal(checkList([a, b, c]).ok, true);
  assert.equal(checkList([a, b, c, a, b, c]).ok, false);
  assert.equal(checkList([a, b, good({ text: 'stuff' })]).ok, false);
});

test('a clock time becomes a window of 15 minutes to 12 hours', () => {
  assert.equal(windowFromClock('13:30', new Date(2026, 11, 4, 12, 0).getTime()), 90);
  assert.equal(windowFromClock('11:00', new Date(2026, 11, 4, 12, 0).getTime()), null); // tomorrow, 23 h: too far
  assert.equal(windowFromClock('12:05', new Date(2026, 11, 4, 12, 0).getTime()), null); // too short
  assert.equal(windowFromClock('25:00'), null);
  assert.equal(windowFromClock('nope'), null);
});

const session = () => newSession([good(), good({ text: 'Write 600 words of the new story', star: 'writing', orbit: 'Stories', windowMins: 120 }),
  good({ text: 'Invoice the three open clients for May', star: 'business', orbit: 'Clients', windowMins: 60 })], T0, 's1');

test('named orbits are open, the rest are sealed, Life is always open', () => {
  const s = session();
  assert.ok(isOrbitOpen(s, 'youtube', 'Scribbles', T0));
  assert.ok(!isOrbitOpen(s, 'youtube', 'Anovelty', T0));
  assert.ok(isOrbitOpen(s, 'life', 'food', T0));
  assert.ok(!isOrbitOpen(s, 'hobbies', 'music', T0));
  assert.ok(isStarOpen(s, 'business', T0));
  assert.ok(!isStarOpen(s, 'hobbies', T0));
  assert.ok(isStarOpen(null, 'life', T0)); // gate up: only Life
  assert.ok(!isStarOpen(null, 'youtube', T0));
});

test('windows expire: a missed intention seals its orbit again', () => {
  const s = session();
  assert.equal(statusAt(s.intentions[2], T0 + 30 * 60000), 'open');
  assert.ok(isOrbitOpen(s, 'business', 'Clients', T0 + 59 * 60000));
  assert.equal(statusAt(s.intentions[2], T0 + H), 'missed');
  assert.ok(!isOrbitOpen(s, 'business', 'Clients', T0 + H));
  markDone(s, s.intentions[2].id, T0 + 20 * 60000);
  assert.equal(statusAt(s.intentions[2], T0 + 2 * H), 'done');
  assert.ok(isOrbitOpen(s, 'business', 'Clients', T0 + 2 * H)); // done stays open until the session ends
});

test('breaking the seal logs a skip and opens after 60 s', () => {
  const s = session();
  const b = breakSeal(s, 'hobbies', 'music', T0);
  assert.equal(b.unsealAt - b.at, WAIT_MS);
  assert.ok(!isOrbitOpen(s, 'hobbies', 'music', T0 + WAIT_MS - 1));
  assert.ok(isOrbitOpen(s, 'hobbies', 'music', T0 + WAIT_MS));
  assert.equal(breakSeal(s, 'hobbies', 'music', T0 + 5).at, T0); // not logged twice
  assert.deepEqual(reviewOf(s, T0 + 1).skips, ['hobbies/music']);
});

test('the session ends when every intention is done or has run out', () => {
  const s = session();
  assert.equal(sessionEnded(s, T0 + 2 * H), false); // the 3 h one is still open
  s.intentions.forEach((i) => markDone(s, i.id, T0 + 10));
  assert.equal(sessionEnded(s, T0 + 10), true);
  assert.equal(sessionEnded(session(), T0 + 3 * H), true); // all windows ran out
});

test('the review counts done, missed and hours', () => {
  const s = session();
  markDone(s, s.intentions[0].id, T0 + 90 * 60000);
  const r = reviewOf(s, T0 + 3 * H);
  assert.deepEqual([r.total, r.done, r.missed, r.open], [3, 1, 2, 0]);
  assert.equal(r.hours, 1.5);
});

test('a linked canvas completes its intention when every frame is in the cut', () => {
  const s = newSession([good({ link: 'canvas-1' }), good(), good()], T0);
  applyFrameLink(s, 'canvas-1', [{ status: 'drawn' }, { status: 'cut' }], T0 + 5);
  assert.equal(s.intentions[0].status, 'open');
  applyFrameLink(s, 'canvas-1', [{ status: 'cut' }, { status: 'cut' }], T0 + 6);
  assert.equal(s.intentions[0].status, 'done');
  assert.equal(framesDone([]), false);
});

test('rooms and notes follow the lock; quick notes land in the always-open Inbox', () => {
  const s = session();
  const yt = { id: 'youtube' }, hob = { id: 'music', parent: 'writing' }, wr = { id: 'writing' };
  assert.ok(isVaultOpen(s, yt, T0));
  assert.ok(!isVaultOpen(s, hob, T0));
  assert.ok(isVaultOpen(s, wr, T0));
  assert.ok(isNoteVisible(s, { meta: { channel: 'Scribbles' } }, yt, T0));
  assert.ok(!isNoteVisible(s, { meta: { channel: 'Anovelty' } }, yt, T0)); // sealed orbit inside an open star
  assert.ok(!isNoteVisible(s, { meta: {} }, hob, T0));
  assert.ok(isNoteVisible(s, { meta: {} }, null, T0)); // inbox
  assert.ok(isNoteVisible(s, { meta: { inbox: true } }, hob, T0)); // a quick note made while its vault is sealed
});

test('the HUD helpers', () => {
  const s = session();
  assert.equal(nextEnd(s, T0), endOf(s.intentions[2]));
  assert.equal(leftLabel(90 * 60000), '1 h 30 m');
  assert.equal(leftLabel(12 * 60000), '12 m');
  assert.equal(leftLabel(-5), '0 m');
});

test('the orbit picker lists orbits of the open-able stars, never Life or School', () => {
  const keys = pickable(buildSky({ vaults: [], notes: [] })).map((p) => p.key);
  assert.ok(keys.includes('youtube/Scribbles') && keys.includes('hobbies/music'));
  assert.ok(!keys.some((k) => k.startsWith('life/') || k.startsWith('school/')));
});

test('free roam: everything open, no clock, ends only when you end it, review keeps the time', async () => {
  const { newRoam, isRoam } = await import('../js/intent/model.js');
  const r = newRoam(T0);
  assert.ok(isRoam(r) && !isRoam(session()));
  assert.ok(isOrbitOpen(r, 'hobbies', 'music', T0 + 30 * H));
  assert.ok(isStarOpen(r, 'business', T0));
  assert.ok(isNoteVisible(r, { meta: {} }, { id: 'music', parent: 'writing' }, T0));
  assert.equal(sessionEnded(r, T0 + 99 * H), false); // an empty list must not count as "all done"
  r.endedAt = T0 + 90 * 60000;
  const rv = reviewOf(r, r.endedAt);
  assert.deepEqual([rv.roam, rv.total, rv.hours, rv.mins], [true, 0, 1.5, 90]);
  assert.ok(!isOrbitOpen(r, 'hobbies', 'music', T0 + 2 * H)); // once ended it seals again
});

test('your own writing is never sealed: the room, and notes not yet on an orbit; tagged ones follow the list', async () => {
  const { isReadable } = await import('../js/stars/model.js');
  const wr = { id: 'writing' }, yt = { id: 'youtube' };
  const s = session(); // names youtube, writing/Stories and business/Clients only
  assert.ok(isReadable('writing', wr)); // the room
  assert.ok(isReadable('writing', wr, { meta: {} })); // an old note
  assert.ok(!isReadable('writing', wr, { meta: { orbit: 'Scripting' } })); // put on an orbit: the list decides
  assert.ok(!isReadable('youtube', yt, { meta: {} })); // other rooms are still locked
  assert.ok(isNoteVisible(null, { meta: {} }, wr, T0)); // even with the gate up
  assert.ok(!isNoteVisible(s, { meta: { orbit: 'Scripting' } }, wr, T0));
  assert.ok(isNoteVisible(s, { meta: {} }, wr, T0));
});
