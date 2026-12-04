// App shell: picks the room (view) for the current address and gives each
// vault its own theme. Addresses: #/ (home: the orbits), #/c/<cabinet>[/<folder>] (one cabinet), #/v/<vault>, #/v/<vault>/<note>,
// #/life[/<page>] (Life, the core orbit: the Glass CRT tracker), #/s/<star> (inside a star), #/m/<star>/<item> (one item's cabinet).
import { ensureVaults, getVault, markOpened } from './store.js';
import * as spotify from './spotify.js';
import { toast, THEME_COLOR, ZOOMED_KEY } from './ui.js';
import { cabinetIdOf, isHidden } from './cabinet/orbit.js';
import * as lies from './cabinet/lies.js';
import * as lock from './intent/lock.js';

export const APP_NAME = 'Vaults';

const views = {
  drawer: () => import('./views/drawer.js'),
  writing: () => import('./views/writing.js'),
  watch: () => import('./views/watch.js'),
  youtube: () => import('./views/youtube.js'),
  business: () => import('./views/business.js'),
  music: () => import('./views/music-room.js'),
  grades: () => import('./views/grades.js'),
  unf: () => import('./views/unf.js'),
  life: () => import('./views/life.js'),
};

let cleanup = null;

// Is this address the Lies cabinet, or a page of a folder that lives in it?
async function inLies(parts) {
  if (parts[0] === 'c' && parts[1]) return isHidden(decodeURIComponent(parts[1]).replace(/-\d+$/, ''));
  if (parts[0] !== 'v' || !parts[1]) return false;
  let v = await getVault(decodeURIComponent(parts[1]));
  for (let i = 0; v?.parent && i < 5; i++) v = await getVault(v.parent);
  return !!v && isHidden(cabinetIdOf(v));
}
let inRoom = null; // { id, theme } of the vault room on screen, if any
let overlay = null; // the intentions gate or the sealed screen, when one is up
let routing = Promise.resolve();

async function route() {
  let parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  let toDrawer = !(parts[0] === 'v' && parts[1]);
  // 4.2: leaving a vault we zoomed into, for the cabinet: cover the screen in the room's colour at once, so tearing the room
  // down shows nothing; the cabinet shrinks this veil onto the vault's folder (or it is removed if no cabinet takes it).
  let zoomed = null;
  try { zoomed = JSON.parse(sessionStorage.getItem(ZOOMED_KEY) || 'null'); } catch { /* none */ }
  // 8.5: a room opened from a cabinet in the space home goes back into that cabinet, not to the orbits.
  if (toDrawer && !parts.length && inRoom && zoomed?.cab && zoomed.id === inRoom.id) {
    const back = zoomed.cab.startsWith('m/') ? `#/${zoomed.cab.split('/').map(encodeURIComponent).join('/')}` : `#/c/${encodeURIComponent(zoomed.cab)}`;
    parts = back.replace(/^#\/?/, '').split('/').filter(Boolean);
    history.replaceState(history.state, '', back);
  }
  // Lies (js/cabinet/lies.js): its cabinet and its folders' pages open only after the code, and only while you stay in them.
  if (await inLies(parts)) {
    if (!lies.isOpen()) {
      history.replaceState(history.state, '', '#/');
      parts = [];
      toDrawer = true;
      zoomed = null;
    }
  } else lies.close();
  // The intentions lock (js/intent/lock.js): no session yet shows the gate; a room the list does not touch shows the sealed screen.
  if (overlay) { overlay(); overlay = null; }
  const verdict = await lock.guard(parts);
  if (verdict.redirect) { history.replaceState(history.state, '', verdict.redirect); parts = verdict.redirect.replace(/^#\/?/, '').split('/').filter(Boolean); toDrawer = !(parts[0] === 'v' && parts[1]); }
  if (!verdict.ok) {
    if (cleanup) { await cleanup(); cleanup = null; }
    document.getElementById('app').innerHTML = '';
    document.body.dataset.theme = 'drawer';
    document.querySelector('meta[name="theme-color"]').content = '#050505';
    inRoom = null;
    const ig = await import('./intent/gate.js');
    overlay = verdict.why === 'gate'
      ? await ig.mountGate()
      : await ig.mountSealed(verdict, { onOpen: go, onBack: () => { location.hash = '#/'; } });
    return;
  }
  if (toDrawer && inRoom && zoomed && zoomed.id === inRoom.id && !window.__vaultsVeil
    && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    const veil = document.createElement('div');
    veil.className = 'cab-zoom cab-veil';
    veil.dataset.vault = inRoom.id;
    if (zoomed.from) veil.dataset.from = zoomed.from; // 'file': the page came out of the open file, so go back into it
    if (zoomed.cab) veil.dataset.cab = zoomed.cab; // 8.5: the line-art cabinet it came out of
    veil.style.cssText = `opacity:1;background:${THEME_COLOR[inRoom.theme] || '#e8eaf2'}`;
    // Going back into a file, the page itself shrinks into its paper (a container transform), so the veil carries a still
    // copy of it. The room's look hangs off body[data-theme], which is about to change: the copy keeps it as inline styles.
    if (zoomed.from === 'file' || zoomed.from === 'lineart') {
      const live = document.getElementById('app');
      const snap = live.cloneNode(true);
      snap.removeAttribute('id');
      const cs = getComputedStyle(document.body);
      const keep = [...cs].filter((k) => k.startsWith('--')).map((k) => `${k}:${cs.getPropertyValue(k)}`).join(';');
      snap.style.cssText = `${keep};position:absolute;left:0;top:${-scrollY}px;width:${innerWidth}px;min-height:${innerHeight}px;`
        + `background:${cs.backgroundColor};color:${cs.color};font-family:${cs.fontFamily};pointer-events:none`;
      snap.setAttribute('aria-hidden', 'true');
      snap.inert = true;
      veil.appendChild(snap);
    }
    document.body.appendChild(veil);
    window.__vaultsVeil = veil;
  }
  if (toDrawer) { try { sessionStorage.removeItem(ZOOMED_KEY); } catch { /* ignore */ } }
  if (cleanup) { await cleanup(); cleanup = null; }
  const root = document.getElementById('app');
  root.innerHTML = '';
  window.scrollTo(0, 0);

  let theme = 'drawer';
  let ctx = {};
  if (parts[0] === 'c' && parts[1]) ctx = { cabinet: decodeURIComponent(parts[1]), openFolder: parts[2] ? decodeURIComponent(parts[2]) : null };
  if (parts[0] === 's' && parts[1]) ctx = { star: decodeURIComponent(parts[1]) }; // inside a star
  if (parts[0] === 'm' && parts[1] && parts[2]) ctx = { moon: { star: decodeURIComponent(parts[1]), id: decodeURIComponent(parts[2]) } }; // one item's cabinet
  if (parts[0] === 'life') { theme = 'life'; ctx = { page: parts[1] || null }; markOpened('life').catch(() => {}); }
  if (parts[0] === 'v' && parts[1]) {
    const vault = await getVault(decodeURIComponent(parts[1]));
    if (!vault || vault.external) { location.hash = '#/'; return; }
    theme = vault.theme || 'writing';
    ctx = { vault, noteId: parts[2] ? decodeURIComponent(parts[2]) : null, part: parts[3] ? decodeURIComponent(parts[3]) : null };
    markOpened(vault.id).catch(() => {}); // plan 8.1: the space home ranks cabinets by this
  }
  // A room we didn't zoom into (a direct link, a recent note) drops the zoom memory: the way back is then a plain return.
  if (ctx.vault && zoomed && zoomed.id !== ctx.vault.id) { try { sessionStorage.removeItem(ZOOMED_KEY); } catch { /* ignore */ } }
  inRoom = ctx.vault ? { id: ctx.vault.id, theme } : null;
  if (!views[theme]) {
    if (theme === 'drawer') { location.hash = '#/v/writing'; return; }
    theme = 'writing';
  }
  document.body.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = THEME_COLOR[theme] || '#ffffff';
  document.title = ctx.vault ? `${ctx.vault.name} · ${APP_NAME}` : ctx.star ? `${ctx.star} · ${APP_NAME}` : ctx.moon || ctx.cabinet ? `Cabinet · ${APP_NAME}` : theme === 'life' ? `Life · ${APP_NAME}` : APP_NAME;
  // TV shows and Movies keep the Writing look but open as watch lists (plan 1.1–1.4).
  const mod = await views[ctx.vault && ['tv', 'movies'].includes(ctx.vault.id) ? 'watch' : theme]();
  cleanup = (await mod.render(root, ctx)) || null;
  // The cabinet's zoom into a vault (plan 4.1) waits for this before it fades away to show the room.
  window.dispatchEvent(new CustomEvent('vaults:routed', { detail: { theme } }));
  // No cabinet took the veil within 3 s (plain drawer, assets missing): don't leave it covering the page.
  if (window.__vaultsVeil) {
    const v = window.__vaultsVeil;
    setTimeout(() => { if (window.__vaultsVeil === v) { v.remove(); window.__vaultsVeil = null; } }, 3000);
  }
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
  // a session started or ran out: show the sky (or the gate with its review) again
  window.addEventListener('intent:began', go);
  window.addEventListener('intent:ended', go);
  import('./intent/hud.js').then((m) => m.mountHud()).catch((e) => console.error('hud', e));
  go();
  if (signIn && !signIn.ok) toast('Spotify sign-in did not finish. Try again.');
  if (signIn?.ok && signIn.pendingPlaylistId) {
    spotify.bounce(signIn.pendingPlaylistId)
      .then((r) => { toast(`Sent ${r.sent} track${r.sent === 1 ? '' : 's'} to Spotify.`); go(); })
      .catch((e) => toast(`Could not send to Spotify. ${e.message}`));
  }
  window.addEventListener('online', () => spotify.flushQueue());
  spotify.flushQueue();
  if ('serviceWorker' in navigator) {
    // A new version takes over while the app is open (sw.js skipWaiting + claim): reload once, so the page never runs
    // old scripts against new styles (or the reverse). Not on the very first install, when there was no old version.
    const hadOld = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadOld && !reloaded) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
  // Whole-app sync to the private data repo (does nothing until the user connects a repo + token). Loaded on the side so a
  // sync problem can never stop the app opening.
  import('./sync-run.js').then((m) => m.startAutoSync()).catch((e) => console.error('sync', e));
  // Ask the browser not to clear our storage when space runs low.
  navigator.storage?.persist?.().catch(() => {});
}

start();
