// UNF import / export. Pure (no storage), so tests/unf-import.test.mjs runs it under node.
// The import file lives OUTSIDE this public repo (it holds grades). Two shapes:
//   { kind: 'vaults-unf', full: true, data }  a whole export: replaces everything (restore, or move to another device)
//   { kind: 'vaults-unf', terms, requirements, … }  a merge: terms by name, courses by subject+number (title when the code is TBD),
//     requirement sections by title, rows by label. Only the keys present in the file are written; nothing that is not in the
//     file is deleted, so things typed by hand (CRNs, campus, the schedule, the header) stay.
// Requirement rows name their course by catalog code (linkCode "COP 2220"): the row follows the latest attempt with that code,
// and links itself when the course is added later.
import { newTerm, newCourse, newRequirement, newRow, newMeeting, normalizeUnf } from './unf.js';
import { findByCode } from './unf-dw.js';

export const FILE_KIND = 'vaults-unf';

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const codeOf = (c) => norm(`${c.subject || ''}${c.number || ''}`);
const isTbd = (c) => !norm(c.number) || norm(c.subject) === 'tbd';
const COURSE_KEYS = ['subject', 'number', 'section', 'title', 'campus', 'credits', 'midterm', 'final', 'crn', 'repeat', 'attempted', 'earned', 'gpaHours', 'qualityPoints', 'prospective', 'needsConfirm'];
const ROW_KEYS = ['state', 'minGrade', 'credits', 'note', 'rule', 'linkCode'];
const SEC_KEYS = ['kind', 'state', 'creditsRequired', 'catalogTerm', 'note'];

function pick(dst, src, keys) {
  for (const k of keys) if (k in src) dst[k] = src[k];
}

export { findByCode };

/** Merge (or replace with a full export) `file` into `data` in place. Returns a short list of what changed. */
export function importUnf(data, file) {
  if (!file || file.kind !== FILE_KIND) throw new Error('Not a UNF file from this app.');
  const log = [];
  if (file.full && file.data) {
    const fresh = normalizeUnf(file.data);
    for (const k of Object.keys(data)) delete data[k];
    Object.assign(data, fresh);
    log.push(`Replaced everything with the file (${fresh.terms.length} terms).`);
    return log;
  }
  if (file.repeatPolicy) { data.repeatPolicy = file.repeatPolicy; log.push(`Repeated courses: ${file.repeatPolicy === 'replace' ? 'grade forgiveness' : 'every attempt counts'}.`); }
  if (file.degreeCreditsTotal != null) data.degreeCreditsTotal = file.degreeCreditsTotal;
  if (file.header) {
    // only the fields present in the file; an empty string in the file clears that field
    data.header = { ...data.header, ...file.header };
    log.push(`Header: ${Object.keys(file.header).length} field${Object.keys(file.header).length === 1 ? '' : 's'} updated.`);
  }
  if (file.clearOverrides) {
    // typed-over percentages and GPAs would hide the calculation; the file asks for the calculated values
    data.rings = { requirements: null, credits: null };
    data.officialGpa = { institutional: null, transfer: null, overall: null };
    if (data.header) data.header.combinedGpa = '';
    log.push('Typed-over GPA and percentages cleared: they are calculated now.');
  }

  for (const ft of file.terms || []) {
    let t = data.terms.find((x) => norm(x.name) === norm(ft.name));
    if (!t) { t = newTerm(ft.name, ft.status || 'completed'); data.terms.push(t); log.push(`Added term ${ft.name}.`); }
    if (ft.status) t.status = ft.status;
    if (ft.months) t.months = ft.months;
    let added = 0; let updated = 0;
    for (const fc of ft.courses || []) {
      // matchTitle: the course was entered before its code was known (e.g. "TBD"), so find it by its old title and give it the code
      const match = t.courses.find((c) => (isTbd(fc) ? isTbd(c) && norm(c.title) === norm(fc.title) : codeOf(c) === codeOf(fc)))
        || (fc.matchTitle ? t.courses.find((c) => norm(c.title) === norm(fc.matchTitle)) : null);
      const c = match || newCourse(t.name);
      pick(c, fc, COURSE_KEYS);
      c.term = t.name;
      if (match) updated++; else { t.courses.push(c); added++; }
    }
    if (added || updated) log.push(`${t.name}: ${added} course${added === 1 ? '' : 's'} added, ${updated} updated.`);
  }

  for (const fs of file.requirements || []) {
    let s = data.requirements.find((x) => norm(x.title) && norm(x.title) === norm(fs.title));
    if (!s) { s = newRequirement(fs.title); data.requirements.push(s); log.push(`Added requirement block "${fs.title}".`); }
    pick(s, fs, SEC_KEYS);
    for (const fr of fs.rows || []) {
      let r = s.rows.find((x) => norm(x.label) === norm(fr.label));
      if (!r) { r = newRow(fr.label); s.rows.push(r); }
      pick(r, fr, ROW_KEYS);
      if ('linkCode' in fr) r.courseId = null; // follow the code, so a later attempt or a newly added course links itself
    }
  }
  if (Array.isArray(file.schedule)) {
    // the week schedule is "what I am taking now", so a file that has one replaces it
    data.schedule = file.schedule.map((m) => ({ ...newMeeting(), ...m, days: [...(m.days || [])] }));
    log.push(`Schedule replaced: ${data.schedule.length} class${data.schedule.length === 1 ? '' : 'es'}.`);
  }
  return log;
}

/** A whole-data export, for a backup or to move the data by file. */
export const exportUnf = (data) => ({ kind: FILE_KIND, full: true, exportedAt: new Date().toISOString(), data });
