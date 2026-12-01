# Whole-app sync — action plan

Every vault (notes, images, audio, custom vaults) syncs between phone and laptop through the **private** repo
`BlankSlateImmortal/notes-data`, using the same token the School/UNF sync already uses. Notes merge **one note at a time**, so
typing on the phone and the laptop while apart never overwrites the other side.

> **`docs/` is public**, like the whole repo. No notes, grades, names or tokens in this file, in tests or in examples. Tests use made-up data.

## Status (2026-12-01)

**6 of 10 steps done (60%). Phase 1 (engine) complete; 2.1 + 2.2 done (SYNC tag on the lid, header status line, sheet; the pending count is true again because the outbox clears).** Next: step 2.3 (Sonnet).

## What the user asked for

- Whole-app sync: every vault, including images and audio, through the private repo with the one token. Notes merged note by note,
  not whole-file newest-wins.
- Works offline first: IndexedDB stays the main copy; sync only runs when there is a connection.
- School/UNF keeps its own file (`unf.json`, whole-file newest-wins with a backup). It is NOT folded into this.

## Rules that decide the design

1. **Private only.** The app refuses to sync to a repo that is public (`GET /repos/{repo}` must say `private: true`). The Spotify
   client id, tokens and PKCE state, the sync token itself, `grades-data`, `unf*` keys, sound/animation/layout settings and the
   cabinet layout are per device and are **never** synced.
2. **One file per note.** `notes/<id>.json` (title, html, text, meta, vaultId, createdAt, updatedAt, deleted, movedFrom, movedAt).
   Deleting is already a tombstone (`deleted: true`), so deletes sync like edits. Vaults: `vaults.json` (merged by id).
3. **Blobs are immutable.** `blobs/<id>.bin` + `blobs/<id>.json` (noteId, kind, name, type, duration, createdAt). They have a uuid and
   never change, so there is nothing to merge: upload when missing remotely, download when missing locally. A deleted blob is a
   removed path.
4. **One commit per sync, through the Git Data API** (ref → blobs → tree → commit → update ref), not one commit per file through the
   contents API. A moved ref (non-fast-forward) just means "someone pushed in between": pull again and retry. Reads use the tree
   listing (`git/trees/<sha>?recursive=1`) and fetch only the files whose sha changed; large files use the raw media type.
5. **Merge rule per note** using the sha each side had at the last sync (`base`): only one side changed → take it. Both changed →
   the newer `updatedAt` wins, and the other version is kept as a new note "<title> (other version)" in the same vault, so nothing
   typed is ever lost.
6. **The outbox shrinks.** After a successful sync the acknowledged outbox rows are removed, so "N changes not yet synced" is true
   again. First sync on a device with an old outbox does a full reconcile (compare everything) and then clears it.
7. **Quiet and cheap.** Sync on app open, when the connection returns, and a few seconds after the last edit (debounced); never
   while typing. The Contents/Git API rate limit (5000/h) is nowhere near.

## Local state

`meta` key `sync-state`: `{ head, files: { path: sha }, lastSyncedAt, lastError }`. The shared config (repo, token) is the existing
`unf-sync` setting (reused, same shape, so the School page and this one are set up once).

## Phase 1 — Engine (no UI)

- [x] `Sonnet` **1.1 Git Data client:** `js/sync-gh.js`: get/update ref, tree listing, create blob/tree/commit, raw file read, repo
  privacy check, friendly errors (reuse `explain`). Plain functions over `fetch`, injectable for tests.
- [x] `Sonnet` **1.2 Pack / unpack:** `js/sync-model.js`: turn notes, vaults and blobs into repo files and back; the merge rule from
  rule 5 as a pure function `mergeNote(base, local, remote)`; vault union. Node tests with made-up data: one-sided edits, both-sided
  conflict (copy made), delete vs edit, moved note, vault added on each side.
- [x] `Sonnet` **1.3 Sync run:** `js/sync.js`: `syncAll()` = pull changes → merge → write local → build one commit → push → retry on
  moved ref → save `sync-state` → clear acknowledged outbox rows. Returns a summary (`{ pulled, pushed, conflicts }`). Fake-GitHub
  test (an in-memory repo implementing the same calls) covering two devices going out of step and back, a conflict, a deleted
  blob, an offline run (no-op) and a public repo (refused).
- [x] `Sonnet` **1.4 Triggers:** on open, on `online`, debounced after outbox changes, one run at a time, status events on the
  store `bus` (`sync`: idle | running | error | offline).

## Phase 2 — Where the user sees it

- [x] `Sonnet` **2.1 Sync setup/status panel:** one place for repo + token + "Sync now" + last synced/last problem + the same
  token instructions, reachable from the cabinet (a small plate, not a new page) and linked from School → Edit → Sync & files so
  the two share the setup. Replaces the music room's static "ALL CHANGES SAVED" text with the real state.
- [x] `Sonnet` **2.2 Pending count:** `pendingCount()` shows the true number again, cabinet + Music read it (already wired).
- [ ] `Sonnet` **2.3 Attachment download policy:** images/audio download in the background after notes; show progress; keep
  everything for offline. (Lazy-by-vault is a later option if the phone fills up.)

## Phase 3 — Safety and close

- [ ] `Sonnet` **3.1 Backup before pull:** before a pull changes local notes, keep one rolling `sync-backup` (ids + previous
  versions of every note it replaces) so a bad merge can be undone from the panel.
- [ ] `Sonnet` **3.2 First-device seeding:** connecting a second device that already holds notes: show what will merge and run
  the full reconcile; same-id notes cannot collide (uuids), so this is union + rule 5.
- [ ] `Haiku` **4.1 Close:** add the new files to the `sw.js` cache list and bump the version, a README "Sync" section (what syncs,
  what never does), tick this plan, update the Status line.

## Which model

| Model | Steps | Why |
|---|---|---|
| Sonnet | 1.1–1.4, 2.1–2.3, 3.1, 3.2 | Plumbing and merge logic, tests decide correctness. |
| Haiku | 4.1 | Mechanical list/version/README edits. |
| Opus | none | No taste/visual work beyond reusing the existing panel look. (Escalate 2.1 only if the cabinet plate looks off.) |

Run order: all Sonnet steps in one session (1.1 → 3.2), then Haiku 4.1. Each finished step is committed on its own (never pushed:
the user pushes).

## Open questions (not blocking)

- Image/audio size: a phone full of recordings could be large. 2.3 starts with "download everything" and revisits only if the user
  feels it.
- Vault deletion/rename does not exist in the app yet, so `vaults.json` only needs union; revisit if those are added.
