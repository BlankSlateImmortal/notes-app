// App shell: picks the room (view) for the current address and gives each
// vault its own theme. Addresses: #/ (drawer), #/v/<vault>, #/v/<vault>/<note>.
import { ensureVaults, getVault } from './store.js';
import * as spotify from './spotify.js';
import { toast, THEME_COLOR } from './ui.js';

export const APP_NAME = 'Vaults';

const views = {
  drawer: () => import('./views/drawer.js'),
  writing: () => import('./views/writing.js'),
  youtube: () => import('./views/youtube.js'),
  business: () => import('./views/business.js'),
  music: () => import('./views/music.js'),
  grades: () => import('./views/grades.js'),
  gradebook: () => import('./views/gradebook.js'),
};

let cleanup = null;
let routing = Promise.resolve();

async function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (cleanup) { await cleanup(); cleanup = null; }
  const root = document.getElementById('app');
  root.innerHTML = '';
  window.scrollTo(0, 0);

  let theme = 'drawer';
  let ctx = {};
  if (parts[0] === 'v' && parts[1]) {
    const vault = await getVault(decodeURIComponent(parts[1]));
    if (!vault || vault.external) { location.hash = '#/'; return; }
    theme = vault.theme || 'writing';
    ctx = { vault, noteId: parts[2] ? decodeURIComponent(parts[2]) : null };
  }
  if (!views[theme]) {
    if (theme === 'drawer') { location.hash = '#/v/writing'; return; }
    theme = 'writing';
  }
  document.body.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = THEME_COLOR[theme] || '#ffffff';
  document.title = ctx.vault ? `${ctx.vault.name} · ${APP_NAME}` : APP_NAME;
  const mod = await views[theme]();
  cleanup = (await mod.render(root, ctx)) || null;
  // The cabinet's zoom into a vault (plan 4.1) waits for this before it fades away to show the room.
  window.dispatchEvent(new CustomEvent('vaults:routed', { detail: { theme } }));
}

function go() { routing = routing.then(route).catch((e) => console.error(e)); }

async function start() {
  await ensureVaults();
  const net = () => document.body.classList.toggle('is-offline', !navigator.onLine);
  window.addEventListener('online', net);
  window.addEventListener('offline', net);
  net();
  // Coming back from the Spotify sign-in page?
  const signIn = await spotify.finishSignIn().catch(() => ({ ok: false }));
  window.addEventListener('hashchange', go);
  go();
  if (signIn && !signIn.ok) toast('Spotify sign-in did not finish. Try again.');
  if (signIn?.ok && signIn.pendingPlaylistId) {
    spotify.bounce(signIn.pendingPlaylistId)
      .then((r) => { toast(`Sent ${r.sent} track${r.sent === 1 ? '' : 's'} to Spotify.`); go(); })
      .catch((e) => toast(`Could not send to Spotify. ${e.message}`));
  }
  window.addEventListener('online', () => spotify.flushQueue());
  spotify.flushQueue();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
  // Ask the browser not to clear our storage when space runs low.
  navigator.storage?.persist?.().catch(() => {});
}

start();
