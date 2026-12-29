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
| Writing (+ new vaults) | 1-bit pixel windows with a menu bar | rich text, headings, images, voice memos, links between notes, outline, tags, word goal, send to another vault; **canvases** (one per idea): text, stickies, checklists, note cards, images, storyboard frames, groups and arrows, played as an animatic or sent to YouTube as beats |
| TV shows, Movies | Dark, Hobbies purple, on the shared parts (board W3) | status tabs, scores to one decimal, episodes, dates, rewatches, thoughts, characters with Japanese + English voice actors; look up a title on AniList, TVmaze or TMDB (free key, typed once) and keep only the fields you tick |
| YouTube | peach + cream retro windows, film-strip pipeline | idea → script → film → edit → posted (or scrapped) stepper, history per video for Life, beats from bold words, thumbnail versions, every recording, progress meters, upload countdown, a corkboard of loose ideas that need no stage until they become a video |
| Business | Dark, Business yellow, on the shared parts (no board yet) | entries with notes, Money/Want/Time verdict, plan checklist, links, map view |
| Music · Library | the turntable: flat black, white, red | the crate is a record, a groove per song, the needle follows what's playing; MP3s play here (tags and cover read from the file, 100 MB max), Spotify songs and links open out; synced lyrics from LRCLIB (saved for offline) or pasted, the music video from a YouTube link, liner notes, moments, moods, crates; import MP3s, links, Spotify liked songs and playlists |
| Music · Studio | dark recording session | your own songs (BPM, key, structure, hummed demos, lyrics), playlists, bounce to Spotify, stages mixer; demos also play on the turntable |
| Life (the core orbit) | the shared look, pure white (board LF2): the header card with the same links on every Life page (TODAY · FOOD ▣ · WORKOUT ▣ · MONEY ▣ · SKILLS · SKILLS + STATS · THE LOG), each section's pages as tabs, the page as one card | the Daily Log + Life Plan tracker as 24 pages: Today, Food, Workout, Money, Skills (with the laptop helper's tracked sessions on P407), Help, Data; the typed line sits behind ⌕ or opens when you start typing (`304`, `food`, `meal oats 520 32`, `weight 180`, `spent 42 on software`); arrows turn pages and sections; Skills reads script time, stages, titles and thumbnails from the YouTube room |

## Time and the phone (Section 2)

- **Event log** (`js/events.js`): an append-only list of small facts (auto-timed visits, stopwatch sessions, tasks, notes). Nothing is edited or deleted, so two devices merge by union and never clash. It is kept in IndexedDB (database version 2, a new store only) and travels in one private file per month, `events-YYYY-MM.json`, in the data repo (`js/events-sync.js`, same engine as Life).
- **Auto timing** (`js/timer-run.js`, `js/timing.js`): key presses, taps and scrolls inside a room count as working there. A gap over 5 minutes is idle and is not counted; visits under 20 seconds are dropped; the sky and cabinets are not timed.
- **Stopwatch** (`js/stopwatch-bar.js`): the card above the goals bar. Pick Script / Edit / Blender / Post / Other, add a line, start. `+ TIME` adds minutes you forgot. A stopwatch session replaces the auto-timed minutes it overlaps in day totals.
- **Phone app** (`m/`, install from `.../m/`, boards P1 + PH_*): six tabs, TODAY · TIMER · VOICE · STATS · ORDERS · ART. It shares the on-device database and sync with the main app; connect the private repo once in the main app (School > Edit > Sync & files) and the phone uses it.
  - TODAY: "review done · tap to reread", today's goals, today's side quests (day, hours, BLOCKS THE DAY, people) and the ones coming up this week; + NEW SIDE QUEST picks a day and a template.
  - TEMPLATES (`#templates`, from the quest sheet): edit mini-goals one by one, tag people from the People log, BLOCKS THE DAY (the planner then books nothing that day), save / delete; a quest typed twice is suggested as a template.
  - TIMER: kinds SCRIPT · EDIT · BLENDER · POST · OTHER · SIDE QUEST; WORKING ON links the time to an open video, writing project or song, so it shows in that item's progress.
  - VOICE: typed or recorded notes with live text where the browser has speech recognition; each shows its length, when, and UNTAGGED.
  - ART: pictures from a folder on the laptop as they change (`tools/art/README.md`): latest first, before / after, kept for offline.
  - STATS: the Saturday numbers, one channel at a time (tracked channels first, Scribbles NONE), last week's numbers in grey, videos under 30 days weekly and older ones monthly; time worked folded underneath.

## The daily review, the level and daily quests (Section 3)

- **Work day** (`js/review/day.js`): work past midnight counts for the day it started. A gap of 3 hours with nothing logged, or
  **END DAY** in the goal bar (press twice), starts a new day. A day you forgot to end closes at its last activity and the review
  says it was auto-closed. Today's goals follow the work day too, so goals set at 11 PM survive midnight.
- **Review popup** (`js/views/review.js`, board R1): opens by itself on the first open of a new work day (once per device), and from
  **REVIEW** in the goal bar. 1 · What's at risk: one calm heads-up (a video behind its plan, a missed post date, a week with more work
  than days) with choices: lock in (it becomes today's first goal), move the live date (the plan works back from it), or I'll handle it.
  2 · What to do today: the planner's work for today, catch-ups, the scheduled send, Saturday's numbers, open tasks, side quests with
  their mini-goals, daily quests. 3 · How the last day went: the day as a strip in order, time per kind of work and room, the goals,
  an optional "what got in the way", what moved forward, and the level (press the line for every reason).
- **Goal bar line** (7.4): while something is at risk, one amber line in the goal bar (HEADS-UP · …, or LOCKED IN · … after you
  choose). No banners, no notifications.
- **Level** (`js/review/score.js`): worked out from the data every time (nothing stored), shown only in the review. Counts what you
  control: focused time (less for each extra hour, measured against your own usual day), tasks, side quests and mini-goals (repeats
  give less), goals, daily quests, videos moving stage, finishing on time (scheduled counts), firsts, records, streaks of working days
  (Sunday never breaks one). Views milestones are a bonus. Nothing ever subtracts. Each level asks for more than the last.
- **Learning week + daily quests** (`js/review/learn.js`): the first 7 days with activity it only watches ("LEARNING · DAY 4 OF 7").
  Then up to three suggestions a day (the planner's most pressing work, a little more than your usual time, Saturday's numbers,
  filing the inbox). ACCEPT turns one into a task for today, flagged as a daily quest.
- **Phone**: the review in three screens with BACK / NEXT (what's at risk and pick one; what to do today with ADD YOUR OWN; how yesterday went with the level), no tab bar; the first open of a new work day goes there, and Today links back to it.
- **The Log** (board DL1; `#/life/log` on the laptop, `#log` on the phone, linked from Life page 401 and Today): the design notes, Q&A rounds, plan and story written after each round, read-only on the phone. Locked with Life (the private-space code). On the laptop, IMPORT THE LOG takes the .md files of the private devlog folder; they become Life entries (`log/…`) and reach the phone through the private sync repo, never this public repo. Search across all of it, WAITING FOR YOU (the newest round's open questions), the changelog (every DONE line), A−/A+ text size, MARK and resume, offline from the device's copy.
- **Main site on a phone**: the header card stacks (title, REC line, its links in one row that scrolls sideways); star pages, rooms and Skills + stats fit a phone screen. The phone app is still the place for quick input.
- `js/review/build.js` is pure (tests in `tests/review.test.mjs`); `js/review/data.js` gathers the data and saves the choices;
  `js/review/run.js` decides when it opens.

## The private space (Section 4)

- **One lock** (your existing code, `js/cabinet/lies.js`): 5 taps on the sky caption, type the code, and the ship flies dark (no beam, no
  title card, `js/private/stealth.js`) into `#/private` (board S1). The doorway has two wings: **School** (unchanged) and **Life**.
  Walking between the private space, School and Life keeps it open; going anywhere else closes it. LEAVE QUIETLY closes it at once.
- **Life behind the lock**: food, workout and money pages (P1xx, P2xx, P3xx) and the import page (P900) show UNLOCK until the code is
  typed (at Life's prompt or with the button). Life's Today page hides their numbers while locked. Skill hours, videos and help stay open.
- **Life trimmed** (9.2): the ledger (P303) and tax year (P305) are off the money menu. Nothing was deleted; type 303 or 305 at the prompt.
- **People log** (9.4, `js/private/people.js`): friends with a birthday (typed as Jul 14, 7/14 or 2001-07-14), notes and gifts received;
  upcoming birthdays, birthdays by month. Stored as the Life collection `people`, so it syncs entry by entry to the private data repo.
- **Full review log** (9.3, `#/private/log`): every work day, newest first: time strip, time per kind, goals, what got in the way,
  what moved, what was earned.
- **Birthdays in the review**: shown as "A BIRTHDAY IN 3 DAYS" without the name; with the lock open the popup names them.

## The YouTube star page, matched to board Y2

- **Layout**: cabinets and the picked cabinet's plate on the left, the week as a full-height column on the right (stacks below 1100 px).
- **Cabinets** say "2 OF 4 IN PROGRESS · 14 POSTED"; the nearest-the-star badge carries the recent average views (Nº1 · 1.6K).
- **Plate**: each video's line ("310 / 1K · EDIT DAY 2 OF 3 · LIVE FRI"), empty slots as "+ NEW VIDEO · SLOT 3", the cabinet's recent average.
- **Along the bottom**: + NEW CABINET, IDEAS TRAY · N UNFILED, ROOM · N POSTED (opens the YouTube room).
- **This week** (`weekLanes`, `weekLoad`, `windowToday` in js/stars/planner.js; `progressOf`, `priorityOf` in js/stars/yt-view.js): one
  lane per planned video (SCRIPT, EDIT · DAY 1–3, EDIT + SEND, LIVE), in-progress videos with no post date as a hatched PLAN IT lane, an
  ADMIN lane (side quests, Saturday STATS, Sunday REST); the capacity check counts only work still to do; debt and side quests;
  MOVE A POST DATE and + PLAN A VIDEO open a small date form; PRIORITY names the one thing to do first. On Sunday it shows the coming week.

## Writing and Business star pages (boards WR1; Business borrows the look)

- Every cabinet star now uses the board scene: its own glowing star, four tilted orbits, discs with labels, the floating plate.
- **Writing**: cabinets rank by words written in the last 30 days (closer = more), Nº1 shows its count (840 W). Rings fill against
  each project's own word goal (1K when none). Pips read IDEA · DRAFT 1 · DRAFT 2 · EDIT. Right column: words written per day with a
  dashed daily-goal line (500, press it to change), this week / last week, goal days hit, no streaks; the voice-note inbox with FILE INTO
  (a new project in that cabinet, or the YouTube ideas tray); START STOPWATCH · WRITING; + NEW NOTE; PRIORITY.
- **Words history**: `js/stars/word-log.js` logs a writing note's word count as a `words` event a few seconds after you stop typing
  (at most every 10 minutes while you keep going). `wordsWritten()` in js/events.js turns the log into words per day; deleting never
  subtracts, and notes written before this existed start counting from their first log.
- **Business**: the same scene and plate, no right column.

## Music star (board MU1; user, 2026-12-06: Music is its own star)

- Music moved out of Hobbies into its own star (Nº04, cyan, top centre of the sky). Hobbies (Nº05, now purple) keeps Fitness, TV shows, Movies.
- Song cabinets: Singles (default), EP 01, Covers, plus your own. Every song is a moon; it opens in the studio (the music room).
- Ring fill = song stage (IDEA 25 · LYRICS 50 · DEMO 75 · DONE 100); the pips set the stage. Stage changes are logged on the song (`meta.log`).
- Closer = most recently worked on (music has no view count). Right column: studio time this week (music-room focus + stopwatch "Studio"),
  songs moved a stage, phone hummed ideas with FILE INTO (a new song at the idea stage, audio kept), START STOPWATCH · STUDIO, PRIORITY.

## The one look, step one (S12, board UI1)

- Every star page and room has the UI1 header card in its star's colour: flat colour, halftone, five slit lines, the star glyph,
  corner brackets, blinking REC line, title in Unbounded with a colour fringe; the way back and the star switch sit in it.
- Star pages: ◂ SKY, ▣ LIFE and the star buttons are in the card (they still fly). Rooms: ◂ STAR goes back to the room's star,
  and the room's own back link is hidden.
- Each star's Japanese name runs down the right edge (動画 執筆 音楽 事業 趣味 生活).
- `js/shell.js` (card, labels, which screens get one) and `css/ui.css` (card, buttons, chips, tabs, panels with corner ticks, amber
  warning). Rooms keep their own insides for now; they move to the shared parts one by one, against their boards.
- No card: School (unchanged, per the board), the private space (it has its own, board V1), the sky (the map).

## The YouTube room (S12 step 12.2, board Y4)

- `#/v/youtube` is the room: every posted video, newest first, with its numbers (views, likes, comments, impressions, CTR, average
  view duration, % viewed, watch hours). Counts add up across the weeks typed in; rates show the newest week; — = never typed.
- Tabs ALL POSTED / BY CABINET / BY CHANNEL, channel chips filter. A late bloomer gets a red TAKING OFF row. A row opens the video's file.
- Right side: Anovelty (subscribers and watch hours toward 1,000 / 4,000, this week's change, weeks to go at this pace), Mind Adrift,
  Scribbles (portfolio, no metrics), and cabinets by recent average views (the order that sets how close each sits to the star).
- The card: ◂ STAR, THE DESK · N IN PRODUCTION, ENTER THIS WEEK'S STATS (opens the star page on its numbers form).
- The production desk (stage strip, loose ideas, one video's editor) moved to `#/v/youtube/desk`; a video's editor stays at
  `#/v/youtube/<id>`. Both go ◂ ROOM.
- `js/stars/yt-room.js` (pure numbers), `js/views/yt-room.js` (the screen).

## Writing cabinet and project pages (S12 step 12.2, boards WR2 and WR3)

- **Cabinet page** `#/v/writing/cabinet/<cabinet>` (OPEN CABINET on the Writing star): the four project folders (stage chip, words of
  the goal, when edited, from a voice note, linked canvas), + NEW PROJECT for a free slot, the finished shelf, the stages of a
  project, this cabinet's words and writing time in 30 days, words per hour, finished this year with an optional year goal, and the
  new-project form (name, word goal, stage to start at, a new canvas of its own).
- **Project page** `#/v/writing/<id>/project` (a project's title on the star or in a cabinet): the stage rail with when each stage was
  reached, the page (a real editor; B, I, LIST, H), CANVAS / MEMOS / FILES (they open in the desk, where their tools are), word goal
  with today's words and writing time, the outline from the headings, links, SEND TO (YouTube idea with the cargo cutscene, or a new
  song in Music; each keeps a link back), and MOVE TO <next> STAGE / MARK DONE.
- Stages move only by hand (board WR2: nothing advances on its own); a new project starts at IDEA. Each move is logged in meta.wlog.
- Both pages are inside the Writing room, so the room timing counts the writing time. The pixel desk stays the room (board W1).
- `js/stars/wr-model.js` (pure), `js/views/wr-cabinet.js`, `js/views/wr-project.js`.

## Music cabinet, song and sound bank pages (S12 step 12.2, boards MU2, MU3, MU4)

- **Cabinet page** `#/v/music/cabinet/<cabinet>` (OPEN CABINET on the Music star): four song folders (stage, BPM, key, sections
  written, takes, best take), + NEW SONG, the tracklist of done songs in the order you set (REORDER), the stages of a song,
  studio time in 30 days, takes recorded, sections written across the cabinet, BOUNCE (makes or updates the cabinet's playlist
  of done songs and opens it in the studio, where Spotify lives), and the new-song form (blank, or file a loose studio song).
- **Song page** `#/v/music/<id>/song` (a song's title on the star or in a cabinet): stage rail; LYRICS + STRUCTURE (each part
  with its lyrics and EMPTY / WRITING / WRITTEN; add, move, remove parts); DEMOS (takes; MAKE BEST); NOTES; the demo recorder
  (RECORD TAKE, PLAY, LAYER ON TOP plays the best take while you record); progress; details (BPM, key, target length); SEND TO
  a YouTube idea or a Writing note; MOVE TO <next> STAGE by hand; MARK DONE once there is a take.
- Lyrics are the studio's own: a bold `[VERSE 1]` paragraph starts a part. Both screens edit the same words; `meta.written[i]`
  marks part i WRITTEN. Takes recorded while a song is an IDEA are its hummed clips (`meta.hums`).
- **Sound bank** `#/v/music/sounds` (SOUND BANK on the Music star): sounds for videos as `kind: 'sound'` notes in the Music vault.
  VAULT (cards, 8 a page) or LIST, by category (background, intro, outro, sting). The screen follows the one you pick: rights
  (own / free / licensed / claims), USED IN, FROM, MARKS, found ▸ checked ▸ cleared, PLAY, LOOP, ATTACH to a video in
  production (both notes keep the link). A commercial track ("claims") stays amber until you clear it. Add from a file (or drop
  one on the vault), a link, a studio song's best take, or a library mp3. The studio and library do not list sounds.
- `js/stars/mu-model.js`, `js/stars/sb-model.js` (pure), `js/views/mu-cabinet.js`, `js/views/mu-song.js`, `js/views/sound-bank.js`.

## Watch list on the shared parts (S12 step 12.2, board W3)

- `#/v/tv` and `#/v/movies` open one watch list over both vaults: numbers (titles, mean score, episodes, days watched), status
  tabs, ANIME / TV / MOVIE, sort, find. The open title: cover, source line, synopsis, genres, score, status, episodes (+1), dates,
  rewatches, characters with JP / EN voice actors (★ favourites), staff, your thoughts, and the longer write-up in Writing.
- Tap a voice actor (or an actor) to list every role of theirs in your list.
- LOOK UP (AniList / TVmaze / TMDB) now also offers episode length, air dates, staff (director, music), and MAIN characters only
  or all. A movie found on TMDB goes to Movies; anything else to TV shows.
- Days watched = episodes seen plus full rewatches, times the episode length (24 / 42 / 110 min when the lookup gave none).

## YouTube: one video (board Y3), a cabinet + the ideas tray (board Y5)

- A YouTube cabinet is a genre (Horror shorts, Longform anime breakdown) with a default channel and a choice to stay in the
  ranking (no = portfolio). A video's channel is its own field; new or filed videos take the cabinet's default. Videos placed the
  old way (by channel) are pinned to the cabinet they were in, once, so changing a channel never moves a video.
- A video row on the star page opens the video's own page, `#/v/youtube/<id>/video`: the stage rail (press a step to move it),
  Script / Canvas / Recordings / Thumbnails tabs, and the side (this video, progress, deadlines, MARK READY / SCHEDULED / LIVE,
  footage source, the link and the Saturday numbers once it is live). OPEN CABINET still opens the line-art drawer; its folders
  open the same page on that tab. The desk is still at `#/v/youtube/desk`.
- `#/v/youtube/cabinet/<cab>` (CABINET PAGE ▸ on the plate, ◂ BACK TO THE CABINET on a video): the four folders, new videos in
  free slots, the posted shelf, the ideas tray with FILE INTO, NEW CABINET and PLAN A VIDEO (does it fit the week).
- A stopwatch started on a video counts as that video's edit time.

## Skills + stats (board R3, inside Life: `#/life/stats`)

Linked from Life's skill hours page (401). Logic in `js/review/skills.js` (pure, tested); page in `js/views/skills.js`.

- **Five skills, each with its own level** (same curve as the daily review's level): Scripting, Editing, Posting, Writing, Songwriting.
  Time counts toward what you were doing: focus on a video counts by the video's stage at that moment (idea/script → Scripting,
  film/edit → Editing, ready/scheduled → Posting), the Writing room → Writing, the Music room → Songwriting, stopwatch runs by their goal,
  and hours logged in Life (by hand or the laptop helper) → Editing / Scripting. 1 XP a minute, plus: script done 80, ready 100,
  out on time 150 (late 75), long edit day (past 5 H) 50 per extra 20 min, 10 words 1, project finished 300, song lyrics 40 / demo 80 / done 250.
- **Overall** = the five levels added up ÷ 5, rounded. **Rank** from the five added up: D at 10, C 25, B 50, A 80, S 120. Never drops.
- **The plate**: pick a ring to see what raises that skill (last 30 days, 10 dots each), what it is held by now, and the last gains
  (tap one for the reason). **Last 30 days**: hours, videos out, words, songs finished, on-time sends, longest edit day.
- **Blasphemy cards**: 9 milestones, one row per star. Earned when the value reaches the goal; the day is saved in the setting
  `stats:cards`, so a card is never taken back. Locked cards are dashed and fill five seals as you get closer.

## Business room on the shared parts (S12 step 12.2; no Business board yet)

- Same sections as before (the idea log, entry cards with the Money / Want / Time verdict, THIS WEEK, the map of links; one entry
  with notes, verdict, plan, links, orbit / project bar, move, delete), redrawn dark in Business yellow on css/ui.css.
- The header card holds the title and the ways out: ◂ STAR, MAP VIEW / CARDS VIEW, + NEW ENTRY; on an entry, ◂ ALL ENTRIES.
- Delete asks with a second press instead of a browser confirm.

## Cutscenes (Section 5, S11)

- **Cargo box** (`js/cutscene/cargo.js`, board Y6 A): filing an idea from the Unfiled tray into a cabinet, or moving an item to another
  star (the MOVE menus in Writing, YouTube, Music, Business), plays a 2.6 s flight: the route draws in the star's colour, the ship flies
  it, a box swings behind on a tether, and a line lands (FILED · HORROR SHORTS / MOVED · TO YOUTUBE). The data has already moved; a tap or
  any key skips it; reduced motion shows only the line.
- **Stealth flight** (board Y6 B): see the private space above; a thin broken line stands in for the beam.

## The sky (stars, orbits, moons)

The home is a night sky, black and white (`js/stars/`). Each **star** is a part of your life: **Life** at the
centre, then **YouTube**, **Writing**, **Business** and **Hobbies**. A star's **orbits** are the
channels or kinds of work in it (YouTube: Scribbles, Anovelty, LostInThoughtMindAdrift; Writing: Stories, Scripting,
Epitaph; Business: Operations, Clients, Money; Hobbies: Fitness, Music, TV shows, Movies). A **moon** is one item on an
orbit: a video, or a Writing or Business note you made a **project**. A moon opens a **cabinet** of four parts
(YouTube: Script / Canvas / Recordings / Thumbnails; Writing: Draft / Canvas / Notes / Voice; Business: Plan /
Money·Want·Time / Links / Map), and each folder opens the room on that part. A third star, School, is hidden and only
opens with its code; it is not described here.

No data moves: an orbit is read from a note's `meta.channel` (YouTube) or `meta.orbit` (Writing, Business); a project has
`meta.cabinet`. Press a star (or an edge marker) and your ship flies there along a route that avoids the other stars:
charge, flight, landing (a second press or Escape skips it). Inside a star, pick an orbit and a moon in the panel, then
OPEN. `+ ITEM` makes a video or project on the orbit, `+ ORBIT` adds your own, SEARCH, + NOTE, SOUND and the SYNC tag are
at the top. Over an open Writing or Business note a bar sets its orbit and the PROJECT switch.

## A star's own page (Section 1: YouTube, plus Writing and Business)

`#/` opens the last star you were in (YouTube the first time); the sky is the cutscene between stars. A star made of notes (YouTube,
Writing, Business) draws its own page (`js/stars/page.js`, `css/page.css`):

- **Cabinets as rings.** A cabinet is a category you make (`+ CABINET`, RENAME, DELETE; `js/stars/cabinets.js`). Each is a ring of four
  arcs, one per slot: at most four things in progress. An arc fills with words toward 1,000 (a short with no script is empty); a thing
  untouched for 14 days is grey with a STALE tag. A finished thing (YouTube: LIVE; elsewhere: `meta.done`) is shelved at once and leaves
  the ring. The cabinet a note is in is `meta.cab` (`''` = Unfiled on purpose; missing = its old channel / orbit), so nothing was rewritten.
- **The plate** (click a cabinet): the ring, what is inside, a title box for a new video, MOVE per row, and four **stage circles** that
  change as you hover a row (YouTube: IDEA, SCRIPT, EDIT, THUMBNAIL; Writing: IDEA, DRAFT 1, DRAFT 2, EDIT). Click a circle to cycle
  none, half, done; four done moves a video to READY.
- **The shelf** (click the centre star): finished work, and on YouTube each posted video's views, the late-bloomer flag, the
  monetisation bars (Anovelty) and the weekly numbers form. The phone's Stats tab has the same form.
- **Unfiled** tray, a star **switcher** along the top, SKY to leave for the sky.
- **This week** (YouTube): Monday to Saturday, Sunday is rest. Each video with a post date is planned back from it (`js/stars/planner.js`):
  the send is the day before, then the edit, then the script. Short and AMV edit 3 days; a long video script half a day, edit 3.5;
  behind-the-scenes lengths are a guess. One lane: a day that asks for more than a day holds is flagged, and a side quest takes half a
  day. A missed post date becomes a catch-up on the next free day. Durations scale by what tracked time says (needs 2 posted videos).
- **The video room** (`#/v/youtube/<id>`): stages IDEA, SCRIPT, FILM, EDIT, READY, SCHEDULED, LIVE; a side panel with days since start,
  words, frames in the cut, recordings, thumbnails, cabinet, format, post date, the plan, and a plain **source** link to a watch-list
  title or Writing note (`js/views/video-side.js`). Thumbnails: OPEN PIXLR, then drop the exported file on the card.
- **Weekly numbers** are `stat` events (`{video, metric, value, week}`, one per number; the newest for a week wins), so they sync with the
  rest of the event log (`js/stars/stats.js`). A cabinet with 3 or more posted videos is ranked by the average views of its 3 latest and
  sits nearer the star.
- **Tests:** `tests/section1.test.mjs` (cabinets, planner, stats, view) and the "youtube star" headless scenario.
- **Screenshots while building:** `node tools/cabinet/shot.mjs "#/s/youtube" out.png [seed.js] [WxH]`.

### Today's goals (no lock)

Nothing is sealed. Every star, orbit and room is always open. A quiet bar along the bottom keeps **today's goals** in view:
one plain line each (up to 8), tap to tick, × to drop, **+ GOAL** to add. A new day starts empty and the old list is kept
in the device history. Goals are per device for now (`js/goals.js`, `js/goals-bar.js`). The earlier intentions lock (gate,
sealed screens, break-the-seal, free roam) was removed in slice 1; the tag `slice-0` still has it.

**Checklist** (✓ TASKS on the sky): a plain list for things away from the computer (clean the car, rake leaves). Add a task, tick it
by hand, double-click to reword, delete it; done ones can be shown and cleared. It is a Life
collection (`js/life/tasks.js`), so it syncs with the rest of Life. On a phone the tool row is icons, with ORBIT and SOUND behind ⋯.

Inside a moon's cabinet (`js/cabinet/lineart.js`, address `#/m/<star>/<id>`) the cabinet is drawn in white
lines. Point at a folder and a selector frames its tab; click to take it half out, and click again
(or OPEN) to open it. Going back from a room returns to the cabinet. Escape or Back puts a folder back.

- **Sound:** SOUND in the panel mutes and unmutes the sounds. Sounds are made
  in the browser (`js/cabinet/sound.js`), so there are no files to download, they never
  play before your first tap, and they stop while the tab is hidden.
- **Turning animations off:** the sky is replaced by the plain drawer when your device
  asks for reduced motion (the system "reduce motion" setting), when the browser has no CSS
  3D, or when the `animations` setting is off. That setting has no button yet; to set it
  from the browser's developer console, run
  `(await import('/js/store.js')).setSetting('animations', false)` and reload.
- **Offline:** the scripts, styles and animation library (GSAP, in `assets/vendor/`) are in `sw.js`'s `SHELL`, so the home
  works with no connection after one online visit.
- **GPA tests:** `node --test tests/unf-gpa.test.mjs` checks the School GPA math (made-up data).
- **Laptop tracker:** `tools/tracker/` records YouTube-folder work and focused Blender time as sessions in the private data repo; setup, install and uninstall are in `tools/tracker/README.md`.
- **Unit tests:** `node --test tests/*.test.mjs` (stars, goals, routes, canvas frames, GPA, events and time; made-up data).
- **Tests:** `node tools/cabinet/test.mjs` runs the headless checks (needs `chromium` and
  Node 22 or later). Add `keyboard` or another word after it to run only matching checks.

## Where things are stored

Everything is kept on the device in IndexedDB (notes, images, audio,
settings). Life's entries (meals, weigh-ins, workouts, money) are device
settings (`life:*`) and never enter the notes outbox: they sync on their own, as one private file
(`life.json`) in the data repo, one entry per key (see Sync below). Notes changes are written to an
`outbox` store and sent by the sync.

`sw.js` caches the app and fonts so it opens with no connection. When you
change a file, add it to `SHELL` in `sw.js` if it is new, and bump `VERSION`
so installed copies pick up the change.

## Sync (phone + laptop)

Every vault syncs through a **private** GitHub repo (for example `notes-data`), so the same notes, pictures and recordings appear on each device.
Set it up once per device: the SYNC tag on the sky → paste the repo as `owner/name` and a
fine-grained token with Contents read/write on that repo only → Connect.

- **What syncs:** notes (title, text, pictures, recordings, vault moves and deletes), the vault list, and attachments.
- **How it merges:** note by note. If the same note was edited on both devices, the newer one wins and the older one is kept as a
  new "(other version)" note, so nothing is lost. A pull keeps the replaced versions for the last 5 runs (Undo in the Sync sheet).
- **Big songs (MP3s):** each file of 1 MB or more is sent in its **own commit** after the notes, so a slow upload never holds notes
  back and a failed one retries alone. Files **over 100 MB** are not synced (GitHub's limit): the Sync sheet says which, and the
  file stays on that device. The code behind it is one small interface (`js/media-store.js`), so a storage bucket can replace the repo later.
- **Phones fetch on play:** by default a phone keeps a big song only as a stub (title, cover, length) and downloads the file from
  your repo the first time you play it, then keeps it. Computers keep every file. Change it per device in the Sync sheet (Automatic /
  Keep every song here / Fetch when first played). The app also asks the browser to keep its files when space runs low, and the sheet shows
  how much space it uses.
- **When:** on open, when back online, and a few seconds after an edit. Changes made offline wait in the queue.
- **Life** (meals, weigh-ins, workouts, Cindy, skill sessions, the ledger, properties, your targets and plan figures) syncs in its own
  private file, `life.json`, **one entry at a time**: a meal logged on the phone and a session from the laptop never overwrite each
  other. The same entry edited on both devices keeps the newer edit. Deletes travel too. Your phosphor colour and chosen program stay on the device.
  A device that has not touched its plan figures takes the repo's instead of pushing defaults over them.
- **Help:** type `help` at the Life prompt (page 990) for the commands, what tracks itself, where it shows, and how to check the laptop helper.
- **Laptop-tracked time:** the helper's sessions come into Life on the next sync; Life → Action → P407 lists them by day (relabel, merge, delete) and their minutes count in skill hours.
- **Bringing the old tracker in:** in the Daily Log + Life Plan press **Download all my data (JSON)**, then in Life type `import` at
  the prompt (page 900), pick the file, check the counts, and press Import. Entries already here are never touched, so you can run it again.
- **What never syncs:** the Spotify settings and tokens, layout and sound settings, and the School data (grades and transcript
  use their own private file, in the same repo). The app refuses to sync to a public repo.

## Spotify

Music → playlist → SET UP SPOTIFY. Make a free app at
developer.spotify.com, add the address shown as a Redirect URI, and paste the
Client ID. Offline bounces wait in a queue and send when you reconnect.
The Library's IMPORT → SPOTIFY reads liked songs and playlists; if you signed in
before it existed, it asks you to sign in once more for the extra read access.

## Files

- `js/app.js`: address → room, theme, service worker, Spotify return
- `js/store.js` / `js/db.js`: vaults, notes, attachments, settings, outbox
- `js/editor.js`: shared rich-text editor (autosave, images, cleaning pasted HTML)
- `js/recorder.js`: voice memos
- `js/spotify.js`: PKCE sign-in, playlist bounce, offline queue
- `js/sync-gh.js`, `js/sync-model.js`, `js/sync.js`, `js/sync-run.js`, `js/sync-panel.js`: whole-app sync (see Sync above)
- `js/review/*.js`, `js/views/review.js`, `css/review.css`, `m/review.js`: the daily review, level and quests (Section 3)
- `js/private/*.js`, `js/views/private.js`, `css/private.css`: the private space, People log, stealth flight (Section 4)
- `js/views/*.js` + `css/*.css`: one per room
