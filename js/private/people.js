// The People log (plan S9, step 9.4): birthdays, gifts you received, and notes about friends. Private: it lives behind the lock, in
// Life's data (collection `people`, js/life/entries.js), so it syncs entry by entry to the private data repo like the rest of Life.
// Pure functions over the Life object `L`; the screen is js/views/private.js.
//
//   person = { id, name, birthday: 'MM-DD' | 'YYYY-MM-DD' | '', notes: [{ id, at, text }], gifts: [{ id, date, what, note }], createdAt }

export const NAME_MAX = 60, TEXT_MAX = 600;
const clean = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const mkId = (p, now) => `${p}-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** A birthday as typed: '07-14', '7/14', '2001-07-14', 'July 14'. Returns 'MM-DD' or 'YYYY-MM-DD', or '' when it isn't a date. */
export function cleanBirthday(s) {
  const t = String(s ?? '').trim();
  if (!t) return '';
  let y = null, m, d;
  let x;
  if ((x = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) [, y, m, d] = x;
  else if ((x = t.match(/^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{4}))?$/))) [, m, d, y] = x;
  else if ((x = t.match(/^([a-z]+)\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?$/i))) {
    const i = MONTHS.findIndex((n) => n.toLowerCase().startsWith(x[1].toLowerCase().slice(0, 3)));
    if (i < 0) return '';
    m = i + 1; d = x[2]; y = x[3];
  } else return '';
  m = Number(m); d = Number(d);
  const days = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= days[m - 1])) return '';
  const md = `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return y ? `${y}-${md}` : md;
}
const mdOf = (b) => (b ? b.slice(-5) : '');

export function addPerson(L, { name, birthday = '' }, now = Date.now()) {
  const n = clean(name, NAME_MAX);
  if (!n) return null;
  L.people = L.people || [];
  const p = { id: mkId('person', now), name: n, birthday: cleanBirthday(birthday), notes: [], gifts: [], createdAt: now };
  L.people.push(p);
  return p;
}
const find = (L, id) => (L.people || []).find((p) => p.id === id) || null;
export function editPerson(L, id, { name, birthday }) {
  const p = find(L, id); if (!p) return null;
  if (name !== undefined) { const n = clean(name, NAME_MAX); if (n) p.name = n; }
  if (birthday !== undefined) p.birthday = cleanBirthday(birthday);
  return p;
}
export function removePerson(L, id) { const before = (L.people || []).length; L.people = (L.people || []).filter((p) => p.id !== id); return L.people.length < before; }
export function addNote(L, id, text, now = Date.now()) {
  const p = find(L, id); const t = clean(text, TEXT_MAX);
  if (!p || !t) return null;
  const n = { id: mkId('pn', now), at: now, text: t };
  p.notes = [...(p.notes || []), n];
  return n;
}
export function addGift(L, id, { what, date, note = '' }, now = Date.now()) {
  const p = find(L, id); const w = clean(what, 120);
  if (!p || !w) return null;
  const g = { id: mkId('pg', now), date: /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : new Date(now).toISOString().slice(0, 10), what: w, note: clean(note, TEXT_MAX) };
  p.gifts = [...(p.gifts || []), g];
  return g;
}
export function removeItem(L, id, kind, itemId) {
  const p = find(L, id); if (!p) return false;
  const k = kind === 'gift' ? 'gifts' : 'notes';
  const before = (p[k] || []).length; p[k] = (p[k] || []).filter((x) => x.id !== itemId);
  return p[k].length < before;
}

/** Everyone, by name. */
export const everyone = (L) => (L.people || []).slice().sort((a, b) => a.name.localeCompare(b.name));
/** Birthdays in a month (1-12), by day: "it's July, whose birthday?" */
export const inMonth = (L, m) => everyone(L).filter((p) => p.birthday && Number(mdOf(p.birthday).slice(0, 2)) === m)
  .sort((a, b) => mdOf(a.birthday).localeCompare(mdOf(b.birthday)));

/** Days from `today` (YYYY-MM-DD) to the next birthday ('MM-DD' at the end of b), 0 = today. Feb 29 falls on Feb 28 in other years. */
export function daysUntil(b, today) {
  const md = mdOf(b); if (!md) return null;
  const t = new Date(`${today}T12:00:00`);
  const leap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  for (const y of [t.getFullYear(), t.getFullYear() + 1]) {
    const [m, d] = md.split('-').map(Number);
    const day = m === 2 && d === 29 && !leap(y) ? 28 : d;
    const at = new Date(y, m - 1, day, 12);
    const n = Math.round((at - t) / 864e5);
    if (n >= 0) return n;
  }
  return null;
}
/** Birthdays coming up within `days` (default 14), soonest first: [{ id, name, in, age? }]. */
export function upcoming(L, today, days = 14) {
  return everyone(L).map((p) => {
    const n = daysUntil(p.birthday, today);
    if (n === null || n > days) return null;
    const y = /^\d{4}-/.test(p.birthday) ? Number(p.birthday.slice(0, 4)) : null;
    const turns = y ? new Date(`${today}T12:00:00`).getFullYear() + (Number(today.slice(5, 7) + today.slice(8)) > Number(mdOf(p.birthday).replace('-', '')) ? 1 : 0) - y : null;
    return { id: p.id, name: p.name, in: n, ...(turns ? { turns } : {}) };
  }).filter(Boolean).sort((a, b) => a.in - b.in || a.name.localeCompare(b.name));
}
export const whenLabel = (n) => (n === 0 ? 'TODAY' : n === 1 ? 'TOMORROW' : `IN ${n} DAYS`);
