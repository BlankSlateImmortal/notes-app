// The daily review (plan S7, steps 7.2-7.4; board R1). Pure: takes the data, returns what the popup shows, most important first.
//   1. What's at risk: one calm heads-up (a video behind its plan, a missed post date, a week with more work than days), with
//      choices: lock in and keep the date, move the date, or "I'll handle it". Shown once here, plus one quiet line in the goal bar.
//   2. What to do today: the planner's work, catch-ups, open tasks, side quests, Saturday's numbers, daily quests.
//   3. How the last work day went: time in order, per category, goals, what moved forward, the level.
import { totalsOf, tasksFor, inbox, hm, GOAL_NAMES } from '../events.js';
import { workDays, eventsOn, lookbackDay, closeOf, dayAt } from './day.js';
import { scoreOf, gainsOn } from './score.js';
import { learning, dailyQuests } from './learn.js';
import * as P from '../stars/planner.js';
import { isStatsDay } from '../stars/stats.js';

export const COLORS = { side: '#b46cff', script: '#f2f2f2', edit: '#5ab4ff', blender: '#ffbe0b', post: '#e3102b', other: '#9a9a9a', writing: '#6f7dff', youtube: '#ff5a6e', music: '#18c8ff', business: '#ffbe0b', life: '#ffcf70' };
const ROOM_NAMES = { writing: 'Writing', youtube: 'YouTube', music: 'Music', business: 'Business', life: 'Life', canvas: 'Canvas', watch: 'Watch list', school: 'School' };
const up = (s) => String(s || '').toUpperCase();
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const DAY_LONG = { MON: 'Monday', TUE: 'Tuesday', WED: 'Wednesday', THU: 'Thursday', FRI: 'Friday', SAT: 'Saturday', SUN: 'Sunday' };
const nice = (s) => DAY_LONG[P.dayName(s)];

/** Minutes worked on one video on a day: focus events that carry its id. */
const minutesOnVideo = (evs, id) => evs.filter((e) => e.kind === 'focus' && e.ref === id).reduce((a, e) => a + (e.end - e.start) / 60000, 0);

/** Hours a day the plan asks for a stage window: its days of work spread over its working days. */
function hoursPerDay(w) {
  const n = P.workDaysIn(w.start, w.due) || 1;
  return (w.days / n) * P.DAY_HOURS;
}

/** Hours of work a whole stage window holds (days of work x hours a day), at most a full day. */
const stageHours = (w) => (w ? Math.min(2 * P.DAY_HOURS, Math.max(0.5, w.days * P.DAY_HOURS)) : P.DAY_HOURS);

/** The one heads-up, or null. */
function riskOf({ yt, today, backEvents, sideToday }) {
  if (!yt) return null;
  const side = sideToday ? `${sideToday.title} is on today: start early so it still fits.` : null;
  const b = yt.behind[0];
  if (b) {
    const it = yt.items.find((i) => i.id === b.id);
    const w = it?.plan?.windows.find((x) => x.stage === b.stage);
    const worked = minutesOnVideo(backEvents, b.id);
    const ask = stageHours(w);
    const next = it?.plan ? P.workDayOnOrAfter(P.addDays(it.plan.post, 1)) : null;
    return {
      kind: 'behind', id: b.id, title: b.title, stage: b.stage,
      head: `The ${b.stage} for ${b.title} is about ${plural(b.late, 'day')} behind.`,
      lines: [
        ['WHY', `Its ${b.stage} was due ${w ? nice(w.due) : 'earlier'} and it is still at ${up(it?.stage || b.stage)}.${worked ? ` You put ${hm(worked)} into it on the last work day.` : ''} The ${b.stage} is planned at about ${hm(ask * 60)}.`],
        it?.plan && ['IF IT STAYS', `It goes live ${nice(next)} instead of ${nice(it.plan.post)}.`],
        side && ['SIDE QUEST', side],
      ].filter(Boolean),
      choices: [
        { id: 'lock', label: `${up(b.stage)} ${hm(ask * 60).toUpperCase()} TODAY · KEEP ${P.dayName(it?.plan?.post || today)}`, sub: 'TODAY\'S FIRST GOAL BECOMES THIS' },
        it?.plan && { id: 'move', label: `MOVE THE LIVE DATE TO ${P.dayName(next)}`, sub: 'FREES TODAY; THE PLAN WORKS BACK FROM THE NEW DATE', to: next },
        { id: 'handle', label: 'I\'LL HANDLE IT', sub: '' },
      ].filter(Boolean),
      bar: `${up(b.title)} · ${up(b.stage)} ~${plural(b.late, 'DAY').toUpperCase()} BEHIND`,
      goal: `${b.stage === 'edit' ? 'Edit' : 'Script'} ${b.title}`,
    };
  }
  const c = yt.catchups[0];
  if (c) {
    return {
      kind: 'catchup', id: c.id, title: c.title,
      head: `${c.title} missed its post date ${plural(c.late, 'day')} ago. It is a catch-up now, not a mark against you.`,
      lines: [['NEXT FREE DAY', `${nice(c.on)} is the next working day it can go out.`], side && ['SIDE QUEST', side]].filter(Boolean),
      choices: [
        { id: 'move', label: `SET THE NEW LIVE DATE: ${P.dayName(c.on)}`, sub: 'THE PLAN WORKS BACK FROM IT', to: c.on },
        { id: 'lock', label: 'MAKE IT TODAY\'S FIRST JOB', sub: 'TODAY\'S FIRST GOAL BECOMES THIS' },
        { id: 'handle', label: 'I\'LL HANDLE IT', sub: '' },
      ],
      bar: `CATCH-UP · ${up(c.title)}`,
      goal: `Catch up: ${c.title}`,
    };
  }
  if (yt.over.length) {
    const days = yt.over.map((d) => P.dayName(d)).join(', ');
    return {
      kind: 'over', head: `This week asks for more work than it has days (${days}).`,
      lines: [['WHY', 'One lane: two videos want the same days. Something has to move or get shorter.'], side && ['SIDE QUEST', side]].filter(Boolean),
      choices: [{ id: 'handle', label: 'I\'LL SORT THE WEEK', sub: 'OPEN THE YOUTUBE STAR · THIS WEEK' }],
      bar: `THIS WEEK IS OVER CAPACITY · ${days}`,
    };
  }
  return null;
}

/** What to do today, in order: [{ title, sub, tag, kind, ref? }]. */
function todoOf({ yt, today, events, risk, quests }) {
  const rows = [];
  const seen = new Set();
  if (yt) {
    const order = [...yt.items].filter((i) => i.standing.state !== 'done' && i.plan)
      .sort((a, b) => ({ behind: 0, catchup: 1, due: 2 }[a.standing.state] ?? 3) - ({ behind: 0, catchup: 1, due: 2 }[b.standing.state] ?? 3));
    for (const it of order) {
      const st = it.standing;
      const cur = it.plan.windows.find((x) => x.start <= today && today <= x.due);
      const inWindow = !!cur && !P.isRest(today);
      if (!['behind', 'catchup', 'due'].includes(st.state) && !inWindow) continue;
      const stage = st.stage || cur?.stage || 'edit';
      const w = st.stage ? it.plan.windows.find((x) => x.stage === st.stage) : cur;
      const h = st.state === 'behind' ? stageHours(w) : w ? hoursPerDay(w) : P.DAY_HOURS; // behind: the whole stage still to do
      const title = st.state === 'catchup' ? `Catch up: ${it.title}` : `${stage === 'edit' ? 'Edit' : 'Script'} · ${it.title}`;
      const sub = st.state === 'behind' ? `ABOUT ${hm(h * 60).toUpperCase()} · ${plural(st.late, 'DAY').toUpperCase()} BEHIND`
        : st.state === 'catchup' ? `POST DATE PASSED ${plural(st.late, 'DAY').toUpperCase()} AGO`
        : st.state === 'due' ? `DUE TODAY · ABOUT ${hm(h * 60).toUpperCase()}`
        : `ABOUT ${hm(h * 60).toUpperCase()} · ${up(stage)} DUE ${P.dayName(w.due)}`;
      rows.push({ kind: 'plan', ref: it.id, title, sub: risk?.id === it.id ? `${sub} · THE HEADS-UP` : sub, tag: hm(h * 60).toUpperCase(), minutes: h * 60 });
      seen.add(it.id);
    }
    // the scheduled send is real work too (the day before the post)
    yt.items.forEach((it) => { if (it.plan && it.plan.send === today && !seen.has(it.id) && it.standing.state !== 'done') rows.push({ kind: 'plan', ref: it.id, title: `Schedule ${it.title}`, sub: `GOES LIVE ${P.dayName(it.plan.post)}`, tag: '30 MIN', minutes: 30 }); });
  }
  if (isStatsDay(today)) rows.push({ kind: 'stats', title: 'Weekly numbers', sub: yt?.stale?.length ? `${plural(yt.stale.length, 'VIDEO').toUpperCase()} WITHOUT THIS WEEK'S NUMBERS` : 'ONCE A WEEK, ABOUT AN HOUR', tag: 'SATURDAY', minutes: 60 });
  const tasks = tasksFor(events, today).filter((t) => !t.done);
  tasks.filter((t) => !t.side).forEach((t) => rows.push({ kind: 'task', ref: t.id, title: t.title, sub: t.date < today ? `CARRIED OVER FROM ${t.date.slice(5)}` : 'TASK', tag: 'TASK' }));
  quests.forEach((q) => rows.push({ kind: 'quest', ref: q.id, title: q.title, sub: up(q.why), tag: 'QUEST', quest: q }));
  tasks.filter((t) => t.side).forEach((t) => rows.push({ kind: 'side', ref: t.id, title: t.title, sub: 'SIDE QUEST FROM YOUR PHONE · OPTIONAL · BLOCKS PART OF THE DAY', tag: 'SIDE QUEST', minis: t.minis }));
  return rows;
}

/** The rest of this week, one line: "THU SEND X · FRI LIVE X · SAT STATS (~1 H) · SUN REST". */
function weekLine(yt, today) {
  const parts = [];
  (yt?.board || []).filter((d) => d.day > today).forEach((d) => {
    if (d.rest) { parts.push(`${d.name} REST`); return; }
    d.rows.forEach((r) => parts.push(`${d.name} ${r.kind === 'post' ? 'LIVE' : r.kind === 'send' ? 'SEND' : 'SCRIPT DUE'} ${up(r.title)}`));
    if (d.name === 'SAT') parts.push('SAT STATS (~1 H)');
  });
  return parts.join(' · ');
}

/** The last work day as a strip: segments in order, plus the time per category. */
function dayStrip(evs, close) {
  const timed = evs.filter((e) => e.kind === 'focus' || e.kind === 'stopwatch').sort((a, b) => a.start - b.start);
  const totals = totalsOf(timed);
  if (!close || !timed.length) return { total: totals.total, cats: [], segs: [], labels: [] };
  const h = 3600000;
  const first = Math.min(...timed.map((e) => e.start)), last = Math.max(...timed.map((e) => e.end));
  const d0 = new Date(first); d0.setMinutes(0, 0, 0);
  let from = d0.getTime(), to = Math.ceil(last / h) * h;
  if (to - from < 8 * h) to = from + 8 * h;
  const span = to - from;
  const segs = timed.map((e) => {
    const key = e.kind === 'stopwatch' ? e.goal : e.room;
    return { l: ((e.start - from) / span) * 100, w: Math.max(0.4, ((e.end - e.start) / span) * 100), color: COLORS[key] || '#c8c8c8', key };
  });
  const labels = Array.from({ length: 5 }, (_, i) => new Date(from + (span * i) / 4).toLocaleTimeString('en-US', { hour: 'numeric' }).replace(':00', '').toUpperCase());
  const cats = [
    ...Object.entries(totals.byGoal).map(([k, m]) => ({ key: k, name: GOAL_NAMES[k] || k, min: m, color: COLORS[k] })),
    ...Object.entries(totals.byRoom).map(([k, m]) => ({ key: k, name: ROOM_NAMES[k] || k, min: m, color: COLORS[k] || '#c8c8c8' })),
  ].filter((c) => c.min > 0).sort((a, b) => b.min - a.min);
  return { total: totals.total, cats, segs, labels };
}

/** What moved forward on the day: stage changes, finished tasks and side quests, filed and new notes, numbers typed in. */
function movedOf({ evs, notes, day, wdDay }) {
  const out = [];
  notes.forEach((n) => {
    const steps = (n.meta?.log || []).filter((l) => wdDay(l.at) === day);
    if (!steps.length) return;
    const before = (n.meta.log || []).filter((l) => l.at < steps[0].at).slice(-1)[0];
    out.push({ what: `${up(n.title || 'Untitled')} · STAGE`, change: `${before ? up(before.s) : 'NEW'} → ${up(steps[steps.length - 1].s === 'posted' ? 'live' : steps[steps.length - 1].s)}` });
  });
  const doneTasks = evs.filter((e) => e.kind === 'task' && e.op === 'done' && e.mini === undefined).length;
  const minis = evs.filter((e) => e.kind === 'task' && e.op === 'done' && e.mini !== undefined).length;
  if (doneTasks) out.push({ what: 'TASKS AND SIDE QUESTS DONE', change: String(doneTasks) });
  if (minis) out.push({ what: 'MINI-GOALS TICKED', change: String(minis) });
  const notesAdded = evs.filter((e) => e.kind === 'note' && e.op === 'add').length;
  const filed = evs.filter((e) => e.kind === 'note' && e.op === 'file').length;
  if (notesAdded) out.push({ what: 'NOTES AND VOICE NOTES', change: `${notesAdded} NEW` });
  if (filed) out.push({ what: 'NOTES FILED FROM THE INBOX', change: String(filed) });
  const stats = new Set(evs.filter((e) => e.kind === 'stat').map((e) => e.video)).size;
  if (stats) out.push({ what: 'WEEKLY NUMBERS ENTERED', change: plural(stats, 'video').toUpperCase() });
  return out;
}

/**
 * The whole review. input = {
 *   now, events, notes (YouTube notes), yt (youtubeView for today, or null), goalDays (archived days of goals [{ day, items }]),
 *   goalsToday ({ day, items }), why ({ day: chip }), choice (the heads-up choice already made today, or null)
 * }
 */
export function buildReview({ now = Date.now(), today, events = [], notes = [], yt = null, goalDays = [], goalsToday = null, why = {}, choice = null, birthdays = [] } = {}) {
  const wd = workDays(events);
  const back = lookbackDay(events, today, wd);
  const backEvents = back ? eventsOn(events, back, wd) : [];
  const close = back ? closeOf(back, wd) : null;
  const sideToday = tasksFor(events, today).find((t) => t.side && t.date === today && !t.done) || null;
  const risk = riskOf({ yt, today, backEvents, sideToday });
  const learn = learning(wd, today);
  const quests = dailyQuests({ events, wd, yt, today });
  const todo = todoOf({ yt, today, events, risk, quests });
  const planned = todo.reduce((a, r) => a + (r.minutes || 0), 0);
  const allGoalDays = goalsToday?.items?.length ? [...goalDays.filter((g) => g.day !== goalsToday.day), goalsToday] : goalDays;
  const score = scoreOf({ events, notes, goalDays: allGoalDays, today });
  const goalsBack = (goalDays.find((g) => g.day === back) || { items: [] }).items;
  const wdDay = (t) => dayAt(t, wd);
  const backStrip = back ? dayStrip(backEvents, close) : null;
  return {
    today, back, close, learn, risk, choice, quests, todo, planned,
    week: weekLine(yt, today),
    inboxN: inbox(events).length,
    last: back ? {
      day: back, ...backStrip,
      goals: goalsBack, goalsDone: goalsBack.filter((g) => g.done).length,
      moved: movedOf({ evs: backEvents, notes, day: back, wdDay }),
      why: why[back] || null,
      gains: gainsOn(score, back),
    } : null,
    level: { level: score.level, pct: score.pct, into: score.into, need: score.need, xp: score.xp },
    empty: !back && !todo.length && !risk,
    birthdays, // from the People log (private): the screens mask the names unless the lock is open
  };
}

/** The one quiet line for the goal bar (7.4), or ''. After a choice it says what you locked in. */
export function barLine(review) {
  const r = review?.risk;
  if (!r) return '';
  if (review.choice === 'lock') return `LOCKED IN · ${r.bar}`;
  if (review.choice === 'move') return '';
  return `HEADS-UP · ${r.bar}`;
}

/**
 * The full review log (plan 9.3, inside the lock): every work day with anything logged, newest first:
 * [{ day, close, total, cats, goals, goalsDone, why, gains, moved }].
 */
export function reviewLog({ events = [], notes = [], goalDays = [], why = {}, today, limit = 120 } = {}) {
  const wd = workDays(events);
  const score = scoreOf({ events, notes, goalDays, today });
  const days = [...new Set([...wd.chains.map((c) => c.day), ...goalDays.map((g) => g.day)])].filter((d) => d && d <= today).sort().reverse().slice(0, limit);
  return days.map((day) => {
    const evs = eventsOn(events, day, wd);
    const close = closeOf(day, wd);
    const strip = dayStrip(evs, close);
    const goals = (goalDays.find((g) => g.day === day) || { items: [] }).items;
    return { day, close, total: strip.total, cats: strip.cats, segs: strip.segs, goals, goalsDone: goals.filter((g) => g.done).length, why: why[day] || null, gains: gainsOn(score, day), moved: movedOf({ evs, notes, day, wdDay: (t) => dayAt(t, wd) }) };
  });
}

/** The birthday line for the review: names only when `open` (the lock is open), otherwise "A BIRTHDAY IN 3 DAYS". */
export function birthdayLine(list, open) {
  if (!list?.length) return '';
  const when = (n) => (n === 0 ? 'TODAY' : n === 1 ? 'TOMORROW' : `IN ${n} DAYS`);
  if (open) return list.map((b) => `${String(b.name).toUpperCase()}'S BIRTHDAY ${when(b.in)}`).join(' · ');
  return list.length === 1 ? `A BIRTHDAY ${when(list[0].in)}` : `${list.length} BIRTHDAYS THIS WEEK · THE FIRST ${when(list[0].in)}`;
}
