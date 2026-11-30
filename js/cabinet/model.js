// Cabinet data (plan steps 1.1, 1.4). No drawing here: the 3D scene (and the plain drawer)
// both read this. One top-level folder per vault; sub-vaults sit INSIDE their parent folder
// (user's pick, 2026-11-29).
import { peekOf } from './snippet.js';
import { loadBook, toDashboard } from '../gradebook.js';
import { loadUnf } from '../unf.js';
import { cumulative } from '../unf-gpa.js';
import { listVaults, allNotes, pendingCount, bus, holdsNotes, getSetting, setSetting } from '../store.js';

const href = (v) => v.external || `#/v/${encodeURIComponent(v.id)}`;

function describe(v, counts, byVault) {
  const n = counts[v.id] || 0;
  const meta = v.external ? 'opens your Epitaph site ↗'
    : v.theme === 'grades' ? 'grades · on this device only'
      : v.theme === 'gradebook' ? 'type grades in · feeds School'
        : v.theme === 'unf' ? 'degree · grades · schedule · on this device only'
        : `${n} note${n === 1 ? '' : 's'}`;
  return {
    id: v.id, name: v.name, num: v.num, theme: v.theme || null, href: href(v),
    external: !!v.external, holdsNotes: holdsNotes(v), noteCount: n, meta, children: [],
    peek: holdsNotes(v) ? peekOf(v.theme, byVault[v.id] || []) : null, // the pull-up snippet (3.1)
  };
}

/** Top-level folders in order, each with its sub-vaults in `children`. */
export function buildFolders(vaults, notes) {
  const counts = {};
  const byVault = {};
  notes.forEach((n) => { counts[n.vaultId] = (counts[n.vaultId] || 0) + 1; (byVault[n.vaultId] ||= []).push(n); });
  Object.values(byVault).forEach((list) => list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)));
  const sorted = [...vaults].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const byId = new Map(sorted.map((v) => [v.id, { ...describe(v, counts, byVault), parent: v.parent || null }]));
  const top = [];
  byId.forEach((f) => {
    const parent = f.parent && byId.get(f.parent);
    (parent ? parent.children : top).push(f);
  });
  return top;
}

// 3.2: School and Gradebook have no notes; their snippets read the same local data the School dashboard does (never leaves the device).
async function gradePeeks() {
  const out = { school: null, gradebook: null, unf: null };
  try {
    const [imported, book] = await Promise.all([getSetting('grades-data', null), loadBook()]);
    const D = imported || toDashboard(book);
    const gpaOf = (d) => {
      if (!d) return null;
      if (d.official_cumulative_gpa != null) return { gpa: d.official_cumulative_gpa, label: 'cumulative' };
      const last = (d.snapshots || [])[(d.snapshots || []).length - 1];
      return last?.gpa != null ? { gpa: last.gpa, label: 'this month' } : null;
    };
    const active = (D?.courses || []).filter((c) => c.state === 'active');
    const g = gpaOf(D);
    out.school = D ? { courses: (D.courses || []).length, active: active.length, gpa: g?.gpa ?? null, gpaLabel: g?.label || '', source: imported ? 'Canvas' : 'Gradebook' } : { courses: 0, active: 0, gpa: null };
    out.gradebook = { courses: book.courses.length, active: book.courses.filter((c) => c.state === 'active').length };
    const u = await loadUnf();
    out.unf = { terms: u.terms.length, courses: u.terms.reduce((n, t) => n + t.courses.length, 0), gpa: cumulative(u).gpa };
  } catch { /* no data: the cards just say so */ }
  return out;
}

/** Load everything the cabinet shows. */
export async function loadCabinet() {
  const [vaults, notes, pending, grades] = await Promise.all([listVaults(), allNotes(), pendingCount(), gradePeeks()]);
  const folders = buildFolders(vaults, notes);
  const put = (f) => {
    if (f.theme === 'grades') f.peek = { total: 0, recent: [], grades: grades.school };
    if (f.theme === 'gradebook') f.peek = { total: 0, recent: [], grades: grades.gradebook };
    if (f.theme === 'unf') f.peek = { total: 0, recent: [], grades: grades.unf };
    f.children.forEach(put);
  };
  folders.forEach(put);
  return { vaults, notes, pending, folders };
}

/** Call `cb` now and again whenever the vault list changes; returns an unsubscribe. */
export function watchCabinet(cb) {
  const run = () => loadCabinet().then(cb);
  bus.addEventListener('vaults', run);
  run();
  return () => bus.removeEventListener('vaults', run);
}

// 1.4 — plain fallback switch. The 3D cabinet only runs when nothing says otherwise.
export const reducedMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
export const animationsOn = async () => (await getSetting('animations', true)) !== false;
export const setAnimations = (on) => setSetting('animations', !!on);

/** True when the 3D home may run: user hasn't turned animations off, device doesn't ask for less motion, CSS 3D works. */
export async function use3D() {
  if (reducedMotion()) return false;
  if (!(typeof CSS !== 'undefined' && CSS.supports && CSS.supports('transform-style', 'preserve-3d'))) return false;
  return animationsOn();
}
