# Vault scopes: Movies, YouTube, Music — action plan

What each vault is for, as the user described it on 2026-12-01, against what the app does today. Each vault keeps its own look unless
a mockup says otherwise. Nothing here is built yet.

> **`docs/` is public**, like the whole repo. No private notes in examples here.

## Status (2026-12-03)

**17 of 17 steps done (100%).** Picks made (W1 with the tape picture removed, W2, W3 with both voice-actor languages, Y1 with the
corkboard, **M4 turntable** for Music; M1 rejected, M2 and M3 superseded by M4). Built: Writing room + canvas, TV/Movies watch lists
with lookup, YouTube production desk with the corkboard, Music library on the turntable with the studio as its own section.
**2.4 Media sync is built** (per-file commits, 100 MB refusal, persistent storage, phone fetch-on-play, storage behind one interface).
Prerequisite done (2026-12-03): the sync ping-pong bug is fixed (see Tweak log). Q4 decided: **fetch on play** on phones. 2.4 is
ready for a Sonnet session.

## Purpose (user, 2026-12-01)

- **Movies (under Writing):** log movies and score them, with a little on what the user thought. Anything bigger is a normal note in
  the Writing vault itself.
- **YouTube:** creative and less restrictive: scripts, recordings, thumbnails, loose ideas.
- **Music:** works like **Spotify**: its own folders for songs, browsed the way Spotify browses, notes on songs the user likes, and
  **import of songs or short clips**.

## Decided (user, 2026-12-01)

1. **Movies:** a **score out of 10** that also sorts the list.
2. **Music imports:** mostly **MP3** files; links too. No video.
3. **Imported media syncs** across devices. The user will pay for storage if it becomes necessary.

## What exists today (checked in the code, 2026-12-01)

- **Movies** and **TV shows** are plain sub-vaults of Writing (`js/store.js`, theme `writing`): ordinary notes, no score.
- **Music** (`js/views/music.js`) is a **songwriting studio** for the user's own songs: lyrics, song structure, hummed demos, stages
  (idea → lyrics → demo → done), plus playlists that bounce to Spotify (`js/spotify.js`, PKCE login). It is not a listening library.
- **YouTube** (`js/views/youtube.js`) is a **fixed pipeline**: every idea sits in a stage (idea → script → film → edit → posted), with a
  script editor, one thumbnail picker and voice memos (only the latest memo gets the player).
- **Sync** already carries attachments (`js/sync.js`, the `blobs` store), but every new file goes into the same single commit as the
  notes, with no size check.

## Notes from the review (Opus, 2026-12-01)

- **Music is the big one.** The request reads as a listening library (songs by other artists, notes on what you like), while today's
  vault is for writing your own songs. The user chose to keep the studio as its own section.
- **Spotify can do more than bounce.** The app already logs in to Spotify. It can import the user's playlists and liked songs as entries
  (title, artist, album art, link) instead of typing them. Full playback inside the app needs Spotify Premium and their Web Playback SDK;
  otherwise Spotify songs open in Spotify and only imported MP3s play in the app.
- **MP3 tags:** read title, artist and cover art from the file (ID3) on import so nothing has to be typed.
- **Storage, honestly:** GitHub refuses single files over 100 MB and asks repos to stay small (about 1–5 GB). Deleting a song does not
  shrink the repo, since git keeps history. Paying GitHub doesn't raise that limit; the paid routes are Git LFS (a different upload API) or
  a storage bucket (Cloudflare R2, Backblaze B2: cents per GB). So: build the media layer so the storage behind it can be swapped later, and
  start on the private `notes-data` repo.
- **Phones:** the browser can evict stored files when space is low. Ask for persistent storage (`navigator.storage.persist()`), show
  what's used, and on a phone download a song's MP3 when it is first played instead of every file up front (Q4).
- **Movies as notes:** store each movie as a note in the Movies vault with `meta: { score, year }`. Sync, merge, search and moving notes
  then work with no new code. TV shows get the same, later.

## Phase 0 — Mockups first (Opus; need the user's picks)

- [x] `Opus` **0.1 Movies:** a scored list (score out of 10, sorted, ties by date watched), add/edit in one line, a short thoughts field,
  a link to a longer Writing note; the empty state. In the Writing look.
- [x] `Opus` **0.2 Music:** a Spotify-style layout (sidebar of folders and playlists, song list with artist, length, the user's note,
  now-playing bar) in a look of its own, with the studio as a separate section; importing an MP3, a link, and a Spotify playlist.
- [x] `Opus` **0.3 YouTube:** a loose-ideas space beside the pipeline (ideas don't need a stage until they become a video), all
  recordings listed, several thumbnails per idea. Shown as a change to today's vault, not a redesign.

## Added 2026-12-03 (user)

The user asked for: an Obsidian-style canvas in Writing for storyboards and short ideas; a livelier Writing and YouTube look (same
themes); TV shows and Movies run like a watch-list site (status, scores, characters and their voice actors), filled in by typing a
title and picking what to keep.

- [x] `Opus` **0.4 Pick round** on W1, W2, W3, Y1, M1 (0.1–0.3 are covered by W3, M1, Y1).
- [x] `Sonnet` **1.4 Lookup:** AniList (anime, characters + voice actors, no key), TVmaze (TV, cast, no key), TMDB (movies, free key
  entered once, kept on the device). Only the typed title is sent. Picked fields are saved into the note's `meta`, so it works offline.
- [x] `Sonnet` **1.5 Canvas:** one canvas = one note in Writing (`meta.kind: 'canvas'`, cards / frames / groups / edges as JSON);
  note cards link to real notes; frames have picture, shot, seconds, line; play as an animatic; send frames to YouTube as beats.
- [x] `Sonnet` **1.6 Writing + YouTube look pass** per W1 / Y1, keeping every existing tool.

### Picks (user, 2026-12-03)

1. Writing room: keep the menu bar (W1 as drawn).
2. Canvas: one canvas per idea (each its own note in Writing).
3. Watch list: status tabs as drawn; show **both** Japanese and English voice actors.
4. Lookup: yes; the titles typed go to AniList / TVmaze / TMDB; a free TMDB key for movies, entered once.
5. YouTube: corkboard for loose ideas as drawn.
6. Music: M1 rejected (colour grading, presentation). M2 drawn: cinematic grade, a still per song with moments as subtitles,
   credits-style details, transport with timecode. Waiting on the verdict.

## Phase 1 — Movies

- [x] `Sonnet` **1.1 Data:** movies as notes with `meta.score` (0.0–10.0, one decimal) and `meta.year`; sort by score, then date.
- [x] `Sonnet` **1.2 UI** per 0.1: add, edit, remove, link to a Writing note.
- [x] `Haiku` **1.3 Tests and a README line.**

## Phase 2 — Music

- [x] `Opus` **2.1 Model:** songs (MP3, link or Spotify entry) in folders and playlists; a song in several playlists; a note per song;
  the songwriting studio stays as its own section.
- [x] `Sonnet` **2.2 Library UI** per 0.2: folders, playlists, search, notes, a player for MP3s, links out for the rest.
- [x] `Sonnet` **2.3 Import:** MP3s with ID3 tags and cover art, links, and Spotify playlists or liked songs through the existing login.
- [x] `Sonnet` **2.4 Media sync:** each large file in its own commit (not with the notes), refuse over 100 MB with a clear message,
  persistent storage request, download-on-play on phones if the user picks it (Q4, parked), storage behind one small interface so a bucket can replace it later.
- [x] `Haiku` **2.5 Tests and a README section.**

## Phase 3 — YouTube

- [x] `Sonnet` **3.1 Loose ideas, all recordings, several thumbnails** per 0.3.
- [x] `Haiku` **3.2 Tests.**

## Answers (user, 2026-12-01)

1. **Music studio stays** as its own section beside the new library.
2. **Music look: unique.** Not a Spotify copy and not just the DAW look reused; the 0.2 mockup proposes something of its own that still
   browses like Spotify.
3. **TV shows:** the same scored list as Movies, built later (after Movies).
4. **Phone storage (every MP3 everywhere vs fetch on play):** **fetch on play** (user, 2026-12-03): a phone downloads a song's MP3
   the first time it is played and keeps it; laptops keep every file.
5. **Movie scores:** one decimal (e.g. 7.3).

## Tweak log

- 2026-12-01: plan drafted from the user's description; the user answered the first three questions (see Decided).
- 2026-12-01: Opus review: checked against the code (Music today is a songwriting studio, YouTube a fixed pipeline, Movies plain notes);
  movies stored as notes with a score instead of a separate store and a 1-to-N rank (that contradicted the out-of-10 decision); added
  Spotify library import, ID3 tags, honest storage limits (paying GitHub doesn't raise them), phone storage, media sync as its own step,
  the ping-pong bug as a prerequisite; corrected the step count; new open questions Q1–Q5.
- 2026-12-01: user answers: studio stays, unique Music look, TV = Movies later, phone storage parked, one-decimal scores.
- 2026-12-03: user added canvas, watch-list TV + Movies with lookup, and a livelier Writing + YouTube; five mockups drawn (W1, W2, W3, Y1, M1).
- 2026-12-03: picks made; M3 (Spotify-style captions) then M4 (turntable) drawn, M4 picked. Built 1.1–1.6 (Writing room + canvas, watch
  lists + lookup), 3.1–3.2 (YouTube desk + corkboard), 2.1–2.3 + 2.5 (Music library: track and crate notes, ID3 import, links, Spotify
  liked songs and playlists, LRCLIB synced lyrics cached in the note, YouTube video, liner notes, moments, moods). 2.4 still open.
- 2026-12-03: ping-pong bug fixed (Opus). Cause: a sync run that pulled a note and then lost the commit race retried with the old saved
  base, so the pulled note looked like a local edit and was pushed back; a lagging ref read (GitHub replica) made it push an OLDER
  version. Fix in js/sync.js and js/sync-kv.js (Epitaph uses it): notes pulled in a run count as synced for its retries, and a branch
  read that is behind the last one seen (GitHub compare) is retried after a pause. Tests reproduce both. The data repo already held the
  laptop version (user's pick); its "(other version)" copy was already deleted. Q4: fetch on play.
- 2026-12-03: 2.4 built (Sonnet). `js/media-store.js` (git store: put = own commit with retry, get; sizes: 1 MB own commit, 100 MB cap) and
  `js/media-fetch.js` (hydrate a stub on first play, persistence request, storage report, fetch-all). `syncAll` sends big files after the
  notes commit, one commit each, a failure only retries that file; files over 100 MB are listed in the run result and kept local. A
  device in lazy mode (phones by default: coarse pointer and narrow screen) stores audio of 1 MB or more as a stub (`remote: true`, no
  bytes); `blobURL` downloads it on first play. Sync sheet: per-device mode, space used, "ask the browser to keep them". Tests:
  tests/media.test.mjs (11) plus 4 headless checks. Not tested against real GitHub or with a real phone: first real MP3 sync is the check.
