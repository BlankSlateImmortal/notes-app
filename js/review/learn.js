// The learning week and the daily quests (plan S10, steps 10.1 and 10.4). Pure.
// For the first 7 days with activity the app only watches ("learning · day 4 of 7") and sends nothing. After that it suggests up to
// three daily quests each day, built from what it has seen: your usual working time, the planner, the inbox, Saturday's numbers.
// A quest is only a suggestion: accepting it makes an ordinary task (flagged daily) that counts toward the level when done.
import { totalsOf, hm, inbox, tasksFor } from '../events.js';
import { activeDays } from './day.js';
import { isStatsDay } from '../stars/stats.js';
import * as P from '../stars/planner.js';

export const LEARN_DAYS = 7;

/** { n, of, done, label }: n = days with activity so far (counting today if anything happened yet). */
export function learning(wd, today) {
  const n = activeDays(wd).filter((d) => d <= today).length;
  const done = n >= LEARN_DAYS;
  return { n: Math.min(n, LEARN_DAYS), of: LEARN_DAYS, done, label: done ? 'LEARNED · DAILY QUESTS ON' : `LEARNING · DAY ${Math.max(1, n)} OF ${LEARN_DAYS}` };
}

const median = (xs) => { const a = xs.slice().sort((x, y) => x - y); if (!a.length) return 0; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };

/** Your usual day: the median minutes of the last 14 days that had any work, before today. */
export function usualMinutes(events, wd, today) {
  const by = new Map();
  events.forEach((e) => { if (e.kind === 'focus' || e.kind === 'stopwatch') { const d = wd.dayOf.get(e.id); if (d && d < today) (by.get(d) || by.set(d, []).get(d)).push(e); } });
  const mins = [...by.keys()].sort().slice(-14).map((d) => totalsOf(by.get(d)).total).filter((m) => m > 0);
  return Math.round(median(mins));
}

/**
 * Up to 3 quests for today, most useful first: [{ id, title, why }]. Empty while learning, on Sunday, or when nothing fits.
 * yt = youtubeView(...) for today (or null). Quests already accepted today (a task with the same title) are left out.
 */
export function dailyQuests({ events, wd, yt = null, today }) {
  if (!learning(wd, today).done || P.isRest(today)) return [];
  const out = [];
  const push = (id, title, why) => out.push({ id: `${today}:${id}`, title, why });
  // the planner's most pressing piece of work
  const behind = yt?.behind[0], due = yt?.items.find((i) => i.standing.state === 'due'), late = yt?.catchups[0];
  if (behind) push('plan', `Finish the ${behind.stage} for ${behind.title}`, `It is ${behind.late} day${behind.late === 1 ? '' : 's'} past its mark`);
  else if (due) push('plan', `Finish the ${due.standing.stage} for ${due.title}`, 'Its deadline is today');
  else if (late) push('plan', `Catch up: get ${late.title} out`, `Its post date passed ${late.late} day${late.late === 1 ? '' : 's'} ago`);
  // a little more than your usual day
  const usual = usualMinutes(events, wd, today);
  if (usual >= 20) {
    const target = Math.max(30, Math.ceil((usual * 1.1) / 15) * 15);
    push('focus', `Put in ${hm(target)} of focused work`, `Your usual day is ${hm(usual)}; a little more than that`);
  }
  if (isStatsDay(today)) push('stats', 'Enter this week\'s numbers', 'Saturday is stats day (about an hour)');
  const n = inbox(events).length;
  if (n >= 3) push('inbox', `File ${Math.min(5, n)} notes from the inbox`, `${n} notes are waiting, untagged`);
  const taken = new Set(tasksFor(events, today).map((t) => t.title.toLowerCase()));
  return out.filter((q) => !taken.has(q.title.toLowerCase())).slice(0, 3);
}

/** The task event for an accepted quest. */
export const questTask = (q, today) => ({ kind: 'task', op: 'add', title: q.title, date: today, daily: true });
