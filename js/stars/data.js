// Loads what the sky shows (plan 1.3): the stars, their orbits and moons, from vaults and notes on this device.
import { listVaults, allNotes, getSetting, setSetting, openedTimes, pendingCount, bus } from '../store.js';
import { buildSky } from './model.js';
import { isOpen as liesOpen } from '../cabinet/lies.js';
import { allEvents } from '../event-store.js';

/** Newest entry per Life channel (device settings, js/life/data.js), so Life's moons glow like the rest. */
async function lifeActivity(noteTimes) {
  const [meals, weights, workouts, cindy, skills, tax] = await Promise.all(['meals', 'weights', 'workouts', 'cindy', 'skills', 'tax'].map((k) => getSetting(`life:${k}`, null)));
  const newest = (...lists) => Math.max(0, ...lists.flat().filter(Boolean).map((x) => x.ts || x.createdAt || x.created || (x.date ? Date.parse(x.date) : 0)));
  return { food: newest(meals || [], weights || []), workout: newest(workouts || [], cindy || []), money: newest(tax?.transactions || []), action: Math.max(newest(skills || []), noteTimes.youtube || 0) };
}

export const customOrbits = () => getSetting('stars:orbits', {});
export async function addCustomOrbit(starId, name) {
  const all = await customOrbits();
  const list = all[starId] || [];
  const n = String(name || '').trim().slice(0, 40);
  if (!n || list.includes(n)) return n;
  all[starId] = [...list, n];
  await setSetting('stars:orbits', all);
  bus.dispatchEvent(new CustomEvent('vaults')); // redraw the sky
  return n;
}

/** The sky, the pending sync count and the notes (for Recent and search). */
export async function loadSky() {
  await import('./page-actions.js').then((A) => A.pinYouTube()).catch(() => {}); // boards Y3/Y5: videos keep their cabinet when the channel changes
  const [vaults, notes, openedAt, custom, pending] = await Promise.all([listVaults(), allNotes(), openedTimes(), customOrbits(), pendingCount()]);
  const noteTimes = {};
  notes.forEach((n) => { noteTimes[n.vaultId] = Math.max(noteTimes[n.vaultId] || 0, n.updatedAt || 0); });
  const showHidden = liesOpen();
  const sky = buildSky({ vaults, notes, openedAt, showHidden, customOrbits: custom, lifeLast: await lifeActivity(noteTimes) });
  const page = { notes, events: await allEvents().catch(() => []), stored: await getSetting('stars:cabinets', null), custom };
  return { sky, vaults, notes, pending, page };
}

export function watchSky(cb) {
  const run = () => loadSky().then(cb);
  bus.addEventListener('vaults', run);
  bus.addEventListener('notes', run);
  run();
  return () => { bus.removeEventListener('vaults', run); bus.removeEventListener('notes', run); };
}
