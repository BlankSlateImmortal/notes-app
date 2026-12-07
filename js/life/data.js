// Life's data: the same collections and fields as the user's "Daily Log + Life Plan" tracker (so an export of it imports as
// it is), kept in this device's settings store. Settings never go to the notes outbox, so none of this leaves the device except through the
// Life sync (js/life/sync.js, plan 1.1) sends it to the private data repo, one entry at a time.
import { bus, getSetting, setSetting, listNotes, getVault } from '../store.js';
import { TARGETS, PLAN_DEFAULTS, dayStr, addDays, cindyTrue, cindySets, PROGRAMS, cashFlow } from './defs.js';
import { hours as trackedHours } from './tracked.js';

const KEYS = {
  meals: [], weights: [], workouts: [], cindy: [], skills: [], housing: [], tracked: [], tasks: [], people: [], log: [],
  targets: TARGETS, plan: PLAN_DEFAULTS, tax: { transactions: [], defaultRate: 27.5, budgets: {}, taxStart: 1 },
  prefs: { program: 'vtaper', phosphor: 'white' },
};
const id = (p) => `${p}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

/** Everything, in one object: { meals, weights, workouts, cindy, skills, housing, targets, plan, tax, prefs }. */
export async function loadLife() {
  const out = {};
  await Promise.all(Object.entries(KEYS).map(async ([k, def]) => {
    const v = await getSetting(`life:${k}`, null);
    out[k] = v == null ? structuredClone(def) : Array.isArray(def) ? v : { ...def, ...v };
  }));
  return out;
}
/** Store one part of Life, then ask the sync runner to look in a few seconds (it listens for 'outbox'; Life has no outbox of its own). */
export async function save(L, k) {
  await setSetting(`life:${k}`, L[k]);
  bus.dispatchEvent(new CustomEvent('outbox', { detail: { life: k } }));
}

/* ---------- food ---------- */
export async function addMeal(L, { name, cal, protein, date = dayStr() }) {
  L.meals.push({ id: id('meal'), date, ts: Date.now(), name: String(name || 'Meal').slice(0, 80), cal: Math.round(cal), protein: Math.round(protein) });
  await save(L, 'meals');
}
export async function addWeight(L, lb, date = dayStr()) {
  L.weights = L.weights.filter((w) => w.date !== date).concat({ date, lb: Math.round(lb * 10) / 10 });
  await save(L, 'weights');
}
/** Totals per day: { 'YYYY-MM-DD': { cal, protein, weight } }. */
export function byDay(L) {
  const m = {};
  L.meals.forEach((x) => { const d = m[x.date] || (m[x.date] = { cal: 0, protein: 0, weight: null }); d.cal += x.cal || 0; d.protein += x.protein || 0; });
  L.weights.forEach((w) => { (m[w.date] || (m[w.date] = { cal: 0, protein: 0, weight: null })).weight = w.lb; });
  return m;
}
export const recentMeals = (L, n = 12) => L.meals.slice().sort((a, b) => (b.date.localeCompare(a.date)) || (b.ts - a.ts)).slice(0, n);
/** The last `n` days, oldest first, as [date, value] (calories), and the weigh-ins in that span. */
export function lastDays(L, n = 14, today = dayStr()) {
  const m = byDay(L);
  const days = Array.from({ length: n }, (_, i) => addDays(today, i - n + 1));
  return { days, cal: days.map((d) => m[d]?.cal || 0), weight: days.map((d) => m[d]?.weight ?? null) };
}

/* ---------- workouts ---------- */
export const program = (L) => PROGRAMS[L.prefs.program] || PROGRAMS.vtaper;
export const todayDay = (L) => program(L).byWeekday[new Date().getDay()];
/** Set one set of one lift on (date, day); an empty reps value removes it. Saves the whole workout document. */
export async function setSet(L, { date, day, key, n, w, r }) {
  const P = program(L);
  const docId = `${date}_${day}`;
  let doc = L.workouts.find((x) => x.id === docId);
  if (!doc) { doc = { id: docId, date, day, dayName: P.days[day]?.name || day, program: L.prefs.program, ts: Date.now(), lifts: [] }; L.workouts.push(doc); }
  let lift = doc.lifts.find((x) => x.key === key);
  if (!lift) { const def = P.days[day].lifts.find((l) => l[0] === key); lift = { key, name: def ? def[1] : key, sets: [] }; doc.lifts.push(lift); }
  lift.sets = lift.sets.filter((s) => s.n !== n);
  if (r !== '' && r != null && Number.isFinite(+r)) lift.sets.push({ n, w: w === '' || w == null ? null : +w, r: Math.round(+r) });
  lift.sets.sort((a, b) => a.n - b.n);
  doc.lifts = doc.lifts.filter((x) => x.sets.length);
  if (!doc.lifts.length) L.workouts = L.workouts.filter((x) => x !== doc);
  doc.ts = Date.now();
  await save(L, 'workouts');
}
/** The last time a lift was done before `date`: { date, sets } or null. */
export function lastLift(L, key, before = dayStr()) {
  const hits = L.workouts.filter((w) => w.date < before && w.lifts.some((l) => l.key === key)).sort((a, b) => b.date.localeCompare(a.date));
  return hits[0] ? { date: hits[0].date, sets: hits[0].lifts.find((l) => l.key === key).sets } : null;
}
export function liftHistory(L, key) {
  return L.workouts.filter((w) => w.lifts.some((l) => l.key === key)).sort((a, b) => a.date.localeCompare(b.date))
    .map((w) => ({ date: w.date, sets: w.lifts.find((l) => l.key === key).sets }));
}
/** The most useful single number per session: heaviest set (or most reps for bodyweight work with nothing added). */
export const topSet = (sets) => {
  const loaded = sets.filter((s) => s.w);
  return loaded.length ? Math.max(...loaded.map((s) => s.w)) : Math.max(0, ...sets.map((s) => s.r));
};
export const fmtSet = (s) => (s.w ? `${s.w}×${s.r}` : `${s.r}`);
export async function addCindy(L, p, u, q, date = dayStr()) {
  L.cindy.push({ id: id('cindy'), date, pullups: p, pushups: u, squats: q, sets: cindySets(p, u, q), trueSets: cindyTrue(p, u, q), minutes: 20, ts: Date.now() });
  await save(L, 'cindy');
}
export function sessions(L) {
  const w = L.workouts.map((x) => ({ date: x.date, ts: x.ts, name: `${PROGRAMS[x.program]?.name || 'V-Taper'} · ${x.dayName}`,
    sets: x.lifts.reduce((n, l) => n + l.sets.length, 0), volume: x.lifts.reduce((n, l) => n + l.sets.reduce((m, s) => m + (s.w || 0) * s.r, 0), 0) }));
  const c = L.cindy.map((x) => ({ date: x.date, ts: x.ts, name: 'Cindy', sets: x.sets, reps: x.pullups + x.pushups + x.squats }));
  return w.concat(c).sort((a, b) => b.date.localeCompare(a.date) || b.ts - a.ts);
}

/* ---------- money ---------- */
export const plan = (L) => ({ ...PLAN_DEFAULTS, ...L.plan });
export const flow = (L) => cashFlow(plan(L));
export const month = (d = dayStr()) => d.slice(0, 7);
/** One month of the ledger: totals, by stream, by category. Sales tax collected is never income. */
export function monthTotals(L, m = month()) {
  const tx = L.tax.transactions.filter((x) => (x.date || '').slice(0, 7) === m);
  const sum = (f) => tx.filter(f).reduce((n, x) => n + (+x.amount || 0), 0);
  const income = sum((x) => x.type === 'income'), refunds = sum((x) => x.type === 'refund'), expenses = sum((x) => x.type === 'expense');
  const paid = sum((x) => x.type === 'tax');
  const net = income - refunds - expenses;
  const rate = +L.tax.defaultRate || 27.5;
  const reserve = Math.max(0, net) * (rate / 100);
  const streams = {};
  tx.forEach((x) => {
    if (!['income', 'refund', 'expense'].includes(x.type)) return;
    const s = streams[x.stream || 'Shared / General'] || (streams[x.stream || 'Shared / General'] = { income: 0, refunds: 0, expenses: 0 });
    s[x.type === 'income' ? 'income' : x.type === 'refund' ? 'refunds' : 'expenses'] += +x.amount || 0;
  });
  const cats = {};
  tx.filter((x) => x.type === 'expense').forEach((x) => { const c = x.cat || 'Other'; cats[c] = (cats[c] || 0) + (+x.amount || 0); });
  return { tx: tx.sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0)), income: income - refunds, expenses, net, reserve, paid, gap: reserve - paid, streams, cats, rate };
}
export function lastMonths(L, n = 6, m = month()) {
  const [y, mo] = m.split('-').map(Number);
  return Array.from({ length: n }, (_, i) => { const d = new Date(y, mo - 1 - (n - 1 - i), 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; })
    .map((k) => ({ m: k, ...monthTotals(L, k) }));
}
export function taxYear(L, y = new Date().getFullYear()) {
  const start = L.tax.taxStart || 1;
  const months = Array.from({ length: 12 }, (_, i) => { const d = new Date(y, start - 1 + i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
  const rows = months.map((k) => ({ m: k, ...monthTotals(L, k) }));
  const tot = rows.reduce((a, r) => ({ income: a.income + r.income, expenses: a.expenses + r.expenses, net: a.net + r.net, reserve: a.reserve + r.reserve, paid: a.paid + r.paid }), { income: 0, expenses: 0, net: 0, reserve: 0, paid: 0 });
  const streams = {};
  rows.forEach((r) => Object.entries(r.streams).forEach(([k, v]) => { const s = streams[k] || (streams[k] = { income: 0, expenses: 0 }); s.income += v.income - v.refunds; s.expenses += v.expenses; }));
  const cats = {};
  rows.forEach((r) => Object.entries(r.cats).forEach(([k, v]) => { cats[k] = (cats[k] || 0) + v; }));
  return { rows, tot, streams, cats };
}
export async function addTx(L, doc) { L.tax.transactions.push(doc); await save(L, 'tax'); }
export async function moveFund(L, key, amount, out) {
  L.plan = { ...plan(L), [key]: Math.max(0, Math.round(((+plan(L)[key] || 0) + (out ? -amount : amount)) * 100) / 100) };
  await save(L, 'plan');
  return L.plan[key];
}
export function csv(rows) {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return ['date,type,stream,category,amount,description,reference', ...rows.map((x) => [x.date, x.type, x.stream, x.cat || '', x.amount, x.description || '', x.reference || ''].map(q).join(','))].join('\n');
}

/* ---------- action: skill hours + what the YouTube orbit records ---------- */
const MIN = 60000;
/** Every YouTube video note with the history the YouTube room keeps (js/views/youtube.js). */
export async function videos() {
  const v = await getVault('youtube');
  if (!v) return [];
  const notes = (await listNotes('youtube')).filter((n) => !n.meta?.loose); // loose corkboard ideas are not videos yet
  return notes.map((n) => {
    const m = n.meta || {};
    const log = Array.isArray(m.log) ? m.log : [];
    const stage = m.stage || 'idea';
    return {
      id: n.id, title: n.title || 'Untitled idea', stage, created: n.createdAt || 0, updated: n.updatedAt || 0,
      scriptMs: m.scriptMs || 0, scriptDays: m.scriptDays || {}, titles: Array.isArray(m.titles) ? m.titles : [], thumbs: Array.isArray(m.thumbs) ? m.thumbs : [],
      log, concept: m.concept || '', channel: m.channel || '', characters: m.characters || '', fromWriting: n.movedFrom === 'writing' || m.from === 'writing',
    };
  }).sort((a, b) => b.updated - a.updated);
}
/** Hours per skill: script time comes from the YouTube orbit by itself; editing and Blender also from the laptop helper's sessions; the rest from logged sessions. */
export function skillHours(L, vids, { days = null, today = dayStr() } = {}) {
  const since = days ? addDays(today, -(days - 1)) : '0000';
  const h = {};
  L.skills.filter((x) => (x.date || '') >= since).forEach((x) => { h[x.skill] = (h[x.skill] || 0) + (+x.minutes || 0) / 60; });
  vids.forEach((v) => Object.entries(v.scriptDays).forEach(([d, ms]) => { if (d >= since) h.script = (h.script || 0) + ms / 3600000; }));
  Object.entries(trackedHours(L, since)).forEach(([k, v]) => { h[k] = (h[k] || 0) + v; }); // what the laptop helper recorded
  return h;
}
export async function addSkill(L, { skill, minutes, video = '', date = dayStr(), type = '' }) {
  L.skills.push({ id: id('skill'), skill, date, minutes: Math.round(minutes), video, type, created: Date.now() });
  await save(L, 'skills');
}
/** Time spent in each stage of one video, from its stage log (the current stage runs until now). */
export function stageTimes(v, now = Date.now()) {
  const out = {};
  const log = v.log.length ? v.log : [{ s: v.stage, at: v.created || now }];
  log.forEach((e, i) => {
    const end = log[i + 1]?.at || (v.stage === 'posted' || v.stage === 'scrapped' ? e.at : now);
    out[e.s] = out[e.s] || { ms: 0, from: e.at, to: end };
    out[e.s].ms += Math.max(0, end - e.at);
    out[e.s].to = end;
  });
  return out;
}
/** By concept: ideas, posted, scrapped, average script hours; plus how often each character and channel is used. */
export function ideaStats(vids) {
  const concepts = {}, chars = {}, chans = {};
  vids.forEach((v) => {
    const c = v.concept || 'No concept yet';
    const r = concepts[c] || (concepts[c] = { ideas: 0, posted: 0, scrapped: 0, ms: 0 });
    r.ideas += 1; if (v.stage === 'posted') r.posted += 1; if (v.stage === 'scrapped') r.scrapped += 1; r.ms += v.scriptMs;
    if (v.characters) chars[v.characters] = (chars[v.characters] || 0) + 1;
    if (v.channel) chans[v.channel] = (chans[v.channel] || 0) + 1;
  });
  return { concepts, chars, chans };
}
export const fmtH = (ms) => { const m = Math.round(ms / MIN); return `${Math.floor(m / 60)}H${String(m % 60).padStart(2, '0')}`; };
