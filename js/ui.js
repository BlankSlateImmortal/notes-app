// Small shared helpers: escaping, dates, file picking, the attachment viewer.
import { blobURL, deleteBlob } from './store.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function debounce(fn, ms) {
  let t = null; let args = null;
  const run = () => { t = null; const a = args; args = null; return a ? fn(...a) : undefined; };
  const d = (...a) => { args = a; clearTimeout(t); t = setTimeout(run, ms); };
  d.flush = () => { if (t) { clearTimeout(t); return Promise.resolve(run()); } return Promise.resolve(); };
  return d;
}

const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const pad = (n) => String(n).padStart(2, '0');

export function fmtStamp(ts) {
  const d = new Date(ts);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} · ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fmtShort(ts) {
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export function fmtDuration(sec) {
  sec = Math.max(0, Math.round(sec || 0));
  return `${pad(Math.floor(sec / 60))}:${pad(sec % 60)}`;
}

export const countWords = (text) => (text.trim().match(/\S+/g) || []).length;

export function pickFile(accept) {
  return new Promise((resolve) => {
    const i = document.createElement('input');
    i.type = 'file';
    i.accept = accept;
    i.addEventListener('change', () => resolve(i.files[0] || null), { once: true });
    i.addEventListener('cancel', () => resolve(null), { once: true });
    i.click();
  });
}

export function setNoteHash(vaultId, noteId) {
  history.replaceState(null, '', `#/v/${vaultId}${noteId ? '/' + noteId : ''}`);
}

export function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  t.textContent = msg;
  document.body.append(t);
  setTimeout(() => t.remove(), 3200);
}

const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3' };

// Full-size view of one attachment, with save and delete.
export async function openViewer(b, { onDelete } = {}) {
  const url = await blobURL(b.id);
  const ext = EXT[(b.type || '').split(';')[0]] || 'bin';
  const prev = document.activeElement;
  const ov = document.createElement('div');
  ov.className = 'viewer';
  ov.innerHTML = `
    <div class="viewer-box" role="dialog" aria-modal="true" aria-label="${esc(b.name)}">
      <div class="viewer-head"><span>${esc(b.name)}</span><button class="viewer-close" aria-label="Close">X</button></div>
      <div class="viewer-body">${b.kind === 'image'
        ? `<img src="${url}" alt="${esc(b.name)}">`
        : `<audio controls src="${url}"></audio>`}</div>
      <div class="viewer-foot">
        <a class="viewer-btn" href="${url}" download="${esc(b.name)}.${ext}">SAVE</a>
        <button class="viewer-btn viewer-del">DELETE</button>
      </div>
    </div>`;
  const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); prev?.focus?.(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
  $('.viewer-close', ov).onclick = close;
  $('.viewer-del', ov).onclick = async () => {
    if (!confirm(`Delete ${b.name}?`)) return;
    await deleteBlob(b.id);
    onDelete?.(b);
    close();
  };
  document.addEventListener('keydown', onKey);
  document.body.append(ov);
  $('.viewer-close', ov).focus();
}

// Peaks for drawing a waveform from an audio blob. Returns values 0..1.
export async function audioPeaks(blob, n = 48) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ac = new AC();
    const buf = await ac.decodeAudioData(await blob.arrayBuffer());
    ac.close();
    const data = buf.getChannelData(0);
    const step = Math.floor(data.length / n) || 1;
    const out = [];
    for (let i = 0; i < n; i++) {
      let m = 0;
      for (let j = i * step; j < (i + 1) * step && j < data.length; j++) m = Math.max(m, Math.abs(data[j]));
      out.push(m);
    }
    const max = Math.max(...out, 0.01);
    return out.map((v) => v / max);
  } catch {
    return Array.from({ length: n }, () => 0.15);
  }
}

/** Each room's main background colour (also the browser's theme-color, and what the cabinet's zoom (plan 4.1) turns into). */
export const THEME_COLOR = {
  drawer: '#e4e4e1', writing: '#e8eaf2', youtube: '#f6c9b8', business: '#dddddb', music: '#141516', grades: '#0b2545', unf: '#f6f8f7', life: '#050505', private: '#050505',
};

/** sessionStorage key: the vault the cabinet last zoomed into (plan 4.2: the way back shrinks the room into that folder). */
export const ZOOMED_KEY = 'vaults-cabinet-zoomed';
