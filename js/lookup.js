// Title lookup for the watch lists (plan 1.4). Only the typed title (and then the picked title's id) is sent:
//   anime  → AniList (graphql.anilist.co, no key): characters with Japanese and English voice actors
//   tv     → TVmaze (api.tvmaze.com, no key): cast (actor + character)
//   movie  → TMDB (api.themoviedb.org): needs a free key, typed once and kept in this device's settings (settings never sync)
// Results are normalised to one shape; what the user ticks is copied into the note, so the entry works offline afterwards.
import { getSetting, setSetting } from './store.js';

export const SOURCES = { anime: 'AniList', tv: 'TVmaze', movie: 'TMDB' };
const strip = (html) => String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\n{3,}/g, '\n\n').trim();

export const tmdbKey = () => getSetting('tmdb.key', '');
export const setTmdbKey = (k) => setSetting('tmdb.key', (k || '').trim() || null);

async function anilist(query, variables) {
  const r = await fetch('https://graphql.anilist.co', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query, variables }),
  });
  if (!r.ok) throw new Error(r.status === 429 ? 'AniList is busy. Try again in a minute.' : `AniList said ${r.status}.`);
  const j = await r.json();
  if (j.errors?.length) throw new Error(j.errors[0].message);
  return j.data;
}

async function tmdb(path, params = {}) {
  const key = await tmdbKey();
  if (!key) throw new Error('NO_TMDB_KEY');
  const bearer = key.length > 40; // a v4 "read access token" goes in a header; a v3 key goes in the address
  const q = new URLSearchParams({ ...params, ...(bearer ? {} : { api_key: key }) });
  const r = await fetch(`https://api.themoviedb.org/3/${path}?${q}`, { headers: bearer ? { Authorization: `Bearer ${key}` } : {} });
  if (r.status === 401) throw new Error('TMDB did not accept the key. Check it in the lookup settings.');
  if (!r.ok) throw new Error(`TMDB said ${r.status}.`);
  return r.json();
}
const tmdbImg = (p, size = 'w185') => (p ? `https://image.tmdb.org/t/p/${size}${p}` : '');

/** → [{ source, id, title, sub, year, cover }] */
export async function search(source, q) {
  q = q.trim();
  if (!q) return [];
  if (source === 'anime') {
    const d = await anilist(`query($q:String){Page(perPage:8){media(search:$q,type:ANIME,sort:SEARCH_MATCH){id title{romaji english} format episodes startDate{year} coverImage{medium}}}}`, { q });
    return d.Page.media.map((m) => ({ source, id: m.id, title: m.title.english || m.title.romaji, sub: [m.format?.replace('_', ' '), m.episodes ? `${m.episodes} EPS` : '', m.title.english && m.title.romaji !== m.title.english ? m.title.romaji : ''].filter(Boolean).join(' · '), year: m.startDate?.year || null, cover: m.coverImage?.medium || '' }));
  }
  if (source === 'tv') {
    const r = await fetch(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`);
    if (!r.ok) throw new Error(`TVmaze said ${r.status}.`);
    return (await r.json()).slice(0, 8).map(({ show: s }) => ({ source, id: s.id, title: s.name, sub: [s.type, s.network?.name || s.webChannel?.name].filter(Boolean).join(' · ').toUpperCase(), year: s.premiered ? +s.premiered.slice(0, 4) : null, cover: s.image?.medium || '' }));
  }
  const d = await tmdb('search/movie', { query: q, include_adult: 'false' });
  return d.results.slice(0, 8).map((m) => ({ source, id: m.id, title: m.title, sub: m.original_title !== m.title ? m.original_title : 'MOVIE', year: m.release_date ? +m.release_date.slice(0, 4) : null, cover: tmdbImg(m.poster_path, 'w92') }));
}

const ymd = (d) => (d?.year ? `${d.year}-${String(d.month || 1).padStart(2, '0')}-${String(d.day || 1).padStart(2, '0')}` : '');
/** → { title, year, format, episodes, runtime (min per episode), aired [start, end], genres, synopsis, studio, cover, url, chars: [{ name, role, img, ja, en, actor }], staff: [{ role, name }] } */
export async function details(source, id) {
  if (source === 'anime') {
    const d = await anilist(`query($id:Int){Media(id:$id,type:ANIME){id siteUrl title{romaji english} format episodes duration startDate{year month day} endDate{year month day} genres description(asHtml:false) coverImage{large}
      studios(isMain:true){nodes{name}}
      staff(sort:RELEVANCE,perPage:12){edges{role node{name{full}}}}
      characters(sort:[ROLE,RELEVANCE],perPage:16){edges{role node{name{full} image{medium}} ja:voiceActors(language:JAPANESE,sort:RELEVANCE){name{full}} en:voiceActors(language:ENGLISH,sort:RELEVANCE){name{full}}}}}}`, { id: +id });
    const m = d.Media;
    return {
      title: m.title.english || m.title.romaji, year: m.startDate?.year || null, format: m.format?.replace('_', ' ') || 'TV', episodes: m.episodes || null,
      genres: m.genres || [], synopsis: strip(m.description), studio: m.studios?.nodes?.[0]?.name || '', cover: m.coverImage?.large || '', url: m.siteUrl,
      chars: m.characters.edges.map((e) => ({ name: e.node.name.full, role: e.role === 'MAIN' ? 'MAIN' : 'SUPPORTING', img: e.node.image?.medium || '', ja: e.ja?.[0]?.name.full || '', en: e.en?.[0]?.name.full || '' })),
      runtime: m.duration || null, aired: [ymd(m.startDate), ymd(m.endDate)],
      staff: (m.staff?.edges || []).filter((e) => /^(director|music|original creator|series composition)/i.test(e.role || '')).slice(0, 4).map((e) => ({ role: e.role.replace(/\s*\(.*\)$/, ''), name: e.node.name.full })),
    };
  }
  if (source === 'tv') {
    const r = await fetch(`https://api.tvmaze.com/shows/${+id}?embed[]=cast&embed[]=episodes&embed[]=crew`);
    if (!r.ok) throw new Error(`TVmaze said ${r.status}.`);
    const s = await r.json();
    return {
      title: s.name, year: s.premiered ? +s.premiered.slice(0, 4) : null, format: (s.type || 'TV').toUpperCase(), episodes: s._embedded?.episodes?.length || null,
      genres: s.genres || [], synopsis: strip(s.summary), studio: s.network?.name || s.webChannel?.name || '', cover: s.image?.original || s.image?.medium || '', url: s.url,
      chars: (s._embedded?.cast || []).slice(0, 16).map((c, i) => ({ name: c.character?.name || '', role: i < 4 ? 'MAIN' : '', img: c.character?.image?.medium || c.person?.image?.medium || '', actor: c.person?.name || '' })),
      runtime: s.averageRuntime || s.runtime || null, aired: [s.premiered || '', s.ended || ''],
      staff: (s._embedded?.crew || []).filter((c) => /creator|showrunner|composer/i.test(c.type || '')).slice(0, 4).map((c) => ({ role: c.type, name: c.person?.name || '' })),
    };
  }
  const m = await tmdb(`movie/${+id}`, { append_to_response: 'credits' });
  return {
    title: m.title, year: m.release_date ? +m.release_date.slice(0, 4) : null, format: 'MOVIE', episodes: 1,
    genres: (m.genres || []).map((g) => g.name), synopsis: m.overview || '', studio: m.production_companies?.[0]?.name || '', cover: tmdbImg(m.poster_path, 'w342'), url: `https://www.themoviedb.org/movie/${m.id}`,
    runtime: m.runtime || null, aired: [m.release_date || '', ''],
    chars: (m.credits?.cast || []).slice(0, 16).map((c) => ({ name: c.character || '', role: c.order < 3 ? 'MAIN' : '', img: tmdbImg(c.profile_path), actor: c.name })),
    staff: (m.credits?.crew || []).filter((c) => c.job === 'Director' || c.job === 'Original Music Composer').slice(0, 4).map((c) => ({ role: c.job === 'Director' ? 'Director' : 'Music', name: c.name })),
  };
}
