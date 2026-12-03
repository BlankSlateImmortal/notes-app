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
  if (d.runtime) m.runtime = d.runtime;
  if (pick.chars) {
    m.chars = d.chars.map((c) => {
      const o = { name: c.name, role: c.role || '', img: c.img || '' };
      if (c.actor) o.actor = c.actor;
      if (pick.va === 'ja' || pick.va === 'both') o.ja = c.ja || '';
      if (pick.va === 'en' || pick.va === 'both') o.en = c.en || '';
      return o;
    });
  }
  return m;
}
