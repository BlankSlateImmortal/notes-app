// Life (plan docs/plans/life-vault.md): the fixed parts of the user's "Daily Log + Life Plan" tracker, carried over as-is:
// workout programs, money streams and categories, the quick-add phrases, Cindy's maths and the one-year window.
// No personal figures live here: money targets, balances and weights are entered on the device and never enter this repo.

/* ---------- dates ---------- */
const pad = (n) => String(n).padStart(2, '0');
export const dayStr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); return dayStr(new Date(y, m - 1, d + n)); };
export const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
export const short = (s) => { const [, m, d] = s.split('-').map(Number); return `${MON[m - 1]} ${pad(d)}`; };

/* ---------- food ---------- */
export const TARGETS = { cal: 2600, protein: 110 };

/* ---------- workouts ----------
   Each lift: [key, name, prescription, sets, bodyweight]. Keys repeat across days so history merges. */
export const PROGRAMS = {
  vtaper: {
    name: 'V-Taper',
    order: ['ua', 'la', 'ub', 'lb', 'd5'],
    byWeekday: ['ua', 'ua', 'la', 'd5', 'ub', 'lb', 'd5'],
    days: {
      ua: { name: 'Upper A', lifts: [
        ['dips', 'Dips', '1×3–5 + 3×8–12', 4, true],
        ['pull-ups', 'Pull-ups', '1×3–5 + 3×6–10', 4, true],
        ['db-ohp', 'Standing DB overhead press', '4×5–8', 4, false],
        ['db-row', 'One-arm DB row', '3×8–12 /arm', 3, false],
        ['lateral-raise', 'Lateral raise', '4×12–20', 4, false],
        ['oh-triceps', 'Overhead triceps extension', '3×10–15', 3, false]] },
      la: { name: 'Lower A', lifts: [
        ['split-squat', 'Bulgarian split squat', '4×6–10 /leg', 4, false],
        ['goblet-squat', 'Goblet squat', '3×12–20', 3, false],
        ['db-rdl', 'DB Romanian deadlift', '3×8–12', 3, false],
        ['calf-raise', 'Single-leg calf raise', '3×15–20 /leg', 3, true],
        ['leg-raise', 'Hanging leg raise', '3× near failure', 3, true]] },
      ub: { name: 'Upper B', lifts: [
        ['chin-ups', 'Chin-ups', '1×3–5 + 3×6–10', 4, true],
        ['push-ups', 'Feet-elevated push-ups', '4×8–15', 4, true],
        ['db-row', 'One-arm DB row', '4×6–10 /arm', 4, false],
        ['lateral-raise', 'Lateral raise', '4×15–20', 4, false],
        ['rear-delt', 'Rear delt fly or face pull', '3×15–20', 3, false],
        ['db-curl', 'DB curl', '3×10–15', 3, false]] },
      lb: { name: 'Lower B', lifts: [
        ['db-rdl', 'DB Romanian deadlift', '4×5–8', 4, false],
        ['lunge', 'Reverse lunge or step-up', '3×8–10 /leg', 3, false],
        ['glute-bridge', 'Single-leg glute bridge', '3×12–15 /leg', 3, true],
        ['slider-curl', 'Sliding leg curl (towel or socks on smooth floor)', '3×8–12', 3, true],
        ['leg-raise', 'Hanging leg raise', '3× near failure', 3, true]] },
      d5: { name: 'Day 5', lifts: [
        ['lateral-raise', 'Lateral raise', '4×15–20', 4, false],
        ['curl-var', 'DB curl, incline or hammer', '3×10–15', 3, false],
        ['oh-triceps', 'Overhead triceps extension', '3×12–15', 3, false],
        ['rear-delt', 'Rear delt fly', '3×15–20', 3, false],
        ['leg-raise', 'Hanging leg raise', '3× near failure', 3, true]] },
    },
  },
  calisthenics: {
    name: 'Calisthenics',
    order: ['cpull', 'cpush', 'clegs', 'cskills'],
    byWeekday: ['cskills', 'cpull', 'cpush', 'clegs', 'cpull', 'cpush', 'cskills'],
    days: {
      cpull: { name: 'Pull Strength', lifts: [
        ['cal-pullup', 'Pull-ups', '4×3–5', 4, true],
        ['cal-row', 'Inverted rows', '3×8–12', 3, true],
        ['cal-chin', 'Chin-ups', '3×3–5', 3, true],
        ['cal-hang', 'Dead hang', '3×20–30 sec', 3, true],
        ['cal-scap', 'Scapular pull-ups', '3×8–10', 3, true]] },
      cpush: { name: 'Push Strength', lifts: [
        ['cal-push', 'Push-ups', '4×8–12', 4, true],
        ['cal-pike', 'Pike push-ups', '3×5–8', 3, true],
        ['cal-diamond', 'Diamond push-ups', '3×6–10', 3, true],
        ['cal-dip', 'Dips', '3×5–8', 3, true],
        ['cal-plank', 'Plank', '3×30–45 sec', 3, true]] },
      clegs: { name: 'Legs & Core', lifts: [
        ['cal-bulgarian', 'Bulgarian split squats', '3×8 /leg', 3, true],
        ['cal-squat', 'Bodyweight squats', '3×15–20', 3, true],
        ['cal-lunge', 'Reverse lunges', '3×10 /leg', 3, true],
        ['cal-bridge', 'Glute bridges', '3×15', 3, true],
        ['cal-hollow', 'Hollow-body hold', '3×20–30 sec', 3, true],
        ['cal-knee', 'Hanging knee raises', '3×8–12', 3, true]] },
      cskills: { name: 'Skill Training', lifts: [
        ['cal-handstand', 'Wall handstand hold', '4×20–30 sec', 4, true],
        ['cal-lsit', 'Tuck L-sit', '4×10–15 sec', 4, true],
        ['cal-support', 'Parallel-bar support hold', '3×15–20 sec', 3, true]] },
    },
  },
};
/** Every lift by key (names from whichever program lists it first). */
export const LIFTS = (() => {
  const out = {};
  Object.values(PROGRAMS).forEach((p) => Object.values(p.days).forEach((d) => d.lifts.forEach((l) => { if (!out[l[0]]) out[l[0]] = { key: l[0], name: l[1], bw: l[4] }; })));
  return out;
})();

/** Cindy: one set = 5 pull-ups + 10 push-ups + 15 squats. */
export const cindyTrue = (p, u, q) => Math.min(Math.floor(p / 5), Math.floor(u / 10), Math.floor(q / 15));
export const cindySets = (p, u, q) => Math.round(((p + u + q) / 30) * 100) / 100;

/* ---------- money ---------- */
export const PLAN_START = new Date(2026, 9, 27);
export const PLAN_DEADLINE = new Date(2027, 9, 27);
export const PLAN_RETURN = 0.07;
export const PLAN_GOAL = 1000000;
/** Plan figures start at zero here; the user's own numbers are entered (or imported) on the device. */
export const PLAN_DEFAULTS = {
  actualEditing: 0, actualYoutube: 0, actualBusiness: 0, editing: 0, youtube: 0, business: 0, taxReserve: 27.5, livingCosts: 0, bizCosts: 0,
  moveTarget: 0, moveBalance: 0, parentsTarget: 0, parentsBalance: 0, investmentBalance: 0, monthlyInvest: 0,
};
/** Short names the prompt accepts for `set <name> <amount>`. */
export const PLAN_KEYS = {
  'actual editing': 'actualEditing', 'actual youtube': 'actualYoutube', 'actual business': 'actualBusiness',
  'target editing': 'editing', 'target youtube': 'youtube', 'target business': 'business',
  'tax reserve': 'taxReserve', 'living costs': 'livingCosts', 'business costs': 'bizCosts',
  'moving target': 'moveTarget', 'moving saved': 'moveBalance', 'parents target': 'parentsTarget', 'parents saved': 'parentsBalance',
  'investments': 'investmentBalance', 'monthly investing': 'monthlyInvest',
  'calories': 'cal', 'protein': 'protein',
};
export function monthsToGoal(start, monthly, annual = PLAN_RETURN, goal = PLAN_GOAL) {
  if (start >= goal) return 0;
  if (start <= 0 && monthly <= 0) return null;
  const r = (1 + annual) ** (1 / 12) - 1;
  let v = start;
  for (let m = 1; m <= 1200; m++) { v = v * (1 + r) + monthly; if (v >= goal) return m; }
  return null;
}
export function cashFlow(d) {
  const total = d.editing + d.youtube + d.business;
  const actual = (d.actualEditing || 0) + (d.actualYoutube || 0) + (d.actualBusiness || 0);
  const after = total * (1 - d.taxReserve / 100);
  const surplus = after - d.livingCosts - d.bizCosts;
  return { total, actual, gap: total - actual, after, reserve: total - after, surplus, left: surplus - d.monthlyInvest };
}
/** Days and h:m:s left in the one-year window, and how much of it has passed (0–100). */
export function countdown(now = new Date()) {
  const pct = Math.max(0, Math.min(100, ((now - PLAN_START) / (PLAN_DEADLINE - PLAN_START)) * 100));
  if (now >= PLAN_DEADLINE) return { days: 0, clock: '00:00:00', pct: 100, over: true };
  const dn = (d) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const cal = dn(PLAN_DEADLINE) - dn(now);
  const days = now - dayStart === 0 ? cal : cal - 1;
  const s = now - dayStart === 0 ? 0 : Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now) / 1000);
  return { days, clock: [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map(pad).join(':'), pct };
}

export const STREAMS = ['YouTube', 'Online Business', 'Editing', 'Shared / General'];
export const EXP_CATS = ['Software & tools', 'Equipment', 'Contractors', 'Marketing', 'Fees & charges', 'Subscriptions', 'Learning', 'Accounting', 'Rent & bills', 'Food', 'Transport', 'Personal', 'Other'];
export const TX_LABEL = { income: 'Income received', refund: 'Refund / chargeback', expense: 'Business expense / fee', tax: 'Income tax payment', salesTax: 'Sales tax collected', salesTaxPaid: 'Sales tax remitted' };
const CAT_WORDS = [
  ['Software & tools', /\b(software|app|apps|adobe|premiere|after effects|davinci|resolve|final cut|capcut|plugin|plugins|luts?|fonts?|figma|canva|blender|hosting|domain|licen[cs]e|storage|dropbox|google drive)\b/],
  ['Equipment', /\b(camera|lens|mic|microphone|laptop|computer|pc|monitor|ssd|hard ?drive|drive|tripod|gimbal|lights?|headphones|keyboard|mouse|tablet|gear|equipment|phone)\b/],
  ['Contractors', /\b(contractor|freelancer|thumbnail artist|designer|voice actor|animator|assistant|outsourc\w*)\b/],
  ['Marketing', /\b(ads?|advert\w*|marketing|promo\w*|boost|sponsored post)\b/],
  ['Fees & charges', /\b(fee|fees|bank|charge|charges|paypal|stripe|payoneer|wise|commission|fiverr fee|platform fee)\b/],
  ['Subscriptions', /\b(subscription|subscriptions|netflix|spotify|membership|patreon|icloud|google one|chatgpt|claude|midjourney)\b/],
  ['Learning', /\b(course|courses|book|books|class|classes|tutorial|training|workshop|lesson)\b/],
  ['Accounting', /\b(accountant|accounting|bookkeeper|tax prep|tax return)\b/],
  ['Rent & bills', /\b(rent|electric\w*|power|water|internet|wifi|wi-fi|fibre|fiber|data|airtime|bills?|utilities)\b/],
  ['Food', /\b(food|groceries|grocery|lunch|dinner|breakfast|coffee|restaurant|takeaway|takeout|snacks?|meal)\b/],
  ['Transport', /\b(uber|bolt|taxi|bus|train|fuel|petrol|gas|parking|transport|toll|flight)\b/],
  ['Personal', /\b(clothes|haircut|gym|gift|medical|doctor|pharmacy|personal)\b/],
];
const STREAM_WORDS = [
  ['YouTube', /\b(youtube|adsense|ad revenue|sponsor\w*|channel|members(hip)?|super ?chats?|affiliate)\b/],
  ['Editing', /\b(edit|edits|editing|edited|client|fiverr|upwork|invoice|retainer)\b/],
  ['Online Business', /\b(shop|store|sales?|sold|gumroad|whop|etsy|shopify|products?|orders?|customers?|business|playbook|workbook)\b/],
];
const FUNDS = [['moveBalance', 'Moving fund', /\bmov(e|ing)\b/], ['parentsBalance', 'Parents’ fund', /\bparents?\b/], ['investmentBalance', 'Investments', /\binvest\w*\b/]];
const guessCat = (s) => (CAT_WORDS.find((c) => c[1].test(s)) || ['Other'])[0];
const guessStream = (s) => (STREAM_WORDS.find((c) => c[1].test(s)) || ['Shared / General'])[0];
const capital = (x) => { x = String(x || '').trim(); return x ? x[0].toUpperCase() + x.slice(1) : ''; };

/** The tracker's quick add: “spent 42 on software”, “got paid 300 for editing”, “put 200 in moving fund”, “paid 400 income tax”. */
export function parseQuick(text, today = dayStr()) {
  const raw = String(text || '').trim();
  const s = ` ${raw.toLowerCase()} `;
  const rest = raw.replace(/(\d),(?=\d{3}\b)/g, '$1');
  const m = /(\d+(?:\.\d{1,2})?)/.exec(rest);
  const amount = m ? Math.round(Number(m[1]) * 100) / 100 : 0;
  if (!(amount > 0)) return { error: 'INCLUDE AN AMOUNT, E.G. “spent 42 on software”' };
  const date = /\byesterday\b/.test(s) ? addDays(today, -1) : today;
  const after = (words) => {
    const r = new RegExp(`\\b(?:${words})\\s+(.+)$`, 'i').exec(rest.replace(/\byesterday\b|\btoday\b/ig, '').replace(m[1], ' '));
    return r ? capital(r[1].replace(/\s+/g, ' ').replace(/[.!]+$/, '')).slice(0, 80) : '';
  };
  const left = () => capital(rest.replace(m[1], ' ').replace(/\b(spent|spend|bought|paid|got paid|received|earned|yesterday|today)\b/ig, ' ')
    .replace(/^[\s+\-$]+/, '').replace(/\s+/g, ' ').trim().replace(/\s*\b(for|on|at|from)$/i, '')).slice(0, 80);
  const spendVerb = /\b(spent|spend|bought|buy|paid for|cost)\b/.test(s);
  const fund = FUNDS.find((f) => f[2].test(s));
  if (fund && !spendVerb && (/\b(fund|savings|saved|save)\b/.test(s) || fund[0] === 'investmentBalance')) {
    return { kind: 'fund', key: fund[0], name: fund[1], amount, out: /\b(take|took|withdraw|withdrew|out of|used)\b/.test(s) };
  }
  let t = null;
  if (/\bsales tax\b/.test(s)) t = /\b(remit\w*|paid|pay)\b/.test(s) ? 'salesTaxPaid' : 'salesTax';
  else if (/\b(tax|sars|irs|hmrc)\b/.test(s) && /\b(paid|pay)\b/.test(s) && !/tax (prep|return)|accountant/.test(s)) t = 'tax';
  else if (/\b(refund|refunded|chargeback)\b/.test(s)) t = 'refund';
  else if (!spendVerb && (/\b(got paid|paid me|received|earned|income|sold|payment from|client paid|invoice paid|adsense|sponsorship|sponsor paid|payout)\b/.test(s) || /^\s*\+/.test(raw))) t = 'income';
  else if (spendVerb || /\b(expense|bill)\b/.test(s) || /^\s*-/.test(raw) || (/\bpaid\b/.test(s) && /\b(for|on)\b/.test(s))) t = 'expense';
  if (!t) return { error: 'SAY IF MONEY CAME IN OR WENT OUT: “got paid 250 for editing”, “spent 30 on uber”' };
  const doc = { id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, date, type: t, amount, stream: guessStream(s), category: '', reference: '', notes: 'Quick add', createdAt: Date.now() };
  doc.description = (t === 'income' ? after('for|from') : t === 'expense' ? after('on|for|at') : after('for|to|on')) || left() || TX_LABEL[t];
  if (t === 'expense') doc.cat = guessCat(s);
  return { kind: 'tx', doc };
}

/* ---------- action planner ---------- */
export const YT_SKILLS = [{ id: 'script', name: 'Script Writing' }, { id: 'recording', name: 'Recording' }, { id: 'editing', name: 'Editing' }];
export const BL_SKILLS = [{ id: 'modeling', name: 'Modeling / 3D' }, { id: 'animation', name: 'Animation' }];
export const MASTERY = 10000;
export const CHANNELS = ['Scribbles', 'Anovelty', 'LostInThoughtMindAdrift'];
export const CONCEPTS = ['Experiment/Challenges', 'Novelty', 'Satire & Comedy', 'Essay'];
export const CHARACTERS = ['Nov', 'UTLDC', 'Mute', 'BD'];
