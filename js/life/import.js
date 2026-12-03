// Life import (docs/plans/life-vault.md 1.2): reads the file the tracker's "Download all my data (JSON)" button makes and brings it
// into Life. Three rules: show counts before writing anything; never overwrite an entry already here (so a re-run adds nothing twice
// and keeps edits made since); the three settings documents are only filled while they are still the defaults, unless asked.
// Pure functions: the caller passes `save(L, name)` to write.
import { SPECS, entryKey, applyEntries, stable, settingsAreDefault, taxCfg } from './entries.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const num = (v) => (v === '' || v == null ? NaN : +v);

/** Parse the file's text; throws an Error with a plain message when it is not the tracker's export. */
export function parseExport(text) {
  let j;
  try { j = JSON.parse(text); } catch { throw new Error('That file is not readable JSON. Use the file the tracker downloaded.'); }
  if (!j || typeof j !== 'object' || j.app !== 'daily-log-life-plan') throw new Error('That is not an export from the Daily Log + Life Plan. In the tracker press "Download all my data (JSON)" and pick that file.');
  if (j.version !== 1) throw new Error(`That export is version ${j.version}; this app reads version 1.`);
  return j;
}

/** Each fixer returns the entry in Life's shape, or null when it is unusable (counted as skipped, never dropped silently). */
const FIX = {
  meals(x) { if (!DATE.test(x.date) || !Number.isFinite(num(x.cal))) return null; return { ...x, name: String(x.name || 'Meal').slice(0, 80), cal: Math.round(+x.cal), protein: Math.round(num(x.protein) || 0), ts: num(x.ts) || 0 }; },
  weights(x) { const date = DATE.test(x.date) ? x.date : DATE.test(x.id) ? x.id : null; const lb = num(x.lb ?? x.weight); if (!date || !(lb > 0)) return null; const { id, weight, ...rest } = x; return { ...rest, date, lb: Math.round(lb * 10) / 10 }; },
  workouts(x) { if (!DATE.test(x.date) || !Array.isArray(x.lifts)) return null; return { ...x, id: x.id || `${x.date}_${x.day || 'x'}`, ts: num(x.ts) || 0 }; },
  cindy(x) { if (!DATE.test(x.date)) return null; return { ...x, pullups: num(x.pullups) || 0, pushups: num(x.pushups) || 0, squats: num(x.squats) || 0 }; },
  skills(x) { if (!DATE.test(x.date) || !x.skill || !(num(x.minutes) >= 0)) return null; return { ...x, minutes: Math.round(+x.minutes) }; },
  housing(x) { return x.country || x.address || x.url ? { ...x } : null; },
  tx(x) { if (!DATE.test(x.date) || !x.type || !(num(x.amount) > 0)) return null; return { ...x, amount: +x.amount }; },
};
export const LABELS = { meals: 'MEALS', weights: 'WEIGH-INS', workouts: 'WORKOUTS', cindy: 'CINDY RUNS', skills: 'SKILL SESSIONS', housing: 'PROPERTIES', tx: 'LEDGER ENTRIES' };

/** The export in Life's shape: { meals, weights, workouts, cindy, skills, housing, tx, settings: { targets, plan, taxcfg }, skipped }. */
export function normalize(j) {
  const src = { meals: j.meals, weights: j.weights, workouts: j.workouts, cindy: j.cindy, skills: j.skillSessions ?? j.skills,
    housing: j.settings?.housing?.properties, tx: j.settings?.taxTracker?.transactions };
  const out = { skipped: {}, settings: {} };
  for (const [name, arr] of Object.entries(src)) {
    const list = [], seen = new Set();
    let bad = 0;
    for (const raw of Array.isArray(arr) ? arr : []) {
      const y = raw && typeof raw === 'object' && !Array.isArray(raw) ? FIX[name]({ ...raw }) : null;
      const k = y ? entryKey(name, y) : null;
      if (!k) { bad++; continue; }
      if (seen.has(k)) continue; // the same entry twice in one file counts once
      seen.add(k); list.push(y);
    }
    out[name] = list; out.skipped[name] = bad;
  }
  const s = j.settings || {};
  if (s.targets && typeof s.targets === 'object') out.settings.targets = { cal: num(s.targets.cal) > 0 ? +s.targets.cal : undefined, protein: num(s.targets.protein) > 0 ? +s.targets.protein : undefined };
  if (out.settings.targets) for (const k of Object.keys(out.settings.targets)) if (out.settings.targets[k] === undefined) delete out.settings.targets[k];
  if (s.lifePlan && typeof s.lifePlan === 'object') out.settings.plan = s.lifePlan;
  const t = s.taxTracker;
  if (t && typeof t === 'object') {
    const cfg = {};
    if (Number.isFinite(num(t.defaultRate))) cfg.defaultRate = +t.defaultRate;
    if (t.budgets && typeof t.budgets === 'object' && !Array.isArray(t.budgets)) cfg.budgets = t.budgets;
    if (num(t.taxStart) >= 1 && num(t.taxStart) <= 12) cfg.taxStart = +t.taxStart;
    out.settings.taxcfg = cfg;
  }
  return out;
}

/** { has: the file carries settings, differs: they are not what is here already, defaults: what is here is still the defaults } */
function settingsInfo(L, norm) {
  const s = norm.settings;
  const cur = { targets: L.targets, plan: L.plan, taxcfg: taxCfg(L) };
  const keys = Object.keys(s).filter((k) => s[k] && Object.keys(s[k]).length);
  return { has: keys.length > 0, differs: keys.some((k) => stable({ ...cur[k], ...s[k] }) !== stable(cur[k])), defaults: settingsAreDefault(L) };
}
const existing = (L, name) => new Map((SPECS[name].get(L) || []).map((x) => [entryKey(name, x), x]));

/** Counts per collection against what is already here: { rows: [{ name, label, incoming, fresh, same, differ, skipped }], settings } */
export function previewImport(L, norm) {
  const rows = Object.keys(LABELS).map((name) => {
    const have = existing(L, name);
    let fresh = 0, same = 0, differ = 0;
    for (const x of norm[name]) {
      const k = entryKey(name, x), h = have.get(k);
      if (!h) fresh++; else if (stable(h) === stable(x)) same++; else differ++;
    }
    return { name, label: LABELS[name], incoming: norm[name].length, fresh, same, differ, skipped: norm.skipped[name] || 0 };
  });
  return { rows, total: rows.reduce((n, r) => n + r.fresh, 0), settings: settingsInfo(L, norm) };
}

/**
 * Write it. Only entries not already here are added; settings are filled when still the defaults or when `replaceSettings`.
 * `save(L, name)` stores one setting. Returns { added: { name: n }, settings: boolean }.
 */
export async function applyImport(L, norm, { replaceSettings = false } = {}, save) {
  const changes = {}, added = {};
  for (const name of Object.keys(LABELS)) {
    const have = existing(L, name);
    for (const x of norm[name]) { const k = entryKey(name, x); if (!have.has(k)) { changes[k] = structuredClone(x); added[name] = (added[name] || 0) + 1; } }
  }
  const info = settingsInfo(L, norm);
  const useSettings = info.has && info.differs && (replaceSettings || info.defaults);
  if (useSettings) {
    const s = norm.settings;
    if (s.targets) changes.targets = structuredClone(s.targets);
    if (s.plan) changes.plan = structuredClone(s.plan);
    if (s.taxcfg) changes.taxcfg = structuredClone({ ...taxCfg(L), ...s.taxcfg });
  }
  const touched = applyEntries(L, changes);
  for (const name of touched) await save(L, name);
  return { added, settings: useSettings };
}
