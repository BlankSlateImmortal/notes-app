# Vaults (working name)

A personal notes app. Notes live in vaults, and each vault has its own room
(look and tools). It works offline and installs like an app (PWA).

No build step: plain HTML, CSS and JavaScript modules. GitHub Pages can serve
the folder as it is.

## Run it locally

    python3 -m http.server 8765 --bind 127.0.0.1

Open http://127.0.0.1:8765/. Use `127.0.0.1`, not `localhost`: Spotify only
accepts the loopback IP as a redirect address.

## School (UNF folder)

The School folder holds four papers: **Canvas** (a grades dashboard built from the same record, plus assignments from a
Canvas import), then **Grades**, **Schedule** and **Degree Evaluation**, look-alikes of your UNF pages,
typed in by hand and kept on this device only (never sent to GitHub sync, since the repo is public):

- **Degree Evaluation:** the Degree Works Student View, with the requirement blocks.
- **View Grades:** the UNF portal table, with the GPA summary and search.
- **Schedule:** the week grid of blue class cards.
- **Edit:** terms and courses, Degree Works, the schedule, and prospective grades by month.
  Prospective grades never change an official grade until you press "Make official".

GPA numbers follow UNF's scale (A- = 3.7, B+ = 3.3). Format references: `docs/plans/school-views-spec.md`.

- **Sync & files** (Edit → Sync & files): phone + laptop sync through a separate **private** GitHub repo (one file, `unf.json`)
  with a fine-grained token limited to that repo. Pull on open, push a few seconds after an edit, newest copy wins, and the
  copy a pull replaced can be put back. Also: the repeated-course rule (grade forgiveness), and import / export of a data file
  (kept outside this repo). Requirement rows can follow a course code (`linkCode`) or a credit rule (`rule`).

## The rooms

| Vault | Look | Tools |
|---|---|---|
| Drawer (home) | card-catalog drawer, a folder tab per vault | search every vault, quick note, new vault, recent notes |
| Writing (+ TV shows, Movies, new vaults) | 1-bit pixel windows | rich text, images, voice memos, send to another vault |
| YouTube | peach + cream retro windows | idea → script → film → edit → posted pipeline, thumbnail, voice memo, progress, upload countdown |
| Business | grey grid paper, mono | entries with notes, Money/Want/Time verdict, plan checklist, links, map view |
| Music | dark recording session | songs (BPM, key, structure, hummed demos, lyrics), playlists, bounce to Spotify, stages mixer |

## The cabinet home

The home is a 3D filing cabinet (`js/cabinet/`). Click a folder to pull it up and see a
preview of the vault; click the preview to zoom into the vault; Escape or Back puts it
back. Arrow keys, Space and Enter work too, and a finger can drag along the tabs on a phone.
A folder that holds other vaults (School, Writing) opens as a file: swipe the papers
sideways (or use ←/→) to leaf through, and press "Open …" to go into the one in front.

The controls live on the cabinet: the drawer's "VAULTS" label opens search, the notepad on
the lid makes a quick note, and the SOUND plate above the drawer switches sound on and off.

- **Sound:** the SOUND plate on the cabinet mutes and unmutes the sounds. Sounds are made
  in the browser (`js/cabinet/sound.js`), so there are no files to download, they never
  play before your first tap, and they stop while the tab is hidden.
- **Turning animations off:** the cabinet is replaced by the plain drawer when your device
  asks for reduced motion (the system "reduce motion" setting), when the browser has no CSS
  3D, or when the `animations` setting is off. That setting has no button yet; to set it
  from the browser's developer console, run
  `(await import('/js/store.js')).setSetting('animations', false)` and reload.
- **Offline:** the cabinet images, clips and scripts are in `sw.js`'s `SHELL`, so the home
  works with no connection after one online visit.
- **GPA tests:** `node --test tests/unf-gpa.test.mjs` checks the School GPA math (made-up data).
- **Tests:** `node tools/cabinet/test.mjs` runs the headless checks (needs `chromium` and
  Node 22 or later). Add `keyboard` or another word after it to run only matching checks.

## Where things are stored

Everything is kept on the device in IndexedDB (notes, images, audio,
settings). Every change is also written to an `outbox` store, ready for
GitHub sync, which is not built yet. Until then, notes exist only in the
browser they were written in.

`sw.js` caches the app and fonts so it opens with no connection. When you
change a file, add it to `SHELL` in `sw.js` if it is new, and bump `VERSION`
so installed copies pick up the change.

## Sync (phone + laptop)

Every vault syncs through a **private** GitHub repo (for example `notes-data`), so the same notes, pictures and recordings appear on each device.
Set it up once per device: the SYNC tag on the cabinet lid (or the status line under the title) → paste the repo as `owner/name` and a
fine-grained token with Contents read/write on that repo only → Connect.

- **What syncs:** notes (title, text, pictures, recordings, vault moves and deletes), the vault list, and attachments.
- **How it merges:** note by note. If the same note was edited on both devices, the newer one wins and the older one is kept as a
  new "(other version)" note, so nothing is lost. A pull keeps the replaced versions for the last 5 runs (Undo in the Sync sheet).
- **When:** on open, when back online, and a few seconds after an edit. Changes made offline wait in the queue.
- **What never syncs:** the Spotify settings and tokens, layout and sound settings, and the School data (grades and transcript
  use their own private file, in the same repo). The app refuses to sync to a public repo.

## Spotify

Music → playlist → SET UP SPOTIFY. Make a free app at
developer.spotify.com, add the address shown as a Redirect URI, and paste the
Client ID. Offline bounces wait in a queue and send when you reconnect.

## Files

- `js/app.js`: address → room, theme, service worker, Spotify return
- `js/store.js` / `js/db.js`: vaults, notes, attachments, settings, outbox
- `js/editor.js`: shared rich-text editor (autosave, images, cleaning pasted HTML)
- `js/recorder.js`: voice memos
- `js/spotify.js`: PKCE sign-in, playlist bounce, offline queue
- `js/sync-gh.js`, `js/sync-model.js`, `js/sync.js`, `js/sync-run.js`, `js/sync-panel.js`: whole-app sync (see Sync above)
- `js/views/*.js` + `css/*.css`: one per room
