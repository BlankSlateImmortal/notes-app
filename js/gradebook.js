// Gradebook data: courses and assignments typed in by hand (the Gradebook vault),
// turned into the same shape canvas_grades.py writes (schema 1), so the School
// dashboard can show either. Kept in IndexedDB 'meta' on this device only:
// never queued for sync, because this site is public.
import { getSetting, setSetting, uid } from './store.js';

const KEY = 'gradebook';

// (minimum %, letter, grade points), the same default scale as canvas_grades.py
export const SCALE = [
  [93, 'A', 4.0], [90, 'A-', 3.67], [87, 'B+', 3.33], [83, 'B', 3.0],
  [80, 'B-', 2.67], [77, 'C+', 2.33], [73, 'C', 2.0], [70, 'C-', 1.67],
  [67, 'D+', 1.33], [63, 'D', 1.0], [60, 'D-', 0.67], [0, 'F', 0.0],
];
const COLORS = ['#2563eb', '#db2777', '#059669', '#d97706', '#7c3aed', '#0891b2', '#dc2626', '#4d7c0f'];

export const emptyBook = () => ({ student: '', official_cumulative_gpa: null, official_term_gpa: {}, courses: [], snapshots: [], updatedAt: null });

export async function loadBook() {
  return { ...emptyBook(), ...((await getSetting(KEY, null)) || {}) };
}

export function newCourse(term = '') {
  const g = { id: uid(), name: 'Assignments', weight: 100 };
  return {
    id: uid(), name: '', code: '', credits: 3, term, state: 'active', override: null,
    weighted: false, groups: [g], assignments: [],
  };
}

export function newAssignment(groupId) {
  return {
    id: uid(), name: '', group: groupId, due_at: null, points: null, score: null,
    submitted: false, late: false, missing: false, excused: false, gradedAt: null,
  };
}

const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));

export function letterFor(score) {
  if (score == null) return null;
  for (const [cut, letter] of SCALE) if (score >= cut) return letter;
  return SCALE[SCALE.length - 1][1];
}
const pointsFor = (letter) => (SCALE.find(([, l]) => l === letter) || [])[2] ?? null;

export function gpaOf(items) {
  let n = 0; let d = 0;
  for (const [letter, cr] of items) {
    const p = pointsFor(letter);
    if (p == null || !cr) continue;
    n += p * cr; d += cr;
  }
  return d ? Math.round((n / d) * 100) / 100 : null;
}

/** The course's % from its graded assignments (weighted by category when set), or the typed-in override. */
export function courseScore(c) {
  if (num(c.override) != null) return num(c.override);
  const counted = c.assignments.filter((a) => num(a.score) != null && !a.excused && num(a.points) > 0);
  if (!counted.length) return null;
  if (c.weighted) {
    let tot = 0; let w = 0;
    for (const g of c.groups) {
      const got = counted.filter((a) => a.group === g.id);
      const gw = num(g.weight) || 0;
      if (!got.length || !gw) continue;
      tot += gw * (got.reduce((s, a) => s + num(a.score), 0) / got.reduce((s, a) => s + num(a.points), 0));
      w += gw;
    }
    if (w) return Math.round((10000 * tot) / w) / 100;
  }
  const e = counted.reduce((s, a) => s + num(a.score), 0); const p = counted.reduce((s, a) => s + num(a.points), 0);
  return Math.round((10000 * e) / p) / 100;
}

// "Fall 2026" -> "2026-08-17", so terms sort in order without asking for a date
export function termStart(name) {
  const m = /(spring|summer|fall|autumn|winter)\D*(\d{4})/i.exec(name || '');
  if (!m) return '';
  const md = { spring: '01-07', summer: '05-10', fall: '08-17', autumn: '08-17', winter: '12-15' }[m[1].toLowerCase()];
  return `${m[2]}-${md}`;
}

function snapshotOf(book, now) {
  const active = book.courses.filter((c) => c.state === 'active').map((c) => ({ c, s: courseScore(c) })).filter((x) => x.s != null);
  if (!active.length) return null;
  const courses = active.map(({ c, s }) => ({ id: c.id, code: c.code || c.name, score: s, letter: letterFor(s) }));
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return {
    month, date: now.toISOString(),
    gpa: gpaOf(active.map(({ c, s }) => [letterFor(s), num(c.credits)])),
    courses,
  };
}

/** Saves the book and keeps this month's snapshot up to date (one per month, the newest wins). */
export async function saveBook(book) {
  const now = new Date();
  book.updatedAt = now.toISOString();
  const snap = snapshotOf(book, now);
  book.snapshots = (book.snapshots || []).filter((s) => !snap || s.month !== snap.month);
  if (snap) book.snapshots.push(snap);
  book.snapshots.sort((a, b) => a.month.localeCompare(b.month));
  await setSetting(KEY, book);
}

/** The book in canvas_grades.py's grades.json shape, or null when there are no courses. */
export function toDashboard(book) {
  if (!book.courses.length) return null;
  const courses = book.courses.map((c, i) => {
    const s = courseScore(c); const done = c.state === 'completed';
    return {
      id: c.id, name: c.name || 'Untitled course', code: c.code || '', term: c.term || 'No term',
      term_start: termStart(c.term), state: done ? 'completed' : 'active',
      score: s, letter: letterFor(s), final_score: done ? s : null, final_letter: done ? letterFor(s) : null,
      credits: num(c.credits) ?? 0, color: COLORS[i % COLORS.length], weighted: !!c.weighted,
      groups: c.groups.map((g) => ({ id: g.id, name: g.name || 'Category', weight: num(g.weight) || 0 })),
      assignments: c.assignments.map((a) => {
        const sc = num(a.score);
        return {
          id: a.id, name: a.name || 'Untitled', group: a.group, due_at: a.due_at, points: num(a.points),
          score: sc, grade: null,
          submitted_at: a.submitted || sc != null ? (a.due_at || book.updatedAt) : null,
          graded_at: sc != null ? (a.gradedAt || book.updatedAt) : null,
          graded: sc != null, late: !!a.late, missing: !!a.missing, excused: !!a.excused, omit: false, url: null,
        };
      }),
      url: null,
    };
  });
  const by = {};
  courses.forEach((c) => { (by[c.term] ||= []).push(c); });
  const official = book.official_term_gpa || {};
  const terms = Object.entries(by).map(([name, cs]) => ({
    name, start: termStart(name),
    gpa_est: gpaOf(cs.map((c) => [c.state === 'completed' ? c.final_letter : c.letter, c.credits])),
    gpa_official: num(official[name]), credits: cs.reduce((s, c) => s + c.credits, 0),
    courses: cs.map((c) => c.id), current: cs.some((c) => c.state === 'active'),
  }));
  for (const [name, g] of Object.entries(official)) {
    if (!by[name] && num(g) != null) terms.push({ name, start: termStart(name), gpa_est: null, gpa_official: num(g), credits: null, courses: [], current: false });
  }
  terms.sort((a, b) => (b.start || '').localeCompare(a.start || ''));
  return {
    schema: 1, source: 'gradebook', generated_at: book.updatedAt || new Date().toISOString(),
    student: book.student || 'there', canvas_url: null, scale: SCALE,
    official_cumulative_gpa: num(book.official_cumulative_gpa), courses, snapshots: book.snapshots || [], terms,
  };
}
