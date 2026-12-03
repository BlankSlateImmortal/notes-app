// The tracker's rules, with no file system, no Hyprland and no network in here (docs/plans/life-vault.md 3.2): feed it events with
// timestamps (ms) and it returns the sessions that have closed. tracker.mjs wires it to the real world; tests/tracker.test.mjs feeds
// it made-up clocks.
//
// Two kinds of session:
//   files    work in a project subfolder of ~/YouTube (saves, exports, new recordings). A session is a run of file events with no
//            gap longer than `gapMin`; it is credited from the first event to the last plus `tailMin`. One lone event is not a
//            session (a stray touch is not work), and a session under `minMin` minutes is dropped.
//   blender  the Blender window focused AND the user active (cursor moving or the window title changing). Only active time is
//            credited; time away, or the window unfocused, is not. Short alt-tabs do not split a session (gap `blenderGapMin`).
//
// Session = { id, source, skill, project, file?, date, start, end, minutes, events? }. Ids are made from the start time, so the
// same session found twice (a re-sent file, two runs) is the same entry.

export const DEFAULTS = { gapMin: 10, tailMin: 2, minMin: 1, blenderClass: 'blender', blenderGapMin: 5, idleMin: 3 };
const MIN = 60000;

const pad = (n) => String(n).padStart(2, '0');
export const dayOf = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'x';

/* ---------- which file events count ---------- */
const NOISE_FILE = /(~|\.swp|\.swx|\.tmp|\.temp|\.part|\.crdownload|\.kate-swp|\.lock|\.autosave|\.ds_store)$/i;
const NOISE_DIR = new Set(['node_modules', '__pycache__', 'cache', '.cache', 'caches', 'render_cache', 'proxy', 'proxies', 'optimized', 'trash']);
export const UNSORTED = '(unsorted)';

/** { project } for a path relative to the YouTube folder, or null when the event is noise (hidden, temp, cache files). */
export function relevant(rel) {
  const parts = String(rel || '').split('/').filter(Boolean);
  if (!parts.length) return null;
  const file = parts[parts.length - 1];
  if (file.startsWith('.') || file.startsWith('#') || NOISE_FILE.test(file)) return null;
  const dirs = parts.slice(0, -1);
  if (dirs.some((d) => d.startsWith('.') || NOISE_DIR.has(d.toLowerCase()))) return null;
  return { project: dirs.length ? dirs[0] : UNSORTED, file };
}

/* ---------- files ---------- */
export class FileSessions {
  constructor(o = {}) { this.o = { ...DEFAULTS, ...o }; this.open = new Map(); }
  #close(project) {
    const s = this.open.get(project);
    this.open.delete(project);
    if (!s || s.n < 2) return []; // a lone touch is not work
    const end = s.last + this.o.tailMin * MIN;
    const minutes = Math.round((end - s.start) / MIN);
    if (minutes < this.o.minMin) return [];
    return [{ id: `trk-f-${s.start.toString(36)}-${slug(s.project)}`, source: 'files', skill: 'editing', project: s.project, date: dayOf(s.start), start: s.start, end, minutes, events: s.n }];
  }
  /** One file event in `project` at time t. Returns the sessions this closed (the previous one, if the gap was too long). */
  event(project, t) {
    const s = this.open.get(project);
    if (s && t - s.last <= this.o.gapMin * MIN) { s.last = t; s.n++; return []; }
    const closed = s ? this.#close(project) : [];
    this.open.set(project, { project, start: t, last: t, n: 1 });
    return closed;
  }
  /** Close whatever has been quiet for longer than the gap. */
  tick(t) {
    const out = [];
    for (const [p, s] of [...this.open]) if (t - s.last > this.o.gapMin * MIN) out.push(...this.#close(p));
    return out;
  }
  /** Close everything now (shutting down). */
  closeAll() { return [...this.open.keys()].flatMap((p) => this.#close(p)); }
}

/* ---------- Blender ---------- */
/** { file, path } from a window title like "Blender* [/home/me/YouTube/vid/scene.blend]"; file is '' for an unsaved scene. */
export function parseBlenderTitle(title) {
  const m = /\[([^\]]+)\]/.exec(String(title || ''));
  if (!m) return { file: '', path: '' };
  return { file: m[1].split('/').pop().replace(/\.blend\d*$/i, ''), path: m[1] };
}

export class BlenderTime {
  /** `root`: the YouTube folder, so a scene inside it is tagged with its project. */
  constructor(o = {}, root = '') { this.o = { ...DEFAULTS, ...o }; this.root = root.replace(/\/$/, ''); this.focused = false; this.cur = null; }
  #projectOf(path) {
    if (this.root && path.startsWith(this.root + '/')) { const r = relevant(path.slice(this.root.length + 1)); if (r) return r.project; }
    return path ? '(outside YouTube)' : '(unsaved)';
  }
  /** Credit active time: only between two touches that are no further apart than the idle limit, and only while focused. */
  #touch(t) {
    const c = this.cur;
    if (!c) { this.cur = { start: t, last: t, active: 0, path: this.path || '', resume: false }; return; }
    if (c.resume) { c.last = t; c.resume = false; return; } // back from another window: nothing is credited for being away
    const d = t - c.last;
    if (d > 0 && d <= this.o.idleMin * MIN) c.active += d;
    c.last = t;
  }
  #close() {
    const c = this.cur;
    this.cur = null;
    if (!c) return [];
    const minutes = Math.round(c.active / MIN);
    if (minutes < this.o.minMin) return [];
    const p = parseBlenderTitle(`[${c.path}]`);
    return [{ id: `trk-b-${c.start.toString(36)}`, source: 'blender', skill: 'modeling', project: this.#projectOf(c.path), file: p.file || '', date: dayOf(c.start), start: c.start, end: c.last, minutes }];
  }
  /** The focused window changed: `isBlender` says whether it is Blender. */
  focus(isBlender, title, t) {
    const out = [];
    if (isBlender) {
      this.focused = true; this.path = parseBlenderTitle(title).path;
      if (this.cur && this.path && this.cur.path && this.path !== this.cur.path) out.push(...this.#close()); // another scene: a new session
      if (this.cur) { this.cur.resume = true; if (this.path) this.cur.path = this.path; }
      this.#touch(t);
    } else if (this.focused) {
      this.focused = false;
      if (this.cur) { this.#touch(t); this.cur.resume = true; } // credit up to the moment of leaving
    }
    return out;
  }
  /** Blender's title changed (saving, or an edit marks it): proof of activity, and the file may be new. */
  title(title, t) {
    if (!this.focused) return [];
    const p = parseBlenderTitle(title).path;
    const out = [];
    if (p && this.cur && this.cur.path && p !== this.cur.path) out.push(...this.#close());
    this.path = p || this.path;
    if (this.cur && p) this.cur.path = p;
    this.#touch(t);
    return out;
  }
  /** The user did something (cursor moved) while Blender was focused. */
  activity(t) { if (this.focused) this.#touch(t); return []; }
  /** Close the session once nothing has been credited for longer than the gap. */
  tick(t) { return this.cur && t - this.cur.last > this.o.blenderGapMin * MIN ? this.#close() : []; }
  closeAll() { return this.#close(); }
}

/* ---------- sessions as a list ---------- */
/** Union by id; the later copy of a session wins. Sessions older than `keepDays` are dropped. Sorted by start. */
export function mergeSessions(a, b, { keepDays = 400, now = Date.now() } = {}) {
  const byId = new Map();
  for (const s of [...a, ...b]) if (s && s.id && Number.isFinite(s.start)) byId.set(s.id, s);
  const cut = now - keepDays * 864e5;
  return [...byId.values()].filter((s) => s.end >= cut).sort((x, y) => x.start - y.start);
}
