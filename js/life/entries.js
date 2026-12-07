// Life as entries (docs/plans/life-vault.md 1.1 and 1.2): the same data, seen one entry at a time, so sync and import can merge a
// single meal or ledger line without touching the rest. Pure functions over the Life object `L` (js/life/data.js); no storage here.
//   key = "<collection>/<id>" for entries, and "targets" | "plan" | "taxcfg" for the three settings documents.
import { TARGETS, PLAN_DEFAULTS } from './defs.js';

/** Key order never matters for equality or ids. */
export const stable = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));
const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };

/** Entries without an id of their own get one made from their content, so a re-run lands on the same key. */
const idOr = (p) => (x) => x.id || `${p}-${hash(stable(x))}`;

/** The entry collections: where they live in L, how each entry is keyed, and which stored setting holds them. */
export const SPECS = {
  meals: { get: (L) => L.meals, set: (L, a) => { L.meals = a; }, key: idOr('meal'), store: 'meals' },
  weights: { get: (L) => L.weights, set: (L, a) => { L.weights = a; }, key: (x) => x.date, store: 'weights' }, // one weigh-in per day
  workouts: { get: (L) => L.workouts, set: (L, a) => { L.workouts = a; }, key: idOr('workout'), store: 'workouts' },
  cindy: { get: (L) => L.cindy, set: (L, a) => { L.cindy = a; }, key: idOr('cindy'), store: 'cindy' },
  skills: { get: (L) => L.skills, set: (L, a) => { L.skills = a; }, key: idOr('skill'), store: 'skills' },
  housing: { get: (L) => L.housing, set: (L, a) => { L.housing = a; }, key: idOr('home'), store: 'housing' },
  tasks: { get: (L) => L.tasks || [], set: (L, a) => { L.tasks = a; }, key: (x) => x.id, store: 'tasks' }, // the off-computer checklist (js/life/tasks.js)
  people: { get: (L) => L.people || [], set: (L, a) => { L.people = a; }, key: (x) => x.id, store: 'people' }, // the People log, private (js/private/people.js)
  tracked: { get: (L) => L.tracked, set: (L, a) => { L.tracked = a; }, key: (x) => x.id, store: 'tracked' }, // the laptop helper's sessions, as edited here
  log: { get: (L) => L.log || [], set: (L, a) => { L.log = a; }, key: (x) => x.id, store: 'log' }, // the design log (js/log/), private, read on the phone
  tx: { get: (L) => L.tax.transactions, set: (L, a) => { L.tax = { ...L.tax, transactions: a }; }, key: idOr('tx'), store: 'tax' },
};
const SINGLES = { targets: 'targets', plan: 'plan', taxcfg: 'tax' }; // key -> stored setting

export const TOMB = Object.freeze({ deleted: true });
export const isTomb = (v) => !!v && v.deleted === true && Object.keys(v).length === 1;

export const entryKey = (name, x) => { const k = SPECS[name].key(x); return k ? `${name}/${k}` : null; };
export const taxCfg = (L) => ({ defaultRate: L.tax.defaultRate, budgets: L.tax.budgets || {}, taxStart: L.tax.taxStart || 1 });

/** Every entry and setting of L as { key: value }. */
export function flatten(L) {
  const out = {};
  for (const name of Object.keys(SPECS)) for (const x of SPECS[name].get(L) || []) { const k = entryKey(name, x); if (k) out[k] = x; }
  out.targets = L.targets; out.plan = L.plan; out.taxcfg = taxCfg(L);
  return out;
}

/**
 * Put changes into L (in place): { key: value } where a tombstone removes the entry. Settings documents replace the whole document.
 * Returns the names of the stored settings that changed, to be saved ('meals', 'tax', ...).
 */
export function applyEntries(L, changes) {
  const touched = new Set();
  const byName = {};
  for (const [k, v] of Object.entries(changes)) {
    if (k in SINGLES) {
      if (isTomb(v)) continue; // a settings document is never deleted
      if (k === 'targets') L.targets = { ...L.targets, ...v };
      else if (k === 'plan') L.plan = { ...L.plan, ...v };
      else L.tax = { ...L.tax, ...v };
      touched.add(SINGLES[k]);
      continue;
    }
    const i = k.indexOf('/');
    const name = k.slice(0, i);
    if (!SPECS[name]) continue; // from a newer app version: leave it alone
    (byName[name] ||= {})[k.slice(i + 1)] = v;
  }
  for (const [name, ch] of Object.entries(byName)) {
    const spec = SPECS[name];
    const list = (spec.get(L) || []).slice();
    const at = new Map(list.map((x, i) => [String(spec.key(x)), i]));
    const drop = new Set();
    for (const [id, v] of Object.entries(ch)) {
      const i = at.get(id);
      if (isTomb(v)) { if (i != null) drop.add(i); continue; }
      if (i != null) list[i] = v; else { at.set(id, list.length); list.push(v); }
    }
    spec.set(L, list.filter((_, i) => !drop.has(i)));
    touched.add(spec.store);
  }
  return [...touched];
}

const DEFAULTS = { targets: TARGETS, plan: PLAN_DEFAULTS, taxcfg: { defaultRate: 27.5, budgets: {}, taxStart: 1 } };
/** True while a settings document ('targets' | 'plan' | 'taxcfg') is still what a fresh install has. */
export const isDefaultSingle = (key, value) => key in DEFAULTS && stable(value) === stable(DEFAULTS[key]);
/** True while all three settings documents are still the defaults (so an import may fill them without asking). */
export const settingsAreDefault = (L) => isDefaultSingle('targets', L.targets) && isDefaultSingle('plan', L.plan) && isDefaultSingle('taxcfg', taxCfg(L));
