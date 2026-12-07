// Side quests and their templates (plan S3 step 3.2, S10 step 10.2 starts here). A side quest is a dated thing outside your control
// (a road trip, a game night, the yard) with optional mini-goals. Templates are editable and live on the device; making a quest from one
// copies its mini-goals into an ordinary 'task' event. Pure functions; the phone screen keeps the templates.
export const DEFAULT_TEMPLATES = [
  { id: 'game-night', name: 'Game night', hours: 3, minis: ['3 ideas for Anovelty', '[friend]: gift / birthday note', 'After: finish the edit'] },
  { id: 'yard', name: 'Yard work', hours: 1, minis: [] },
  { id: 'road-trip', name: 'Road trip', hours: 8, minis: ['Plan what to work on in the car', 'Photos for thumbnails'], block: true },
  { id: 'car', name: 'Car day', hours: 2, minis: [] },
];

const line = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** A template as typed: trimmed, at most 8 mini-goals, hours 0.5 to 16. Returns null when it has no name. */
export function cleanTemplate(t) {
  const name = line(t?.name, 40);
  if (!name) return null;
  const hours = Math.min(16, Math.max(0.5, Math.round((Number(t.hours) || 1) * 2) / 2));
  const minis = (Array.isArray(t.minis) ? t.minis : String(t.minis ?? '').split('\n')).map((m) => line(m, 120)).filter(Boolean).slice(0, 8);
  const people = (Array.isArray(t.people) ? t.people : []).map((p) => line(p, 40)).filter(Boolean).slice(0, 8);
  return { id: t.id || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'quest', name, hours, minis, ...(people.length ? { people } : {}), ...(t.block ? { block: true } : {}) };
}

/** The 'task' event payload for a quest made from a template (or free-form when no template). */
export function questPayload({ template = null, title = '', date, minis = null }) {
  const name = line(title || template?.name, 120);
  if (!name) throw new Error('A side quest needs a name.');
  const people = template?.people?.length ? { people: template.people } : {};
  return { op: 'add', title: name, date, side: true, minis: minis ?? template?.minis ?? [], ...(template?.hours ? { hours: template.hours } : {}), ...(template?.block ? { block: 1 } : {}), ...people };
}

/** The app suggests a template after a quest is done twice: free-form side quests typed 2+ times with no template by that name. */
export function suggestTemplates(tasks, templates) {
  const have = new Set(templates.map((t) => t.name.toLowerCase()));
  const n = {};
  tasks.filter((t) => t.side).forEach((t) => { const k = t.title.trim().toLowerCase(); n[k] = n[k] || { name: t.title.trim(), count: 0, minis: t.minis.map((m) => m.text) }; n[k].count++; });
  return Object.values(n).filter((x) => x.count >= 2 && !have.has(x.name.toLowerCase()));
}
