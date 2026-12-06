// Watch lists (plans 1.1–1.4): the pure parts (statuses, sorting, what a lookup saves), kept apart so tests run without a browser.

export const STATUS = [['watching', 'WATCHING'], ['completed', 'COMPLETED'], ['hold', 'ON HOLD'], ['dropped', 'DROPPED'], ['plan', 'PLAN TO WATCH']];
export const statusOf = (n) => n.meta?.status || 'plan';
export const scoreOf = (n) => (typeof n.meta?.score === 'number' ? n.meta.score : null);

/** Score first (unscored last), then the most recently finished, then the most recently changed. */
export function rankSort(notes) {
  return [...notes].sort((a, b) => ((scoreOf(b) ?? -1) - (scoreOf(a) ?? -1))
    || String(b.meta?.finished || '').localeCompare(String(a.meta?.finished || '')) || b.updatedAt - a.updatedAt);
}
export const fmtScore = (s) => (typeof s === 'number' ? s.toFixed(1) : '–');

/**
 * What the user ticked, turned into note fields. pick = { cover, synopsis, genres, episodes, year, studio, chars, va: 'ja'|'en'|'both'|'none' }
 * The cover itself is fetched by the caller (it becomes one of the note's attachments).
 */
export function toMeta(source, id, d, pick) {
  const m = { kind: 'watch', source: { site: source, id, url: d.url || '' }, format: d.format };
  if (pick.year) m.year = d.year;
  if (pick.episodes) m.epsTotal = d.episodes;
  if (pick.genres) m.genres = d.genres;
  if (pick.synopsis) m.synopsis = d.synopsis;
  if (pick.studio) m.studio = d.studio;
  if (d.runtime && (pick.episodes || pick.length !== false)) m.runtime = d.runtime;
  if (pick.dates && d.aired?.[0]) m.aired = d.aired;
  if (pick.staff && d.staff?.length) m.staff = d.staff;
  if (pick.chars) {
    const list = pick.chars === 'main' ? d.chars.filter((c) => c.role === 'MAIN') : d.chars;
    m.chars = (list.length ? list : d.chars).map((c) => {
      const o = { name: c.name, role: c.role || '', img: c.img || '' };
      if (c.actor) o.actor = c.actor;
      if (pick.va === 'ja' || pick.va === 'both') o.ja = c.ja || '';
      if (pick.va === 'en' || pick.va === 'both') o.en = c.en || '';
      return o;
    });
  }
  return m;
}

/* ---------- board W3 on the shared parts (plan S12 step 12.2) ---------- */
export const TYPES = ['ANIME', 'TV', 'MOVIE'];
/** ANIME (from AniList), MOVIE (a movie or the Movies vault), else TV. */
export function typeOf(n) {
  if (n.meta?.source?.site === 'anime' || n.meta?.anime) return 'ANIME';
  if (n.meta?.source?.site === 'movie' || /MOVIE/i.test(n.meta?.format || '') || n.vaultId === 'movies') return 'MOVIE';
  return 'TV';
}
const PER_EP = { ANIME: 24, TV: 42, MOVIE: 110 };
/** Days of watching: episodes seen (plus full rewatches) times the length of one, in days. A movie counts once watched. */
export function daysWatched(notes) {
  const min = notes.reduce((t, n) => {
    const per = +n.meta?.runtime || PER_EP[typeOf(n)];
    const one = typeOf(n) === 'MOVIE' || +n.meta?.epsTotal === 1;
    const seen = one ? (statusOf(n) === 'completed' ? 1 : 0) : +n.meta?.eps || 0;
    const re = (+n.meta?.rewatches || 0) * (one ? 1 : +n.meta?.epsTotal || 0);
    return t + (seen + re) * per;
  }, 0);
  return Math.round((min / 1440) * 10) / 10;
}
/** The line under a title on the list: "ANIME · TV · 1998 · COMPLETED · REWATCHED 2×". */
export function lineOf(n) {
  const t = typeOf(n), f = String(n.meta?.format || '').toUpperCase();
  const st = STATUS.find(([k]) => k === statusOf(n))?.[1];
  return [t, t === 'ANIME' ? (f.includes('MOVIE') ? 'MOVIE' : 'TV') : '', n.meta?.year, st, +n.meta?.rewatches ? `REWATCHED ${+n.meta.rewatches}×` : ''].filter(Boolean).join(' · ');
}
/** "26 / 26 EPS", "MOVIE · 2 H 05", "NOT STARTED". */
export function progressOf(n) {
  const one = typeOf(n) === 'MOVIE' || +n.meta?.epsTotal === 1, r = +n.meta?.runtime || 0;
  if (one) return r ? `MOVIE · ${Math.floor(r / 60)} H ${String(r % 60).padStart(2, '0')}` : statusOf(n) === 'completed' ? 'WATCHED' : 'MOVIE';
  const w = +n.meta?.eps || 0, tot = +n.meta?.epsTotal || 0;
  if (!w && statusOf(n) === 'plan') return 'NOT STARTED';
  return `${w} / ${tot || '?'} EPS`;
}
/** Two letters for the stand-in cover: "Cowboy Bebop" → CB, "Dune: Part Two" → DP. */
export const initials = (t) => { const w = String(t || '?').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean); return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || '?').slice(0, 2)).toUpperCase(); };
/** Every role a voice actor (or actor) plays across your list: [{ id, title, char, lang }]. */
export function rolesOf(notes, person) {
  const p = String(person || '').trim().toLowerCase(); if (!p) return [];
  const out = [];
  notes.forEach((n) => (n.meta?.chars || []).forEach((c) => {
    [['ja', 'JP'], ['en', 'EN'], ['actor', 'ACTOR']].forEach(([k, lang]) => { if (String(c[k] || '').toLowerCase() === p) out.push({ id: n.id, title: n.title || 'Untitled', char: c.name || '?', lang }); });
  }));
  return out;
}
/** "02 NOV → 20 NOV" */
export function datesOf(n) {
  const f = (d) => { if (!d) return ''; const x = new Date(`${d}T12:00:00`); return Number.isNaN(+x) ? '' : `${String(x.getDate()).padStart(2, '0')} ${['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][x.getMonth()]}`; };
  const a = f(n.meta?.started), b = f(n.meta?.finished);
  return a || b ? `${a || '—'} → ${b || '—'}` : '—';
}
