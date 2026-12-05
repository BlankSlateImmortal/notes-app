// Keeps the event log (js/events.js) on this device, in IndexedDB. Adding an event also tells whole-app sync there is something to
// send (the same 'outbox' signal notes use), and announces it on the store bus as 'events' so screens can repaint.
import * as db from './db.js';
import { bus, getSetting, setSetting } from './store.js';
import { makeEvent, mergeEvents, isValid, dayOf } from './events.js';

const emit = (type, detail) => bus.dispatchEvent(new CustomEvent(type, { detail }));

/** This device's name in event ids: "lap-x7k2" or "ph-q3m9", made once and kept. `kind` is 'lap' or 'ph'. */
export async function deviceId(kind = 'lap') {
  const key = `device:${kind}`;
  let id = await getSetting(key, null);
  if (!id) { id = `${kind}-${Math.random().toString(36).slice(2, 6).padEnd(4, '0')}`; await setSetting(key, id); }
  return id;
}

let kindOfDevice = 'lap';
/** The phone entry calls this first, so its events are named "ph-…". */
export const setDeviceKind = (k) => { kindOfDevice = k; };

/** Write one event. `payload` = { kind, ...fields }; throws a plain Error if it is not valid. Returns the event. */
export async function addEvent(payload) {
  const e = makeEvent({ device: await deviceId(kindOfDevice), ...payload });
  await db.put('events', e);
  await db.put('outbox', { op: 'event', id: e.id, at: Date.now() });
  emit('outbox'); emit('events', { added: [e.id] });
  return e;
}

export async function allEvents() {
  return (await db.all('events')).filter(isValid).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
}

/** Events that started on, or were written on, a day (cheap enough: the log is a few thousand small records at most). */
export async function eventsForDay(day) {
  return (await allEvents()).filter((e) => dayOf(e.start ?? e.at) === day);
}

/** Events pulled from the repo: stored without telling sync (they came from there). */
export async function putPulled(list) {
  const have = new Set((await db.all('events')).map((e) => e.id));
  const fresh = mergeEvents([], list).filter((e) => !have.has(e.id));
  for (const e of fresh) await db.put('events', e);
  if (fresh.length) emit('events', { added: fresh.map((e) => e.id) });
  return fresh.length;
}
