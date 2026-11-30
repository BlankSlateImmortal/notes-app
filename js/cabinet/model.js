// Cabinet data (plan steps 1.1, 1.4). No drawing here: the 3D scene (and the plain drawer)
// both read this. One top-level folder per vault; sub-vaults sit INSIDE their parent folder
// (user's pick, 2026-11-29).
import { peekOf } from './snippet.js';
import { listVaults, allNotes, pendingCount, bus, holdsNotes, getSetting, setSetting } from '../store.js';

const href = (v) => v.external || `#/v/${encodeURIComponent(v.id)}`;

function describe(v, counts, byVault) {
  const n = counts[v.id] || 0;
  const meta = v.external ? 'opens your Epitaph site ↗'
    : v.theme === 'grades' ? 'grades · on this device only'
      : v.theme === 'gradebook' ? 'type grades in · feeds School'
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

/** Load everything the cabinet shows. */
export async function loadCabinet() {
  const [vaults, notes, pending] = await Promise.all([listVaults(), allNotes(), pendingCount()]);
  return { vaults, notes, pending, folders: buildFolders(vaults, notes) };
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
