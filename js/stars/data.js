// Loads what the sky shows (plan 1.3): the stars, their orbits and moons, from vaults and notes on this device.
import { listVaults, allNotes, getSetting, setSetting, openedTimes, pendingCount, bus } from '../store.js';
import { buildSky } from './model.js';
import { isOpen as liesOpen } from '../cabinet/lies.js';
import { isOrbitOpen, isStarOpen } from '../intent/model.js';
import { currentSession } from '../intent/store.js';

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

/** The sky plus the live open/sealed answer from today's session, the pending sync count and the notes (for Recent and search). */
export async function loadSky() {
  const [vaults, notes, openedAt, custom, session, pending] = await Promise.all([listVaults(), allNotes(), openedTimes(), customOrbits(), currentSession(), pendingCount()]);
  const noteTimes = {};
  notes.forEach((n) => { noteTimes[n.vaultId] = Math.max(noteTimes[n.vaultId] || 0, n.updatedAt || 0); });
  const showHidden = liesOpen();
  const sky = buildSky({ vaults, notes, openedAt, showHidden, customOrbits: custom, lifeLast: await lifeActivity(noteTimes) });
  // School is governed by its own code (lies.js), not by intentions; Life is always open
  const isOpen = (starId, orbitId) => starId === 'school' || (orbitId ? isOrbitOpen(session, starId, orbitId) : isStarOpen(session, starId));
  return { sky, isOpen, vaults, notes, pending, session };
}

export function watchSky(cb) {
  const run = () => loadSky().then(cb);
  bus.addEventListener('vaults', run);
  bus.addEventListener('notes', run);
  bus.addEventListener('intent', run);
  run();
  return () => { bus.removeEventListener('vaults', run); bus.removeEventListener('notes', run); bus.removeEventListener('intent', run); };
}
