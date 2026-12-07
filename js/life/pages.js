// Life's pages (board 9.2 "H3c"): every page of the Daily Log + Life Plan tracker, as teletext-style pages on the Glass
// screen, plus the Action pages that read what the YouTube orbit records. Each page: { pg, title, html(L, X), forms, acts }.
// X carries the extra data a page needs (YouTube videos, the chosen lift / video / month). Forms and taps call back with `api`.
import { esc } from '../ui.js';
import * as D from './data.js';
import { applyImport, LABELS } from './import.js';
import * as T from './tracked.js';
import {
  PROGRAMS, LIFTS, short, dayStr, countdown, monthsToGoal, PLAN_GOAL, PLAN_KEYS, STREAMS, EXP_CATS, TX_LABEL,
  YT_SKILLS, BL_SKILLS, MASTERY, CONCEPTS, cindyTrue, cindySets, parseQuick,
} from './defs.js';

const U = (s) => esc(String(s ?? '').toUpperCase());
const fmt = (n) => Math.round(n).toLocaleString('en-US');
export const money = (n) => (n < 0 ? '−$' : '$') + Math.abs(Math.round(n || 0)).toLocaleString('en-US');
const bar = (v, max, n = 16) => { const k = Math.round(Math.max(0, Math.min(1, max > 0 ? v / max : 0)) * n); return '█'.repeat(k) + '░'.repeat(n - k); };
const box = (v, max, w = 240) => `<span class="lf-bar" style="width:${w}px"><i style="width:${Math.round(Math.max(0, Math.min(1, max > 0 ? v / max : 0)) * 100)}%"></i></span>`;
const pct = (v, t) => `${Math.floor(Math.max(0, Math.min(100, t > 0 ? (v / t) * 100 : 0)))}%`;
const stat = (label, val, sub = '') => `<div><span class="s-l">${label}</span><span class="s-m">${val}</span>${sub ? `<span class="s-sub">${sub}</span>` : ''}</div>`;
const empty = (t) => `<p class="s-sub lf-empty">${t}</p>`;
const del = (act, arg) => `<button class="lf-x" type="button" data-do="${act}" data-arg="${esc(arg)}" aria-label="Delete">×</button>`;

/** A line chart; nulls are gaps. ticks: [[index, label]]. */
function line(pts, o = {}) {
  const w = 700, h = o.h || 120, pad = 22;
  const vals = pts.filter((v) => v != null);
  if (vals.length < 2) return empty(o.empty || 'THE LINE APPEARS AFTER TWO DAYS OF ENTRIES.');
  const lo = o.min ?? Math.min(...vals, ...(o.target != null ? [o.target] : [])), hi = o.max ?? Math.max(...vals, ...(o.target != null ? [o.target] : []));
  const min = lo - (hi - lo) * 0.08, max = hi + (hi - lo) * 0.08 || hi + 1;
  const X = (i) => pad + (i * (w - pad * 2)) / Math.max(1, pts.length - 1), Y = (v) => h - 18 - ((v - min) / (max - min || 1)) * (h - 32);
  let s = `<svg class="s-chart" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="${esc(o.aria || 'chart')}">`;
  s += `<path d="M${pad} ${h - 18} H${w - pad}" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="2 4"/>`;
  if (o.target != null) s += `<path d="M${pad} ${Y(o.target)} H${w - pad}" stroke="currentColor" stroke-dasharray="8 6"/><text x="${w - pad}" y="${Y(o.target) - 4}" text-anchor="end">TARGET ${fmt(o.target)}</text>`;
  let seg = [];
  const segs = [];
  pts.forEach((v, i) => { if (v == null) { if (seg.length) segs.push(seg); seg = []; } else seg.push([X(i), Y(v)]); });
  if (seg.length) segs.push(seg);
  segs.forEach((g) => { s += `<polyline fill="none" stroke="currentColor" stroke-width="2" points="${g.map((p) => p.join(',')).join(' ')}"/>`; });
  pts.forEach((v, i) => { if (v != null) s += `<rect x="${X(i) - 2.5}" y="${Y(v) - 2.5}" width="5" height="5" fill="currentColor"/>`; });
  (o.ticks || []).forEach(([i, t]) => { s += `<text x="${X(i)}" y="${h - 3}" text-anchor="middle">${t}</text>`; });
  s += `<text x="${pad}" y="11">${fmt(hi)}</text>`;
  return `${s}</svg>`;
}
function bars2(a, b, labels) {
  const w = 700, h = 120, max = Math.max(1, ...a, ...b), n = a.length, gw = (w - 36) / n, bw = gw * 0.3;
  let s = `<svg class="s-chart" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Income and spending, last ${n} months"><defs><pattern id="lfh" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0 V5" stroke="currentColor" stroke-width="1.6"/></pattern></defs>`;
  for (let i = 0; i < n; i++) {
    const x = 18 + i * gw + gw * 0.18, ha = (a[i] / max) * (h - 32), hb = (b[i] / max) * (h - 32);
    s += `<rect x="${x}" y="${h - 18 - ha}" width="${bw}" height="${ha}" fill="currentColor"/><rect x="${x + bw + 4}" y="${h - 18 - hb}" width="${bw}" height="${hb}" fill="url(#lfh)" stroke="currentColor"/>`;
    s += `<text x="${x + bw}" y="${h - 3}" text-anchor="middle">${labels[i]}</text>`;
  }
  return `${s}<text x="${w - 18}" y="11" text-anchor="end">█ INCOME  ▨ SPENDING</text></svg>`;
}
const ticks14 = (days) => [[0, short(days[0])], [7, short(days[7])], [13, 'TODAY']];
const MONTH = (m) => { const [y, mo] = m.split('-').map(Number); return `${['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][mo - 1]} ${y}`; };
const num = (v) => { const n = Number(String(v ?? '').replace(/[$,\s]/g, '')); return Number.isFinite(n) ? n : NaN; };

/* ================= the pages ================= */
export const PAGES = {};
const page = (pg, title, def) => { PAGES[pg] = { pg, title, ...def }; };

/* ---------- 000 today ---------- */
/** The Today page's weight card: the latest weigh-in, and the change from the last one at least a week before it (else the first). */
export function weightCard(weights) {
  const w = (weights || []).filter((x) => x && x.date && Number.isFinite(+x.lb)).slice().sort((a, b) => a.date.localeCompare(b.date));
  if (!w.length) return { last: null };
  const last = w[w.length - 1];
  const cut = new Date(`${last.date}T12:00:00`); cut.setDate(cut.getDate() - 7);
  const cutDay = `${cut.getFullYear()}-${String(cut.getMonth() + 1).padStart(2, '0')}-${String(cut.getDate()).padStart(2, '0')}`;
  const before = [...w].reverse().find((x) => x.date <= cutDay) || (w.length > 1 ? w[0] : null);
  const change = before ? Math.round((last.lb - before.lb) * 10) / 10 : null;
  return { last, before, change, count: w.length };
}

page('000', 'TODAY · EVERY CHANNEL', {
  html(L, X) {
    const t = D.byDay(L)[dayStr()] || { cal: 0, protein: 0 };
    const ses = D.sessions(L)[0];
    const f = D.flow(L), cd = countdown();
    const h = D.skillHours(L, X.vids, { days: 1 });
    const yt = YT_SKILLS.reduce((n, s) => n + (h[s.id] || 0), 0), bl = BL_SKILLS.reduce((n, s) => n + (h[s.id] || 0), 0);
    const moved = X.vids.find((v) => v.log.length && v.log[v.log.length - 1].at > Date.now() - 864e5 && v.log.length > 1);
    const day = PROGRAMS[L.prefs.program]?.days[D.todayDay(L)];
    return `<div class="s-h">${U(new Date().toLocaleDateString('en-US', { weekday: 'short', day: '2-digit', month: 'short' }))}</div><div class="s-g2 lf-today">`
      + (X.locked ? `<button type="button" data-go="101"><span class="s-l">FOOD · P101</span>▣ PRIVATE<br>OPENS WITH YOUR CODE</button><button type="button" data-go="103"><span class="s-l">WEIGHT · P103</span>▣ PRIVATE<br>OPENS WITH YOUR CODE</button><button type="button" data-go="201"><span class="s-l">WORKOUT · P201</span>▣ PRIVATE<br>OPENS WITH YOUR CODE</button><button type="button" data-go="301"><span class="s-l">MONEY · P301</span>▣ PRIVATE<br>OPENS WITH YOUR CODE</button>` : `<button type="button" data-go="101"><span class="s-l">FOOD · P101</span>${fmt(t.cal)} / ${fmt(L.targets.cal)} KCAL<br>${box(t.cal, L.targets.cal, 160)} ${fmt(t.protein)}/${fmt(L.targets.protein)} G</button>`
      + (() => { const wc = weightCard(L.weights); if (!wc.last) return `<button type="button" data-go="101"><span class="s-l">WEIGHT · P103</span>NO WEIGH-IN YET<br>TYPE “WEIGHT 182.4” AFTER ⌕</button>`;
        const ch = wc.change == null ? 'FIRST WEIGH-IN' : `${wc.change > 0 ? '+' : wc.change < 0 ? '−' : '±'}${Math.abs(wc.change)} LB SINCE ${short(wc.before.date)}`;
        return `<button type="button" data-go="103"><span class="s-l">WEIGHT · P103</span>${wc.last.lb} LB · ${wc.last.date === dayStr() ? 'THIS MORNING' : short(wc.last.date)}<br>${ch}</button>`; })()
      + `<button type="button" data-go="201"><span class="s-l">WORKOUT · P201</span>${U(PROGRAMS[L.prefs.program].name)} · ${U(day?.name)}<br>${ses ? `LAST: ${U(ses.name)} · ${short(ses.date)}` : 'NOTHING LOGGED YET'}</button>`
      + `<button type="button" data-go="301"><span class="s-l">MONEY · P301</span>${cd.days} DAYS LEFT · ${money(f.actual)} OF ${money(f.total)}/MO<br>${box(f.actual, f.total, 160)}</button>`)
      + `<button type="button" data-go="401"><span class="s-l">SKILLS · P401</span>YOUTUBE ${D.fmtH(yt * 3600000)} TODAY · BLENDER ${D.fmtH(bl * 3600000)}<br>${moved ? `“${U(moved.title)}” → ${U(moved.stage)}` : `${X.vids.length} VIDEO${X.vids.length === 1 ? '' : 'S'} IN THE YOUTUBE ORBIT`}</button></div>`
      + `<div class="s-l" style="margin-top:12px">SCRIPT TIME RECORDED TODAY (NOTHING TYPED IN)</div>`
      + (X.vids.filter((v) => v.scriptDays[dayStr()]).map((v) => `<div class="s-pre">${U(v.title).slice(0, 44).padEnd(46)} ${D.fmtH(v.scriptDays[dayStr()])}</div>`).join('') || empty('NONE YET TODAY · IT COUNTS ITSELF WHILE YOU WRITE A SCRIPT IN THE YOUTUBE ORBIT'));
  },
});

/* ---------- food ---------- */
page('101', 'TODAY · CALORIES + PROTEIN', {
  html(L) {
    const t = D.byDay(L)[dayStr()] || { cal: 0, protein: 0 };
    const w = L.weights.slice().sort((a, b) => b.date.localeCompare(a.date));
    const T = L.targets;
    return `<div class="s-g2" style="margin-top:6px">`
      + `<div><span class="s-l">CALORIES TODAY</span><span class="s-n">${fmt(t.cal)}</span> <span class="s-sub">OF ${fmt(T.cal)}</span><br>${box(t.cal, T.cal, 260)}<br><span class="s-sub">${t.cal <= T.cal ? `${fmt(T.cal - t.cal)} LEFT` : `${fmt(t.cal - T.cal)} OVER`}</span></div>`
      + `<div><span class="s-l">PROTEIN TODAY</span><span class="s-n">${fmt(t.protein)}</span> <span class="s-sub">OF ${fmt(T.protein)} G</span><br>${box(t.protein, T.protein, 260)}<br><span class="s-sub">${t.protein < T.protein ? `${fmt(T.protein - t.protein)} G LEFT` : 'TARGET MET'}</span></div></div>`
      + `<form class="lf-form" data-form="meal"><span class="s-l">ADD A MEAL</span><div class="lf-fields">`
      + `<input name="name" placeholder="MEAL" aria-label="Meal" maxlength="80" style="flex:3"><input name="cal" inputmode="numeric" placeholder="KCAL" aria-label="Calories" style="flex:1"><input name="protein" inputmode="numeric" placeholder="PROTEIN G" aria-label="Protein in grams" style="flex:1"><input name="date" type="date" value="${dayStr()}" aria-label="Date" style="flex:1.4"><button>SAVE</button></div></form>`
      + `<form class="lf-form" data-form="weight"><span class="s-l">LOG WEIGHT · MORNING</span><div class="lf-fields"><input name="lb" inputmode="decimal" placeholder="LB" aria-label="Morning weight in pounds" style="flex:1"><input name="date" type="date" value="${dayStr()}" aria-label="Date" style="flex:1"><button>SAVE</button>`
      + `<span class="s-sub" style="flex:2">${w[0] ? `LAST: ${w[0].lb} LB · ${short(w[0].date)}${w[1] ? ` · ${w[0].lb <= w[1].lb ? '▼' : '▲'}${Math.abs(Math.round((w[0].lb - w[1].lb) * 10) / 10)}` : ''}` : 'NO WEIGH-INS YET'}</span></div></form>`
      + `<p class="s-sub">OR TYPE IT: meal eggs and toast 520 32 · weight 180 · set calories 2600</p>`;
  },
  forms: {
    async meal(f, api) {
      const cal = num(f.cal), pro = num(f.protein);
      if (!(cal >= 0) || !(pro >= 0) || f.cal === '') return 'ENTER CALORIES AND PROTEIN';
      await D.addMeal(api.L, { name: f.name || 'Meal', cal, protein: pro || 0, date: f.date || dayStr() });
      return `SAVED: ${U(f.name || 'MEAL')} · ${fmt(cal)} KCAL`;
    },
    async weight(f, api) {
      const lb = num(f.lb);
      if (!(lb >= 50 && lb <= 400)) return 'WEIGHT BETWEEN 50 AND 400 LB';
      await D.addWeight(api.L, lb, f.date || dayStr());
      return `SAVED ${lb} LB`;
    },
  },
});
page('102', 'RECENT MEALS', {
  html(L) {
    const r = D.recentMeals(L, 14);
    return r.length ? `<table class="s-t"><tr><th>DATE</th><th class="l">MEAL</th><th>KCAL</th><th>PROTEIN</th><th></th></tr>${r.map((m) => `<tr><td>${short(m.date)}</td><td class="l">${U(m.name)}</td><td>${fmt(m.cal)}</td><td>${fmt(m.protein)} G</td><td>${del('delMeal', m.id)}</td></tr>`).join('')}</table>`
      : empty('NO MEALS LOGGED YET · ADD ONE ON P101');
  },
  acts: { async delMeal(id, api) { api.L.meals = api.L.meals.filter((m) => m.id !== id); await D.save(api.L, 'meals'); return 'MEAL DELETED'; } },
});
page('103', 'TRENDS · CALORIES + WEIGHT', {
  html(L) {
    const { days, cal, weight } = D.lastDays(L, 14);
    const logged = cal.filter((c) => c > 0);
    const ws = weight.filter((x) => x != null);
    return `<div class="s-l">CALORIES PER DAY · 14 DAYS${logged.length ? ` · AVG ${fmt(logged.reduce((a, b) => a + b, 0) / logged.length)}` : ''}</div>`
      + line(cal.map((c) => c || null), { target: L.targets.cal, ticks: ticks14(days), h: 150, aria: 'Calories per day', empty: 'THE LINE APPEARS AFTER TWO DAYS OF MEALS.' })
      + `<div class="s-l">WEIGHT (LB)${ws.length > 1 ? ` · ${ws[ws.length - 1] - ws[0] <= 0 ? '−' : '+'}${Math.abs(Math.round((ws[ws.length - 1] - ws[0]) * 10) / 10)} IN 14 DAYS` : ''}</div>`
      + line(weight, { ticks: ticks14(days), h: 140, aria: 'Weight', empty: 'THE LINE APPEARS AFTER TWO WEIGH-INS.' });
  },
});
page('104', 'BY DAY', {
  html(L) {
    const m = D.byDay(L);
    const ds = Object.keys(m).sort().reverse().slice(0, 30);
    return ds.length ? `<table class="s-t"><tr><th>DATE</th><th>CALORIES</th><th>PROTEIN</th><th>WEIGHT</th></tr>${ds.map((d) => `<tr><td>${short(d)}</td><td>${fmt(m[d].cal)}</td><td>${fmt(m[d].protein)} G</td><td>${m[d].weight ?? '—'}</td></tr>`).join('')}</table>`
      : empty('DAYS APPEAR HERE ONCE SOMETHING IS LOGGED.');
  },
});

/* ---------- workout ---------- */
page('201', 'LOG A WORKOUT · V-TAPER / CALISTHENICS', {
  html(L, X) {
    const P = D.program(L);
    const day = X.day && P.days[X.day] ? X.day : D.todayDay(L);
    const date = X.wdate || dayStr();
    const doc = L.workouts.find((w) => w.id === `${date}_${day}`);
    const other = L.prefs.program === 'vtaper' ? 'CALISTHENICS' : 'V-TAPER';
    return `<div class="lf-row"><span class="s-h">${U(P.name)} · ${U(P.days[day].name)}</span><button type="button" class="lf-b" data-do="program">SWITCH TO ${other}</button></div>`
      + `<div class="lf-row">${P.order.map((k) => `<button type="button" class="lf-b${k === day ? ' on' : ''}" data-do="day" data-arg="${k}">${U(P.days[k].name)}</button>`).join('')}<input type="date" class="lf-date" data-do="wdate" value="${date}" aria-label="Workout date"></div>`
      + `<table class="s-t lf-sets"><tr><th class="l">EXERCISE</th><th>RX</th><th class="l">LAST TIME</th><th class="l">SETS · ${L.prefs.program === 'vtaper' ? 'LB × REPS' : 'REPS (HOLDS: SECONDS)'}</th></tr>`
      + P.days[day].lifts.map(([key, name, rx, n, bw]) => {
        const last = D.lastLift(L, key, date);
        const cur = doc?.lifts.find((l) => l.key === key)?.sets || [];
        const cells = Array.from({ length: n }, (_, i) => {
          const s = cur.find((x) => x.n === i + 1);
          return `<span class="lf-set"><input data-set="${key}|${i + 1}|w" value="${s?.w ?? ''}" placeholder="${bw ? '+LB' : 'LB'}" inputmode="decimal" aria-label="${esc(name)} set ${i + 1} weight"><i>×</i><input data-set="${key}|${i + 1}|r" value="${s?.r ?? ''}" placeholder="REPS" inputmode="numeric" aria-label="${esc(name)} set ${i + 1} reps"></span>`;
        }).join('');
        return `<tr><td class="l">${U(name)}</td><td>${esc(rx)}</td><td class="l s-dim">${last ? last.sets.map(D.fmtSet).join(' ') : '—'}</td><td class="l">${cells}</td></tr>`;
      }).join('') + `</table><p class="s-sub">WEIGHT PER HAND FOR DUMBBELLS · BODYWEIGHT: LEAVE EMPTY OR ENTER WHAT YOU ADDED · SAVES AS YOU TYPE</p>`;
  },
  acts: {
    async program(_, api) { api.L.prefs.program = api.L.prefs.program === 'vtaper' ? 'calisthenics' : 'vtaper'; await D.save(api.L, 'prefs'); api.X.day = null; return `PROGRAM: ${U(D.program(api.L).name)}`; },
    async day(k, api) { api.X.day = k; },
  },
});
page('202', 'CINDY', {
  html(L) {
    const c = L.cindy.slice().sort((a, b) => a.date.localeCompare(b.date) || a.ts - b.ts);
    const last = c[c.length - 1];
    return `<p class="s-sub">ONE SET = 5 PULL-UPS + 10 PUSH-UPS + 15 SQUATS · 20 MINUTES · TRUE SETS = FULL SETS, DECIDED BY YOUR WEAKEST EXERCISE</p>`
      + `<form class="lf-form" data-form="cindy"><div class="lf-fields"><input name="p" inputmode="numeric" placeholder="PULL-UPS" aria-label="Pull-ups"><input name="u" inputmode="numeric" placeholder="PUSH-UPS" aria-label="Push-ups"><input name="q" inputmode="numeric" placeholder="SQUATS" aria-label="Squats"><button>SAVE</button></div></form>`
      + `<div class="s-g3">${stat('TRUE SETS (LAST)', last ? last.trueSets : '—')}${stat('TOTAL SETS (REPS ÷ 30)', last ? last.sets : '—')}${stat('LAST', last ? short(last.date) : '—')}</div>`
      + `<div class="s-l" style="margin-top:6px">SETS PER DAY</div>` + line(c.map((x) => x.sets), { h: 120, aria: 'Cindy sets per day', ticks: c.length > 1 ? [[0, short(c[0].date)], [c.length - 1, short(last.date)]] : [], empty: 'THE LINE APPEARS AFTER TWO CINDYS.' })
      + (c.length ? `<table class="s-t">${c.slice(-4).reverse().map((x) => `<tr><td>${short(x.date)}</td><td class="l">${x.pullups} + ${x.pushups} + ${x.squats}</td><td>${x.sets} SETS · ${x.trueSets} TRUE</td><td>${del('delCindy', x.id)}</td></tr>`).join('')}</table>` : '');
  },
  forms: {
    async cindy(f, api) {
      const p = num(f.p || 0), u = num(f.u || 0), q = num(f.q || 0);
      if (![p, u, q].every((x) => x >= 0 && x < 1000) || p + u + q === 0) return 'ENTER YOUR TOTALS';
      await D.addCindy(api.L, p, u, q);
      return `SAVED: ${cindySets(p, u, q)} SETS · ${cindyTrue(p, u, q)} TRUE`;
    },
  },
  acts: { async delCindy(id, api) { api.L.cindy = api.L.cindy.filter((x) => x.id !== id); await D.save(api.L, 'cindy'); return 'DELETED'; } },
});
page('203', 'LIFT HISTORY', {
  html(L, X) {
    const done = [...new Set(L.workouts.flatMap((w) => w.lifts.map((l) => l.key)))];
    const keys = done.length ? done : Object.keys(LIFTS).slice(0, 6);
    const key = X.lift && keys.includes(X.lift) ? X.lift : keys[0];
    const h = D.liftHistory(L, key);
    const info = LIFTS[key] || { name: key };
    return `<div class="lf-row lf-wrap">${keys.map((k) => `<button type="button" class="lf-b${k === key ? ' on' : ''}" data-do="lift" data-arg="${k}">${U((LIFTS[k] || { name: k }).name)}</button>`).join('')}</div>`
      + `<div class="s-l">${U(info.name)} · ${h.some((x) => x.sets.some((s) => s.w)) ? 'HEAVIEST SET (LB)' : 'BEST SET (REPS)'}</div>`
      + line(h.map((x) => D.topSet(x.sets)), { h: 130, aria: `${info.name} history`, ticks: h.length > 1 ? [[0, short(h[0].date)], [h.length - 1, short(h[h.length - 1].date)]] : [], empty: 'THE LINE APPEARS AFTER TWO SESSIONS OF THIS LIFT.' })
      + (h.length ? `<table class="s-t"><tr><th>DATE</th><th class="l">SETS (WEIGHT × REPS)</th></tr>${h.slice(-6).reverse().map((x) => `<tr><td>${short(x.date)}</td><td class="l">${x.sets.map(D.fmtSet).join('  ')}</td></tr>`).join('')}</table>` : empty('NO SETS LOGGED FOR THIS EXERCISE YET.'));
  },
  acts: { async lift(k, api) { api.X.lift = k; } },
});
page('204', 'SESSIONS', {
  html(L) {
    const s = D.sessions(L).slice(0, 14);
    return s.length ? `<table class="s-t"><tr><th>DATE</th><th class="l">WORKOUT</th><th>SETS</th><th>VOLUME</th></tr>${s.map((x) => `<tr><td>${short(x.date)}</td><td class="l">${U(x.name)}</td><td>${x.sets}</td><td>${x.reps != null ? `${x.reps} REPS` : x.volume ? `${fmt(x.volume)} LB` : '—'}</td></tr>`).join('')}</table>`
      : empty('NO WORKOUTS LOGGED YET · ENTER YOUR FIRST SET ON P201');
  },
});

/* ---------- money ---------- */
const PLAN_FORM = [['actualEditing', 'ACTUAL EDITING /MO'], ['actualYoutube', 'ACTUAL YOUTUBE /MO'], ['actualBusiness', 'ACTUAL BUSINESS /MO'], ['editing', 'TARGET EDITING /MO'], ['youtube', 'TARGET YOUTUBE /MO'], ['business', 'TARGET BUSINESS /MO'], ['taxReserve', 'TAX RESERVE %'], ['livingCosts', 'LIVING COSTS /MO'], ['bizCosts', 'OTHER BUSINESS COSTS /MO']];
const GOAL_FORM = [['moveTarget', 'MOVING FUND TARGET'], ['moveBalance', 'SAVED FOR MOVING'], ['parentsTarget', 'PARENTS’ FUND TARGET'], ['parentsBalance', 'SAVED FOR PARENTS'], ['investmentBalance', 'CURRENT INVESTMENTS'], ['monthlyInvest', 'MONTHLY INVESTING']];
const editForm = (name, fields, d) => `<details class="lf-edit"><summary>EDIT THESE NUMBERS</summary><form class="lf-form lf-grid" data-form="${name}">${fields.map(([k, l]) => `<label><span class="s-l">${l}</span><input name="${k}" inputmode="decimal" value="${d[k] ?? 0}"></label>`).join('')}<button>SAVE</button></form></details>`;
const savePlanForm = (fields) => async (f, api) => {
  const next = { ...D.plan(api.L) };
  for (const [k] of fields) { const v = num(f[k]); if (!(v >= 0)) return 'NUMBERS ONLY, 0 OR MORE'; next[k] = v; }
  api.L.plan = next;
  await D.save(api.L, 'plan');
  return 'SAVED';
};
page('301', 'OVERVIEW · COUNTDOWN + CASH FLOW', {
  html(L) {
    const cd = countdown(), f = D.flow(L), d = D.plan(L);
    return `<div class="s-l">ONE-YEAR COUNTDOWN · TO OCT 27 2027</div><div class="lf-row" style="align-items:baseline"><span class="lf-big">${cd.days}</span><span>DAYS</span><span class="s-cd" style="margin-left:auto;font-size:40px">${cd.clock}</span></div>`
      + `${box(cd.pct, 100, 460)} <span class="s-sub">${Math.floor(cd.pct * 10) / 10}% OF THE YEAR HAS PASSED</span>`
      + `<p class="s-sub">GOAL: ${money(f.total)} A MONTH BY OCT 27 2027 · A TARGET, NOT CURRENT EARNINGS</p>`
      + `<div class="s-g3">${stat('ACTUAL INCOME', money(f.actual))}${stat('GAP TO TARGET', money(f.gap))}${stat('TARGET INCOME', money(f.total))}${stat('AFTER TAX RESERVE', money(f.after), `${money(f.reserve)} AT ${d.taxReserve}%`)}${stat('MONTHLY SURPLUS', money(f.surplus))}${stat('AFTER INVESTING', money(f.left))}</div>`
      + editForm('plan', PLAN_FORM, d) + `<p class="s-sub">ESTIMATES, NOT GUARANTEES · OR TYPE: set target youtube 600</p>`;
  },
  forms: { plan: savePlanForm(PLAN_FORM) },
});
page('302', 'THREE GOALS + $1M', {
  html(L) {
    const d = D.plan(L);
    const row = (label, v, t, extra) => `<div class="lf-goal"><span class="s-l">${label}</span>${box(v, t, 300)} <b>${pct(v, t)}</b> <span>${money(v)}${t ? ` / ${money(t)}` : ''}</span> <span class="s-sub">${extra}</span></div>`;
    const m = monthsToGoal(d.investmentBalance, d.monthlyInvest);
    const when = m ? new Date(new Date().setMonth(new Date().getMonth() + m)).getFullYear() : null;
    return `<p class="s-sub">MONEY SAVED FOR ONE GOAL IS NEVER COUNTED TOWARD ANOTHER · TYPE “put 200 in moving fund”</p>`
      + row('MOVING FUND', d.moveBalance, d.moveTarget, `${money(Math.max(0, d.moveTarget - d.moveBalance))} TO GO`)
      + row('PARENTS’ FUND', d.parentsBalance, d.parentsTarget, `${money(Math.max(0, d.parentsTarget - d.parentsBalance))} TO GO`)
      + row('LONG-TERM INVESTMENTS', d.investmentBalance, PLAN_GOAL, `+${money(d.monthlyInvest)}/MO`)
      + `<div class="s-box"><span class="s-l">ESTIMATED TIME TO $1 MILLION</span><span class="s-n">${m === 0 ? 'REACHED' : m == null ? '—' : `${m >= 12 ? `${Math.floor(m / 12)} YR ` : ''}${m % 12} MO`}</span><br><span class="s-sub">${m ? `AROUND ${when} · ` : m == null ? 'ENTER A BALANCE OR A MONTHLY AMOUNT · ' : ''}7% HYPOTHETICAL RETURN, COMPOUNDED MONTHLY · IGNORES TAX AND INFLATION</span></div>`
      + editForm('goals', GOAL_FORM, d);
  },
  forms: { goals: savePlanForm(GOAL_FORM) },
});
page('303', 'LEDGER · MONTH SUMMARY', {
  html(L, X) {
    const m = X.month || D.month();
    const t = D.monthTotals(L, m);
    const six = D.lastMonths(L, 6, m);
    return `<div class="lf-row"><button type="button" class="lf-b" data-do="month" data-arg="-1">◀</button><span class="s-h">${MONTH(m)}</span><button type="button" class="lf-b" data-do="month" data-arg="1">▶</button><span class="s-sub" style="margin-left:auto">RESERVE RATE ${t.rate}% · “set reserve 27.5”</span></div>`
      + `<div class="s-g3">${stat('INCOME AFTER REFUNDS', money(t.income))}${stat('RECORDED EXPENSES', money(t.expenses))}${stat('NET PROFIT', money(t.net))}${stat(`RESERVE @ ${t.rate}%`, money(t.reserve), 'PLANNING ESTIMATE')}${stat('TAX PAID', money(t.paid))}${stat('RESERVE LESS PAID', money(t.gap), 'NOT A TAX BILL')}</div>`
      + `<table class="s-t"><tr><th class="l">STREAM</th><th>INCOME</th><th>REFUNDS</th><th>EXPENSES</th><th>NET</th></tr>${STREAMS.map((s) => { const r = t.streams[s] || { income: 0, refunds: 0, expenses: 0 }; return `<tr><td class="l">${U(s)}</td><td>${money(r.income)}</td><td>${money(r.refunds)}</td><td>${money(r.expenses)}</td><td>${money(r.income - r.refunds - r.expenses)}</td></tr>`; }).join('')}</table>`
      + `<div class="s-l" style="margin-top:6px">INCOME AND SPENDING · 6 MONTHS</div>` + bars2(six.map((x) => x.income), six.map((x) => x.expenses), six.map((x) => MONTH(x.m).slice(0, 3)));
  },
  acts: { async month(d, api) { const [y, mo] = (api.X.month || D.month()).split('-').map(Number); const n = new Date(y, mo - 1 + Number(d), 1); api.X.month = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`; } },
});
page('304', 'SPENDING · BUDGETS + TRANSACTIONS', {
  html(L, X) {
    const m = X.month || D.month();
    const t = D.monthTotals(L, m);
    const cats = EXP_CATS.filter((c) => t.cats[c] || L.tax.budgets[c]);
    return `<div class="s-l">${MONTH(m)} · BY CATEGORY · AGAINST MONTHLY BUDGETS (“budget food 350”)</div>`
      + (cats.length ? cats.map((c) => { const v = t.cats[c] || 0, b = +L.tax.budgets[c] || 0; return `<div class="lf-cat"><span>${U(c)}</span>${box(v, b || v, 260)}<span>${money(v)}${b ? ` / ${money(b)}` : ''}${b && v > b ? ' <b class="s-inv">OVER</b>' : ''}</span></div>`; }).join('') : empty('NO SPENDING RECORDED THIS MONTH.'))
      + `<form class="lf-form" data-form="tx"><span class="s-l">ADD A TRANSACTION · OR TYPE “spent 42 on software” AT THE PROMPT</span><div class="lf-fields">`
      + `<input name="date" type="date" value="${dayStr()}" aria-label="Date"><select name="type" aria-label="Type">${Object.entries(TX_LABEL).map(([k, v]) => `<option value="${k}">${U(v)}</option>`).join('')}</select>`
      + `<select name="stream" aria-label="Stream">${STREAMS.map((s) => `<option>${esc(s)}</option>`).join('')}</select><select name="cat" aria-label="Category (expenses)">${EXP_CATS.map((s) => `<option>${esc(s)}</option>`).join('')}</select></div>`
      + `<div class="lf-fields"><input name="amount" inputmode="decimal" placeholder="$" aria-label="Amount" style="flex:1"><input name="description" placeholder="DESCRIPTION" aria-label="Description" style="flex:3"><input name="reference" placeholder="RECEIPT / INVOICE" aria-label="Reference" style="flex:2"><button>SAVE</button></div></form>`
      + (t.tx.length ? `<table class="s-t"><tr><th>DATE</th><th class="l">STREAM · TYPE</th><th class="l">NOTE</th><th>AMOUNT</th><th></th></tr>${t.tx.map((x) => `<tr><td>${short(x.date)}</td><td class="l">${U(x.stream)} · ${U(x.type === 'expense' ? x.cat || 'EXPENSE' : TX_LABEL[x.type])}</td><td class="l">${U(x.description)}</td><td>${x.type === 'income' || x.type === 'salesTax' ? '+' : '−'}${money(x.amount)}</td><td>${del('delTx', x.id)}</td></tr>`).join('')}</table>` : '')
      + `<p class="lf-row"><button type="button" class="lf-b" data-do="exportMonth">EXPORT ${MONTH(m)} AS CSV</button></p>`;
  },
  forms: {
    async tx(f, api) {
      const amount = num(f.amount);
      if (!(amount > 0)) return 'ENTER AN AMOUNT';
      await D.addTx(api.L, { id: `tx-${Date.now()}`, date: f.date || dayStr(), type: f.type, stream: f.stream, cat: f.type === 'expense' ? f.cat : undefined, amount: Math.round(amount * 100) / 100, description: f.description || TX_LABEL[f.type], reference: f.reference || '', notes: '', createdAt: Date.now() });
      return `SAVED ${money(amount)}`;
    },
  },
  acts: {
    async delTx(id, api) { api.L.tax.transactions = api.L.tax.transactions.filter((x) => x.id !== id); await D.save(api.L, 'tax'); return 'DELETED'; },
    async exportMonth(_, api) { const m = api.X.month || D.month(); api.download(`ledger-${m}.csv`, D.csv(D.monthTotals(api.L, m).tx)); return 'CSV SAVED'; },
  },
});
page('305', 'TAX YEAR', {
  html(L, X) {
    const y = X.year || new Date().getFullYear();
    const t = D.taxYear(L, y);
    const left = Math.max(0, t.tot.reserve - t.tot.paid);
    return `<div class="lf-row"><button type="button" class="lf-b" data-do="year" data-arg="-1">◀</button><span class="s-h">TAX YEAR ${y}</span><button type="button" class="lf-b" data-do="year" data-arg="1">▶</button></div>`
      + `<div class="s-g2">${stat('INCOME AFTER REFUNDS', money(t.tot.income), 'SALES TAX NOT INCLUDED')}${stat('EXPENSES', money(t.tot.expenses))}${stat('NET PROFIT', money(t.tot.net))}${stat('RESERVE STILL TO SET ASIDE', money(left), `AT YOUR ${L.tax.defaultRate}% PLANNING RATE`)}</div>`
      + `<table class="s-t"><tr><th class="l">MONTH</th><th>INCOME</th><th>EXPENSES</th><th>NET</th></tr>${t.rows.filter((r) => r.income || r.expenses).map((r) => `<tr><td class="l">${MONTH(r.m)}</td><td>${money(r.income)}</td><td>${money(r.expenses)}</td><td>${money(r.net)}</td></tr>`).join('') || '<tr><td class="l" colspan="4">NOTHING RECORDED THIS YEAR</td></tr>'}</table>`
      + `<div class="s-g2" style="margin-top:6px"><div><span class="s-l">BY STREAM</span>${Object.entries(t.streams).map(([k, v]) => `<div class="s-pre">${U(k).padEnd(18)} ${money(v.income - v.expenses)}</div>`).join('') || '—'}</div><div><span class="s-l">EXPENSES BY CATEGORY</span>${Object.entries(t.cats).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="s-pre">${U(k).padEnd(18)} ${money(v)} · ${pct(v, t.tot.expenses)}</div>`).join('') || '—'}</div></div>`
      + `<p class="lf-row"><button type="button" class="lf-b" data-do="exportYear">EXPORT ${y} AS CSV</button><span class="s-sub">A SUMMARY FOR YOUR RECORDS, NOT A TAX CALCULATION</span></p>`;
  },
  acts: {
    async year(d, api) { api.X.year = (api.X.year || new Date().getFullYear()) + Number(d); },
    async exportYear(_, api) { const y = api.X.year || new Date().getFullYear(); api.download(`ledger-${y}.csv`, D.csv(D.taxYear(api.L, y).rows.flatMap((r) => r.tx))); return 'CSV SAVED'; },
  },
});
page('306', 'HOUSING', {
  html(L) {
    const f = D.flow(L);
    return `<div class="s-g2">${stat('SAVED PROPERTIES', L.housing.length, 'ACROSS ALL LOCATIONS')}${stat('CURRENT MONTHLY INCOME', money(f.actual), 'FROM THE ACTUAL-INCOME FIGURES ON P301')}</div>`
      + (L.housing.length ? `<table class="s-t"><tr><th class="l">WHERE</th><th>PRICE</th><th>/MO</th><th>BEDS</th><th>SAVED</th><th></th><th></th></tr>${L.housing.map((h) => { const down = +h.down || (+h.price || 0) * 0.2; return `<tr><td class="l">${U(h.country)}${h.region ? ` · ${U(h.region)}` : ''}<br><span class="s-dim">${U(h.address)}</span></td><td>${h.price ? money(h.price) : '—'}</td><td>${h.monthly ? money(h.monthly) : '—'}</td><td>${h.beds ?? '—'}</td><td>${pct(+h.saved || 0, down)}</td><td>${h.url ? `<a class="lf-b" href="${esc(h.url)}" target="_blank" rel="noopener">OPEN ↗</a>` : ''}</td><td>${del('delHouse', h.id)}</td></tr>`; }).join('')}</table>` : empty('NO PROPERTIES SAVED YET.'))
      + `<form class="lf-form" data-form="house"><span class="s-l">ADD A PROPERTY · 1–2 PER REGION KEEPS IT MANAGEABLE</span><div class="lf-fields"><input name="country" placeholder="COUNTRY / STATE" aria-label="Country or state" required><input name="region" placeholder="REGION" aria-label="Region"><input name="address" placeholder="ADDRESS OR TITLE" aria-label="Address or listing title" style="flex:2"></div>`
      + `<div class="lf-fields"><input name="url" type="url" placeholder="LISTING LINK" aria-label="Listing link" style="flex:2"><input name="price" inputmode="decimal" placeholder="PRICE $" aria-label="Asking price"><input name="monthly" inputmode="decimal" placeholder="$/MO" aria-label="Monthly payment"><input name="beds" inputmode="numeric" placeholder="BEDS" aria-label="Bedrooms"><input name="saved" inputmode="decimal" placeholder="SAVED $" aria-label="Already saved"><button>SAVE</button></div></form>`;
  },
  forms: {
    async house(f, api) {
      if (!f.country) return 'WHERE IS IT?';
      api.L.housing.push({ id: `home-${Date.now()}`, country: f.country, region: f.region, url: /^https?:\/\//.test(f.url) ? f.url : '', address: f.address, price: num(f.price) || 0, monthly: num(f.monthly) || 0, beds: num(f.beds) || null, saved: num(f.saved) || 0, notes: '', addedAt: dayStr() });
      await D.save(api.L, 'housing');
      return 'SAVED';
    },
  },
  acts: { async delHouse(id, api) { api.L.housing = api.L.housing.filter((x) => x.id !== id); await D.save(api.L, 'housing'); return 'DELETED'; } },
});

/* ---------- action ---------- */
page('401', 'SKILL HOURS · YOUTUBE + BLENDER', {
  html(L, X) {
    const all = D.skillHours(L, X.vids), wk = D.skillHours(L, X.vids, { days: 7 });
    const rows = (list) => list.map((s) => `<div class="lf-skill"><span>${U(s.name)}</span>${box(all[s.id] || 0, 300, 260)}<b>${(Math.round((all[s.id] || 0) * 10) / 10).toLocaleString('en-US')} H</b><span class="s-dim">${s.id === 'script' ? 'COUNTS ITSELF · YOUTUBE ORBIT' : s.id === 'editing' ? 'TYPED · ~/YOUTUBE HELPER LATER' : BL_SKILLS.includes(s) ? 'TYPED · BLENDER HELPER LATER' : 'TYPED'}</span></div>`).join('');
    const sum = (list, h) => list.reduce((n, s) => n + Math.min(h[s.id] || 0, MASTERY), 0);
    return `<a class="lf-go" href="#/life/stats">SKILLS + STATS ▸ LEVELS, RINGS, BLASPHEMY CARDS</a> <a class="lf-go" href="#/life/log">THE LOG ▸ DESIGN NOTES, ROUNDS, STORY · PRIVATE</a><div class="s-l">YOUTUBE · 10,000 H EACH · 30,000 COMBINED · BARS SHOW THE FIRST 300 H</div>${rows(YT_SKILLS)}<p class="s-sub">${fmt(sum(YT_SKILLS, all))} / 30,000 H · THIS WEEK ${D.fmtH(sum(YT_SKILLS, wk) * 3600000)}</p>`
      + `<div class="s-l">BLENDER · 10,000 H EACH · 20,000 COMBINED</div>${rows(BL_SKILLS)}<p class="s-sub">${fmt(sum(BL_SKILLS, all))} / 20,000 H · THIS WEEK ${D.fmtH(sum(BL_SKILLS, wk) * 3600000)}</p>`
      + `<form class="lf-form" data-form="skill"><span class="s-l">LOG TIME BY HAND · OR TYPE “log recording 45 ep-07”</span><div class="lf-fields"><select name="skill" aria-label="Skill">${[...YT_SKILLS, ...BL_SKILLS].filter((s) => s.id !== 'script').map((s) => `<option value="${s.id}">${U(s.name)}</option>`).join('')}<option value="script">SCRIPT WRITING (EXTRA)</option></select><input name="minutes" inputmode="numeric" placeholder="MINUTES" aria-label="Minutes"><input name="video" placeholder="VIDEO / FILE" aria-label="Video or file name" style="flex:2"><input name="date" type="date" value="${dayStr()}" aria-label="Date"><button>SAVE</button></div></form>`;
  },
  forms: {
    async skill(f, api) {
      const m = num(f.minutes);
      if (!(m > 0 && m < 1440)) return 'MINUTES, 1 TO 1439';
      await D.addSkill(api.L, { skill: f.skill, minutes: m, video: f.video, date: f.date || dayStr() });
      return `SAVED ${D.fmtH(m * 60000)}`;
    },
  },
});
const STG = { idea: 'IDEA', script: 'SCRIPT', film: 'FILM', edit: 'EDIT', posted: 'POSTED', scrapped: 'SCRAPPED' };
page('402', 'VIDEOS · FROM THE YOUTUBE ORBIT', {
  html(L, X) {
    if (!X.vids.length) return empty('NO VIDEOS IN THE YOUTUBE ORBIT YET.');
    return `<p class="s-sub">READ FROM THE YOUTUBE ORBIT · NOTHING TYPED IN HERE · TAP ONE FOR ITS STORY</p><table class="s-t lf-click"><tr><th class="l">VIDEO (CURRENT TITLE)</th><th>STAGE</th><th>SCRIPT</th><th>TITLES</th><th>THUMBS</th><th class="l">CONCEPT</th></tr>`
      + X.vids.map((v) => `<tr class="${v.stage === 'scrapped' ? 'x' : ''}" data-do="video" data-arg="${esc(v.id)}" tabindex="0"><td class="l">${U(v.title).slice(0, 40)}${v.fromWriting ? ' <span class="s-dim">← WRITING</span>' : ''}</td><td>${STG[v.stage] || U(v.stage)}</td><td>${D.fmtH(v.scriptMs)}</td><td>${Math.max(1, v.titles.length)}</td><td>${v.thumbs.length}</td><td class="l">${U(v.concept) || '—'}</td></tr>`).join('') + '</table>';
  },
  acts: { async video(id, api) { api.X.video = id; api.go('403'); } },
});
page('403', 'ONE VIDEO · TIME, TITLES, THUMBNAILS', {
  html(L, X) {
    const v = X.vids.find((x) => x.id === X.video) || X.vids[0];
    if (!v) return empty('NO VIDEOS IN THE YOUTUBE ORBIT YET.');
    const st = D.stageTimes(v);
    const maxMs = Math.max(1, ...Object.values(st).map((x) => x.ms));
    const titles = v.titles.length ? v.titles : [{ t: v.title, at: v.created }];
    return `<div class="s-h lf-ttl">${U(v.title)}</div><div class="s-sub">${[v.concept, v.channel, v.characters].filter(Boolean).map(U).join(' · ') || 'NO CONCEPT / CHANNEL / CHARACTERS SET YET'} · STARTED ${v.created ? short(dayStr(new Date(v.created))) : '—'} · SCRIPT TIME ${D.fmtH(v.scriptMs)}</div>`
      + `<div class="lf-stages">${['idea', 'script', 'film', 'edit', 'posted', 'scrapped'].filter((s) => st[s]).map((s) => `<span>${STG[s]}</span><span class="lf-bar" style="width:240px"><i style="width:${Math.round((st[s].ms / maxMs) * 100)}%"></i></span><b>${s === 'posted' || s === 'scrapped' ? short(dayStr(new Date(st[s].from))) : D.fmtH(st[s].ms)}</b><span class="s-dim">${short(dayStr(new Date(st[s].from)))}${st[s].to - st[s].from > 864e5 ? `–${short(dayStr(new Date(st[s].to)))}` : ''}</span>`).join('')}</div>`
      + `<p class="s-sub">STAGE TIMES COUNT FROM WHEN THE YOUTUBE ORBIT STARTED KEEPING THEM</p>`
      + `<div class="s-l">TITLE HISTORY · ${titles.length}</div>${titles.map((t, i) => `<div class="s-pre${i < titles.length - 1 ? ' s-dim' : ''}">v${i + 1} ${U(t.t)}${i === titles.length - 1 ? '  ◀ NOW' : ''}</div>`).join('')}`
      + `<div class="s-l" style="margin-top:6px">THUMBNAILS · ${v.thumbs.length} VERSION${v.thumbs.length === 1 ? '' : 'S'}</div><div class="lf-thumbs" data-thumbs="${esc(v.thumbs.map((t) => t.id).join(','))}">${v.thumbs.map((t, i) => `<span class="lf-th${i < v.thumbs.length - 1 ? ' x' : ''}" data-blob="${esc(t.id)}">v${i + 1}</span>`).join('') || '<span class="s-sub">NONE YET</span>'}</div>`
      + `<p class="lf-row"><a class="lf-b" href="#/v/youtube/${esc(v.id)}">OPEN IN THE YOUTUBE ORBIT →</a></p>`;
  },
});
page('404', 'IDEAS YOU KEEP PLAYING WITH', {
  html(L, X) {
    if (!X.vids.length) return empty('NO VIDEOS IN THE YOUTUBE ORBIT YET.');
    const s = D.ideaStats(X.vids);
    const rows = Object.entries(s.concepts).sort((a, b) => b[1].ideas - a[1].ideas);
    const top = rows.find(([k]) => CONCEPTS.includes(k));
    const bars = (o) => { const e = Object.entries(o).sort((a, b) => b[1] - a[1]); const mx = Math.max(1, ...e.map((x) => x[1])); return e.map(([k, v]) => `<div class="lf-cat"><span>${U(k)}</span>${box(v, mx, 120)}<span>${v}</span></div>`).join('') || '<span class="s-sub">NONE SET YET</span>'; };
    return `<table class="s-t"><tr><th class="l">CONCEPT</th><th>IDEAS</th><th>POSTED</th><th>SCRAPPED</th><th>AVG SCRIPT</th></tr>${rows.map(([k, r]) => `<tr><td class="l">${U(k)}</td><td>${r.ideas}</td><td>${r.posted}</td><td>${r.scrapped}</td><td>${D.fmtH(r.ms / r.ideas)}</td></tr>`).join('')}</table>`
      + (top ? `<div class="s-box">YOU KEEP COMING BACK TO <span class="s-inv">${U(top[0])}</span> · ${top[1].ideas} IDEA${top[1].ideas === 1 ? '' : 'S'}${top[1].scrapped ? `, ${top[1].scrapped} SCRAPPED` : ''}</div>` : '<p class="s-sub">SET A CONCEPT ON EACH VIDEO IN THE YOUTUBE ORBIT TO SEE WHICH ONES YOU RETURN TO.</p>')
      + `<div class="s-g2" style="margin-top:8px"><div><span class="s-l">CHARACTERS</span>${bars(s.chars)}</div><div><span class="s-l">CHANNELS</span>${bars(s.chans)}</div></div>`;
  },
});
page('405', 'CHANNEL · VIEWS VS TIME (LATER)', {
  html(L, X) {
    const posted = X.vids.filter((v) => v.stage === 'posted');
    return `<p class="s-sub">ONCE THE YOUTUBE CHANNEL IS CONNECTED (PLAN STEP 5.1): EACH POSTED VIDEO’S VIEWS AND LIKES AGAINST THE HOURS IT TOOK</p>`
      + `<div class="s-box"><span class="s-l">NOT CONNECTED YET</span>${posted.length} POSTED VIDEO${posted.length === 1 ? '' : 'S'} ARE READY TO MATCH: ${posted.slice(0, 4).map((v) => `${U(v.title).slice(0, 30)} (${D.fmtH(v.scriptMs)} SCRIPT)`).join(' · ') || 'NONE POSTED YET'}</div>`
      + `<div class="s-pre s-dim" style="margin-top:10px">WHAT IT WILL SHOW:\n· VIEWS AND LIKES PER HOUR OF WORK\n· BEST RETURN BY CONCEPT, BY CHANNEL\n· DOES MORE SCRIPT TIME MEAN MORE VIEWS?\n· TITLE AND THUMBNAIL CHANGES AFTER POSTING</div>`;
  },
});
page('406', 'BLENDER SESSIONS', {
  html(L) {
    const s = L.skills.filter((x) => x.skill === 'modeling' || x.skill === 'animation').sort((a, b) => b.date.localeCompare(a.date)).slice(0, 14);
    const t = T.visible(L).filter((x) => x.source === 'blender').slice(0, 14);
    return `<p class="s-sub">LOGGED BY HAND ON P401 · THE LAPTOP HELPER ADDS FOCUSED BLENDER TIME BY ITSELF (EDIT OR DELETE IT ON P407)</p>`
      + (t.length ? `<div class="s-l">TRACKED BY THE LAPTOP HELPER</div><table class="s-t"><tr><th>DATE</th><th class="l">FILE</th><th class="l">VIDEO</th><th class="l">SKILL</th><th>TIME</th></tr>${t.map((x) => `<tr><td>${short(x.date)}</td><td class="l">${U(x.file) || '—'}</td><td class="l">${U(x.project)}</td><td class="l">${U(BL_SKILLS.find((b) => b.id === x.skill)?.name || x.skill)}</td><td>${D.fmtH(x.minutes * 60000)}</td></tr>`).join('')}</table><div class="s-l">LOGGED BY HAND</div>` : '')
      + (s.length ? `<table class="s-t"><tr><th>DATE</th><th class="l">FILE</th><th class="l">SKILL</th><th>TIME</th><th></th></tr>${s.map((x) => `<tr><td>${short(x.date)}</td><td class="l">${U(x.video) || '—'}</td><td class="l">${U(BL_SKILLS.find((b) => b.id === x.skill)?.name)}</td><td>${D.fmtH(x.minutes * 60000)}</td><td>${del('delSkill', x.id)}</td></tr>`).join('')}</table>` : empty('NO BLENDER TIME YET.'));
  },
  acts: { async delSkill(id, api) { api.L.skills = api.L.skills.filter((x) => x.id !== id); await D.save(api.L, 'skills'); return 'DELETED'; } },
});
const ALL_SKILLS = [...YT_SKILLS, ...BL_SKILLS];
const hhmm = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
page('407', 'TRACKED SESSIONS · REVIEW', {
  html(L, X) {
    const all = T.byDay(L), shown = X.trkDays || 7, days = all.slice(0, shown);
    const wk = T.hours(L, dayStr(new Date(Date.now() - 6 * 864e5)));
    const tot = Object.entries(wk).map(([k, v]) => `${U(ALL_SKILLS.find((s) => s.id === k)?.name || k)} ${D.fmtH(v * 3600000)}`).join(' · ');
    const gone = T.hiddenCount(L);
    let h = `<p class="s-sub">WHAT THE LAPTOP HELPER RECORDED: WORK IN ~/YOUTUBE AND FOCUSED BLENDER TIME. IT COUNTS IN SKILL HOURS (P401). FIX A LABEL, FOLD A SESSION INTO THE ONE BEFORE IT, OR DELETE IT.</p>`;
    h += `<div class="s-box"><span class="s-l">THIS WEEK, TRACKED</span>${tot || 'NOTHING YET'}</div>`;
    if (!all.length) return h + empty('NO SESSIONS YET · INSTALL THE HELPER ON THE LAPTOP (tools/tracker/README.md), THEN SYNC');
    for (const [day, list] of days) {
      const mins = list.reduce((n, s) => n + s.minutes, 0);
      h += `<div class="s-h">${short(day)} · ${D.fmtH(mins * 60000)}</div><table class="s-t lf-trk"><tr><th>TIME</th><th class="l">WHAT</th><th class="l">SKILL</th><th>MIN</th><th></th></tr>`;
      const first = new Set(['files', 'blender'].map((k) => list.filter((s) => s.source === k).sort((a, b) => a.start - b.start)[0]?.id)); // the first of each kind has nothing before it to merge into
      h += list.map((s) => `<tr><td>${hhmm(s.start)}–${hhmm(s.end)}</td><td class="l"><span class="s-dim">${s.source === 'blender' ? 'BLENDER' : 'FILES'}</span> <input class="lf-proj" value="${esc(s.project)}" maxlength="60" data-change="trkproj" data-arg="${esc(s.id)}" aria-label="Project">${s.file ? ` <span class="s-dim">${U(s.file)}</span>` : ''}</td>`
        + `<td class="l"><select data-change="trkskill" data-arg="${esc(s.id)}" aria-label="Skill">${ALL_SKILLS.map((k) => `<option value="${k.id}"${k.id === s.skill ? ' selected' : ''}>${U(k.name)}</option>`).join('')}</select></td><td>${s.minutes}</td>`
        + `<td>${first.has(s.id) ? '' : `<button type="button" class="lf-b" data-do="trkmerge" data-arg="${esc(s.id)}" title="Fold into the session before it">↑ MERGE</button>`}${del('trkdel', s.id)}</td></tr>`).join('');
      h += '</table>';
    }
    if (all.length > shown) h += `<button type="button" class="lf-b" data-do="trkmore">SHOW OLDER DAYS (${all.length - shown} MORE)</button> `;
    if (gone) h += `<button type="button" class="lf-b" data-do="trkundo">UNDELETE ${gone} SESSION${gone === 1 ? '' : 'S'}</button>`;
    return h;
  },
  acts: {
    async trkdel(id, api) { if (T.hide(api.L, id)) await D.save(api.L, 'tracked'); return 'DELETED'; },
    async trkmerge(id, api) { const r = T.mergeUp(api.L, id); if (!r) return 'NOTHING OF THE SAME KIND BEFORE IT TODAY'; await D.save(api.L, 'tracked'); return `MERGED · NOW ${r.minutes} MIN`; },
    async trkundo(_, api) { const n = T.restoreAll(api.L); if (n) await D.save(api.L, 'tracked'); return `${n} BACK`; },
    async trkmore(_, api) { api.X.trkDays = (api.X.trkDays || 7) + 14; return ''; },
    async trkskill(id, api, v) { if (T.relabel(api.L, id, { skill: v })) await D.save(api.L, 'tracked'); return 'SAVED'; },
    async trkproj(id, api, v) { if (T.relabel(api.L, id, { project: v })) await D.save(api.L, 'tracked'); return 'SAVED'; },
  },
});

/* ---------- 990 help (type HELP) ---------- */
page('990', 'HELP · COMMANDS AND WHAT IS TRACKED', {
  html(L) {
    const n = T.visible(L).length;
    return `<div class="s-h">TYPE AT THE PROMPT</div><div class="s-pre">`
      + `000 · 101–104 · 201–204 · 301–306 · 401–407    A PAGE\nfood · workout · money · action                  A CHANNEL\n`
      + `meal eggs and toast 520 32                       A MEAL (NAME, KCAL, PROTEIN)\nweight 180                                       TODAY’S WEIGHT\n`
      + `spent 42 on software · got paid 250 for editing  THE LEDGER (ASKS FIRST)\nlog recording 45 ep-07 · log modeling 30         TIME BY HAND\n`
      + `set calories 2600 · set reserve 27.5 · budget food 200\nimport                                           BRING THE OLD TRACKER IN (P900)\n`
      + `help                                             THIS PAGE</div>`
      + `<div class="s-h">WHAT TRACKS ITSELF</div><div class="s-pre">`
      + `SCRIPTING   THE APP’S YOUTUBE ROOM: WHILE A SCRIPT IS OPEN AND YOU TYPE. IDLE OVER 5 MIN, OR UNDER 1 MIN, DOESN’T COUNT.\n`
      + `EDITING     THE LAPTOP HELPER WATCHES THE REAL FOLDER ~/YOUTUBE. ONE SUBFOLDER PER VIDEO (~/YOUTUBE/EP-07): SAVES, EXPORTS AND\n            NEW CLIPS THERE MAKE A SESSION. IT ENDS AFTER 10 QUIET MIN. ONE STRAY CHANGE IS NOT A SESSION.\n`
      + `BLENDER     THE HELPER COUNTS TIME WITH BLENDER FOCUSED AND YOU ACTIVE (CURSOR MOVING OR SAVING). A STILL MOUSE LOOKS IDLE.\n`
      + `NOT TRACKED RECORDING ITSELF, OR WORK OUTSIDE ~/YOUTUBE. LOG IT BY HAND (log … ON P401).</div>`
      + `<div class="s-h">WHERE IT SHOWS</div><div class="s-pre">`
      + `P407  THE HELPER’S SESSIONS BY DAY: FIX THE SKILL OR VIDEO, MERGE, DELETE (${n} NOW). ARRIVE ON THE NEXT SYNC.\n`
      + `P401  SKILL HOURS (SCRIPT + HELPER + BY HAND) · P406 BLENDER · P402–404 VIDEOS AND IDEAS FROM THE YOUTUBE ROOM</div>`
      + `<div class="s-h">IF NOTHING SHOWS UP · IN A TERMINAL</div><div class="s-pre">`
      + `node ~/Projects/notes-app/tools/tracker/tracker.mjs status       IS IT SET UP, HOW MANY SESSIONS\n`
      + `systemctl --user status vaults-tracker                         IS IT RUNNING\n`
      + `journalctl --user -u vaults-tracker -f                         WATCH IT WORK\n`
      + `systemctl --user restart vaults-tracker                        AFTER CHANGING ITS SETTINGS\n`
      + `MORE: tools/tracker/README.md IN THE NOTES-APP REPO</div>`;
  },
});

/* ---------- 900 data in (off the dial: type IMPORT) ---------- */
page('900', 'DATA · IMPORT FROM THE TRACKER', {
  html(L, X) {
    const here = [['MEALS', L.meals.length], ['WEIGH-INS', L.weights.length], ['WORKOUTS', L.workouts.length], ['CINDY', L.cindy.length], ['SESSIONS', L.skills.length], ['LEDGER', L.tax.transactions.length], ['PROPERTIES', L.housing.length]];
    const imp = X.imp;
    let h = `<p class="s-sub">BRING THE DAILY LOG + LIFE PLAN IN. IN THE TRACKER PRESS “DOWNLOAD ALL MY DATA (JSON)”, THEN PICK THAT FILE HERE. NOTHING IS WRITTEN UNTIL YOU SAY YES. RUN IT AGAIN ANY TIME: ENTRIES ALREADY HERE ARE NEVER TOUCHED.</p>`;
    h += `<div class="s-box"><span class="s-l">ON THIS DEVICE NOW</span>${here.map(([a, n]) => `${a} ${n}`).join(' · ')}</div>`;
    h += `<label class="lf-btn lf-file">CHOOSE THE EXPORT FILE<input type="file" accept=".json,application/json" data-import hidden></label>`;
    if (imp?.error) h += `<p class="s-sub lf-bad">${U(imp.error)}</p>`;
    if (imp?.preview) {
      const p = imp.preview;
      h += `<div class="s-h">${U(imp.name)}</div><table class="s-t"><tr><th class="l">WHAT</th><th>IN FILE</th><th>NEW</th><th>ALREADY HERE</th><th>DIFFERENT</th><th>UNREADABLE</th></tr>`
        + p.rows.map((r) => `<tr><td class="l">${r.label}</td><td>${r.incoming}</td><td>${r.fresh}</td><td>${r.same}</td><td>${r.differ}</td><td>${r.skipped}</td></tr>`).join('') + '</table>';
      h += `<p class="s-sub">“DIFFERENT” ENTRIES KEEP THE VERSION ALREADY HERE. ${p.settings.has && p.settings.differs ? (p.settings.defaults ? 'YOUR TARGETS, PLAN FIGURES AND TAX SETTINGS ARE STILL THE DEFAULTS, SO THE FILE’S ARE USED.' : 'YOU HAVE CHANGED YOUR TARGETS OR PLAN FIGURES HERE, SO THEY ARE KEPT UNLESS YOU CHOOSE TO REPLACE THEM.') : 'THE FILE HAS NO PLAN FIGURES.'}</p>`;
      const fill = p.settings.has && p.settings.differs, ask = fill && !p.settings.defaults;
      h += p.total || (fill && p.settings.defaults) ? `<div class="lf-row-btns"><button class="lf-btn" type="button" data-do="importgo" data-arg="keep">IMPORT ${p.total} NEW ENTR${p.total === 1 ? 'Y' : 'IES'}</button>${ask ? '<button class="lf-btn" type="button" data-do="importgo" data-arg="all">IMPORT AND REPLACE MY PLAN FIGURES</button>' : ''}<button class="lf-btn" type="button" data-do="importno">CANCEL</button></div>`
        : `<p class="s-sub">NOTHING NEW TO ADD: EVERYTHING IN THE FILE IS ALREADY HERE.</p><div class="lf-row-btns">${ask ? '<button class="lf-btn" type="button" data-do="importgo" data-arg="all">REPLACE MY PLAN FIGURES FROM THE FILE</button>' : ''}<button class="lf-btn" type="button" data-do="importno">CLOSE</button></div>`;
    }
    if (imp?.done) h += `<div class="s-box"><span class="s-l">IMPORTED</span>${U(imp.done)}</div>`;
    return h;
  },
  acts: {
    async importgo(arg, api) {
      const imp = api.X.imp;
      if (!imp?.norm) return '';
      const r = await applyImport(api.L, imp.norm, { replaceSettings: arg === 'all' }, D.save);
      const n = Object.entries(r.added).map(([k, v]) => `${v} ${LABELS[k]}`).join(' · ');
      api.X.imp = { done: `${n || 'NO NEW ENTRIES'}${r.settings ? ' · PLAN FIGURES' : ''}. IT SYNCS TO YOUR OTHER DEVICES WITH THE NEXT SYNC.` };
      return 'IMPORTED';
    },
    async importno(_, api) { api.X.imp = null; return ''; },
  },
});

/* ================= channels ================= */
export const CHANNELS = [
  { no: '00', id: 'today', name: 'TODAY', key: ['today', 'home'], pages: ['000'], fed: [['ALL CHANNELS', 'one line each, plus the script time that counted itself today']] },
  { no: '01', id: 'food', name: 'FOOD', key: ['food'], pages: ['101', '102', '103', '104'], fed: [['ITSELF', 'meals and weigh-ins you enter'], ['NOT LINKED', 'no other orbit feeds food']] },
  { no: '02', id: 'workout', name: 'WORKOUT', key: ['workout', 'training'], pages: ['201', '202', '203', '204'], fed: [['ITSELF', 'sets saved as you type'], ['NOT LINKED', 'no other orbit feeds workouts']] },
  { no: '03', id: 'money', name: 'MONEY', key: ['money'], pages: ['301', '302', '304', '306'], /* 303 ledger + 305 tax year: off the menu (9.2), still typeable */ fed: [['ITSELF', 'the ledger, quick add, your plan figures'], ['WORK · BUSINESS', 'its income and costs, entered as Online Business'], ['HOBBIES · YOUTUBE', 'AdSense / sponsors, entered as YouTube']] },
  { no: '04', id: 'action', name: 'ACTION', key: ['action', 'planner', 'practice'], pages: ['401', '402', '403', '404', '405', '406', '407'], fed: [['HOBBIES · YOUTUBE', 'script time, stages, scrapped, titles, thumbnails, concept / channel / characters'], ['HOBBIES · WRITING', 'pieces moved into YouTube'], ['LAPTOP HELPER', '~/YouTube editing time and focused Blender time, as sessions you can fix on P407'], ['LATER', 'channel views']] },
];
export const channelOf = (pg) => { const i = CHANNELS.findIndex((c) => c.pages.includes(pg)); return i >= 0 ? i : pg === '303' || pg === '305' ? 3 : -1; };
/** Pages behind the lock (plan 9.1): food, workout, money, and the import page that carries all of them. */
export const isPrivatePage = (pg) => /^[123]\d\d$/.test(pg) || pg === '900';

/* ================= the prompt ================= */
/**
 * Read one typed line. Returns { go } to show a page, { msg } to print, { confirm, run } for an entry that needs a yes
 * (quick add), or null when the line means nothing here (the caller then tries it as the hidden channel's code).
 */
export function parseCommand(raw, L) {
  const c = String(raw || '').trim();
  const lc = c.toLowerCase();
  if (!c) return { msg: '' };
  if (/^\d{3}$/.test(c)) return PAGES[c] ? { go: c } : { msg: `P${c}: NO SUCH PAGE` };
  const ch = CHANNELS.find((x) => x.key.includes(lc));
  if (ch) return { go: ch.pages[0] };
  if (lc === 'import' || lc === 'data') return { go: '900' };
  if (lc === 'help' || lc === '?' || lc === 'tracking' || lc === 'tracker') return { go: '990' };
  let m;
  if ((m = lc.match(/^meal (.+?) (\d+) (\d+)(?: (\d{4}-\d{2}-\d{2}))?$/))) {
    const [, name, cal, pro, date] = m;
    return { run: async (api) => { await D.addMeal(api.L, { name, cal: +cal, protein: +pro, date: date || dayStr() }); return { msg: `SAVED: ${U(name)} · ${cal} KCAL · ${pro} G`, go: '101' }; } };
  }
  if ((m = lc.match(/^weight (\d{2,3}(?:\.\d)?)$/))) {
    const lb = +m[1];
    if (lb < 50 || lb > 400) return { msg: 'WEIGHT BETWEEN 50 AND 400 LB' };
    return { run: async (api) => { await D.addWeight(api.L, lb); return { msg: `SAVED ${lb} LB THIS MORNING`, go: '101' }; } };
  }
  if ((m = lc.match(/^log (recording|editing|script|modeling|animation) (\d+)(?: (.+))?$/))) {
    const [, skill, min, video = ''] = m;
    return { run: async (api) => { await D.addSkill(api.L, { skill, minutes: +min, video }); return { msg: `SAVED ${D.fmtH(+min * 60000)} OF ${skill.toUpperCase()}`, go: '401' }; } };
  }
  if ((m = lc.match(/^budget (.+?) (\d+(?:\.\d+)?)$/))) {
    const cat = EXP_CATS.find((x) => x.toLowerCase().startsWith(m[1]));
    if (!cat) return { msg: `NO CATEGORY “${U(m[1])}”` };
    return { run: async (api) => { api.L.tax.budgets = { ...api.L.tax.budgets, [cat]: +m[2] }; await D.save(api.L, 'tax'); return { msg: `${U(cat)} BUDGET ${money(+m[2])}`, go: '304' }; } };
  }
  if ((m = lc.match(/^set reserve (\d+(?:\.\d+)?)$/))) {
    return { run: async (api) => { api.L.tax.defaultRate = +m[1]; await D.save(api.L, 'tax'); return { msg: `RESERVE RATE ${m[1]}%`, go: '303' }; } };
  }
  if ((m = lc.match(/^set (.+?) (\d+(?:\.\d+)?)$/))) {
    const k = PLAN_KEYS[m[1]];
    if (!k) return { msg: `SET WHAT? ${Object.keys(PLAN_KEYS).slice(0, 6).join(' · ').toUpperCase()} …` };
    return { run: async (api) => {
      if (k === 'cal' || k === 'protein') { api.L.targets = { ...api.L.targets, [k]: +m[2] }; await D.save(api.L, 'targets'); return { msg: `${k.toUpperCase()} TARGET ${m[2]}`, go: '101' }; }
      api.L.plan = { ...D.plan(api.L), [k]: +m[2] }; await D.save(api.L, 'plan');
      return { msg: `${m[1].toUpperCase()}: ${m[2]}`, go: ['moveTarget', 'moveBalance', 'parentsTarget', 'parentsBalance', 'investmentBalance', 'monthlyInvest'].includes(k) ? '302' : '301' };
    } };
  }
  if (/^(spent|spend|bought|got paid|received|earned|adsense|sponsor|put|took|take|paid|refund|sold|\+|-)/.test(lc) || /\b(fund|income tax|sales tax)\b/.test(lc)) {
    const p = parseQuick(c);
    if (p.error) return { msg: p.error };
    if (p.kind === 'fund') return { confirm: `${p.out ? 'TAKE' : 'ADD'} ${money(p.amount)} ${p.out ? 'OUT OF' : 'TO'} ${U(p.name)}?`, run: async (api) => { const v = await D.moveFund(api.L, p.key, p.amount, p.out); return { msg: `${U(p.name)} IS NOW ${money(v)}`, go: '302' }; } };
    const d = p.doc;
    return { confirm: `${U(TX_LABEL[d.type])} · ${money(d.amount)} · “${U(d.description)}” · ${U(d.stream)}${d.cat ? ` · ${U(d.cat)}` : ''} · ${d.date === dayStr() ? 'TODAY' : short(d.date)}?`, run: async (api) => { await D.addTx(api.L, d); return { msg: `SAVED ${money(d.amount)}`, go: '304' }; } };
  }
  return null;
}
