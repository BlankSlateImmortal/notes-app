// Term names ("Fall 2026") as sortable keys. Pure (no storage) so the GPA math and its tests can use it under node.
const START = { spring: '01-07', summer: '05-10', fall: '08-17', autumn: '08-17', winter: '12-15' };

/** "Fall 2026" -> "2026-08-17"; '' when the name has no season and year. */
export function termStartOf(name) {
  const m = /(spring|summer|fall|autumn|winter)\D*(\d{4})/i.exec(name || '');
  return m ? `${m[2]}-${START[m[1].toLowerCase()]}` : '';
}

/** A key that sorts terms oldest to newest; unparsable names sort first. */
export const termKey = (name) => termStartOf(name) || '0000-00-00';

const MONTHS_OF = { spring: [1, 4], summer: [5, 8], fall: [8, 12], autumn: [8, 12], winter: [12, 12] };
const pad2 = (n) => String(n).padStart(2, '0');

/** The months a term's grade board starts with ("Spring 2026" -> 2026-01 … 2026-04); [] for an unparsable name. */
export function defaultMonths(name) {
  const m = /(spring|summer|fall|autumn|winter)\D*(\d{4})/i.exec(name || '');
  if (!m) return [];
  const [a, b] = MONTHS_OF[m[1].toLowerCase()];
  const out = [];
  for (let k = a; k <= b; k++) out.push(`${m[2]}-${pad2(k)}`);
  return out;
}

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** '2026-03' -> 'Mar'; with the year when asked. */
export const monthLabel = (ym, withYear = false) => { const [y, m] = String(ym).split('-'); return `${SHORT[Number(m) - 1] || ym}${withYear ? ` ${y}` : ''}`; };

/** The month after 'YYYY-MM'. */
export function nextMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${pad2(m + 1)}`;
}
