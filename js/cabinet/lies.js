// Lies (user, 2026-12-03): a hidden orbit. It is never drawn until its code is typed (tap the star a few times for the prompt),
// and it stays open only while you are in it: the Lies cabinet or one of its folders' pages. Anywhere else closes it again.
//
// This hides; it does not encrypt. The code is never in this public repo: you set it on each device the first time the prompt
// opens, and only a salted PBKDF2 hash of it is kept, in this device's settings.
import { getSetting, setSetting } from '../store.js';

const OPEN_KEY = 'vaults-lies-open'; // sessionStorage: this tab only
const LOCK_KEY = 'lies-lock'; // settings: { salt, hash } (base64)

export const isOpen = () => { try { return sessionStorage.getItem(OPEN_KEY) === '1'; } catch { return false; } };
export const open = () => { try { sessionStorage.setItem(OPEN_KEY, '1'); } catch { /* private mode */ } };
export const close = () => { try { sessionStorage.removeItem(OPEN_KEY); } catch { /* ignore */ } };

const b64 = (u8) => btoa(String.fromCharCode(...u8));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function derive(code, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(code.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 210000 }, key, 256));
}
export const hasCode = async () => !!(await getSetting(LOCK_KEY, null));
export async function setCode(code) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  await setSetting(LOCK_KEY, { salt: b64(salt), hash: b64(await derive(code, salt)) });
}
export async function check(code) {
  const lock = await getSetting(LOCK_KEY, null);
  if (!lock || !code) return false;
  const got = await derive(code, unb64(lock.salt));
  const want = unb64(lock.hash);
  return got.length === want.length && got.every((b, i) => b === want[i]);
}

/**
 * The hidden prompt: one line to type into, in the G1 look. With no code set yet it asks for a new one (twice).
 * Resolves true once the right code is typed (Lies is then open), false if dismissed.
 */
export function prompt() {
  return new Promise(async (resolve) => {
    const fresh = !(await hasCode());
    const el = document.createElement('div');
    el.className = 'lies-prompt';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', fresh ? 'Set a code' : 'Code');
    el.innerHTML = `<form class="lies-box" autocomplete="off">
        <label class="sp-k lies-k" for="lies-in">${fresh ? 'SET A CODE' : '·'}</label>
        <input id="lies-in" class="lies-in" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="64">
        <span class="sp-k lies-msg" aria-live="polite"></span>
      </form>`;
    document.body.appendChild(el);
    const form = el.querySelector('form');
    const input = el.querySelector('input');
    const label = el.querySelector('.lies-k');
    const msg = el.querySelector('.lies-msg');
    let first = null; // setting a code: the first entry, waiting for the repeat
    let busy = false;
    const done = (ok) => {
      document.removeEventListener('keydown', onKey, true);
      el.classList.add('is-out');
      setTimeout(() => el.remove(), 220);
      resolve(ok);
    };
    const shake = (text = '') => {
      msg.textContent = text;
      input.value = '';
      form.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(0)' }], { duration: 320 });
    };
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); } };
    document.addEventListener('keydown', onKey, true);
    el.addEventListener('pointerdown', (e) => { if (e.target === el) done(false); }); // a tap outside dismisses it
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (busy) return;
      const code = input.value;
      if (fresh) {
        if (first == null) {
          if (code.length < 4) { shake('4 OR MORE'); return; }
          first = code; input.value = ''; label.textContent = 'AGAIN'; msg.textContent = '';
          return;
        }
        if (code !== first) { first = null; label.textContent = 'SET A CODE'; shake('DID NOT MATCH'); return; }
        busy = true;
        await setCode(code);
        open();
        done(true);
        return;
      }
      busy = true;
      const ok = await check(code);
      busy = false;
      if (ok) { open(); done(true); } else shake();
    });
    requestAnimationFrame(() => input.focus());
  });
}

/** Counts quick taps on `target`; `n` taps within `ms` of each other calls `fn`. Returns a detach function. */
export function onTaps(target, n, fn, ms = 600) {
  let count = 0;
  let last = 0;
  const h = (e) => {
    const t = performance.now();
    count = t - last < ms ? count + 1 : 1;
    last = t;
    if (count >= n) { count = 0; e.preventDefault(); fn(); }
  };
  target.addEventListener('click', h);
  return () => target.removeEventListener('click', h);
}
