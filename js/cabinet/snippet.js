// The pull-up snippet (plan 3.1): a small live preview drawn on a pulled folder's face, in that vault's own look.
// peekOf() boils a vault's notes down to what its snippet shows (computed in model.js); snippetHTML() draws it.
// The face is an element of about 560 x 350 element pixels (the rendered cabinet scales it to the screen), so sizes here
// are element pixels, roughly twice what they would be on a page.
import { esc } from '../ui.js';

const YT_STAGES = [['idea', 'IDEA'], ['script', 'SCRIPT'], ['film', 'FILM'], ['edit', 'EDIT'], ['posted', 'POSTED']];
const MUSIC_STAGES = [['idea', 'IDEA'], ['lyrics', 'LYRICS'], ['demo', 'DEMO'], ['done', 'DONE']];
const PILLARS = ['money', 'want', 'time'];

function verdictOf(n) {
  const v = n.meta?.votes || {};
  const vals = PILLARS.map((k) => v[k]);
  if (vals.filter(Boolean).length < 3) return 'pending';
  return vals.filter((x) => x === 'yes').length >= 2 ? 'go' : 'no';
}
const count = (arr, fn) => arr.reduce((m, n) => { const k = fn(n); m[k] = (m[k] || 0) + 1; return m; }, {});

/** What a vault's snippet needs from its notes (newest first). */
export function peekOf(theme, notes) {
  const recent = notes.slice(0, 3).map((n) => ({ title: n.title || '', at: n.updatedAt, meta: n.meta || {} }));
  const peek = { total: notes.length, recent };
  if (theme === 'youtube') peek.stages = count(notes, (n) => n.meta?.stage || 'idea');
  if (theme === 'business') peek.verdicts = count(notes, verdictOf);
  if (theme === 'music') peek.stages = count(notes.filter((n) => (n.meta?.kind || 'song') === 'song'), (n) => n.meta?.stage || 'idea');
  return peek;
}

const ago = (t) => {
  if (!t) return '';
  const d = Math.round((Date.now() - t) / 86400000);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 30 ? `${d} days ago` : new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const titles = (peek, empty, row) => (peek.recent.length
  ? peek.recent.map((r) => row(r)).join('')
  : `<li class="sn-empty">${empty}</li>`);
const insideLine = (f) => (f.children?.length ? `<p class="sn-inside">inside: ${f.children.map((c) => esc(c.name)).join(' · ')}</p>` : '');
const OPEN = '<span class="sn-open">open ↵</span>';

const VIEWS = {
  writing: (f, p) => `
    <div class="sn sn--writing">
      <div class="sn-bar"><b>${esc(f.name.toUpperCase())}.TXT</b><span>▢ ✕</span></div>
      <ul class="sn-list">${titles(p, 'A blank page. Start one.', (r) => `<li><span>${esc(r.title || 'Untitled')}</span><small>${ago(r.at)}</small></li>`)}</ul>
      ${insideLine(f)}
      <div class="sn-status"><span>${plural(p.total, 'page')}</span>${OPEN}</div>
    </div>`,
  youtube: (f, p) => `
    <div class="sn sn--youtube">
      <div class="sn-bar"><b>${esc(f.name)}</b><span>● ● ●</span></div>
      <ol class="sn-pipe">${YT_STAGES.map(([k, l]) => `<li${p.stages?.[k] ? ' class="is-on"' : ''}><b>${p.stages?.[k] || 0}</b><span>${l}</span></li>`).join('')}</ol>
      <ul class="sn-list">${titles(p, 'No ideas yet.', (r) => `<li><span>${esc(r.title || 'Untitled idea')}</span><small>${(YT_STAGES.find(([k]) => k === (r.meta.stage || 'idea')) || YT_STAGES[0])[1]}</small></li>`)}</ul>
      <div class="sn-status"><span>${plural(p.total, 'video')}</span>${OPEN}</div>
    </div>`,
  business: (f, p) => `
    <div class="sn sn--business">
      <div class="sn-bar"><b>${esc(f.name.toUpperCase())} / LEDGER</b><span>${p.total}</span></div>
      <div class="sn-tally">${[['go', 'GO'], ['no', 'NO'], ['pending', 'PENDING']].map(([k, l]) => `<span class="v-${k}"><b>${p.verdicts?.[k] || 0}</b>${l}</span>`).join('')}</div>
      <ul class="sn-list">${titles(p, 'NO IDEAS ON FILE.', (r) => { const v = verdictOf({ meta: r.meta }); return `<li><span>${esc(r.title || 'Untitled')}</span><small class="v-${v}">${v.toUpperCase()}</small></li>`; })}</ul>
      <div class="sn-status"><span>${plural(p.total, 'idea')}</span>${OPEN}</div>
    </div>`,
  music: (f, p) => `
    <div class="sn sn--music">
      <div class="sn-bar"><b>${esc(f.name)}</b><span>SESSION</span></div>
      <ol class="sn-pipe">${MUSIC_STAGES.map(([k, l]) => `<li${p.stages?.[k] ? ' class="is-on"' : ''}><b>${p.stages?.[k] || 0}</b><span>${l}</span></li>`).join('')}</ol>
      <ul class="sn-list">${titles(p, 'Empty session.', (r) => `<li><span>${esc(r.title || 'Untitled song')}</span><small>${[r.meta.bpm && `${esc(r.meta.bpm)} bpm`, r.meta.key && esc(r.meta.key)].filter(Boolean).join(' · ') || ago(r.at)}</small></li>`)}</ul>
      <div class="sn-status"><span>${plural(p.total, 'track')}</span>${OPEN}</div>
    </div>`,
};

// 3.2 the special folders: Epitaph is a link card, Canvas (School) a quick grades peek, the UNF papers their own numbers.
const SPECIAL = {
  epitaph: (f) => `
    <div class="sn sn--epitaph">
      <div class="sn-bar"><b>EPITAPH</b><span>${esc(f.num)}</span></div>
      <div class="sn-link"><b>Opens your Epitaph site</b><span>its own site, its own look ↗</span></div>
      <div class="sn-status"><span>external link</span><span class="sn-open">open ↗</span></div>
    </div>`,
  grades: (f, p) => {
    const g = p.grades || {};
    return `
    <div class="sn sn--grades">
      <div class="sn-bar"><b>${esc((f.paperName || f.name).toUpperCase())}</b><span>ON THIS DEVICE</span></div>
      <div class="sn-big"><b>${g.gpa != null ? Number(g.gpa).toFixed(2) : '–'}</b><span>${g.gpa != null ? `GPA · ${esc(g.gpaLabel)}` : 'no GPA yet'}</span></div>
      <p class="sn-what">${g.courses ? `${plural(g.courses, 'course')}${g.active ? ` · ${g.active} this term` : ''}` : 'No courses yet. Type them in under Grades → Edit.'}</p>
      ${insideLine(f)}
      <div class="sn-status"><span>${g.source ? esc(g.source) : ''}</span>${OPEN}</div>
    </div>`;
  },
  // the three UNF papers (Grades, Schedule, Degree Evaluation) share the record; each card shows what its page is about
  unf: (f, p) => {
    const g = p.grades || {};
    const gpa = g.gpa != null ? Number(g.gpa).toFixed(2) : '–';
    const body = {
      grades: [`<b>${gpa}</b><span>${g.gpa != null ? 'GPA · institutional' : 'no grades yet'}</span>`, g.courses ? `${plural(g.courses, 'course')} in ${plural(g.terms || 0, 'term')}` : 'Terms and courses, typed in.'],
      schedule: [`<b>${g.classes || 0}</b><span>${(g.classes || 0) === 1 ? 'class' : 'classes'} this term</span>`, 'Monday to Friday, as UNF shows it.'],
      edit: [`<b>${g.courses || 0}</b><span>courses typed in</span>`, 'Terms and courses, Degree Works, schedule, prospective grades, sync.'],
    }[f.page] || [`<b>${g.requirements ?? '–'}%</b><span>requirements · ${g.credits ?? '–'}% credits</span>`, `Institutional GPA ${gpa}`];
    return `
    <div class="sn sn--unf">
      <div class="sn-bar"><b>${esc(f.name.toUpperCase())}</b><span>${esc(f.num)}</span></div>
      <div class="sn-big">${body[0]}</div>
      <p class="sn-what">${body[1]}</p>
      <div class="sn-status"><span>on this device · synced</span>${OPEN}</div>
    </div>`;
  },
};

// Everything else (new vaults) gets a plain card.
const generic = (f, p) => `
    <div class="sn sn--plain">
      <div class="sn-bar"><b>${esc(f.name)}</b><span>${esc(f.num)}</span></div>
      ${f.holdsNotes ? `<ul class="sn-list">${titles(p, 'Nothing here yet.', (r) => `<li><span>${esc(r.title || 'Untitled')}</span><small>${ago(r.at)}</small></li>`)}</ul>` : `<p class="sn-what">${esc(f.meta)}</p>`}
      ${insideLine(f)}
      <div class="sn-status"><span>${f.holdsNotes ? plural(p?.total || 0, 'note') : ''}</span>${f.external ? '<span class="sn-open">open ↗</span>' : OPEN}</div>
    </div>`;

/** The snippet's HTML for folder `f` (from model.js buildFolders). */
export function snippetHTML(f) {
  const p = f.peek || { total: 0, recent: [] };
  if (f.external) return SPECIAL.epitaph(f, p);
  if (SPECIAL[f.theme]) return SPECIAL[f.theme](f, p);
  return (VIEWS[f.theme] || generic)(f, p);
}
