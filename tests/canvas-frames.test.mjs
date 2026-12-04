// Tests for storyboard frame status and progress (plan 4.3, 4.4). Made-up data only.
//   node --test tests/canvas-frames.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { frameStatus, nextFrameStatus, framesProgress, FRAME_STATUS } from '../js/canvas-model.js';
import { framesDone, applyFrameLink, newSession } from '../js/intent/model.js';
import { isMoon } from '../js/stars/model.js';

const F = (status, secs) => ({ type: 'frame', status, secs });

test('a frame with no (or a wrong) status counts as drawn; the cycle is drawn, shot, cut, drawn', () => {
  assert.equal(frameStatus({}), 'drawn');
  assert.equal(frameStatus({ status: 'nonsense' }), 'drawn');
  assert.deepEqual(FRAME_STATUS.reduce((a) => [...a, nextFrameStatus(a[a.length - 1])], ['drawn']), ['drawn', 'shot', 'cut', 'drawn']);
});

test('progress counts frames only, in each state, with seconds', () => {
  const c = { cards: [F('cut', 3), F('cut', 5), F('shot', 2), F(undefined, 4), { type: 'text' }] };
  const p = framesProgress(c);
  assert.deepEqual([p.total, p.drawn, p.shot, p.cut, p.pct], [4, 1, 1, 2, 50]);
  assert.equal(p.secs, 14);
  assert.equal(p.cutSecs, 8);
  assert.equal(framesProgress({}).pct, 0);
  assert.equal(framesProgress({ cards: [] }).total, 0);
});

test('every frame in the cut completes the linked intention, nothing else does', () => {
  const list = [1, 2, 3].map((n) => ({ text: `Edit the ${n}th part of the door gag video`, star: 'youtube', orbit: 'Scribbles', windowMins: 180 }));
  list[0].link = 'canvas-1';
  const s = newSession(list, 1000);
  const cards = [F('cut'), F('shot')];
  applyFrameLink(s, 'canvas-1', cards.filter((k) => k.type === 'frame'), 2000);
  assert.equal(s.intentions[0].status, 'open');
  cards[1].status = 'cut';
  assert.equal(framesDone(cards), true);
  applyFrameLink(s, 'canvas-1', cards, 3000);
  assert.deepEqual(s.intentions.map((i) => i.status), ['done', 'open', 'open']);
  assert.equal(s.intentions[0].doneAt, 3000);
});

test('a video\'s own canvas note is not a moon', () => {
  const yt = { id: 'youtube' };
  assert.equal(isMoon({ meta: { stage: 'script' } }, yt.id), true);
  assert.equal(isMoon({ meta: { kind: 'canvas', forVideo: 'v1' } }, yt.id), false);
});
