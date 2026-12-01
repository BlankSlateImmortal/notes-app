// The sync scheduler with fake timers and a fake run. Made-up data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRunner } from '../js/sync-run.js';

function rig({ results = [], pendingSeq = [] } = {}) {
  const t = { timers: [], runs: 0, events: [], pend: [...pendingSeq] };
  const r = createRunner({
    run: async () => { t.runs++; const x = results.length ? results.shift() : { status: 'synced' }; if (x instanceof Error) throw x; return x; },
    emit: (d) => t.events.push(d.status),
    pending: async () => (t.pend.length ? t.pend.shift() : 0),
    setTimer: (fn, ms) => { const h = { fn, ms, off: false }; t.timers.push(h); return h; },
    clearTimer: (h) => { if (h) h.off = true; },
    debounce: 5, retry: 60,
  });
  t.runner = r;
  t.fire = async () => { const live = t.timers.filter((h) => !h.off); t.timers = []; for (const h of live) await h.fn(); };
  return t;
}

test('a run reports running then idle', async () => {
  const t = rig();
  await t.runner.now();
  assert.deepEqual(t.events, ['running', 'idle']);
  assert.equal(t.runs, 1);
});

test('edits are debounced into one run', async () => {
  const t = rig();
  t.runner.soon(); t.runner.soon(); t.runner.soon();
  assert.equal(t.timers.filter((h) => !h.off).length, 1);
  await t.fire();
  assert.equal(t.runs, 1);
});

test('off and offline pass through; they do not retry on a timer', async () => {
  const t = rig({ results: [{ status: 'off' }, { status: 'offline' }] });
  await t.runner.now(); assert.equal(t.runner.state().status, 'off');
  await t.runner.now(); assert.equal(t.runner.state().status, 'offline');
  assert.equal(t.timers.filter((h) => !h.off).length, 0);
});

test('an error shows its message and retries once, not in a loop', async () => {
  const t = rig({ results: [new Error('The token was refused.'), new Error('The token was refused.')] });
  await t.runner.now();
  assert.equal(t.runner.state().status, 'error');
  assert.equal(t.runner.state().message, 'The token was refused.');
  assert.equal(t.timers.filter((h) => !h.off).length, 1);
  await t.runner.now(); // a second failure must not stack another retry timer
  assert.equal(t.timers.filter((h) => !h.off).length, 1);
  await t.fire(); // the retry succeeds
  assert.equal(t.runner.state().status, 'idle');
  assert.equal(t.runner.state().message, '');
});

test('something typed during a run schedules another run after it', async () => {
  const t = rig({ pendingSeq: [2] }); // two changes still queued when the run ends
  await t.runner.now();
  assert.equal(t.timers.filter((h) => !h.off).length, 1);
  await t.fire();
  assert.equal(t.runs, 2);
  assert.equal(t.timers.filter((h) => !h.off).length, 0);
});

test('only one run at a time', async () => {
  let release;
  const gate = new Promise((res) => { release = res; });
  let runs = 0; const events = [];
  const r = createRunner({ run: async () => { runs++; await gate; return { status: 'synced' }; }, emit: (d) => events.push(d.status), pending: async () => 0, setTimer: () => ({}), clearTimer: () => {} });
  const first = r.now();
  await r.now(); // refused: already running
  release(); await first;
  assert.equal(runs, 1);
});
