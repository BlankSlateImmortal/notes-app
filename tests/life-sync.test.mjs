// Life sync (plan 1.1) and import (plan 1.2): entry-level merging through life.json, and the tracker's export file. Made-up data only.
//   node --test tests/life-sync.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { syncKv } from '../js/sync-kv.js';
import { lifeSource, lifeSummary } from '../js/life/sync.js';
import { flatten, applyEntries, TOMB, entryKey, settingsAreDefault, isDefaultSingle } from '../js/life/entries.js';
import { parseExport, normalize, previewImport, applyImport } from '../js/life/import.js';
import { TARGETS, PLAN_DEFAULTS } from '../js/life/defs.js';
import { gitSha } from '../js/sync-model.js';

const fresh = () => ({ meals: [], weights: [], workouts: [], cindy: [], skills: [], housing: [], targets: structuredClone(TARGETS), plan: structuredClone(PLAN_DEFAULTS), tax: { transactions: [], defaultRate: 27.5, budgets: {}, taxStart: 1 }, prefs: { program: 'vtaper', phosphor: 'white' } });
const meal = (id, date = '2026-12-01', cal = 500) => ({ id, date, ts: 1, name: 'Eggs', cal, protein: 30 });

/* ---- fake repo (same shape as tests/sync-kv.test.mjs) ---- */
function repo() {
  const r = { commits: {}, head: null, blobs: new Map(), n: 0, made: 0 };
  r.gh = {
    async head() { return r.head; },
    async tree(c) { return c ? { treeSha: 't' + c, files: { ...r.commits[c].files } } : { treeSha: null, files: {} }; },
    async blob(sha) { return r.blobs.get(sha); },
    async commit(parent, _t, changes) {
      const files = { ...(parent ? r.commits[parent].files : {}) };
      for (const [p, bytes] of Object.entries(changes)) { const s = await gitSha(bytes); r.blobs.set(s, bytes); files[p] = s; }
      const id = 'c' + (++r.n); r.commits[id] = { files, parent }; r.made++; return id;
    },
    async moveBranch(_b, sha) { if (r.commits[sha].parent !== r.head) return { conflict: true }; r.head = sha; return { ok: true }; },
  };
  return r;
}
let tick = 0;
function device(name) {
  const d = { name, L: fresh(), meta: {}, notified: [] };
  const deps = {
    load: async () => structuredClone(d.L),
    store: async (n, L) => { d.L[n] = structuredClone(L[n]); },
    get: async (k) => structuredClone(d.meta[k] ?? null), set: async (k, v) => { d.meta[k] = structuredClone(v); },
    notify: (k) => d.notified.push(...k),
    now: () => new Date(Date.UTC(2026, 11, 1, 0, 0, ++tick)).toISOString(),
  };
  d.sync = (r) => syncKv({ gh: r.gh, branch: 'main', source: lifeSource(deps), wait: 0 });
  return d;
}

test('entries: flatten and apply round-trip; tombstones delete; settings merge; unknown keys are ignored', () => {
  const L = fresh(); L.meals.push(meal('m1')); L.weights.push({ date: '2026-12-01', lb: 170 }); L.tax.transactions.push({ id: 't1', date: '2026-12-01', type: 'income', amount: 5 });
  const f = flatten(L);
  assert.ok('meals/m1' in f && 'weights/2026-12-01' in f && 'tx/t1' in f && 'targets' in f && 'plan' in f && 'taxcfg' in f);
  const M = fresh();
  const touched = applyEntries(M, f);
  assert.deepEqual(M.meals, L.meals); assert.deepEqual(M.weights, L.weights); assert.deepEqual(M.tax.transactions, L.tax.transactions);
  assert.ok(touched.includes('meals') && touched.includes('tax') && touched.includes('weights'));
  applyEntries(M, { 'meals/m1': TOMB, 'meals/nope': TOMB, 'future/x': { a: 1 } });
  assert.equal(M.meals.length, 0);
  applyEntries(M, { taxcfg: { defaultRate: 30 }, targets: { cal: 2000 } });
  assert.equal(M.tax.defaultRate, 30); assert.equal(M.tax.transactions.length, 1); assert.equal(M.targets.protein, TARGETS.protein);
  assert.equal(entryKey('meals', { date: 'x' }).startsWith('meals/meal-'), true, 'no id: made from content, same every time');
});

test('a meal logged on the phone and a session from the laptop both survive', async () => {
  const r = repo(), laptop = device('laptop'), phone = device('phone');
  laptop.L.skills.push({ id: 's1', skill: 'script', date: '2026-12-01', minutes: 90 });
  phone.L.meals.push(meal('m1'));
  await laptop.sync(r); await phone.sync(r); await laptop.sync(r);
  for (const d of [laptop, phone]) { assert.equal(d.L.meals.length, 1, d.name); assert.equal(d.L.skills.length, 1, d.name); }
  const made = r.made;
  await phone.sync(r); await laptop.sync(r);
  assert.equal(r.made, made, 'settled: nothing more to send');
  assert.deepEqual(r.commits[r.head].files && Object.keys(r.commits[r.head].files), ['life.json']);
});

test('a delete travels and stays deleted; an edit on the other side after it wins', async () => {
  const r = repo(), a = device('a'), b = device('b');
  a.L.meals.push(meal('m1'), meal('m2'));
  await a.sync(r); await b.sync(r);
  b.L.meals = b.L.meals.filter((m) => m.id !== 'm1');
  await b.sync(r); await a.sync(r);
  assert.deepEqual(a.L.meals.map((m) => m.id), ['m2']);
  await a.sync(r); await b.sync(r);
  assert.deepEqual(b.L.meals.map((m) => m.id), ['m2'], 'not resurrected');
  // delete here, edit there: the edit survives
  a.L.meals = []; b.L.meals[0].cal = 777;
  await a.sync(r); const rb = await b.sync(r); await a.sync(r);
  assert.equal(a.L.meals[0]?.cal, 777); assert.equal(b.L.meals[0].cal, 777); assert.ok(rb.backups.length >= 0);
});

test('the same entry edited on both: the newer edit wins on both devices and the older is reported', async () => {
  const r = repo(), a = device('a'), b = device('b');
  a.L.meals.push(meal('m1')); await a.sync(r); await b.sync(r);
  b.L.meals[0].cal = 111; // edited first
  a.L.meals[0].cal = 999; // edited later
  await b.sync(r);
  const ra = await a.sync(r); await b.sync(r);
  assert.equal(a.L.meals[0].cal, 999); assert.equal(b.L.meals[0].cal, 999);
  assert.equal(ra.backups.length, 1); assert.equal(ra.backups[0].value.cal, 111);
  assert.match(lifeSummary(ra), /edited on both devices/);
});

test('a new device with untouched default settings takes the repo\'s plan and targets instead of pushing its defaults over them', async () => {
  const r = repo(), a = device('a'), b = device('b');
  a.L.plan = { ...a.L.plan, moveBalance: 1234 }; a.L.targets = { cal: 2100, protein: 140 };
  await a.sync(r);
  await b.sync(r);
  assert.equal(b.L.plan.moveBalance, 1234); assert.deepEqual(b.L.targets, { cal: 2100, protein: 140 });
  await a.sync(r);
  assert.equal(a.L.plan.moveBalance, 1234, 'the device that set it keeps it');
  b.L.plan = { ...b.L.plan, moveBalance: 1500 }; await b.sync(r); await a.sync(r);
  assert.equal(a.L.plan.moveBalance, 1500);
});

test('pulling does not look like an edit: after a pull the next run sends nothing', async () => {
  const r = repo(), a = device('a'), b = device('b');
  a.L.weights.push({ date: '2026-12-01', lb: 171 }); await a.sync(r);
  const rb = await b.sync(r);
  assert.equal(rb.pulled >= 1, true); assert.ok(b.notified.includes('weights/2026-12-01'));
  const made = r.made;
  const again = await b.sync(r);
  assert.equal(again.pushed, 0); assert.equal(r.made, made);
});

test('settings that are not Life data never go: prefs stay on the device', async () => {
  const r = repo(), a = device('a'), b = device('b');
  a.L.prefs = { program: 'calisthenics', phosphor: 'amber' }; a.L.meals.push(meal('m1'));
  await a.sync(r); await b.sync(r);
  assert.deepEqual(b.L.prefs, { program: 'vtaper', phosphor: 'white' });
  assert.ok(!Object.keys(JSON.parse(new TextDecoder().decode(r.blobs.get(r.commits[r.head].files['life.json']))).keys).some((k) => k.startsWith('prefs')));
});

/* ---------------- import ---------------- */
const EXPORT = () => ({
  app: 'daily-log-life-plan', version: 1, exportedAt: '2026-12-03T00:00:00Z',
  meals: [meal('a'), meal('b', '2026-12-02', 650), { id: 'bad', date: 'nope', cal: 1 }, meal('a')],
  weights: [{ id: '2026-12-01', date: '2026-12-01', lb: 170.44 }, { id: '2026-12-02', weight: '171' }, { date: 'x', lb: 1 }],
  workouts: [{ id: '2026-12-01_ua', date: '2026-12-01', day: 'ua', ts: 5, lifts: [{ key: 'dips', name: 'Dips', sets: [{ n: 1, w: null, r: 8 }] }] }],
  cindy: [{ id: 'c1', date: '2026-12-01', pullups: 5, pushups: 10, squats: 15 }],
  skillSessions: [{ id: 'k1', skill: 'script', date: '2026-12-01', minutes: 45 }],
  settings: {
    targets: { cal: 2400, protein: 120 }, lifePlan: { ...PLAN_DEFAULTS, moveBalance: 900 },
    taxTracker: { transactions: [{ id: 'x1', date: '2026-12-01', type: 'income', amount: 100, stream: 'YouTube' }, { id: 'x2', date: '2026-12-01', type: 'expense', amount: 0 }], defaultRate: 30, budgets: { Food: 200 }, taxStart: 4 },
    housing: { properties: [{ id: 'h1', country: 'Nowhere', price: 1 }] },
  },
});
const save = (saved) => async (L, n) => { saved.push(n); };

test('parseExport: plain errors for the wrong file', () => {
  assert.throws(() => parseExport('not json'), /not readable JSON/);
  assert.throws(() => parseExport('{"app":"other"}'), /not an export from the Daily Log/);
  assert.throws(() => parseExport('{"app":"daily-log-life-plan","version":9}'), /version 9/);
  assert.equal(parseExport(JSON.stringify(EXPORT())).version, 1);
});

test('normalize: usable entries kept, unusable counted, duplicates counted once, fields tidied', () => {
  const n = normalize(EXPORT());
  assert.equal(n.meals.length, 2); assert.equal(n.skipped.meals, 1);
  assert.deepEqual(n.weights.map((w) => [w.date, w.lb]), [['2026-12-01', 170.4], ['2026-12-02', 171]]); assert.equal(n.skipped.weights, 1);
  assert.equal(n.tx.length, 1); assert.equal(n.skipped.tx, 1);
  assert.equal(n.skills[0].minutes, 45); assert.equal(n.housing.length, 1); assert.equal(n.workouts.length, 1); assert.equal(n.cindy.length, 1);
  assert.deepEqual(n.settings.targets, { cal: 2400, protein: 120 });
  assert.deepEqual(n.settings.taxcfg, { defaultRate: 30, budgets: { Food: 200 }, taxStart: 4 });
});

test('preview counts; apply writes only what is new; a second run adds nothing; local edits are kept', async () => {
  const L = fresh(), norm = normalize(EXPORT()), saved = [];
  let p = previewImport(L, norm);
  assert.equal(p.total, 2 + 2 + 1 + 1 + 1 + 1 + 1);
  assert.deepEqual(p.rows.find((r) => r.name === 'meals'), { name: 'meals', label: 'MEALS', incoming: 2, fresh: 2, same: 0, differ: 0, skipped: 1 });
  assert.equal(L.meals.length, 0, 'preview writes nothing');
  const r1 = await applyImport(L, norm, {}, save(saved));
  assert.deepEqual(r1.added, { meals: 2, weights: 2, workouts: 1, cindy: 1, skills: 1, housing: 1, tx: 1 });
  assert.equal(r1.settings, true, 'defaults were still in place');
  assert.equal(L.plan.moveBalance, 900); assert.deepEqual(L.targets, { cal: 2400, protein: 120 }); assert.equal(L.tax.defaultRate, 30); assert.equal(L.tax.taxStart, 4);
  assert.equal(L.tax.transactions.length, 1);
  assert.ok(saved.includes('meals') && saved.includes('tax') && saved.includes('plan') && saved.includes('targets'));
  // re-run after editing something here
  L.meals[0].cal = 1; L.plan.moveBalance = 5;
  p = previewImport(L, norm);
  assert.equal(p.total, 0); assert.equal(p.rows.find((r) => r.name === 'meals').differ, 1); assert.equal(p.settings.defaults, false);
  const r2 = await applyImport(L, norm, {}, save([]));
  assert.deepEqual(r2.added, {}); assert.equal(r2.settings, false);
  assert.equal(L.meals[0].cal, 1, 'my edit stays'); assert.equal(L.plan.moveBalance, 5, 'my plan stays');
  const r3 = await applyImport(L, norm, { replaceSettings: true }, save([]));
  assert.equal(r3.settings, true); assert.equal(L.plan.moveBalance, 900);
});

test('imported entries sync to the other device', async () => {
  const r = repo(), laptop = device('laptop'), phone = device('phone');
  const L = laptop.L;
  await applyImport(L, normalize(EXPORT()), {}, async () => {});
  await laptop.sync(r); await phone.sync(r);
  assert.equal(phone.L.meals.length, 2); assert.equal(phone.L.tax.transactions.length, 1); assert.equal(phone.L.plan.moveBalance, 900);
  assert.equal(settingsAreDefault(phone.L), false); assert.equal(isDefaultSingle('plan', phone.L.plan), false);
});
