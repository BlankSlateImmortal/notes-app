// Service worker: keeps a copy of the app so it opens with no connection.
// App files: served from the cache at once, refreshed in the background
// (changes show on the next open). Fonts: cached the first time they load.
const VERSION = 'v86';
const APP_CACHE = `app-${VERSION}`;
const FONT_CACHE = 'fonts-v1';

const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './css/base.css',
  './css/drawer.css',
  './css/cabinet.css',
  './css/space.css',
  './css/life.css',
  './css/writing.css',
  './css/watch.css',
  './css/youtube.css',
  './css/business.css',
  './css/yt-pages.css',
  './css/skills.css',
  './css/music.css',
  './css/music-library.css',
  './css/grades.css',
  './css/unf.css',
  './css/sync.css',
  './css/stars.css',
  './css/page.css',
  './css/goals.css',
  './css/review.css',
  './css/private.css',
  './css/cutscene.css',
  './css/tasks.css',
  './js/app.js',
  './js/db.js',
  './js/store.js',
  './js/ui.js',
  './js/editor.js',
  './js/recorder.js',
  './js/spotify.js',
  './js/views/drawer.js',
  './js/stars/model.js',
  './js/stars/route.js',
  './js/stars/data.js',
  './js/stars/sky.js',
  './js/stars/page.js',
  './js/stars/page-actions.js',
  './js/stars/cabinets.js',
  './js/stars/planner.js',
  './js/stars/stats.js',
  './js/stars/yt-view.js',
  './js/stars/tasks.js',
  './js/goals.js',
  './js/goals-bar.js',
  './js/review/day.js',
  './js/review/score.js',
  './js/review/skills.js',
  './js/review/learn.js',
  './js/review/build.js',
  './js/review/data.js',
  './js/review/run.js',
  './js/views/review.js',
  './js/views/private.js',
  './js/private/people.js',
  './js/private/stealth.js',
  './js/cutscene/cargo.js',
  './js/stars/word-log.js',
  './js/shell.js', './js/trail.js',
  './js/views/yt-room.js',
  './js/views/yt-video.js',
  './js/views/skills.js',
  './js/views/yt-cabinet.js',
  './js/views/yt-forms.js',
  './js/stars/yt-video-model.js',
  './js/stars/yt-room.js',
  './js/stars/wr-model.js',
  './js/views/wr-cabinet.js',
  './js/views/wr-project.js',
  './js/stars/mu-model.js',
  './js/stars/sb-model.js',
  './js/views/mu-cabinet.js',
  './js/views/mu-song.js',
  './js/views/sound-bank.js',
  './css/ui.css',
  './js/life/tasks.js',
  './js/cabinet/model.js',
  './js/cabinet/scene.js',
  './js/cabinet/rendered.js',
  './js/cabinet/loupe.js',
  './js/cabinet/physics.js',
  './js/cabinet/snippet.js',
  './js/cabinet/sound.js',
  './js/cabinet/file.js',
  './js/cabinet/orbit.js',
  './js/cabinet/lies.js',
  './js/views/life.js',
  './js/life/defs.js',
  './js/life/data.js',
  './js/life/pages.js',
  './js/life/entries.js',
  './js/life/tracked.js',
  './js/life/import.js',
  './js/life/sync.js',
  './js/cabinet/gsap.js',
  './js/cabinet/lineart.js',
  './assets/vendor/gsap.min.js',
  './assets/vendor/ScrambleTextPlugin.min.js',
  './assets/stars/roll.webp',
  './assets/stars/pitch.webp',
  './assets/stars/portal-open.webp',
  './assets/stars/portal-loop.webp',
  './assets/stars/portal-close.webp',
  './assets/cabinet/layout.desk.json',
  './assets/cabinet/layout.phone.json',
  './assets/cabinet/back.desk.webp',
  './assets/cabinet/front.desk.webp',
  './assets/cabinet/back.desk-2x.webp',
  './assets/cabinet/front.desk-2x.webp',
  './assets/cabinet/back.phone.webp',
  './assets/cabinet/front.phone.webp',
  './assets/cabinet/opening.desk.webm',
  './assets/cabinet/opening.phone.webm',
  './js/views/writing.js',
  './js/views/writing-chrome.js',
  './js/views/canvas.js',
  './js/views/watch.js',
  './js/lookup.js',
  './js/watch-model.js',
  './js/canvas-model.js',
  './js/views/youtube.js',
  './js/views/video-side.js',
  './js/views/business.js',
  './js/views/music.js',
  './js/views/music-room.js',
  './js/views/music-library.js',
  './js/music-model.js',
  './js/id3.js',
  './js/views/grades.js',
  './js/views/unf.js',
  './js/views/unf-edit.js',
  './js/views/unf-edit-dw.js',
  './js/views/unf-edit-sch.js',
  './js/views/unf-edit-months.js',
  './js/views/unf-edit-sync.js',
  './js/views/unf-grades.js',
  './js/views/unf-degree.js',
  './js/views/unf-schedule.js',
  './js/unf-dw.js',
  './js/unf.js',
  './js/unf-gpa.js',
  './js/unf-import.js',
  './js/unf-sync.js',
  './js/sync-gh.js',
  './js/media-store.js',
  './js/media-fetch.js',
  './js/sync-model.js',
  './js/sync.js',
  './js/sync-run.js',
  './js/sync-panel.js',
  './js/unf-dashboard.js',
  './js/unf-terms.js',
  './m/',
  './m/index.html',
  './m/manifest.webmanifest',
  './m/app.js',
  './m/today.js',
  './m/timer.js',
  './m/voice.js',
  './m/stats.js',
  './m/templates.js',
  './css/phone.css',
  './css/timer.css',
  './js/events.js',
  './js/timing.js',
  './js/quests.js',
  './js/event-store.js',
  './js/events-sync.js',
  './js/watch-run.js',
  './js/timer-run.js',
  './js/stopwatch-bar.js',
  './js/sync-kv.js',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' skips the browser's HTTP cache (GitHub Pages says max-age=600), so a new version never caches old files
  e.waitUntil(caches.open(APP_CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== APP_CACHE && k !== FONT_CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function staleWhileRevalidate(cacheName, request, fallbackUrl) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request, { ignoreSearch: true })
    || (fallbackUrl && await cache.match(fallbackUrl));
  const fresh = fetch(cacheName === APP_CACHE && request.mode !== 'navigate' ? new Request(request, { cache: 'no-cache' }) : request).then((res) => {
    if (res && (res.ok || res.type === 'opaque')) cache.put(request, res.clone());
    return res;
  }).catch(() => null);
  return cached || (await fresh) || new Response('Offline', { status: 503 });
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin === self.location.origin) {
    e.respondWith(staleWhileRevalidate(APP_CACHE, request, request.mode === 'navigate' ? './index.html' : null));
  } else if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(staleWhileRevalidate(FONT_CACHE, request));
  }
  // Everything else (GitHub, Spotify) goes straight to the network.
});
