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
import { esc, THEME_COLOR, ZOOMED_KEY } from '../ui.js';
import { LOUPE_HTML, mountLoupe } from './loupe.js';
import { createStack, TUNE } from './physics.js';
import { snippetHTML } from './snippet.js';
import { openFileView, fileCardHTML } from './file.js';
import { sound, isMuted, setMuted, loaded as soundLoaded } from './sound.js';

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
  unf: { face: '#0a233f', ink: '#ffffff' },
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

/**
 * The 3x3 homography [a, b, c] (columns) taking folder element pixel (u, v) to render pixel, for a folder at world depth `y`,
 * tipped `lean` radians about its bottom edge (+ = top away from the camera), lifted `lift` units along its own up vector and
 * turned `yaw` radians about the vertical through its centre (3.1: a pulled folder turns to face the camera):
 *   X = (cos yaw, sin yaw, 0), N = (-sin yaw, cos yaw, 0), U = N sin(lean) + Z cos(lean)
 *   world = (0, y, zBottom) - X w/2 + U (top + tab + lift - zBottom) + u X / S - v U / S
 */
function folderH(layout, y, tabH, lean = 0, lift = 0, yaw = 0) {
  const P = layout.P;
  const f = layout.folder;
  const zBot = f.top - f.h;
  const sl = Math.sin(lean); const cl = Math.cos(lean);
  const sy = Math.sin(yaw); const cy = Math.cos(yaw);
  const X = [cy, sy, 0];
  const U = [-sy * sl, cy * sl, cl];
  const hgt = f.top + tabH + lift - zBot;
  const O = [0, 1, 2].map((k) => [0, y, zBot][k] - X[k] * f.w / 2 + U[k] * hgt);
  const proj = (v, w) => [0, 1, 2].map((r) => P[r][0] * v[0] + P[r][1] * v[1] + P[r][2] * v[2] + P[r][3] * w);
  return [proj(X, 0).map((v) => v / S), proj(U, 0).map((v) => -v / S), proj(O, 1)];
}
// Where the render camera looks from (layout.P's last row is its forward axis): the azimuth and elevation a pulled folder
// turns toward so it faces the viewer.
function cameraAngles(layout) {
  const [dx, dy, dz] = layout.P[2];
  const h = Math.hypot(dx, dy);
  return { yaw: Math.atan2(-dx, dy), elev: Math.atan2(-dz, h) };
}
const toMatrix3d = ([a, b, c]) => {
  const k = c[2];
  const m = (r, q) => ([a, b, c][q][r] / k);
  return `matrix3d(${m(0, 0)},${m(1, 0)},0,${m(2, 0)},${m(0, 1)},${m(1, 1)},0,${m(2, 1)},0,0,1,0,${m(0, 2)},${m(1, 2)},0,1)`;
};
const mapPt = ([a, b, c], u, v) => {
  const w = a[2] * u + b[2] * v + c[2];
  return [(a[0] * u + b[0] * v + c[0]) / w, (a[1] * u + b[1] * v + c[1]) / w];
};
// Point-in-convex-quad (corners in order).
function inQuad(q, x, y) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const [x1, y1] = q[i]; const [x2, y2] = q[(i + 1) % 4];
    const s = Math.sign((x2 - x1) * (y - y1) - (y2 - y1) * (x - x1));
    if (s === 0) continue;
    if (sign === 0) sign = s; else if (s !== sign) return false;
  }
  return true;
}
const quadOf = (H, u0, v0, u1, v1) => [mapPt(H, u0, v0), mapPt(H, u1, v0), mapPt(H, u1, v1), mapPt(H, u0, v1)];

// Any flat rectangle in the scene: element pixel (u, v) -> world O + u A + v B (A, B in world units per element pixel).
function planeH(layout, O, A, B) {
  const P = layout.P;
  const proj = (v, w) => [0, 1, 2].map((r) => P[r][0] * v[0] + P[r][1] * v[1] + P[r][2] * v[2] + P[r][3] * w);
  return [proj(A, 0), proj(B, 0), proj(O, 1)];
}
// The controls that live on the cabinet itself instead of around it (world units; cabinet width 1, front at y = 0).
// Positions come from tools/cabinet/build_cabinet.py: top drawer label card x ±0.115, z 0.951–1.047 on a front 0.03 proud;
// lid top z 1.212; front top rail z 1.128–1.198 at y = 0.
function sceneSpots(layout) {
  const pull = layout.pull;
  const u = 1 / S;
  const a = -8 * Math.PI / 180; // the notepad lies a little askew
  return {
    // the label card plus the band of drawer front above it (z 1.12 down to the label frame's foot at 0.934)
    search: { w: 0.27 * S, h: 0.186 * S, H: planeH(layout, [-0.135, -pull - 0.041, 1.12], [u, 0, 0], [0, 0, -u]) },
    note: { w: 0.34 * S, h: 0.36 * S, H: planeH(layout, [0.06, 0.98, 1.214], [Math.cos(a) * u, Math.sin(a) * u, 0], [Math.sin(a) * u, -Math.cos(a) * u, 0]) },
    // the front rail above the open drawer (z 1.128–1.198), right of the folder tabs, facing the viewer
    // the SYNC tag lies flat on the lid, back left (the lid is z 1.212; the notepad sits right of it)
    sync: { w: 0.3 * S, h: 0.18 * S, H: planeH(layout, [-0.4, 0.97, 1.214], [u, 0, 0], [0, -u, 0]) },
    sound: { w: 0.2 * S, h: 0.058 * S, H: planeH(layout, [0.25, -0.002, 1.192], [u, 0, 0], [0, 0, -u]) },
  };
}

/** Matrix (as a CSS matrix3d string) that lays a folder element onto the slot at world depth `y`. */
export function slotMatrix(layout, y, tabH, lean = 0, lift = 0, yaw = 0) {
  return toMatrix3d(folderH(layout, y, tabH, lean, lift, yaw));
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
      <div class="cabr-hots">
        <button class="cab-hot cab-hot--search" type="button" data-hot="search" aria-label="Search all vaults"><span class="cab-stamp">⌕ search</span></button>
        <button class="cab-hot cab-hot--note" type="button" data-hot="note" aria-label="Quick note"><span class="cab-pad"><b>+ note</b><i></i><i></i><i></i><i></i></span></button>
        <button class="cab-hot cab-hot--sync" type="button" data-hot="sync" aria-label="Sync"><span class="cab-tagsync"><span class="cab-tagsync-l">SYNC</span><i></i></span></button>
        <button class="cab-hot cab-hot--sound" type="button" data-hot="sound" aria-label="Sound"><span class="cab-plate"><span class="cab-plate-l">SOUND</span><span class="cab-lever"><span></span></span></span></button>
      </div>
    </div>
    ${LOUPE_HTML}
    <div class="cabr-dim" aria-hidden="true"></div>
    <button class="cab-skip" type="button">Skip</button>
  </div>`;

  const stage = el.querySelector('.cab-stage');
  const frame = el.querySelector('.cabr-frame');
  const list = el.querySelector('.cab-folders');
  const clip = el.querySelector('.cabr-clip');
  const dimLayer = el.querySelector('.cabr-dim');
  // In-scene controls (search on the drawer label, quick note pad on the lid, sound plate on the side), laid on like folders.
  const spots = sceneSpots(layout);
  el.querySelectorAll('[data-hot]').forEach((b) => {
    const sp = spots[b.dataset.hot];
    b.style.width = `${sp.w}px`; b.style.height = `${sp.h}px`;
    b.style.transform = toMatrix3d(sp.H);
  });
  const soundBtn = el.querySelector('[data-hot="sound"]');
  const paintSound = () => {
    const off = isMuted();
    soundBtn.classList.toggle('is-off', off);
    soundBtn.setAttribute('aria-label', off ? 'Sound is off. Turn it on' : 'Sound is on. Turn it off');
    soundBtn.setAttribute('aria-pressed', String(!off));
  };
  soundLoaded.then(paintSound);
  async function onHot(name) {
    if (name === 'sound') { await setMuted(!isMuted()); paintSound(); if (!isMuted()) sound.tick(); return; }
    if (name === 'search') opts.onSearch?.();
    if (name === 'note') opts.onQuickNote?.();
    if (name === 'sync') opts.onSync?.();
  }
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

  // The loupe follows whichever folder the physics says is pointed at (not raw pointerover: folders move under the pointer).
  const loupe = mountLoupe(stage, list, () => settled, { manual: true });

  /* ---------- 2.2 folder physics and pointing ---------- */
  const F = layout.folder;
  const EL = { w: F.w * S, h: (F.h + F.tab) * S, tab: F.tab * S, tabw: F.tabw * S };
  let els = [];
  let data = []; // the folder objects behind els (the "+ New vault" button has none)
  let pulled = null; // index of the folder pulled up with its snippet showing (3.1)
  let rest = []; // per folder: resting tab and face outlines in frame pixels, for hit testing
  const depth = (i) => depthOf(layout, i, els.length);
  const tabLeft = (el) => Math.min(parseFloat(el.style.getPropertyValue('--tabx')) * EL.w, EL.w - EL.tabw);
  const cam = cameraAngles(layout);
  TUNE.pull.lean = 0.6 * cam.elev;
  // Every pulled folder ends at the same depth, just in front of the frontmost one, so deep folders come all the way forward.
  TUNE.pull.shiftFor = (i) => depth(els.length - 1) - 0.045 - depth(i);
  // A pulled folder turns to face the camera as it clears the drawer (none while still inside, all of it at full lift).
  const yawOf = (i, s) => ((i === pulled || s.pulling) ? 0.85 * cam.yaw * Math.max(0, Math.min(1, s.lift / TUNE.pull.lift)) ** 2 : 0);
  const physics = createStack((i, s) => {
    const el = els[i];
    if (!el) return;
    el.style.transform = slotMatrix(layout, depth(i) + s.shift, F.tab, s.lean, s.lift, yawOf(i, s));
    // Once a pulled folder has risen clear of the drawer it is drawn above the drawer front (and goes back under on the way down).
    const above = (i === pulled || !!s.pulling) && s.lift > 0.28;
    if (above !== el.classList.contains('is-above')) el.classList.toggle('is-above', above);
  });
  // The drawer front, label, handle and near wall (front.webp) cover the folders: pointing there points at nothing.
  let frontAlpha = null;
  try {
    const cv = document.createElement('canvas');
    cv.width = FRAME[0]; cv.height = FRAME[1];
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.drawImage(front, 0, 0, FRAME[0], FRAME[1]);
    frontAlpha = cx.getImageData(0, 0, FRAME[0], FRAME[1]).data;
  } catch { /* no mask: the front just doesn't block pointing */ }
  const onFront = (x, y) => {
    if (!frontAlpha) return false;
    const xi = Math.round(x); const yi = Math.round(y);
    if (xi < 0 || yi < 0 || xi >= FRAME[0] || yi >= FRAME[1]) return false;
    return frontAlpha[(yi * FRAME[0] + xi) * 4 + 3] > 110;
  };
  function measure() {
    rest = els.map((el, i) => {
      const H = folderH(layout, depth(i), F.tab);
      const tl = tabLeft(el);
      return { tab: quadOf(H, tl, 0, tl + EL.tabw, EL.tab), face: quadOf(H, 0, EL.tab - 4, EL.w, EL.h) };
    });
  }
  // Which folder is under (x, y) in frame pixels. The pointed-at folder keeps the pointer over its raised tab and the strip it
  // lifted into view; otherwise the frontmost folder whose RESTING outline holds the point wins, so motion can't cause flicker.
  function hitTest(x, y) {
    if (onFront(x, y)) return null;
    const h = physics.hover;
    if (h != null && els[h]) {
      const s = physics.state(h);
      const H = folderH(layout, depth(h) + s.shift, F.tab, s.lean, s.lift);
      const tl = tabLeft(els[h]);
      if (inQuad(quadOf(H, tl, 0, tl + EL.tabw, EL.tab), x, y)
        || inQuad(quadOf(H, 0, EL.tab - 4, EL.w, EL.tab + s.lift * S + 0.03 * S), x, y)) return h;
    }
    for (let i = rest.length - 1; i >= 0; i--) {
      if (inQuad(rest[i].tab, x, y) || inQuad(rest[i].face, x, y)) return i;
    }
    return null;
  }
  function point(i) {
    if (i != null && i !== physics.hover) sound.tick(); // 5.1: paper riffle under the loupe
    physics.setHover(i);
    stage.classList.toggle('is-pointing', i != null);
    if (i != null) loupe.aim(els[i]);
  }
  const toFrame = (e) => {
    const r = stage.getBoundingClientRect();
    const s = (stage.clientWidth || 1) / CROP.w;
    return [(e.clientX - r.left) / s + CROP.x, (e.clientY - r.top) / s + CROP.y];
  };
  // Is (x, y) on the pulled folder as it stands now?
  function onPulled(x, y) {
    if (pulled == null || !els[pulled]) return false;
    const s = physics.state(pulled);
    return inQuad(quadOf(folderH(layout, depth(pulled) + s.shift, F.tab, s.lean, s.lift, yawOf(pulled, s)), 0, 0, EL.w, EL.h), x, y);
  }
  // 2.3 touch: dragging a finger along the folders moves the pointer (the lift, the loupe); lifting it leaves it on the last
  // folder; a tap pulls the folder it lands on (the click handler below). A drag never counts as a tap.
  let touch = null;
  let ignoreClick = false;
  const onMove = (e) => {
    if (!settled) return;
    if (e.pointerType === 'touch') {
      if (!touch || pulled != null) return;
      if (Math.hypot(e.clientX - touch.x, e.clientY - touch.y) > 8) touch.moved = true;
      if (touch.moved) { const h = hitTest(...toFrame(e)); if (h != null) point(h); }
      return;
    }
    if (pulled != null) { stage.classList.toggle('is-pointing', onPulled(...toFrame(e))); return; }
    if (e.target.closest?.('[data-hot]')) { point(null); return; }
    point(hitTest(...toFrame(e)));
  };
  stage.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || !settled || pulled != null || zooming) return;
    touch = { x: e.clientX, y: e.clientY, moved: false };
    point(hitTest(...toFrame(e)));
  });
  const endTouch = () => {
    if (touch?.moved) { ignoreClick = true; setTimeout(() => { ignoreClick = false; }, 60); }
    touch = null;
  };
  stage.addEventListener('pointerup', endTouch);
  stage.addEventListener('pointercancel', endTouch);
  // 7.2: load the fonts the snippets use, one per idle slot, starting at mount, so the first pull doesn't stall on them (it
  // used to freeze ~230 ms as its fonts arrived). document.fonts.load fetches and decodes without laying anything out.
  const SNIPPET_FONTS = ["400 21px 'Pixelify Sans'", "700 18px 'Silkscreen'", "400 14px 'Silkscreen'", "500 21px 'Barlow'",
    "700 22px 'Barlow Condensed'", "400 19px 'IBM Plex Mono'", "700 16px 'Space Mono'", "800 22px 'Inter Tight'", "500 19px 'Geist'", "700 18px 'Geist'"];
  function warmSnippets() {
    if (!document.fonts?.load) return;
    const queue = [...SNIPPET_FONTS];
    const next = () => {
      if (!alive || !queue.length) return;
      document.fonts.load(queue.shift()).catch(() => {}).finally(() => (window.requestIdleCallback ? requestIdleCallback(next, { timeout: 1500 }) : setTimeout(next, 50)));
    };
    next();
  }
  /* ---------- 3.1 pull a folder up and show its snippet ---------- */
  // 3.3: pulling a folder takes a history entry, so the back button puts it back (and the entry is removed again whenever it
  // is put back some other way, or when the vault opens, so Back from the room still lands on the plain home).
  let entry = false;
  let ignorePop = false;
  function leavePulledEntry() {
    if (!entry) return Promise.resolve();
    entry = false;
    ignorePop = true;
    return new Promise((res) => {
      const done = () => { removeEventListener('popstate', done); ignorePop = false; res(); };
      addEventListener('popstate', done);
      setTimeout(done, 400);
      history.back();
    });
  }
  // A folder that holds other vaults (School → Gradebook, Writing → Music, TV shows, Movies) opens as a file you leaf through
  // (js/cabinet/file.js); its pulled snippet shows its own paper with a ribbon saying so.
  let paperIdx = 0;
  // the folder's own paper can carry its own name (School's first paper is Canvas)
  const papersOf = (i) => (data[i] ? [{ ...data[i], name: data[i].paperName || data[i].name }, ...(data[i].children || [])] : []);
  const paperOf = (i) => papersOf(i)[paperIdx] || data[i];
  function snipHTML(i) {
    const n = papersOf(i).length;
    return n > 1 ? fileCardHTML(data[i], papersOf(i)) : snippetHTML(data[i]); // a file shows a small copy of itself
  }
  const paintPapers = () => {};
  let fileView = null;
  let syncLabel = 'this device'; // the SYNC line on the file's index card (set by setSync)
  let fileEntry = false;
  function leaveFileEntry() {
    if (!fileEntry) return Promise.resolve();
    fileEntry = false;
    ignorePop = true;
    return new Promise((res) => {
      const done = () => { removeEventListener('popstate', done); ignorePop = false; res(); };
      addEventListener('popstate', done);
      setTimeout(done, 400);
      history.back();
    });
  }
  function openFile(i, { index = 0, instant = false } = {}) {
    if (fileView) return;
    const face = els[i].querySelector('.cab-face').getBoundingClientRect();
    fileView = openFileView({
      folder: data[i], papers: papersOf(i), index, from: face, sync: syncLabel, instant,
      onFlip: () => sound.tick(),
      onOpen: (paper, rect) => openFromFile(paper, rect),
      onClose: () => { fileView = null; leaveFileEntry(); },
    });
    if (!instant) sound.lift();
    try { history.pushState({ cabinetFile: true }, ''); fileEntry = true; } catch { /* no history */ }
  }
  function pull(i, paper = 0) {
    const f = data[i];
    const el = els[i];
    if (!f || !el) return;
    const face = el.querySelector('.cab-face');
    face.querySelector('.cab-snip')?.remove();
    paperIdx = paper;
    face.insertAdjacentHTML('beforeend', `<span class="cab-snip">${snipHTML(i)}</span>`);
    paintPapers(i);
    el.focus({ preventScroll: true }); // keyboard: Enter now opens it, Escape puts it back
    pulled = i;
    physics.setPulled(i);
    sound.lift();
    stage.classList.add('is-pulled');
    stage.classList.remove('is-pointing');
    el.classList.add('is-pulled');
    if (!entry) { try { history.pushState({ cabinetPulled: true }, ''); entry = true; } catch { /* no history */ } }
  }
  function dropPulled() {
    if (pulled == null) return null;
    const i = pulled;
    els[i]?.classList.remove('is-pulled');
    pulled = null;
    physics.setPulled(null);
    sound.drop();
    stage.classList.remove('is-pulled');
    return i;
  }
  function putBack({ refocus = false } = {}) {
    const i = dropPulled();
    leavePulledEntry();
    if (refocus && i != null) els[i]?.focus({ preventScroll: true });
  }
  const onPop = () => {
    if (ignorePop) return;
    if (fileEntry) { fileEntry = false; const fv = fileView; fileView = null; fv?.close(); return; } // Back closes the open file first
    if (entry) { entry = false; dropPulled(); }
  };
  addEventListener('popstate', onPop);
  const onEsc = (e) => { if (e.key === 'Escape' && pulled != null && !fileView) { e.preventDefault(); putBack({ refocus: true }); } };
  // 2.4 keyboard: arrows move the pointer along the stack (up/right = toward the back, down/left = toward the front), Home/End
  // jump to the ends, Space pulls (Enter already does, as a link), Escape puts back. Arrows only act once focus is in the
  // cabinet or nothing is focused and the cabinet is on screen, so the page still scrolls with the keyboard elsewhere.
  const onNav = (e) => {
    if (!settled || zooming || e.altKey || e.ctrlKey || e.metaKey || !alive) return;
    const t = e.target;
    if (t.closest?.('input, textarea, select, [contenteditable]')) return;
    const inList = list.contains(t);
    if (e.key === ' ' && inList && t.matches('a.cab-folder')) { e.preventDefault(); t.click(); return; }
    const k = { ArrowUp: -1, ArrowRight: -1, ArrowDown: 1, ArrowLeft: 1 }[e.key];
    if (k == null && e.key !== 'Home' && e.key !== 'End') return;
    if (pulled != null || fileView) return;
    if (!inList) {
      const r = stage.getBoundingClientRect();
      if (t !== document.body || r.top > innerHeight * 0.7 || r.bottom < 0) return;
    }
    if (!els.length) return;
    e.preventDefault();
    const cur = inList ? els.indexOf(t.closest('.cab-folder')) : (physics.hover ?? els.length - 1);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? els.length - 1 : Math.max(0, Math.min(els.length - 1, cur + k));
    els[next].focus({ preventScroll: true });
  };
  document.addEventListener('keydown', onNav);
  document.addEventListener('keydown', onEsc);
  stage.addEventListener('pointermove', onMove);
  stage.addEventListener('pointerleave', (e) => { if (settled && e.pointerType !== 'touch') point(null); });
  list.addEventListener('focusin', (e) => {
    const i = els.indexOf(e.target.closest('.cab-folder'));
    if (i >= 0 && settled) point(i);
  });
  list.addEventListener('focusout', () => { if (!stage.matches(':hover')) point(null); });
  /* ---------- 4.1 pick the pulled folder up and zoom into its vault (and 4.2, the way back) ---------- */
  // A full-screen layer starts exactly on the pulled folder's outline (face + tab, in its colour, with a flat copy of the
  // snippet: the folder faces the camera, so the copy lines up), then grows to fill the screen while the tab flattens into the
  // top edge, the colour turns into the room's background and the snippet fades; behind it the cabinet pushes in and darkens.
  // Then the room renders underneath and the layer fades away (the router announces the render with 'vaults:routed').
  // 4.2 plays the same thing backwards: the router leaves a full-screen veil in the room's colour when you come back from a
  // vault you zoomed into; the cabinet puts that folder pulled-up under it, the veil shrinks onto the folder, then the folder
  // drops back into the stack.
  let zooming = false;
  const ZOOM = { ms: 700, ease: 'cubic-bezier(.65, 0, .35, 1)', out: 280 };
  const canAnimate = !!document.documentElement.animate;
  const poly = (P) => `polygon(${P.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(', ')})`;
  // Where the pulled folder stands on screen now, and the matching full-screen shape, for folder i.
  function zoomGeometry(i) {
    const f = data[i];
    const el = els[i];
    const s = physics.state(i);
    const H = folderH(layout, depth(i) + s.shift, F.tab, s.lean, s.lift, yawOf(i, s));
    const r = stage.getBoundingClientRect();
    const k = (stage.clientWidth || 1) / CROP.w;
    const view = ([x, y]) => [r.left + (x - CROP.x) * k, r.top + (y - CROP.y) * k];
    const tl = tabLeft(el);
    const tr = tl + EL.tabw;
    const fy = EL.tab - 4; // where the face starts below the tab
    const from = [[0, EL.h], [0, fy], [tl, fy], [tl, 0], [tr, 0], [tr, fy], [EL.w, fy], [EL.w, EL.h]].map(([u, v]) => view(mapPt(H, u, v)));
    const W = innerWidth; const Hv = innerHeight;
    const a = (W * tl) / EL.w; const b = (W * tr) / EL.w;
    const to = [[0, Hv], [0, 0], [a, 0], [a, 0], [b, 0], [b, 0], [W, 0], [W, Hv]];
    const faceQ = [[0, fy], [EL.w, fy], [EL.w, EL.h], [0, EL.h]].map(([u, v]) => view(mapPt(H, u, v)));
    const bx = Math.min(...faceQ.map((p) => p[0])); const by = Math.min(...faceQ.map((p) => p[1]));
    const bw = Math.max(...faceQ.map((p) => p[0])) - bx; const bh = Math.max(...faceQ.map((p) => p[1])) - by;
    return {
      from, to, bx, by, bw, bh, W, Hv, faceH: EL.h - fy,
      face: el.style.getPropertyValue('--face') || '#d9dcf0',
      room: THEME_COLOR[paperOf(i).theme || 'writing'] || '#e8eaf2',
      cx: ((bx + bw / 2 - r.left) / r.width) * 100, cy: ((by + bh / 2 - r.top) / r.height) * 100,
    };
  }
  // The same shapes for a flat paper in the open file (a plain rectangle; the tab points collapse onto the top corners).
  function rectGeometry(rect, paper) {
    const { left: x0, top: y0, right: x1, bottom: y1 } = rect;
    const W = innerWidth; const Hv = innerHeight;
    const r = stage.getBoundingClientRect();
    return {
      from: [[x0, y1], [x0, y0], [x0, y0], [x0, y0], [x1, y0], [x1, y0], [x1, y0], [x1, y1]],
      to: [[0, Hv], [0, 0], [0, 0], [0, 0], [W, 0], [W, 0], [W, 0], [W, Hv]],
      bx: x0, by: y0, bw: x1 - x0, bh: y1 - y0, W, Hv, faceH: EL.h - (EL.tab - 4),
      face: THEME_COLOR[paper.theme || 'writing'] || '#e8eaf2', room: THEME_COLOR[paper.theme || 'writing'] || '#e8eaf2',
      cx: ((x0 + (x1 - x0) / 2 - r.left) / (r.width || 1)) * 100, cy: ((y0 + (y1 - y0) / 2 - r.top) / (r.height || 1)) * 100,
    };
  }
  const zoomKeyframes = (g) => {
    const dir = (frames) => frames; // 4.2 plays the same frames with direction: 'reverse'
    return {
      layer: dir([
        { clipPath: poly(g.from), backgroundColor: g.face, opacity: 0, offset: 0 },
        { opacity: 1, offset: 0.12 },
        { clipPath: poly(g.to), backgroundColor: g.room, opacity: 1, offset: 1 },
      ]),
      snip: dir([
        { transform: `translate(${g.bx}px, ${g.by}px) scale(${g.bw / EL.w}, ${g.bh / g.faceH})`, opacity: 1 },
        { opacity: 0, offset: 0.5 },
        { transform: `translate(0px, 0px) scale(${g.W / EL.w}, ${g.Hv / g.faceH})`, opacity: 0 },
      ]),
      stage: dir([{ transform: 'none' }, { transform: 'scale(1.14)' }]),
      dim: dir([{ opacity: 0 }, { opacity: 0.45 }]),
    };
  };
  function makeLayer(f, g) {
    const ov = document.createElement('div');
    ov.className = 'cab-zoom';
    ov.setAttribute('aria-hidden', 'true');
    ov.innerHTML = `<div class="cab-zoom-snip" style="width:${EL.w}px;height:${g.faceH}px"><span class="cab-snip">${snippetHTML(f)}</span></div>`;
    return ov;
  }
  // Opening a paper from the file: the real page grows out of the paper (user, 2026-12-02: no blank colour layer that fades).
  // The file stays on screen while the room renders underneath it, shrunk into the paper's box; then the page fades in
  // where the paper was and grows to the full screen while the file falls away behind it.
  async function openFromFile(f, rect) {
    if (zooming || !f) return;
    zooming = true;
    const fv = fileView;
    fileView = null; // the cabinet is torn down by the route; the file outlives it until the page has grown
    if (!canAnimate || !fv || !rect) { fv?.close({ animate: false }); await leaveFileEntry(); await leavePulledEntry(); location.hash = f.href.replace(/^#/, ''); zooming = false; return; }
    const app = document.getElementById('app');
    const W = innerWidth, H = innerHeight;
    const k = Math.max(rect.width / W, rect.height / H); // the page, shrunk to cover the paper
    const vw = rect.width / k, vh = rect.height / k; // the part of the page that shows inside the paper (page px)
    const ox = (W - vw) / 2; // centred across, from the top
    const start = { transform: `translate(${rect.left - ox * k}px, ${rect.top}px) scale(${k})`, clipPath: `inset(0px ${W - ox - vw}px ${H - vh}px ${ox}px round ${6 / k}px)` };
    const end = { transform: 'translate(0px, 0px) scale(1)', clipPath: 'inset(0px 0px 0px 0px round 0px)' };
    app.style.cssText = `position:fixed;inset:0;z-index:950;overflow:hidden;transform-origin:0 0;opacity:0;transform:${start.transform};clip-path:${start.clipPath}`;
    sound.whoosh();
    await leaveFileEntry();
    await leavePulledEntry();
    // from: 'file': leaving this page goes back into the open file, this paper on top (user, 2026-12-02), not the cabinet
    try { sessionStorage.setItem(ZOOMED_KEY, JSON.stringify({ id: f.id, at: Date.now(), from: 'file' })); } catch { /* private mode */ }
    const routed = new Promise((res) => {
      const done = () => { window.removeEventListener('vaults:routed', done); res(); };
      window.addEventListener('vaults:routed', done);
      setTimeout(done, 1500);
    });
    location.hash = f.href.replace(/^#/, '');
    await routed;
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    const ease = 'cubic-bezier(.2, .8, .2, 1)';
    app.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out', fill: 'forwards' });
    const grow = app.animate([start, end], { duration: 560, delay: 90, easing: ease, fill: 'forwards' });
    fv.fade?.(560, 90);
    await grow.finished.catch(() => {});
    fv.close({ animate: false });
    app.getAnimations().forEach((a) => a.cancel());
    app.style.cssText = '';
    zooming = false;
  }
  async function zoomInto(i, { paper = null, rect = null } = {}) {
    const f = paper || paperOf(i); // from the open file: the paper that was opened
    const el = els[i];
    if (zooming || !f || !el) return;
    zooming = true;
    if (!canAnimate) { await leavePulledEntry(); location.hash = f.href.replace(/^#/, ''); zooming = false; return; }
    const g = rect ? rectGeometry(rect, f) : zoomGeometry(i);
    const ov = makeLayer(f, g);
    document.body.appendChild(ov);
    const kf = zoomKeyframes(g);
    const opts = { duration: ZOOM.ms, easing: ZOOM.ease, fill: 'forwards' };
    if (fileView) { const fv = fileView; fileView = null; setTimeout(() => fv.close({ animate: false }), 120); } // hidden under the layer by then
    const grow = ov.animate(kf.layer, opts);
    sound.whoosh();
    ov.firstElementChild.animate(kf.snip, opts);
    stage.style.transformOrigin = `${g.cx}% ${g.cy}%`;
    stage.animate(kf.stage, opts);
    dimLayer.animate(kf.dim, opts); // 7.2: an opacity layer, not filter: brightness(), so nothing repaints each frame
    await grow.finished.catch(() => {});

    // Into the room: wait until it has rendered (or 1.5 s at most), then lift the layer away.
    const routed = new Promise((res) => {
      const done = () => { window.removeEventListener('vaults:routed', done); res(); };
      window.addEventListener('vaults:routed', done);
      setTimeout(done, 1500);
    });
    await leaveFileEntry();
    await leavePulledEntry(); // 3.3: the pulled folder's history entry must not stay behind the room's
    try { sessionStorage.setItem(ZOOMED_KEY, JSON.stringify({ id: f.id, at: Date.now() })); } catch { /* private mode */ }
    location.hash = f.href.replace(/^#/, '');
    await routed;
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    await ov.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ZOOM.out, easing: 'ease-out', fill: 'forwards' }).finished.catch(() => {});
    ov.remove();
    zooming = false;
  }
  // 4.2: the veil the router left (room colour, full screen) shrinks onto the folder it came from, which then drops back.
  async function returnFrom(vaultId, veil) {
    const i = data.findIndex((f) => f.id === vaultId || (f.children || []).some((c) => c.id === vaultId));
    if (i < 0 || !canAnimate || !alive) { veil.remove(); return; }
    paperIdx = Math.max(0, papersOf(i).findIndex((p) => p.id === vaultId));
    zooming = true;
    pulled = i;
    physics.setPulled(i, { instant: true });
    els[i].classList.add('is-pulled');
    const f = paperOf(i);
    els[i].querySelector('.cab-face').querySelector('.cab-snip')?.remove();
    els[i].querySelector('.cab-face').insertAdjacentHTML('beforeend', `<span class="cab-snip">${snipHTML(i)}</span>`);
    paintPapers(i);
    stage.classList.add('is-pulled');
    await new Promise((res) => requestAnimationFrame(res));
    if (veil.dataset.from === 'file' && papersOf(i).length > 1) { await backIntoFile(i, veil); return; }
    const g = zoomGeometry(i);
    const ov = makeLayer(f, g);
    document.body.appendChild(ov);
    const kf = zoomKeyframes(g);
    const opts = { duration: ZOOM.ms - 100, easing: ZOOM.ease, fill: 'forwards', direction: 'reverse' };
    sound.whoosh(true);
    const shrink = ov.animate(kf.layer, opts); // the new layer starts as the room (a seamless match for the veil), then shrinks
    ov.firstElementChild.animate(kf.snip, opts);
    stage.style.transformOrigin = `${g.cx}% ${g.cy}%`;
    stage.animate(kf.stage, opts);
    dimLayer.animate(kf.dim, opts);
    veil.remove();
    await shrink.finished.catch(() => {});
    putBack(); // the folder drops back into the stack on its spring
    await ov.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }).finished.catch(() => {});
    ov.remove();
    zooming = false;
  }

  // Back from a page that was opened out of the file: the file is open again with that paper on top, and the page (the
  // router's veil in the room's colour) shrinks into the paper while the file comes up behind it: openFromFile backwards.
  async function backIntoFile(i, veil) {
    stage.classList.add('no-anim'); // the pulled folder is already up, under the file
    openFile(i, { index: paperIdx, instant: true });
    const fv = fileView;
    const rect = fv.frontRect();
    // openFromFile's keyframes, played backwards: the page (a still copy on the veil) shrinks to cover the paper, keeping its
    // top showing as the paper does, then melts into the paper as it lands (Material's container transform).
    const W = innerWidth, H = innerHeight;
    const k = Math.max(rect.width / W, rect.height / H);
    const vw = rect.width / k, vh = rect.height / k;
    const ox = (W - vw) / 2;
    const full = { transform: 'translate(0px, 0px) scale(1)', clipPath: 'inset(0px 0px 0px 0px round 0px)' };
    const paper = { transform: `translate(${rect.left - ox * k}px, ${rect.top}px) scale(${k})`, clipPath: `inset(0px ${W - ox - vw}px ${H - vh}px ${ox}px round ${6 / k}px)` };
    const MS = 480;
    veil.style.cssText += ';z-index:960;transform-origin:0 0;overflow:hidden';
    sound.whoosh(true);
    const lands = veil.animate([full, paper], { duration: MS, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'forwards' });
    veil.animate([{ opacity: 1 }, { opacity: 1, offset: 0.62 }, { opacity: 0 }], { duration: MS, easing: 'linear', fill: 'forwards' });
    fv.unfade(MS, { paperAt: MS * 0.55 }); // the real paper appears under the copy while it melts away
    await lands.finished.catch(() => {});
    veil.remove();
    stage.classList.remove('no-anim');
    zooming = false;
  }

  // Clicks (and Enter on a focused folder): a folder in the stack is pulled up instead of opened; the pulled folder opens its
  // vault; a click anywhere else puts it back. A pointer click goes to the folder that is pointed at, even when a leaning
  // neighbour is the element under the pointer. "+ New vault" acts at once.
  stage.addEventListener('click', (e) => {
    if (!settled || e.target.closest('.cab-skip')) return;
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    const tf = e.target.closest('.cab-folder');
    const ti = tf ? els.indexOf(tf) : -1;
    if (zooming || ignoreClick || fileView) { stop(); return; }
    const hot = e.target.closest('[data-hot]');
    if (hot) { stop(); if (pulled != null) putBack(); else onHot(hot.dataset.hot); return; }
    if (pulled != null) {
      const onIt = ti === pulled || (e.detail > 0 && onPulled(...toFrame(e)));
      if (onIt) {
        // Opening the vault: zoom into it. Epitaph (its own site) and ctrl/cmd/shift-clicks stay plain links.
        const plain = data[pulled]?.external || e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0;
        if (plain) { if (ti !== pulled) { stop(); els[pulled].click(); } return; }
        stop();
        if (papersOf(pulled).length > 1) openFile(pulled); else zoomInto(pulled);
        return;
      }
      stop();
      putBack();
      return;
    }
    const i = e.detail === 0 ? ti : (physics.hover ?? ti);
    if (i == null || i < 0 || !els[i]) return;
    if (!data[i]) { if (ti !== i) { stop(); els[i].click(); } return; } // "+ New vault"
    stop();
    pull(i);
  }, true);
  stage.__cabinet = { point, hitTest, physics, pull, putBack, zoomInto, returnFrom, openFile, get file() { return fileView; } }; // for the headless checks (tools: point(i) shows folder i pointed at)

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
  // 7.2: start loading the snippet fonts now, while the opening plays (or before anything is pointed at), not mid-hover.
  warmSnippets();
  const onKey = (e) => { if (!settled && e.key !== 'Tab') skip(); };
  document.addEventListener('keydown', onKey);

  if (playClip) {
    // If the clip never starts (autoplay blocked, decode failure), skip straight to the open cabinet.
    timers.push(setTimeout(() => { if (clip.paused || clip.currentTime === 0) open(true); }, 2500));
    clip.addEventListener('ended', () => open(false));
    timers.push(setTimeout(() => sound.drawer(), 1000)); // the drawer starts sliding 1 s in (silent unless sound is already unlocked)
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

  const syncBtn = el.querySelector('[data-hot="sync"]');
  return {
    /** Paint the SYNC tag: tone = off | busy | ok | wait | bad (the same tones as the header line and the sheet). */
    setSync({ tone, text }) {
      syncBtn.classList.remove('sy-off', 'sy-busy', 'sy-ok', 'sy-wait', 'sy-bad');
      syncBtn.classList.add(`sy-${tone}`);
      syncBtn.setAttribute('aria-label', `${text}. Open sync`);
      syncLabel = tone === 'off' ? 'this device' : 'private repo';
    },
    update({ folders }) {
      const n = folders.length + 1;
      list.innerHTML = folders.map((f, i) => folderHTML(f, i, n, layout)).join('') + `
        <button class="cab-folder cab-folder--new" type="button" data-act="newvault" style="--i:${n - 1};--tabx:0.04;transform:${slotMatrix(layout, depthOf(layout, n - 1, n), layout.folder.tab)}">
          <span class="cabr-lift">
            <span class="cab-tab"><b>+ New vault</b></span>
            <span class="cab-face"></span>
          </span>
        </button>`;
      if (pulled != null) putBack();
      els = [...list.querySelectorAll('.cab-folder')];
      data = folders.slice();
      measure();
      physics.resize(els.length);
      if (stage.classList.contains('has-loupe')) loupe.rest();
      // 4.2: coming back from a vault we zoomed into: shrink the router's veil onto its folder.
      const veil = window.__vaultsVeil;
      if (veil) {
        window.__vaultsVeil = null;
        const id = veil.dataset.vault;
        const go = () => returnFrom(id, veil);
        if (settled) requestAnimationFrame(go); else timers.push(setTimeout(go, 400));
      }
    },
    destroy() {
      alive = false;
      physics.destroy();
      fileView?.close({ animate: false });
      document.removeEventListener('keydown', onEsc);
      document.removeEventListener('keydown', onNav);
      removeEventListener('popstate', onPop);
      timers.forEach(clearTimeout);
      loupe.destroy();
      ro.disconnect();
      document.removeEventListener('keydown', onKey);
      if (clipUrl) URL.revokeObjectURL(clipUrl);
    },
  };
}
