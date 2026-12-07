// The Canvas dashboard (School folder, first paper) built from the UNF record, so every GPA in the School folder is the same number.
// Pure (no storage): unfToDashboard(unf, canvas) returns the grades.json shape (schema 1) that js/views/grades.js draws.
//   courses, terms, official GPAs ......... from UNF (UNF scale, grade forgiveness), never typed twice
//   estimated GPA and "GPA by month" ...... from UNF's prospective letters (Edit → Prospective grades)
//   scores, assignments, Canvas links ..... from a Canvas import (canvas_grades.py), matched to UNF courses by code, when there is one
import { cumulative, cumulativeByTerm, prospective, prospectiveMonths, normGrade } from './unf-gpa.js';
import { termKey } from './unf-terms.js';

const COLORS = ['#2563eb', '#db2777', '#059669', '#d97706', '#7c3aed', '#0891b2', '#dc2626', '#4d7c0f'];
const codeKey = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** The letter a course stands at: the final grade, else the latest prospective letter. */
function latestLetter(c) {
  if (normGrade(c.final)) return normGrade(c.final);
  const ks = Object.keys(c.prospective || {}).filter((k) => normGrade(c.prospective[k])).sort();
  return ks.length ? normGrade(c.prospective[ks[ks.length - 1]]) : null;
}

/**
 * True for the made-up sample grades (the in-app "Try it with demo data" or canvas_grades.py --demo): both are stamped
 * 2026-11-29T20:27:08-05:00, or carry demo: true. They must never mix into the real record (a fake C+ in Data Structures).
 */
export const isDemoCanvas = (d) => !!d && (d.demo === true || d.generated_at === '2026-11-29T20:27:08-05:00');

export function unfToDashboard(unf, canvasIn = null) {
  const canvas = isDemoCanvas(canvasIn) ? null : canvasIn;
  if (!unf || !unf.terms.length) return canvas || null;
  const fromCanvas = new Map((canvas?.courses || []).map((c) => [codeKey(c.code || c.name), c]));
  const chrono = [...unf.terms].sort((a, b) => termKey(a.name).localeCompare(termKey(b.name)));
  let i = 0;
  const courses = [];
  for (const t of chrono) {
    for (const c of t.courses) {
      const code = [c.subject, c.number].filter(Boolean).join(' ');
      const done = !!normGrade(c.final) || t.status === 'completed';
      const cv = fromCanvas.get(codeKey(code));
      const letter = latestLetter(c);
      courses.push({
        id: c.id, name: c.title || code || 'Untitled course', code, term: t.name, term_start: termKey(t.name),
        state: done ? 'completed' : 'active',
        score: cv?.score ?? null, letter: cv?.letter ?? letter,
        final_score: done ? (cv?.final_score ?? null) : null, final_letter: done ? (normGrade(c.final) || null) : null,
        credits: Number(c.credits) || 0, color: cv?.color || COLORS[i++ % COLORS.length], weighted: !!cv?.weighted,
        groups: cv?.groups || [], assignments: cv?.assignments || [], url: cv?.url || null,
      });
    }
  }

  const byTerm = new Map(cumulativeByTerm(unf).map((r) => [r.term, r]));
  // GPA by month covers the term(s) in progress only: planned terms carry projected letters too (the plan to graduation), and
  // listing their months repeated this term's GPA into 2028 (user, 2026-12-07). A planned term joins once it starts.
  const nowTerms = unf.terms.filter((t) => t.status === 'inprogress');
  const nowCourses = nowTerms.flatMap((t) => t.courses);
  const months = prospectiveMonths({ ...unf, terms: nowTerms });
  const lastMonth = months[months.length - 1];
  const live = lastMonth ? prospective(unf, lastMonth) : null;
  const terms = chrono.map((t) => {
    const r = byTerm.get(t.name);
    const current = t.status === 'inprogress';
    return {
      name: t.name, start: termKey(t.name),
      gpa_official: r && r.termTotals.gpaHours ? r.termGpa : null,
      gpa_est: current ? live?.termGpa ?? null : null,
      credits: t.courses.reduce((s, c) => s + (Number(c.credits) || 0), 0),
      courses: t.courses.map((c) => c.id), current,
    };
  }).reverse();

  // one snapshot per month of the term in progress: that term's GPA if it ended that month, with only that term's courses and their
  // letter for the month (not every unfinished course in the plan), plus the overall GPA it would make
  const snapshots = months.map((m) => {
    const p = prospective(unf, m);
    return {
      month: m, date: `${m}-01T12:00:00Z`, gpa: p.termGpa, cumulative: p.cumulativeGpa,
      courses: courses.filter((c) => c.state === 'active' && nowCourses.some((x) => x.id === c.id)).map((c) => {
        const src = nowCourses.find((x) => x.id === c.id);
        const ks = Object.keys(src?.prospective || {}).filter((k) => k <= m && normGrade(src.prospective[k])).sort();
        return { id: c.id, code: c.code, score: null, letter: ks.length ? normGrade(src.prospective[ks[ks.length - 1]]) : null };
      }),
    };
  });

  const first = (unf.header.gradesName || '').trim().split(/\s+/)[0];
  return {
    schema: 1, source: canvas ? 'unf+canvas' : 'unf', generated_at: unf.updatedAt || new Date().toISOString(),
    student: first || canvas?.student || 'there', canvas_url: canvas?.canvas_url || null, scale: canvas?.scale || null,
    official_cumulative_gpa: cumulative(unf).gpa, courses, snapshots, terms,
  };
}
