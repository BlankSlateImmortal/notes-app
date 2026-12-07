// Board LF2: the weight card on Life's Today page (P000).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weightCard } from '../js/life/pages.js';

test('the latest weigh-in, and the change from one at least a week before it', () => {
  const w = [{ date: '2026-11-20', lb: 186 }, { date: '2026-11-29', lb: 184.2 }, { date: '2026-12-03', lb: 183.6 }, { date: '2026-12-07', lb: 182.4 }];
  const c = weightCard(w);
  assert.equal(c.last.lb, 182.4); assert.equal(c.before.date, '2026-11-29'); assert.equal(c.change, -1.8); assert.equal(c.count, 4);
});

test('under a week of weigh-ins compares with the first; one weigh-in has no change; none is empty', () => {
  assert.equal(weightCard([{ date: '2026-12-05', lb: 183 }, { date: '2026-12-07', lb: 182 }]).change, -1);
  assert.equal(weightCard([{ date: '2026-12-07', lb: 182 }]).change, null);
  assert.equal(weightCard([]).last, null);
});
