// The Blender-rendered cabinet (plan 1B.2 + 1B.3 + 1B.4). Three layers in one frame, scaled to fit:
//   back (the whole cabinet, empty drawer)  <  live HTML folders  <  front (the drawer front, label, handle, near wall)
// Two camera variants (tools/cabinet/render_all.sh): `desk` (1200x1000, landscape) and `phone` (900x1200, portrait, closer
// and higher so the tabs fill the width). Files are assets/cabinet/{back,front}.<variant>[-2x].webp, opening.<variant>.webm
// and layout.<variant>.json, which also holds the frame size and the crop. Desk has a 2x still for high-density screens.
// Each folder is an ordinary HTML element laid onto its slot in the render with a matrix3d homography built from the
// render camera's projection (assets/cabinet/layout.json, written by tools/cabinet/build_cabinet.py), so it lines up
// with the picture exactly. The first visit of a session plays the opening clip (opening.webm); the clip's last frame
// is back.webp, so the swap to the still layers is invisible. mountRenderedCabinet() resolves null if any asset
// fails, and the caller falls back to the CSS cabinet (scene.js). Same API as mountCabinet().
import { esc } from '../ui.js';
import { LOUPE_HTML, mountLoupe } from './loupe.js';

const DIR = new URL('../../assets/cabinet/', import.meta.url);
const S = 700; // folder element pixels per cabinet unit (the cabinet is 1 unit wide)
const LIFT = 0.085 * S; // how far a hovered folder rises, in element pixels (along the slot's up vector)
const T = { stagger: 55, rise: 480 };
const SESSION_KEY = 'vaults-cabinet-opened';
const HAS_2X = { desk: true, phone: false };

// Portrait screens (phones, a tablet held upright) get the phone camera; everything else gets the desk camera.
const pickVariant = () => (matchMedia('(max-width: 640px), (max-aspect-ratio: 4/5)').matches ? 'phone' : 'desk');

// Folder colours per vault theme, from the approved board (same as scene.js).
const SKIN = {
  external: { face: '#1b1712', ink: '#ffb238' },
  business: { face: '#dddddb', ink: '#111111' },
  youtube: { face: '#f6c9b8', ink: '#3a1d14' },
  writing: { face: '#d9dcf0', ink: '#1b1b3a' },
  music: { face: '#2a2c2e', ink: '#f0eee8' },
  grades: { face: '#0b2545', ink: '#ffffff' },
  gradebook: { face: '#fbfaf5', ink: '#1d2433' },
};
const skinOf = (f) => SKIN[f.external ? 'external' : f.theme] || SKIN.writing;
const TAB_X = [0.04, 0.36, 0.62, 0.18, 0.5, 0.08, 0.42, 0.66, 0.26];

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`image failed: ${url}`));
    img.decoding = 'async';
    img.src = url;
  });
}

// Safari decodes VP9 WebM without its alpha channel (a black box), so it skips the clip and fades in instead.
const clipWorks = () => {
  const ua = navigator.userAgent;
  if (/^((?!chrome|android|crios|fxios|edg).)*safari/i.test(ua)) return false;
  const v = document.createElement('video');
  return !!v.canPlayType && v.canPlayType('video/webm; codecs="vp9"') !== '';
};

/** Matrix (as a CSS matrix3d string) that lays a folder element onto the slot at world depth `y`. */
export function slotMatrix(layout, y, tabH) {
  const P = layout.P;
  const f = layout.folder;
  const col = (j) => [P[0][j], P[1][j], P[2][j]];
  const [c0, c1, c2, c3] = [col(0), col(1), col(2), col(3)];
  const zTop = f.top + tabH;
  // element pixel (u, v) -> world (x = -w/2 + u/S, y, z = zTop - v/S) -> render pixel, as a 3x3 homography
  const a = c0.map((v) => v / S);
  const b = c2.map((v) => -v / S);
  const c = c0.map((v, r) => v * (-f.w / 2) + c2[r] * zTop + c1[r] * y + c3[r]);
  const k = c[2];
  const m = (r, q) => ([a, b, c][q][r] / k);
  return `matrix3d(${m(0, 0)},${m(1, 0)},0,${m(2, 0)},${m(0, 1)},${m(1, 1)},0,${m(2, 1)},0,0,1,0,${m(0, 2)},${m(1, 2)},0,1)`;
}

function folderHTML(f, i, n, layout) {
  const s = skinOf(f);
  const kids = f.children.length ? ` · ${f.children.length} inside` : '';
  const ext = f.external ? ' target="_blank" rel="noopener"' : '';
  const label = `Vault ${f.num}, ${f.name}${f.external ? ', opens your Epitaph site' : ''}${f.children.length ? `, with ${f.children.map((c) => c.name).join(', ')} inside` : ''}`;
  return `<a class="cab-folder" href="${esc(f.href)}"${ext} aria-label="${esc(label)}"
      style="--i:${i};--face:${s.face};--fink:${s.ink};--tabx:${TAB_X[i % TAB_X.length]};transform:${slotMatrix(layout, depthOf(layout, i, n), layout.folder.tab)}">
      <span class="cabr-lift">
        <span class="cab-tab"><b>${esc(f.name)}</b><span>${esc(f.num)}</span></span>
        <span class="cab-face"><span class="cab-meta">${esc(f.meta)}${esc(kids)}</span></span>
      </span>
    </a>`;
}

// Folder i of n (0 = deepest) stands at this depth in the pulled-out drawer.
function depthOf(layout, i, n) {
  const { near, far } = layout.depth;
  return -layout.pull + layout.dd * (far - (i * (far - near)) / Math.max(1, n - 1));
}

/**
 * Mount the rendered cabinet into `el`. Resolves { update(data), destroy() }, or null if the assets are unavailable.
 * opts.onNewVault: called by the "+ New vault" folder. opts.onSettled: called once the opening is done.
 */
export async function mountRenderedCabinet(el, opts = {}) {
  const first = !sessionStorage.getItem(SESSION_KEY);
  const useClip = first && clipWorks();
  const variant = pickVariant();
  const file = (name, ext, x2) => new URL(`${name}.${variant}${x2 ? '-2x' : ''}.${ext}`, DIR);
  let layout; let back; let front; let clipUrl = null; let x2 = false;
  try {
    layout = await fetch(file('layout', 'json')).then((r) => { if (!r.ok) throw new Error('layout'); return r.json(); });
    // 2x stills only when the cropped frame would be shown at more than ~1.15x its size in device pixels.
    x2 = HAS_2X[variant] && (el.clientWidth || innerWidth) * (devicePixelRatio || 1) > layout.crop.w * 1.15;
    [back, front, clipUrl] = await Promise.all([
      loadImage(file('back', 'webp', x2)),
      loadImage(file('front', 'webp', x2)),
      // A blob URL, not the file's own URL: the service worker's cached copy can't answer the video's Range requests.
      useClip ? fetch(file('opening', 'webm')).then((r) => { if (!r.ok) throw new Error('clip'); return r.blob(); }).then((b) => URL.createObjectURL(b)) : null,
    ]);
  } catch (err) {
    console.warn('Rendered cabinet unavailable, using the CSS one:', err.message);
    return null;
  }
  const FRAME = layout.size;
  const CROP = layout.crop; // the part of the frame that holds the cabinet
  const playClip = !!clipUrl;

  el.innerHTML = `
  <div class="cab-stage cabr${playClip ? ' is-clip' : ' is-open'}" aria-label="Vaults cabinet" style="--fw:${FRAME[0]}px;--fh:${FRAME[1]}px;aspect-ratio:${CROP.w} / ${CROP.h};max-width:${variant === 'phone' ? 560 : CROP.w}px;--ew:${layout.folder.w * S}px;--eh:${(layout.folder.h + layout.folder.tab) * S}px;--eth:${layout.folder.tab * S}px;--etw:${layout.folder.tabw * S}px">
    <div class="cab-sky cab-sky--a" aria-hidden="true"></div>
    <div class="cab-sky cab-sky--b" aria-hidden="true"></div>
    <div class="cabr-frame">
      <img class="cabr-layer cabr-back" src="${back.src}" alt="" draggable="false">
      ${playClip ? `<video class="cabr-layer cabr-clip" src="${clipUrl}" muted playsinline preload="auto" aria-hidden="true"></video>` : ''}
      <nav class="cab-folders cabr-folders" aria-label="Vaults"></nav>
      <img class="cabr-layer cabr-front" src="${front.src}" alt="" draggable="false">
    </div>
    ${LOUPE_HTML}
    <button class="cab-skip" type="button">Skip</button>
  </div>`;

  const stage = el.querySelector('.cab-stage');
  const frame = el.querySelector('.cabr-frame');
  const list = el.querySelector('.cab-folders');
  const clip = el.querySelector('.cabr-clip');
  const timers = [];
  let settled = false;
  let alive = true;

  // Scale the frame so its cropped part fills the stage; --cw sizes the loupe like the CSS cabinet's.
  function size() {
    const w = stage.clientWidth || 600;
    const s = w / CROP.w;
    frame.style.transform = `scale(${s}) translate(${-CROP.x}px, ${-CROP.y}px)`;
    stage.style.setProperty('--cw', `${Math.round(w * 0.5)}px`);
  }
  const ro = new ResizeObserver(size);
  ro.observe(stage);
  size();

  const loupe = mountLoupe(stage, list, () => settled);

  // After the clip (or at once when there is none): the still layers are up and the folders rise out of the drawer.
  function open(instant) {
    if (!alive || stage.classList.contains('is-open')) return;
    if (instant) stage.classList.add('no-anim');
    stage.classList.remove('is-clip');
    stage.classList.add('is-open');
    if (clip) {
      clip.pause();
      // The clip's last frame equals back.webp; drop the video once the still is painted underneath.
      requestAnimationFrame(() => requestAnimationFrame(() => { clip.remove(); URL.revokeObjectURL(clipUrl); }));
    }
    if (instant) requestAnimationFrame(() => requestAnimationFrame(() => stage.classList.remove('no-anim')));
    const rise = instant ? 0 : T.rise + 9 * T.stagger;
    timers.push(setTimeout(finish, rise + 60));
  }
  function finish() {
    if (settled || !alive) return;
    settled = true;
    stage.classList.add('is-settled');
    sessionStorage.setItem(SESSION_KEY, '1');
    opts.onSettled?.();
    timers.push(setTimeout(() => loupe.show(), 160));
  }
  const skip = () => {
    if (settled) return;
    timers.forEach(clearTimeout);
    open(true);
    finish();
  };
  stage.addEventListener('pointerdown', skip);
  const onKey = (e) => { if (!settled && e.key !== 'Tab') skip(); };
  document.addEventListener('keydown', onKey);

  if (playClip) {
    // If the clip never starts (autoplay blocked, decode failure), skip straight to the open cabinet.
    timers.push(setTimeout(() => { if (clip.paused || clip.currentTime === 0) open(true); }, 2500));
    clip.addEventListener('ended', () => open(false));
    clip.addEventListener('error', () => open(true));
    clip.play().catch(() => open(true));
  } else if (first) {
    // No usable clip (Safari decodes VP9 without alpha): the open cabinet just fades in.
    stage.classList.add('is-fade');
    timers.push(setTimeout(finish, 900));
  } else {
    // Not the first visit this session: the cabinet is simply open, folders already standing.
    stage.classList.add('no-anim');
    queueMicrotask(finish);
    requestAnimationFrame(() => requestAnimationFrame(() => stage.classList.remove('no-anim')));
  }

  list.addEventListener('click', (e) => {
    if (e.target.closest('[data-act="newvault"]')) { e.preventDefault(); opts.onNewVault?.(); }
  });

  return {
    update({ folders }) {
      const n = folders.length + 1;
      list.innerHTML = folders.map((f, i) => folderHTML(f, i, n, layout)).join('') + `
        <button class="cab-folder cab-folder--new" type="button" data-act="newvault" style="--i:${n - 1};--tabx:0.04;transform:${slotMatrix(layout, depthOf(layout, n - 1, n), layout.folder.tab)}">
          <span class="cabr-lift">
            <span class="cab-tab"><b>+ New vault</b></span>
            <span class="cab-face"></span>
          </span>
        </button>`;
      if (stage.classList.contains('has-loupe')) loupe.rest();
    },
    destroy() {
      alive = false;
      timers.forEach(clearTimeout);
      loupe.destroy();
      ro.disconnect();
      document.removeEventListener('keydown', onKey);
      if (clipUrl) URL.revokeObjectURL(clipUrl);
    },
  };
}
