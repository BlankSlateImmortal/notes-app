# Stars, orbits, cabinets + the intentions gate: plan

Asked for by the user on 2026-12-03. Mockups are on the design board (Vaults, "Stars, orbits and cabinets + the intentions gate" row):
S1 intentions gate, S2 the sky + warp (playable), S3 the warp (calm version, four beats), S4 a video's cabinet with the canvas inside YouTube.
Nothing here is built yet.

> **`docs/` is public**, like the whole repo. No private notes in examples here.

## Status (2026-12-04)

**All 25 steps built** (built with the defaults below for the open questions, which the user had not answered; change any of them and the model is the
one place to edit). The sky, warp, ship, gate, lock, HUD, review, video cabinets, frame status and the Writing and Business orbits are in the app.
Sample titles and timings in the mockups are made up.

Built with these defaults: Life is never sealed; break-the-seal exists (60 s wait, logged skip); "done" is by hand or by a linked canvas whose frames
are all IN CUT; School is a hidden star behind its code, outside the intentions; Epitaph is a room orbit of Writing; untagged Writing notes count as Stories.
Code: `js/stars/` (model, route, sky, data, project), `js/intent/` (model, store, lock, gate, hud), tests in `tests/` and `tools/cabinet/test.mjs`.

## What the user asked for

1. **Intentions gate.** Before the sky opens, ask for 3–5 intentions. Each must be specific, with a window of time ("finish the 5–6 s
   section of a video edit within the next 3 hours"). The list locks the rest of the site: today's list probably leaves only the hobby
   orbit open.
2. **Canvas in YouTube.** The Writing canvas (storyboards, cards, arrows, animatic) is duplicated into YouTube, where it is used most.
   It also makes progress easier to track.
3. **No "unfocused" mode.** The site is only for productivity.
4. **Many stars, each with orbits.** A YouTube star with an orbit per channel; a Writing star with orbits for Stories, Scripting and so
   on; the same for Business. Cabinets stand for the individual items (videos, stories).
5. **Warp animation** between stars. Two drafts were rejected: an anime-edit version (too much) and a calm 1.0 s dim-and-name version ("bad", 2026-12-04). The user's brief now: like the My Hero Academia scene where Midoriya's power is drawn on screen. A **beam shoots from the star you are at to the next star**, **the camera pans to follow the beam's tip**, and it **starts slow and accelerates**. Drawn on boards S2/S3 (3.4 s: charge 28%, beam 44%, land 28%).
6. **Same design.** Only more stars and orbits; the things inside the pages (notes in Writing and so on) open as they do today.

## The new shape

| Level | Is | Today it is | Example |
|---|---|---|---|
| **Star** | a domain | (one star for everything) | YouTube, Writing, Business, Hobbies (new: Fitness, Music, Watch, Skills), Life (the core, always open; fed by every star), School (hidden) |
| **Orbit** | a channel or a kind of work | what is called a "cabinet" (a group of up to 4 vaults) | Scribbles, Anovelty, LostInThoughtMindAdrift · Stories, Scripting · Operations |
| **Moon** | one item on an orbit | a folder (a vault) | one video |
| **Cabinet** | the item's own drawer, four folders (the line-art cabinet, kept) | (the old "cabinet" is the orbit) | a video: Script, Canvas, Recordings, Thumbnails |

Two kinds of orbit:

- **Cabinet orbits** (YouTube channels, Stories, Scripting, Business areas): moons are items; opening one flies into its cabinet (the
  existing line-art cabinet, now holding the four parts of one item).
- **Room orbits** (Music, TV shows, Movies, Epitaph's link): the moon is a shelf that opens the room directly, as today. No cabinet level.

Parts per star (four each, the line-art cabinet already holds four): YouTube = Script · Canvas · Recordings · Thumbnails;
Writing = Draft · Canvas · Notes · Voice; Business = Plan · Money/Want/Time · Links · Map.

**No data move for YouTube.** Videos are already notes with `meta.channel` set to one of the three channels (`js/life/defs.js`), so an
orbit is "a star plus a channel" derived from that tag, and a cabinet is the note. Writing's orbits come from `meta.orbit` (new, default
"Stories"). Sync, search, moving notes and Life's Action page keep working because they only see notes and `meta`.

## How the lock works

- A session = today's list of 3–5 intentions, each `{ text, orbit, windowMins, startedAt, status, link? }`, kept in device settings.
- Each intention names an orbit (picked from a list, so the app knows what to open). **Open** = the orbits the list names, plus **Life**
  (always open: food, workout and money are the core). Everything else is **sealed**: drawn dim on the sky, its rooms refuse to open, its
  notes are left out of search and Recent. Quick note stays, landing in an Inbox rather than a sealed orbit.
- **What counts as specific** (checked at the gate, so a vague line is bounced with a reason): at least 6 words, a verb from a short list
  or a number/range ("5–6 s", "600 words", "frames 7–12"), no vague phrases ("work on", "some", "stuff", "try to"), and a window chosen from
  a picker (within 1 / 2 / 3 / 6 h, or by a clock time) rather than typed.
- **Done** = ticked by hand, or automatically when a linked canvas's frames are all IN CUT (see Phase 4).
- **Session ends** when every intention is done or its window has run out. Then the gate reappears with a short review (done, missed,
  hours) before the next list.
- **Break the seal:** one button on a sealed orbit. It logs the skip on that day's review and waits 60 s. It exists because a hard lock
  with no way out gets the app uninstalled.
- Honest limit: this is a static site on GitHub Pages. The lock is self-discipline in the browser, not security; clearing the browser's
  storage removes it. (Same as Lies, `js/cabinet/lies.js`, which hides without encrypting.)

## What changes, exactly

Sizes are estimates from the current code (about 21,000 lines in the repo, 8,700 in `js/cabinet` + `js/views`).

**Rewritten or heavily changed (about 1,300 existing lines)**

| File | Lines now | What changes |
|---|---|---|
| `js/cabinet/space.js` | 297 | One star becomes many: a sky scene, a star-system scene, the panel lists orbits; warp hook. About 60% rewritten (+250 lines). |
| `js/cabinet/orbit.js` | 107 | `CABINETS`, `groupCabinets`, `placeVault` move to stars → orbits → moons; migration map from old cabinet ids. About 70% rewritten. |
| `js/views/youtube.js` | 464 | One vault with a pipeline becomes cabinets per video; a Canvas folder (mount `canvas.js`); frame statuses; link to an intention. About 250 lines changed. |
| `js/cabinet/lineart.js` | 546 | Its four folders become the four parts of one item instead of four vaults; labels and links from a parts table. About 150 lines changed. |
| `js/app.js` | 157 | Routes `#/s/<star>` and `#/c/<cabinet>`; old `#/c/hobbies` links redirect; the gate and lock check run before every route (same place the Lies check is). About 60 lines. |
| `js/store.js` | 233 | `createVault` and `placeVault` become create-orbit / create-cabinet; `meta.orbit` helper; intentions in settings. About 80 lines. |
| `js/cabinet/model.js` | 113 | Builds stars, orbits, moons for the sky (and a cabinet's parts). About 60 lines. |
| `js/views/writing.js`, `business.js` | 436, 342 | Orbit field on new notes, parts for the cabinet view. About 60 + 40 lines. |
| `js/views/canvas.js` | 521 | Mostly reused as is. Adds per-frame status (drawn / shot / in cut) and the link to an intention. About 80 lines. |
| `js/views/drawer.js` | 238 | The "new folder" sheet becomes "new orbit / new star". About 40 lines. |
| `tests/orbit.test.mjs`, `rooms.test.mjs` | | Updated for the new grouping. |

**New (about 2,200 lines)**

| File | Lines | What |
|---|---|---|
| `js/intent/model.js` | ~220 | Pure: validate an intention, what is open or sealed, session state, review. |
| `js/intent/gate.js` + `css/intent.css` | ~300 + 250 | The gate screen (S1), the review, the break-the-seal wait. |
| `js/intent/lock.js` | ~120 | Route guard, search and Recent filters, Inbox for quick notes. |
| `js/intent/hud.js` | ~150 | The bar along the bottom (time left, chips, sealed list). |
| `js/cabinet/warp.js` + `css/warp.css` | ~250 + 150 | The 3.4 s GSAP beam timeline (S3), reduced-motion path, sound hooks. |
| `tests/intent.test.mjs`, `tests/stars.test.mjs` | ~350 | Specificity rules, windows, lock, grouping, migration. |
| `css/space.css` | +150 | Sky and star-system styles. |

**Not touched:** Music (both sections), TV and Movies, School and UNF pages, Life, sync, media, Spotify, lookups, the service-worker logic
(only the file list and version number). So roughly **6% of the repo is edited and about 10% is new**.

## Plan

Model tags follow the Haiku / Sonnet / Opus split (user preference). Step order: model first, then the gate, then the sky, then YouTube.

### Phase 0: decisions (Opus + user)

- [x] `Opus` **0.1 Picks round** on S1–S4 and the assumptions list on the board (Life never sealed, break-the-seal, "done" rule, School as a
  hidden star, orbit names for Writing and Business).
- [x] `Opus` **0.2 Names:** "cabinet" changes meaning (orbit → one item). Decide the UI words before any code (panel headings, README, routes).

### Phase 1: stars, orbits, cabinets (data first)

- [x] `Opus` **1.1 Model design:** `stars` table (id, name, theme, parts, hidden, kind), orbit = star + `meta.channel` / `meta.orbit`,
  room orbits for Music / TV / Movies / Epitaph. Write it down in this file before building.
- [x] `Sonnet` **1.2 `orbit.js` rewrite** + migration map (old `hobbies`/`work`/`lies` ids → stars) + `store.js` helpers.
- [x] `Sonnet` **1.3 `model.js`** builds the sky data and one cabinet's parts.
- [x] `Haiku` **1.4 Tests** for grouping, migration, new-orbit placement.

### Phase 2: intentions gate and lock

- [x] `Opus` **2.1 Specificity rules + session model** (`js/intent/model.js`): validator, windows, open/sealed, review; the rules written as tests first.
- [x] `Sonnet` **2.2 Gate screen** per S1 (add / remove, reasons shown when a line is bounced, 3–5 count).
- [x] `Sonnet` **2.3 Lock:** route guard in `app.js`, search and Recent filters, Inbox for quick notes, break-the-seal with the 60 s wait and the logged skip.
- [x] `Sonnet` **2.4 HUD bar** along the bottom of the sky and every room (time left, chips, sealed list).
- [x] `Sonnet` **2.5 Session end + review** (done / missed / hours), then back to the gate.
- [x] `Haiku` **2.6 Tests:** vague lines refused, windows expire, sealed rooms refuse, Life always open.

### Phase 3: the sky and the warp

- [x] `Sonnet` **3.1 Sky scene** per S2: stars with their orbits, sealed stars dim, star names, constellation lines; phone layout.
- [x] `Sonnet` **3.2 Star-system scene:** orbits are channels, moons are cabinets, the panel lists orbits and shows the picked cabinet. Each ring keeps its scrolling name on a path (as `space.js` does today, faster when used lately, dim with a ▣ when sealed); the sky view shows plain rings without text.
- [x] `Sonnet` **3.3 Warp** per S3 (beam version): one GSAP timeline, 3.4 s. Charge (camera eases to 2.4x on the star you are at, two rings fall in); beam (jagged line drawn start to tip, glowing head, streak behind it; head, line and camera all on cubic-bezier(.75,0,.9,.6), camera keeps the tip 70 px ahead of centre; two far-speck layers slide at 0.25x and 0.55x for depth); land (ring + flash, target star kicks to 1.7x, camera drives to 7x with a blur, dim, name and a line in the star's colour). Start star = where you are now (Life first); the way back fires the same beam from the star you leave. No speed-line slabs or title slam.
- [x] `Sonnet` **3.4 Warp polish:** reduced-motion crossfade, sound hooks (swell, snap), cancel on a second press, no frame drops on a phone.
- [x] `Haiku` **3.5 Tests** for the timeline's end state (arrives on the right scene, cleans up its layers).

### Phase 4: YouTube canvas and video cabinets

- [x] `Sonnet` **4.1 Cabinet per video:** `youtube.js` opens a video as a cabinet whose folders are Script · Canvas · Recordings · Thumbnails (line-art cabinet fed from a parts table).
- [x] `Sonnet` **4.2 Canvas inside YouTube:** mount `canvas.js` in the Canvas folder; canvases created in Writing keep working, and "send to YouTube" becomes "send to a cabinet".
- [x] `Sonnet` **4.3 Frame status + progress:** drawn → shot → in cut per frame, a progress bar, and the link that completes an intention when its frames are in the cut.
- [x] `Haiku` **4.4 Tests** for frame status, progress, the link to an intention.

### Phase 5: Writing and Business orbits

- [x] `Sonnet` **5.1 Writing orbits** (Stories, Scripting, then the user's own) with parts Draft · Canvas · Notes · Voice; Music / TV / Movies / Epitaph as room orbits.
  Existing notes are never moved: a note with no `meta.orbit` counts as Stories and stays a plain note in the Writing room. An orbit is a filter on
  that room. Only a note the user promotes ("make it a project", `meta.cabinet`) gets a moon and a cabinet, as a loose idea becomes a video in YouTube.
  Canvases stay notes and can be attached to a cabinet's Canvas folder.
- [x] `Sonnet` **5.2 Business orbits** with parts Plan · Money/Want/Time · Links · Map.

### Phase 6: wrap-up

- [x] `Haiku` **6.1 README + this plan's status;** rooms table and "The space home" section reworded for stars.
- [x] `Haiku` **6.2 Service worker:** new files in the shell list and a version bump.

**Counts:** 25 steps: Opus 4, Sonnet 15, Haiku 6. Opus does the decisions and the two rule-bearing designs (data model, specificity);
Sonnet builds; Haiku writes tests and docs. A Fable escalation is only worth it if the warp (3.3) needs several rounds.

## Open questions for the user

1. **Life:** never sealed (the plan's default), or sealable like the rest?
2. **Break the seal:** keep the 60 s wait and logged skip, or no way out at all?
3. **Done:** by hand only, by linked frames only, or both (the plan's default)?
4. **Writing's "Scripting" orbit** overlaps YouTube's Script folder. Keep both, or let Scripting live only inside YouTube?
5. **School** stays hidden as its own star behind the 5-tap code, or becomes an orbit of another star?
6. **Epitaph** (an external link today) becomes a room orbit of the Writing star. OK?
7. **Old, untagged Writing notes** count as Stories, so they are sealed when Stories is sealed. Or should they always stay reachable?

## Update 2026-12-04 (sky board S2 v2)

- **Five stars, Life in the middle.** New star **Hobbies** holds the room orbits Fitness (feeds Life's Workout), Music, Watch (TV, Movies, Anime) and Skills (Blender + editing hours, feed Life's Action). Epitaph becomes an orbit of **Writing** (Stories, Scripting, Epitaph). **Business** gains a **Money** orbit (Income, Expenses, Invoices, Taxes, Profit; Profit and the tax pot sync to Life's Money) next to Operations and Clients. All of these names and numbers are guesses for the user to correct.
- **Life = the stats hub.** Dashed lines run from every star into Life on the sky (Skill hours + ad income from YouTube, words from Writing, profit and costs from Business, workouts and Blender from Hobbies). Inside Life the orbits are its four real pages (Food, Workout, Money, Action), each moon a stat labelled with the star that feeds it.
- **Routes:** every star can fire a beam to every other star, including from inside a star ("fly to"). The intentions gate is off in the board by default; the `sealed` tweak shows it.
- **Warp v2 moves** (for step 3.3): squash-then-swell anticipation, launch ring + recoil, lightning beam with arcs, forks and a glow in the target's colour, camera banks a few degrees, speed lines in the last stretch, one white impact frame, short camera shake, sparks, target rebound.

## Update 2026-12-04 (warp v3: route + references)

- **The beam routes round stars.** `route(A, B)` keeps a keep-out circle (star + its name) round every other star; if the straight line crosses one it builds a smooth Catmull-Rom curve through a waypoint on the far side, nudged out until clear, then resamples to equal steps. With the current layout YouTube↔Business and Writing↔Hobbies bend round Life (34 px clearance, checked for all 20 pairs). The head follows it with CSS `offset-path`; the trail is drawn by dash-offset on a length-1 path; the camera is a dolly that moves the whole sky along the negated route (`offset-path`) inside a zoom/roll wrapper. For step 3.3 this maps to GSAP MotionPath (or the same CSS).
- **Look from the user's references** (notes-ref/cabinet HUDs + GIF, Epitaph animated refs, JJK/Bleach/Chainsaw edit frames in ~/Downloads/YouTube/Img): hairline HUD recording frame, red-topped tag riding the head with a live distance, red/blue RGB-split fringes on the beam, then a flat-colour title card (five slit panels, halftone, vignette, letterbox bars, vertical letter stack, huge Unbounded title with RGB fringes) that slides away over the star. Card colours: YouTube red `#e3102b`, Writing blue `#2437ff`, Business yellow `#ffbe0b`, Hobbies cyan `#18c8ff`, Life white. The sky itself stays black and white.

## Update 2026-12-04 (warp v4: varied routes + Blender beam)

- **Routes vary every press.** A star in the way: over, under or the nearer side, at a random clearance. A clear run: straight, arc, S-curve, loop-the-loop or hook shot. All checked against every star's keep-out ring (400 random flights, 0 clips). The route is chosen once in `fire()` and stored, so re-renders don't change it mid-flight. The tag names it (e.g. UNDER LIFE).
- **Blender beam.** `beam_assets.py` (Blender 5.2, Cycles, emission only, headless, ~25 s) renders a seamless braided 3-strand cable tile, a 12-frame plasma head loop and a 10-frame impact burst. Post-processed to white-on-alpha PNG sheets and uploaded as artifact assets; in CSS the cable is laid in 110 short rotated segments along the route, revealed in step with the beam-tip easing, the head and burst use `steps()` sprite animation. For the real app (step 3.3) ship the same three PNGs from assets/, or swap to a WebGL/canvas trail later.

## Update 2026-12-04 (sky v5: spread out)

- **One star per screen.** The sky is now a ~4000 x 2800 world; stars sit ~1,450 to 1,550 apart (Life in the middle, the four others at the corners). The camera rests centred on the current star, so a screen shows one star, rarely two. Off-screen stars get a marker on the screen edge (name + distance) that flies there when pressed. Far specks are one box-shadow element per parallax layer.
- **Why:** with five stars on one screen the routes had no room and the sky was busy; distance gives loops, S-curves and over/under passes room to read, and the camera ride longer.
- **Cost notes for 3.3:** zoom in the beam scales down for long flights (2.4 down to 1.5) so you still see the world pass; big blur filters removed from the beam (world-sized paths).

## Update 2026-12-04 (the ship)

- **Board S5** (StarsShip): one Blender model, a swept arrowhead (two long barbs, raised spine, dark canopy, two glowing ring engines, white / charcoal / one red). Shaped from the user's cabinet ship references and the LEGO Star Wars arrowhead silhouette, but smooth: bevelled plates and hairline seams, no studs or bricks. Script: `tools/beam-render/ship.py` (Blender 5.2, Cycles, about 2 min headless). Nose points +X so the top-view sprite can ride a motion path with `offset-rotate:auto`.
- **Not wired into the sky yet**: it is on its own board for approval first (candidate: it replaces the plasma head, or follows the beam).

## Update 2026-12-04 (the fleet)

- **Board S6** (StarsFleet): four more ships, each built from ONE of the user's cabinet references and shown beside it: Crescent (spaceship1: blade arms + C-shaped arcs round the engines), Enforcer (spaceship: chunky red body, grey claw wings, 01 mark), Raptor (spaceshp2: black over red, twin long prongs, tall fin, white swooshes), Halo (spaceship4: long white wedge, blue ring engines). Redrawn, not traced. Same rules as the first ship: smooth plates, no poles / cones / small boxes.
- Files: `tools/beam-render/fleet/fleet.py` (`blender -b -P fleet.py -- <crescent|enforcer|raptor|halo> <outdir>`, about 2 min each) and one .blend per ship in the same folder.

## Update 2026-12-04 (fleet: depth maps)

- Halo and Enforcer removed from S6 (and their .blend files from `tools/beam-render/fleet/`). Kept: Crescent and Raptor.
- Depth experiment: Depth Anything V2 small (ONNX, run in a throwaway venv, model not kept in the repo) estimated depth for the Crescent and Raptor references. Two uses: (1) a 3D relief of the reference, depth-displaced grid textured with the original (`relief.py`); (2) the depth's local detail (high-pass, aligned to the ship's plan view by hand) pressed into the polygon ship as bump + real vertex displacement (`DEPTH_DIR=<dir> blender -b -P fleet.py -- crescent|raptor <outdir>`, outputs `*_depth.blend`).
- Findings: the relief works as a study (one side only, edges spiky where depth jumps); on the polygon ships the depth adds panel ridges but crinkles flat parts, so amplitude stays small (AMP 0.07).
- Scripts: `fleet/depth/depth.py` (depth), `fleet/depth/prep.py` (mask + plan-view alignment, angle set by eye at 150 degrees).

## Update 2026-12-04 (the ship flies the warp)

- The plasma ball at the head of the beam is replaced by the S5 ship (top view, nose toward travel, 120 x 100 world px, sprite `tools/beam-render/ship_sprite.png`). It follows the route tangent (`offset-rotate:auto`), scales in during the launch, and has two cyan engine flames flickering on 3 hard steps. The cable now starts at the ship's tail; the nose reaches the star's centre at landing.
- The distance tag moved to 80 px right / 96 px up of the tip so it never sits on the hull, whatever the heading.
- Old plasma sheet (`head_sheet.png`) and its CSS were removed; the burst and cable are unchanged. Checked in headless Chromium at 0.8 / 1.3 / 1.9 / 2.4 / 2.7 s on Life to YouTube.

## Update 2026-12-04 (ship flight: banking, emergence, dive)

- The flat top-view sprite is replaced by two Blender sprite sheets of the real (edited) model, camera straight above with a slightly perspective lens so a banked wing really is nearer: `tools/beam-render/ship-sprites/roll_sheet.png` (17 frames, -60..+60 deg) and `pitch_sheet.png` (10 frames, +75..-60 deg), made by `ship_sprites.py`. Engine flames are baked into the renders so they follow every angle.
- Banking: roll = 60 * tanh(0.08 * v^2 * curvature * route length), v from the head's own ease-in (so it leans hard when fast, barely when slow), low-passed (tau 0.06) so it lags the bend, tapered to level before the dive. It goes in as one CSS `linear()` easing on an animated number (`--rl`), frame picked with `round()`. Peaks: straight 0, over/under a star about 5-10, arcs about 25, loops about 55-60 deg.
- Emergence (0 to 30% of the animation): rises out of the star toward the viewer, small and nose-up (pitch 75 to 0, scale 0.2 to 1.14 to 1) with a white bloom, then levels out as it starts to move. Dive (66 to 72%): noses down to -60 and shrinks to 0.26 as it enters the target star.
- Timing note: the ease-in means about 85% of the route is flown in the last 35% of the flight time, so every phase boundary has to be placed in time, not along the path.
- Not done: ship tilts are baked for one light direction, so the shading does not rotate with the heading correctly (lit from overhead to hide it).

## Update 2026-12-04 (portal launch, slow arrival)

- Portal: Blender render (`tools/beam-render/portal/portal.py`), three sheets at 384 px: open (12 frames), loop (16, seamless, 0.64 s), close (10). White rim, cyan inner ring, 24 ticks (every sixth red), a spiral vortex dark enough to hide the star behind it. It opens over the star you leave during the first 10% of the animation, swirls while the ship rises out nose-up (scale and pitch ease over 30%), then collapses with a flash at 30 to 38%. Replaces the two gather rings and the white bloom.
- Slow arrival: one shared flight speed profile (`flightEase()` in StarsSky): ramp up over the first 20% of the flight, cruise to 60%, then ease off to about 12% of cruise speed. It is passed to CSS as a `linear()` easing (`--ez`, and `--ezv` for the speed itself) and used by the head, trail, cable, counter, camera dolly and zoom, and mirrored in JS (`timeAt`) for the cable reveal and banking. The ship dives 170 px before the star (start time computed from the profile), so the dive plays at low speed.
- Gotcha: `var()` does not resolve inside a `@keyframes` timing function, so the camera dolly and zoom are three chained animations each (charge, flight, land) and only the flight leg takes `var(--ez)`. Putting it in keyframes made the ship outrun the camera.
- Speed lines now peak in the middle of the cruise (34 to 70%), not at the landing. Bank gain retuned to 0.12 (arcs about 28 deg, over/under a star about 9, loops about 59).


## Update: portal model v2 (2026-12-04)
Rebuilt the launch portal from online references (Stargate Atlantis gate: heavy ring, lit chevrons, caustic horizon; a dark ring gate with a point of light and radiating arcs; the 80.lv portal breakdown: one texture panned over itself at different speeds, rim glow, ripples moving away from the centre).
- Ring: charcoal plated body, white hull edge, 8 trapezoid lock-panels that light up one by one on open (top one red), red inlays, chasing dot lights. Glyph ring turns inside the lip.
- Horizon: two 4D Voronoi caustic layers drifting against each other, outward ripples, hot core, rim glow, lightning arcs. Opens from a point of light and drains back on close (flash capped so the pattern stays visible).
- Same sheet format as v1 (12/16/10 frames, 384 px, shown at 240 px) so StarsSky only swapped the three blob ids.
- Source: tools/beam-render/portal/portal.py (v2); v1 kept in portal/v1/.


## Update 2026-12-04 (landing ported from the S3 board)

The real warp's landing had one flat card sliding down. It now has the board's layers (`js/stars/sky.js` frame(), `css/stars.css`): a HUD recording
frame while the ship flies, speed lines that peak in the cruise (along the end of the route), the impact ring and 14 sparks, five slit panels that slam in from
alternating sides over the white frame, the face (halftone, glyph, vignette, vertical `ORBITS · nn`, huge title with RGB fringe, caption), letterbox bars, then the
panels slide away over the star's own view. Timings are fractions of one `--D` (3.4 s) like the board. Reduced motion hides all of it. The title font is
Unbounded 900 from the same Google Fonts link (Archivo until it loads).


## Update 2026-12-04 (slice 1)

The intentions lock described above (gate, sealing, break-the-seal, free roam, linked canvases) was removed. Today's goals are a free-text list in a
quiet bar (`js/goals.js`, `js/goals-bar.js`). The tag `slice-0` still has the lock.
