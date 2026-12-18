// myWings home (a School paper): the layout lives in the app, but everything personal (the bill, the advisor, mail subjects,
// recent documents) and every picture comes from one file, mywings.json, kept in the PRIVATE data repo next to unf.json. The app
// repo is public, so none of it is ever committed here. The page keeps the last copy on this device (settings 'mywings').
import { getSetting, setSetting } from './store.js';
import { getSync, isSetUp } from './unf-sync.js';

const KEY = 'mywings';
const FILE = 'mywings.json';
const API = 'https://api.github.com';

const str = (x, d = '') => (typeof x === 'string' ? x : x == null ? d : String(x));
const pair = (x) => (Array.isArray(x) ? [str(x[0]), str(x[1])] : ['', '']);

/** Fill gaps so the page can always draw; unknown keys are dropped. Pictures must be data: URLs. */
export function normalizeMyWings(d) {
  if (!d || typeof d !== 'object') return null;
  const img = {};
  for (const [k, v] of Object.entries(d.img || {})) if (typeof v === 'string' && /^data:image\/(png|webp|jpeg|gif|svg\+xml);base64,/.test(v)) img[k] = v;
  const bill = d.bill || {};
  return {
    v: 1,
    updatedAt: str(d.updatedAt),
    actions: Number(d.actions) || 0,
    holds: Number(d.holds) || 0,
    unread: Number(d.unread) || 0,
    bill: { rows: (Array.isArray(bill.rows) ? bill.rows : []).slice(0, 4).map(pair), total: str(bill.total), note: str(bill.note) },
    calendar: { when: str(d.calendar?.when), title: str(d.calendar?.title), at: str(d.calendar?.at) },
    mail: (Array.isArray(d.mail) ? d.mail : []).slice(0, 3).map(pair),
    docs: (Array.isArray(d.docs) ? d.docs : []).slice(0, 3).map((x) => str(x)),
    advisor: { name: str(d.advisor?.name), title: str(d.advisor?.title), ext: str(d.advisor?.ext), office: str(d.advisor?.office), phone: str(d.advisor?.phone), email: str(d.advisor?.email) },
    sessions: str(d.sessions),
    account: { name: str(d.account?.name), notice: str(d.account?.notice) }, // My Bill pages: the name shown, UNF's notice (optional)
    // Academic Transcript → Student Information (the rest of the transcript comes from the School data, js/unf.js)
    student: { birthDate: str(d.student?.birthDate), type: str(d.student?.type), minor: str(d.student?.minor), levelComments: str(d.student?.levelComments) },
    // Student → Registration tab: time tickets, [term, begin, end] (begin/end as UNF prints them: "Apr 13, 2026 05:00 PM")
    registration: (Array.isArray(d.registration) ? d.registration : []).slice(0, 4).map((x) => (Array.isArray(x) ? [str(x[0]), str(x[1]), str(x[2])] : ['', '', ''])),
    // Student → My Bill tab: [title, term, amount, due date] cards (none = made from bill.rows)
    billTab: (Array.isArray(d.billTab) ? d.billTab : []).slice(0, 4).map((x) => (Array.isArray(x) ? [0, 1, 2, 3].map((i) => str(x[i])) : ['', '', '', ''])),
    // Financial Aid → Home: the aid year and the Student Requirements, [title, last update, status]
    finaid: { year: str(d.finaid?.year), reqs: (Array.isArray(d.finaid?.reqs) ? d.finaid.reqs : []).slice(0, 12).map((x) => (Array.isArray(x) ? [str(x[0]), str(x[1]), str(x[2])] : ['', '', ''])) },
    // Parking: balance, vehicles [make/model, plate], permits [name, valid]
    parking: { balance: str(d.parking?.balance), vehicles: (Array.isArray(d.parking?.vehicles) ? d.parking.vehicles : []).slice(0, 6).map(pair), permits: (Array.isArray(d.parking?.permits) ? d.parking.permits : []).slice(0, 6).map(pair) },
    // home tiles added with the 2026-12 layout: the gym count, Perch clubs (mine + suggested), the Study Abroad quote, Canvas badges
    wellness: { actual: str(d.wellness?.actual), forecast: str(d.wellness?.forecast), status: str(d.wellness?.status) },
    clubs: { mine: (Array.isArray(d.clubs?.mine) ? d.clubs.mine : []).slice(0, 4).map((x) => str(x)), explore: (Array.isArray(d.clubs?.explore) ? d.clubs.explore : []).slice(0, 4).map((x) => str(x)) },
    abroad: { quote: str(d.abroad?.quote), by: str(d.abroad?.by) },
    canvas: { courses: Number(d.canvas?.courses) || 0, groups: Number(d.canvas?.groups) || 0 },
    img,
  };
}

const stamp = (d) => (d && d.updatedAt ? Date.parse(d.updatedAt) || 0 : 0);

export async function loadMyWings() { return normalizeMyWings(await getSetting(KEY, null)); }

/** Keep `d` on this device if it is newer than what is here (or nothing is here). Returns the copy now kept. */
export async function keepMyWings(d) {
  const next = normalizeMyWings(d);
  if (!next) throw new Error('That file is not a myWings file.');
  const cur = await loadMyWings();
  if (cur && stamp(cur) > stamp(next)) return cur;
  await setSetting(KEY, next);
  return next;
}

/** Pull mywings.json from the private repo (same repo + token as the School sync). null when sync is off or the file is absent. */
export async function pullMyWings() {
  const cfg = await getSync();
  if (!isSetUp(cfg)) return null;
  const res = await fetch(`${API}/repos/${cfg.repo}/contents/${FILE}`, {
    cache: 'no-store',
    headers: { Accept: 'application/vnd.github.raw+json', Authorization: `Bearer ${cfg.token}`, 'X-GitHub-Api-Version': '2022-11-28' },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub said ${res.status}.`);
  return keepMyWings(await res.json());
}
