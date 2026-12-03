// Music library (plan 2.1, mockup M4): the pure parts, kept apart so tests run without a browser.
// A library song is a note in the Music vault with meta.kind 'track':
//   { artist, album, year, src: 'mp3' | 'spotify' | 'link', url, spotifyId, len (seconds), audio (blob id), cover (blob id) | coverUrl,
//     crates: [crate note ids], moods: [..], moments: [{ t (seconds), label }], lyrics: { synced: [[sec, line]], plain, from }, video (YouTube link) }
// note.title is the song title, note.text the liner note (so search finds it). Crates are notes with meta.kind 'crate'.

/** "[01:02.50] line" lyrics (LRC) → [[62.5, 'line'], ...], sorted; lines without a time are dropped. */
export function parseLRC(lrc) {
  const out = [];
  for (const raw of String(lrc || '').split(/\r?\n/)) {
    const times = [...raw.matchAll(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)];
    if (!times.length) continue;
    const line = raw.replace(/\[[^\]]*\]/g, '').trim();
    for (const m of times) out.push([+m[1] * 60 + parseFloat(m[2].replace(':', '.')), line]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

/** Index of the line being sung at `pos` seconds (-1 before the first). */
export function lineAt(synced, pos) {
  let k = -1;
  for (let i = 0; i < (synced || []).length; i++) { if (pos >= synced[i][0]) k = i; else break; }
  return k;
}

/** The record's groove bands: song i of n gets [outer, inner] radius; track 1 is on the outside. */
export function bands(n, rOut = 395, rIn = 128) {
  const w = (rOut - rIn) / Math.max(1, n);
  return Array.from({ length: n }, (_, i) => [rOut - i * w, rOut - (i + 1) * w]);
}

/** Where the needle sits inside band [o, n] at `pos` of `len` seconds: it moves inward as the song plays. */
export function needleRadius([o, n], pos, len) {
  const f = len > 0 ? Math.min(1, Math.max(0, pos / len)) : 0;
  return o - 3 - (o - n - 6) * f;
}

export const fmtTime = (s) => { s = Math.max(0, Math.round(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** A YouTube link → its video id, or '' (watch?v=, youtu.be/, shorts/, embed/). */
export function youtubeId(url) {
  const m = String(url || '').match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : '';
}

export const MAX_MP3 = 100 * 1024 * 1024; // GitHub refuses single files over 100 MB, and media syncs to the private repo
