// Spotify: turn a playlist note into a real Spotify playlist.
// Uses the PKCE sign-in (no server, no secret): you register a free app at
// developer.spotify.com, paste its Client ID once, and add this app's address
// as a Redirect URI. Offline, a bounce waits in a queue and runs when the
// connection is back.
import { getSetting, setSetting, getNote, saveNote, allNotes } from './store.js';

// Library import (Music library, plan 2.3) reads liked songs and playlists; an older sign-in without these is asked to sign in again.
const SCOPES = 'playlist-modify-private playlist-modify-public user-library-read playlist-read-private';
const API = 'https://api.spotify.com/v1';

export const redirectUri = () => location.origin + location.pathname;

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export async function isConnected() { return !!(await getSetting('spotify.tokens')); }

export async function connect(returnTo, pendingPlaylistId) {
  const clientId = await getSetting('spotify.clientId');
  if (!clientId) throw new Error('NO_CLIENT_ID');
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const state = b64url(crypto.getRandomValues(new Uint8Array(12)));
  await setSetting('spotify.pkce', { verifier, state, returnTo, pendingPlaylistId });
  const q = new URLSearchParams({
    response_type: 'code', client_id: clientId, scope: SCOPES, redirect_uri: redirectUri(),
    code_challenge_method: 'S256', code_challenge: challenge, state,
  });
  location.assign(`https://accounts.spotify.com/authorize?${q}`);
}

// Called on start: finishes a sign-in when Spotify sends us back with ?code=.
export async function finishSignIn() {
  const params = new URLSearchParams(location.search);
  const code = params.get('code');
  const error = params.get('error');
  if (!code && !error) return null;
  const pkce = await getSetting('spotify.pkce');
  history.replaceState(null, '', location.pathname + (pkce?.returnTo || '#/'));
  if (error || !pkce || params.get('state') !== pkce.state) return { ok: false };
  const clientId = await getSetting('spotify.clientId');
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(), client_id: clientId, code_verifier: pkce.verifier }),
  });
  if (!res.ok) return { ok: false };
  await storeTokens(await res.json());
  await setSetting('spotify.pkce', null);
  return { ok: true, pendingPlaylistId: pkce.pendingPlaylistId };
}

async function storeTokens(t, old = {}) {
  await setSetting('spotify.tokens', {
    access: t.access_token,
    refresh: t.refresh_token || old.refresh,
    expires: Date.now() + (t.expires_in - 60) * 1000,
  });
}

async function token() {
  const t = await getSetting('spotify.tokens');
  if (!t) throw new Error('NOT_CONNECTED');
  if (Date.now() < t.expires) return t.access;
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: await getSetting('spotify.clientId') }),
  });
  if (!res.ok) { await setSetting('spotify.tokens', null); throw new Error('NOT_CONNECTED'); }
  await storeTokens(await res.json(), t);
  return (await getSetting('spotify.tokens')).access;
}

async function api(path, opts = {}) {
  const res = await fetch(API + path, {
    ...opts,
    headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  if (res.status === 401) { await setSetting('spotify.tokens', null); throw new Error('NOT_CONNECTED'); }
  if (res.status === 403) throw new Error('NEED_RECONNECT');
  if (!res.ok) throw new Error(`Spotify said ${res.status}`);
  return res.status === 204 ? null : res.json();
}

async function findTrack(t) {
  const m = (t.url || '').match(/track[/:]([A-Za-z0-9]{22})/);
  if (m) return `spotify:track:${m[1]}`;
  const q = [t.title && `track:${t.title}`, t.artist && `artist:${t.artist}`].filter(Boolean).join(' ');
  if (!q) return null;
  const r = await api(`/search?${new URLSearchParams({ q, type: 'track', limit: '1' })}`);
  return r?.tracks?.items?.[0]?.uri || null;
}

// Create (or refresh) the Spotify playlist for a playlist note.
export async function bounce(noteId) {
  const n = await getNote(noteId);
  const tracks = n.meta?.tracks || [];
  const uris = [];
  const missing = [];
  for (const t of tracks) {
    const uri = await findTrack(t);
    if (uri) uris.push(uri); else missing.push(t);
  }
  let id = n.meta?.spotifyId;
  if (id) {
    await api(`/playlists/${id}/tracks`, { method: 'PUT', body: JSON.stringify({ uris: uris.slice(0, 100) }) });
  } else {
    const me = await api('/me');
    const pl = await api(`/users/${encodeURIComponent(me.id)}/playlists`, {
      method: 'POST',
      body: JSON.stringify({ name: n.title || 'Untitled playlist', public: false, description: 'Made in my notes app' }),
    });
    id = pl.id;
    if (uris.length) await api(`/playlists/${id}/tracks`, { method: 'POST', body: JSON.stringify({ uris: uris.slice(0, 100) }) });
  }
  for (let i = 100; i < uris.length; i += 100) {
    await api(`/playlists/${id}/tracks`, { method: 'POST', body: JSON.stringify({ uris: uris.slice(i, i + 100) }) });
  }
  const fresh = await getNote(noteId);
  fresh.meta = { ...fresh.meta, spotifyId: id, bounceQueued: false, bouncedAt: Date.now(), missing: missing.map((t) => t.title) };
  await saveNote(fresh);
  return { sent: uris.length, missing };
}

// Run any bounces that were queued while offline.
export async function flushQueue() {
  if (!navigator.onLine || !(await isConnected())) return;
  const queued = (await allNotes()).filter((n) => n.meta?.bounceQueued);
  for (const n of queued) { try { await bounce(n.id); } catch { /* try again next time */ } }
}

/* ---------- library import (Music library) ---------- */
const trackOf = (t) => (t && t.id ? {
  title: t.name, artist: (t.artists || []).map((a) => a.name).join(', '), album: t.album?.name || '', year: t.album?.release_date ? +t.album.release_date.slice(0, 4) : null,
  cover: t.album?.images?.[1]?.url || t.album?.images?.[0]?.url || '', url: t.external_urls?.spotify || `https://open.spotify.com/track/${t.id}`, spotifyId: t.id, len: Math.round((t.duration_ms || 0) / 1000),
} : null);

/** The user's playlists: [{ id, name, total }]. */
export async function myPlaylists() {
  const r = await api('/me/playlists?limit=50');
  return (r?.items || []).filter(Boolean).map((p) => ({ id: p.id, name: p.name, total: p.tracks?.total || 0 }));
}
/** How many liked songs there are. */
export async function likedCount() { return (await api('/me/tracks?limit=1'))?.total || 0; }
/** Tracks from liked songs (id 'liked') or a playlist, up to max. */
export async function tracksOf(id, max = 500) {
  const out = [];
  const step = id === 'liked' ? 50 : 100;
  for (let off = 0; off < max; off += step) {
    const r = await api(id === 'liked' ? `/me/tracks?limit=50&offset=${off}` : `/playlists/${encodeURIComponent(id)}/tracks?limit=100&offset=${off}`);
    const items = (r?.items || []).map((i) => trackOf(i.track)).filter(Boolean);
    out.push(...items);
    if (!r?.next) break;
  }
  return out.slice(0, max);
}
