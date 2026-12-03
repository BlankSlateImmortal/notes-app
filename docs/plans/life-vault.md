# Life vault: the daily tracker, moved in and mostly automatic — action plan

Brings the user's claude.ai tracker ("Daily Log & Life Plan", the pinned one) into Vaults as its own vault, drops the Claude-only
features, and adds **automatic time tracking** so work is recorded without logging it by hand.

> **`docs/` is public**, like the whole repo. Weight, money and tax figures are private: they live on the device and sync only to the
> private `notes-data` repo, never the public app repo, never in examples here.

## Decided 2026-12-03 (user)

- The tracker is its **own orbit, "Life"**, and it is the core the others draw from, so its ring is **always the innermost**
  (pinned, never ranked by activity). Clicking it opens **an old CRT TV computer**, not a cabinet. It feeds the other orbits the way
  Writing pushes into YouTube.
- School's **Edit** page (terms, courses, Degree Works, sync) moves **inside the tracker**, in whatever form it takes, so the feature
  stays hidden. Until the tracker exists it stays in School's file (which is behind Lies' code anyway).
- Step 0.1's mockup is now the CRT computer (Opus), in the space home's black-and-white look.
- 0.1 mockup published 2026-12-03 (board 9.0 H3 on the space-home canvas): line-art CRT TV; power-on beam; channel knob +
  list (00 Today, 01 Food, 02 Training, 03 Money, 04 Practice); static between channels; a prompt that tunes by name; one channel
  off the dial (School's Edit) reached only by a typed command; phosphor white/amber/green.
- 2026-12-03 verdict: screens and all three phosphor colours kept (so the colour stays a choice); the realistic TV frame rejected.
  Board 9.1 H3b offers stylised frames around the same screens: Slab, Glass, Terminal. Awaiting the pick.
- 2026-12-03: **Glass** frame picked. The user asked that Life show **everything** the pinned tracker shows, tab for tab, and that the
  Action Planner draw from the other orbits instead of copying them. Board 9.2 H3c (space-home canvas) is the full draft: channels =
  the tracker's tabs, each with teletext-style pages (type a page number, a channel, or an entry like `meal …` / `weight …` /
  `spent …`), plus a "fed by" panel per channel. Awaiting the user's verdict.

## Pages (board 9.2, the full inventory of the pinned tracker)

- **000 Today:** one line per channel plus today's auto-tracked time.
- **Food 101–104:** calories and protein today vs targets with amount left, add meal, log weight · recent meals · trends (calories per
  day with target line, weight) · by day (date, calories, protein, weight).
- **Workout 201–204:** log (V-Taper / Calisthenics switch, Rx, last time, sets as you type; holds in seconds) · Cindy (pull/push/squat,
  true sets, total sets, sets-per-day chart) · lift history (chart + table per exercise) · sessions.
- **Money 301–306:** overview (countdown with live clock, six cash-flow figures) · three goals + $1M estimate · ledger month summary
  (six figures, streams table, 6-month income vs spending) · spending by category vs budgets + transactions + quick add + CSV · tax
  year · housing.
- **Action 401–406:** skill hours (YouTube: Script Writing, Recording, Editing; Blender: Modeling / 3D, Animation; 10,000 h each) ·
  videos from the YouTube orbit · one video (time per stage, title history, thumbnail versions, concept/channel/characters) · ideas
  you keep playing with (by concept: ideas, posted, scrapped, avg hours; characters; channels) · channel stats (later) · Blender sessions.

## Links (what feeds what)

- **Action ← Hobbies · YouTube:** script time, stage changes, scrapped ideas, every title change, every thumbnail version, concept /
  channel / characters tags. **← Hobbies · Writing:** pieces pushed into YouTube. **← laptop helper:** editing time per `~/YouTube`
  folder, focused Blender time. **← YouTube channel (later):** views and likes per posted video, set against the hours it took.
- **Money ← Work · Business:** profit and costs. **← Hobbies · YouTube:** AdSense / sponsor income once logged.
- **Food, Workout:** fed by what you enter; they only link to each other (bodyweight, protein).

## New steps the links need (added 2026-12-03)

- [x] `Sonnet` **2.6 YouTube orbit history:** keep a log on each video: stage changes with times, a **Scrapped** stage, title
  history, thumbnail versions (keep old ones), and concept / channel / characters fields (the planner's lists: Experiment/Challenges,
  Novelty, Satire & Comedy, Essay; Scribbles, Anovelty, LostInThoughtMindAdrift; Nov, UTLDC, Mute, BD).
- [x] `Sonnet` **2.7 Action pages read it:** 402–404 built from that log plus the tracked sessions (3.1, 3.2); no copying.
- [ ] `Opus` **5.1 Connect the YouTube channel (later):** read-only YouTube Data/Analytics access for views and likes per video;
  page 405 plots them against hours spent. Needs the user's go-ahead and a Google sign-in.


## Status (2026-12-03)

**15 of 19 steps done (79%)** (4.1 dropped). Left: 4.2 (tests + README for the whole vault) and 5.1 (YouTube channel, later). Built 2026-12-03: Life is the core orbit and opens the Glass CRT (board 9.2 H3c) at `#/life[/<page>]`,
with all 21 pages of the pinned tracker (000, 101–104, 201–204, 301–306, 401–406) on real entries, the prompt (page numbers, channels,
`meal`, `weight`, quick-add money phrases, `log`, `set`, `budget`), and School's Edit off the dial behind the Lies code. The YouTube
orbit now keeps each video's stage log (with a Scrapped stage), title history, thumbnail versions, script time (typing, 5-minute idle
gaps left out) and concept / channel / characters; pages 402–404 read them. Code: `js/life/` (defs, data, pages), `js/views/life.js`,
`css/life.css`. 2026-12-03 (later): **0.2, 1.1 and 1.2 built.** The pinned tracker has a "Download all my data (JSON)" button (the user presses it once);
Life syncs to `life.json` entry by entry (`js/life/sync.js`, `entries.js`); type `import` in Life for the preview-then-write import (`js/life/import.js`, page 900).
Still to do by hand: press the tracker's button, import the file on the laptop, sync. Next: 4.1 phone switch, then Phase 3 (laptop helper), 4.2 tests and README. The sync ping-pong bug is fixed (prerequisite for Phase 4).

## Decided (user, 2026-12-01)

1. **Source:** the pinned **Daily Log & Life Plan** (the one in use): Food (meals, weight, trends), Workout (V-Taper / Calisthenics
   programs, Cindy, lift history), Money (Overview with countdown and goals, Ledger, Year, Housing), Action Planner (YouTube and Blender
   skill hours).
2. **Claude features are dropped** (meal photo estimate, Ask Claude, quick-add parsing by Claude). Manual entry stays.
3. **Track without logging:** scripting and editing time should record itself; the YouTube folder is the anchor for what counts as
   YouTube work.
4. **No DaVinci Resolve tracking on this laptop:** Resolve doesn't open on it. Editing time is tracked through the YouTube folder
   instead (see below) until Resolve works or editing happens on another machine.
5. **Sync roles:** the **laptop** syncs all the time (takes in and gives out). The **phone** mostly captures data and syncs only when
   the user switches sync on, then switches it off again.

## Placement

A new top-level vault **Life (06)** with four folders, the same way School holds its papers: **Food**, **Training**, **Money**,
**Practice**. Four folders fits the 5-per-cabinet cap of the space home, and as the vault touched every day it sits on the innermost
orbit. Links out, not copies: Practice hours appear as a small counter in the YouTube vault; Business can peek at this month's net.

## How the automatic tracking works

A web page can't see other programs or folders, so tracking has two parts:

- **Inside the app (any device):** the YouTube vault records a **scripting session** while a script is open, the tab is visible and
  the user typed in the last few minutes. Sessions under a minute are dropped; idle gaps over 5 minutes end a session.
- **On the laptop: a small helper** (`tools/tracker/`, a user service that starts at login) **watches the YouTube project folder**. Files
  changing in a project (saves, exports, new recordings) open a session tagged with that project; it ends after a quiet gap. The laptop
  runs Hyprland, which reports the focused window, so later the helper can also count focused time in a named app (Blender, or Resolve
  if it starts working) without changing the design. Sessions go into the private `notes-data` repo; the app picks them up on the next
  sync and shows them in Practice, where a session can be relabelled or deleted.

## Phase 0 — Design and getting the data out

- [x] `Opus` **0.1 Mockup:** the Life vault in a look of its own (four folders, today's totals, the auto-tracked sessions timeline,
  Money's countdown). Publish and wait for the user's pick.
- [x] `Sonnet` **0.2 Export from the artifact:** add a "Download all my data (JSON)" button to the pinned artifact (it has none) that
  reads every collection and document it stores. The user downloads the file once. Nothing else in the artifact changes.

## Phase 1 — Data

- [x] `Sonnet` **1.1 Model:** one private Life store synced as its own file in `notes-data` (`life.json`, merged per entry like
  `epitaph.json` via `sync-kv.js`), so a meal logged on the phone and a session from the laptop never overwrite each other.
- [x] `Sonnet` **1.2 Import** the artifact's JSON from 0.2, with a preview of counts (meals, weights, workouts, transactions, hours)
  before writing; safe to re-run.

## Phase 2 — The four folders (port, minus Claude)

- [x] `Sonnet` **2.1 Food:** calorie/protein totals and targets, add meal (manual), weight, trends, by-day table.
- [x] `Sonnet` **2.2 Training:** programs (V-Taper, Calisthenics) with set-by-set logging, Cindy, lift history, sessions.
- [x] `Sonnet` **2.3 Money:** Overview (countdown, cash flow, three goals, $1M estimate), Ledger (quick-add with the same plain phrases,
  parsed in code), Year, Housing; CSV export.
- [x] `Sonnet` **2.4 Practice:** skill hours (YouTube, Blender) from manual entries plus the tracked sessions.
- [x] `Opus` **2.5 Fidelity and look pass** against the 0.1 pick.

## Phase 3 — Automatic tracking

- [x] `Sonnet` **3.1 In-app scripting sessions** in the YouTube vault (rules above), saved to Life → Practice.
- [x] `Sonnet` **3.2 Laptop helper:** `tools/tracker/` (a) watches `~/YouTube`, grouping file activity into sessions per project subfolder
  with a quiet-gap rule, and (b) reads Hyprland's focus events to record focused, non-idle **Blender** time. Writes sessions to
  `notes-data` with the same token the app uses (kept outside the repo). No Resolve tracking.
- [x] `Haiku` **3.3 Autostart:** a systemd user unit, plus install/uninstall notes in the README.
- [x] `Sonnet` **3.4 Review in Practice:** tracked sessions listed by day, relabel, merge, delete; totals feed the skill hours.

## Phase 4 — Sync roles

- [-] `Sonnet` **4.1 Phone switch (DROPPED 2026-12-03 by the user: Life and notes now merge entry by entry, so the phone can sync all the time):** a clear Sync on/off switch on the phone, plus "Sync once" (syncs, then turns itself off). The laptop
  keeps auto-sync. Needs the ping-pong bug fixed first.
- [ ] `Haiku` **4.2 Tests and README section** for the whole vault.

## Answers (user, 2026-12-01)

1. **YouTube folder:** a new, empty **`~/YouTube`** (created 2026-12-01). One subfolder per video project; the helper tags sessions
   with the subfolder's name. Raw clips and exports for a video go in its subfolder so editing work shows up.
2. **Scripts are written in the app's YouTube vault**, so scripting time comes from the in-app sessions (3.1), not the folder.
3. **Blender counts automatically:** focused, non-idle Blender time goes to Practice → Blender.

## Tweak log

- 2026-12-01: plan drafted from the user's answers (pinned tracker, no Claude features, automatic tracking, phone sync switch).
- 2026-12-01: no DaVinci Resolve tracking on this laptop (it won't open); editing time comes from the YouTube folder watcher.
- 2026-12-01: answers: new `~/YouTube` folder (one subfolder per video), scripts written in the app's YouTube vault, Blender tracked automatically.
- 2026-12-03: 0.2/1.1/1.2 built (Sonnet). 0.2: button added to the pinned artifact (reads what the page already holds; saves through its
  `downloads` capability as `daily-log-life-plan-<date>.json`, version 1: meals, weights, workouts, cindy, skillSessions, settings{targets,
  lifePlan, taxTracker, housing}). 1.1: `life.json` through `sync-kv.js` with one key per entry (`meals/<id>`, `weights/<date>`, `tx/<id>` ...)
  plus `targets`, `plan`, `taxcfg`; tombstones for deletes; untouched default settings never overwrite the repo's; Life saves ask the sync runner
  to run; a pull refreshes an open Life screen. 1.2: parse, normalise (unreadable entries counted, not dropped silently), preview counts, write
  only entries not already here, settings only while still default (or on request). Tests: tests/life-sync.test.mjs (11) + 5 headless checks.
  Field names of the tracker's weights and meals docs were taken from Life's own model; the importer accepts `lb` or `weight` and reports anything
  unreadable, so the first real file is the check.
- 2026-12-03: 4.1 dropped (user: "we don't need the sync button if the files don't rewrite each other"). 3.2 + 3.3 built (Sonnet; 3.3 was tagged Haiku,
  it was a few small files). `tools/tracker/`: core.mjs (file sessions: gap 10 min, +2 min tail, lone touch dropped, noise filtered; Blender: focused AND
  active, cursor polled every 5 s while focused, idle limit 3 min, alt-tab gap 5 min), push.mjs (one file, `tracker/<host>.json`, retried, never drops
  sessions already in the repo), tracker.mjs (setup / run / status; fs.watch recursive; Hyprland socket2 events found by scanning the runtime dir so it
  works under systemd), a systemd user unit with install.sh / uninstall.sh, README. Token in ~/.config/vaults-tracker (mode 600), never in the repo.
  Tests: tests/tracker.test.mjs (12) and a real smoke run against a scratch folder. Not verified live: the Blender focus path (needs a real Blender
  window) and the install (needs the token). Session shape: { id, source: files|blender, skill: editing|modeling, project, file?, date, start, end, minutes }.
- 2026-12-03: 3.4 built (Sonnet). `js/life/tracked.js` (pure: newSessions, relabel, hide, restoreAll, mergeUp, hours, byDay); `tracked` is a Life collection
  (entries.js SPECS, data.js KEYS) so edits sync per entry; `pullTracker` in js/life/sync.js copies new sessions from every `tracker/*.json` into Life after the
  Life sync, and never re-adds a session that is hidden or edited here. P407 TRACKED SESSIONS (Action channel, now 7 pages): by day, relabel skill / project,
  MERGE (into the previous session of the same kind and day), delete = hide, UNDELETE, older days. P406 also lists tracked Blender sessions; `skillHours`
  (P000, P401) adds the visible tracked minutes by skill. Tests: tests/life-tracked.test.mjs (7) + 5 headless checks (211 total).
