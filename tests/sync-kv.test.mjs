// Key/value sync (epitaph.json). Made-up data only: this repo is public.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeKv, packKv, unpackKv } from '../js/sync-kv.js';

const e = (value, at) => ({ value, at });

test('only one side changed: that side goes to the other', () => {
  const base = { a: JSON.stringify(1) };
  const m = mergeKv({ local: { a: e(2, '2026-12-02T00:00:00Z') }, remote: { a: e(1, '2026-12-01T00:00:00Z') }, base });
  assert.deepEqual(m.pushLocal, ['a']); assert.deepEqual(m.takeRemote, []);
  assert.equal(m.keys.a.value, 2);
  const m2 = mergeKv({ local: { a: e(1, '2026-12-01T00:00:00Z') }, remote: { a: e(3, '2026-12-03T00:00:00Z') }, base });
  assert.deepEqual(m2.takeRemote, ['a']); assert.equal(m2.keys.a.value, 3);
});

test('both changed, different: newer wins and the other is kept as a backup', () => {
  const base = { a: JSON.stringify('old') };
  const m = mergeKv({ local: { a: e('laptop', '2026-12-02T00:00:00Z') }, remote: { a: e('phone', '2026-12-01T00:00:00Z') }, base });
  assert.equal(m.keys.a.value, 'laptop');
  assert.deepEqual(m.backups, [{ key: 'a', value: 'phone', at: '2026-12-01T00:00:00Z' }]);
  const m2 = mergeKv({ local: { a: e('laptop', '2026-12-01T00:00:00Z') }, remote: { a: e('phone', '2026-12-02T00:00:00Z') }, base });
  assert.equal(m2.keys.a.value, 'phone');
  assert.equal(m2.backups[0].value, 'laptop');
});

test('both changed to the same value: nothing to do', () => {
  const m = mergeKv({ local: { a: e({ x: 1 }, '2026-12-02T00:00:00Z') }, remote: { a: e({ x: 1 }, '2026-12-01T00:00:00Z') }, base: { a: '{"x":0}' } });
  assert.deepEqual(m.pushLocal, []); assert.deepEqual(m.takeRemote, []); assert.deepEqual(m.backups, []);
});

test('keys that exist on one side only are carried across; keys are independent', () => {
  const m = mergeKv({ local: { a: e(1, 't') }, remote: { b: e(2, 't') }, base: {} });
  assert.deepEqual(m.pushLocal, ['a']); assert.deepEqual(m.takeRemote, ['b']);
  assert.deepEqual(Object.keys(m.keys).sort(), ['a', 'b']);
});

test('pack and unpack round trip, keys sorted, bad files refused', () => {
  const keys = { z: e([1], 't'), a: e({ n: 'x' }, 't') };
  const bytes = packKv(keys);
  assert.deepEqual(unpackKv(bytes), keys);
  assert.ok(new TextDecoder().decode(bytes).indexOf('"a"') < new TextDecoder().decode(bytes).indexOf('"z"'));
  assert.throws(() => unpackKv(new TextEncoder().encode('[]')), /right format/);
});
