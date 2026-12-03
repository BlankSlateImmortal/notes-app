# The Cabinet: a 3D, animated home for Vaults — action plan

Replaces the flat drawer home (`js/views/drawer.js`, `css/drawer.css`) with a 3D file cabinet you open, browse with a finger and
pull folders out of. Everything else on the home (search, quick note, new vault, recent notes) stays.

> **`docs/` is public**, like the whole repo. No grades or private notes in examples here.

## Status (2026-12-01)

**31 of 42 steps done (74%).** 2026-12-02: user moved the look work first: Phase 6 (6.3 + 6.4 board on Opus, then 6.1/6.2/6.5 on Sonnet) runs before Phase 8. Phase 8 (space home, 7 steps) added 2026-12-01; next is 8.0 (Opus). Done so far: Phase 0, Phase 1, all of Phase 1B (the rendered cabinet is live on the home: desk + phone cameras, 1×/2× stills, folders on the render, opening clips, CSS fallback), 2.1 (loupe), 2.2 (folder physics), 3.1 (pull-up snippet), 4.1 (zoom into the vault) and the Sonnet batch 2.3, 2.4, 3.2, 3.3, 4.2, 4.3 done. 5.1 (sound kit) done too. 5.2, 5.3, 7.1, 7.3 and 7.4 done. 7.2's measured half done; its in-hand half waits on the user (real phone + computer, and the sound preview). Then the theme presets (6.x: Sonnet 6.1/6.2, Opus 6.3).

## Purpose (from the user, 2026-11-29)

- Going from the home to a vault (Business, YouTube, Writing…) should feel **immersive**, not just push a tab up.
- **A real file cabinet, in 3D.** When the app first opens, the cabinet **opens** in an animation.
- **A finger** rests alongside the files and **traces along whichever folder you hover**. The folders look 3D: they **move and push
  on each other** as the finger passes.
- **Click a folder** and it's **pulled up**, showing a **snippet / demo** of what's inside or what the vault looks like.
- **Click the snippet** and the folder is **picked up, zoomed into and opened** as the vault.
- Later in that preview: **theme presets per vault** (e.g. light and dark mode).
- **Links like Epitaph** get fewer options there (no theme presets), because Epitaph is its own site.
- **Sound effects** if possible. (They are: see Phase 5.)

## Quality bar (user, 2026-11-29)

- **Premium feel.** As polished as the Epitaph site's animations (the inventory, skill trees and stats): smooth eased motion, layered
  depth, small details that reward a second look, nothing that feels like a template.
- **Don't copy Epitaph's look.** Use it as the bar for polish only. Vaults gets its own visual language; borrowing specific Epitaph
  pieces is a separate, later conversation.
- **Honesty over ambition:** if an element can't be made to look premium (see the finger, 0.2), say so and swap it, rather than ship
  something that looks cheap.

## Rules this plan follows

- **Mockups first.** The user picks from concrete visual options before a big restyle (as with every vault room so far).
- **Fast to use every day.** The opening animation is short (target ≈ 1.5 s), can be **skipped with a tap**, plays **once per
  session** (not on every return to the home), and is off when the device asks for **reduced motion**.
- **Works on the phone.** Phones have no hover: the finger follows a **drag** along the folders instead, and a tap picks one.
- **Works offline,** like the rest of the app: any library (GSAP) is kept in the repo and cached by `sw.js`, never loaded from a CDN only.
- **Keyboard and screen readers:** folders are real links/buttons in order; arrow keys move the finger; Enter pulls a folder out.
- **The app's patterns:** plain ES modules, no build step; data from `store.js`; each vault keeps its own theme; bump `sw.js` VERSION
  and add new files to its SHELL list.
- **Vaults that can't hold notes** (`holdsNotes()` false: Epitaph, School, Gradebook) still get folders; their snippet shows what they are
  (Epitaph: a link card; School: a dashboard peek, read locally only; Gradebook: course count).

## Recommended approach (to confirm in 0.2)

**CSS 3D transforms + GSAP**, not a WebGL scene (three.js):
- The snippets are **real HTML** (a mini version of each vault's room, with its fonts and colours) on the folder's face, so the text is
  sharp and each vault's look is reused instead of redrawn as textures.
- Much lighter on a phone battery than a WebGL scene, and it keeps working if WebGL is unavailable.
- GSAP handles the timelines (cabinet opening, pick-up, zoom) and springy "folders push on each other" motion.
- Trade-off: no real lighting or soft shadows; depth comes from perspective, layered shadows and shading. If the mockups show that
  isn't enough, 0.2 can switch to three.js for the cabinet only.

## Which model

Every step is tagged with the model that gives the best result for the least spend. API prices per million tokens (input / output),
checked 2026-11-29; a plan's usage limits scale roughly the same way:

| Model | Price | Use it for |
|---|---|---|
| **Haiku 5.5** | $0.10 / $0.50 (about 40× cheaper than Opus) | Mechanical edits with no judgment: cache lists, version bumps, docs, re-running tests |
| **Sonnet 5.5** | $2 / $10 (half of Opus) | Plumbing and logic: data, routing, settings, keyboard/touch wiring, tests, reusing a motion Opus already designed |
| **Opus 5.5** | $4 / $20 | Anything where taste decides the result: mockups, the 3D scene, motion feel, sound design, the final feel pass |
| **Fable 5.2** | $8 / $40 (2× Opus) | Not planned. Escalate one step to it only if Opus can't reach the quality bar after one honest round (most likely 1.2 or 4.1) |

Tally: Opus 16 steps, Sonnet 17, Haiku 4, Fable 0 (Phase 8 included).

**Run order (fewest model switches):** do the steps in batches by model instead of strictly by number, as long as a step's inputs exist:
1. Opus: 0.1, 0.2, 0.3 (one mockup board, one round of feedback)
2. Sonnet: 0.4, 0.5, 1.1, 1.4
3. Opus: 1.2, 1.3, 2.1, 2.2, 3.1, 4.1, 5.1
4. Sonnet: 2.3, 2.4, 3.2, 3.3, 4.2, 4.3, 5.2, 7.3
5. Haiku: 5.3, 7.1, 7.4
6. (moved up 2026-12-02) Opus: 6.3 + 6.4 on one board, wait for picks; Sonnet: 6.1, 6.2 + build the picked dossiers
7. Opus: 8.0 (board, wait for picks), 8.2, 8.3; Sonnet: 8.1, 8.4, 8.5; Haiku: 8.6
8. Opus: 7.2 (feel pass, after Phase 8)

Switching: `/model` in Claude Code. The model on a step tells the user before starting if the current model doesn't match
(Sonnet/Haiku ask to switch up for an Opus step; Opus asks before spending itself on a Sonnet or Haiku step).

## Phase 0 — Design (Opus; needs the user's yes)

- [x] `Opus` **0.1 Mockup board** (claude.ai artifact canvas, like the first Vaults mockups): **3 cabinet looks**, e.g. (a) warm wooden card
  catalogue, matching the current drawer, (b) grey steel office cabinet, (c) a stylised paper/illustrated cabinet. Each shows the
  folders with the vault names and numbers.
- [x] `Opus` **0.2 The pointer: finger or a substitute**, on the same board, shown moving, not as stills. Honest take (Claude, 2026-11-29):
  a **stylised** finger (clean silhouette or line-art, shaded to match the cabinet) can look premium; a **realistic** hand drawn in
  code tends to look stiff or uncanny, and is the part most likely to cheapen the scene. So the board shows the stylised finger next
  to substitutes that fit a cabinet and are easier to make beautiful:
  - a **brass index tab / pointer** that slides along the folder tops and taps the chosen one;
  - a **reading-lamp light beam** sweeping across the tabs, lighting the folder under it;
  - a **glass loupe** that magnifies the tab it passes over.
  Pick by how it looks in motion. If a realistic finger is still wanted, the route is a pre-rendered hand (e.g. modelled and rendered
  in Blender as a short image sequence), tested before committing to it.
  Plus the **tech decision** (CSS 3D + GSAP vs three.js), confirmed against the mockups.
- [x] `Opus` **0.3 Motion storyboard:** frames + timings for: cabinet opens → finger appears → hover trace → folder pulled up → snippet →
  picked up → zoom into the vault → and back again when leaving the vault.
- [x] `Sonnet` **0.4 Sub-vaults:** **Decided: inner folders behind their parent** (pull out Writing → Music / TV / Movies inside; School → Gradebook). where Music / TV shows / Movies (under Writing) and Gradebook (under School) go: behind their parent folder as
  inner folders, or as their own folders with a divider tab. User picks.
- [x] `Sonnet` **0.5 Sound plan:** **Decided: silent first opening** (sound starts after the first tap), **sound on, quiet** by default, mute button on the home. Sounds: drawer slide, paper riffle under the loupe, folder lift, whoosh into the vault (plus a soft approach hum for the space zoom, optional). the list of sounds (drawer slide, paper riffle, folder lift, whoosh into the vault), on/off default, and
  where the mute button lives. **Browser rule:** sound can't play until the user taps once, so the very first opening is either silent
  or starts with a "tap to open" cabinet. User picks.

## Phase 1 — The cabinet

- [x] `Sonnet` **1.1** Cabinet module (`js/cabinet/`): builds one folder per vault from `listVaults()` (order, names, numbers, note counts),
  re-renders on the `vaults` event. New vaults get a folder automatically.
- [x] `Opus` **1.2** The 3D cabinet scene in the chosen look: perspective, drawer, folder stack with depth, tabs readable at phone size.
- [x] `Opus` **1.3** The **opening animation**: once per session, tap to skip, skipped under reduced motion. Search, quick note, new vault and
  recent notes appear around the cabinet once it's open.
- [x] `Sonnet` **1.4** A **plain fallback** (today's drawer) when the 3D can't run or the user turns animations off, with the same features.

## Phase 1B — Blender-rendered cabinet (user's choice, 2026-11-30)

The cabinet body, drawers and the opening become Blender renders; the folders, loupe and everything clickable stay live HTML.
Source: `tools/cabinet/build_cabinet.py` (to move into the repo from ~/.cache/vaults-work/blender), rendered headless with
`blender -b --factory-startup --python tools/cabinet/build_cabinet.py -- <out_dir> [samples] [back,front,preview]`
(about 45 s a pass at 64 samples on this computer's CPU).

- [x] `Opus` **1B.1 Layers:** render the open cabinet as two transparent layers from the fixed camera: **back** (body, drawer interior,
  lower drawer) and **front** (the open drawer's front panel and near side wall). HTML folders sit between them.
- [x] `Sonnet` **1B.2 Folder slots:** the script exports each slot's four screen corners (and the tab strip) as JSON; the page maps each
  HTML folder onto its slot with a `matrix3d` homography, so the live folders line up exactly with the render. Hover lift = move along the slot's up vector.
- [x] `Opus` **1B.3 Opening clip:** render the space approach + drawer pull as an image sequence / short video (WebM + fallback), ending
  on the exact frame of the still layers; the folders rise in HTML after the last frame. Tap to skip jumps to the still.
- [x] `Sonnet` **1B.4 Sizes + offline:** 1× / 2× WebP layers for phone and desktop, a phone camera variant if the desktop angle crowds
  the tabs, all files in `sw.js` SHELL; budget ≤ 600 KB for the home's renders.
- [x] `Haiku` **1B.5** Keep the CSS cabinet as the fallback when images fail to load (and for reduced motion, already the plain drawer).

## Phase 2 — The finger and the folders

- [x] `Opus` **2.1** The finger rests by the folders and **follows the pointer** along the tabs (mouse hover), easing between folders.
- [x] `Opus` **2.2** **Folder physics:** the hovered folder rises/leans, its neighbours part and settle back with a spring; fast sweeps ripple
  through the stack.
- [x] `Sonnet` **2.3** **Phone:** drag along the folders to move the finger; tap to pull one out; a light flick scrolls a long stack.
- [x] `Sonnet` **2.4** **Keyboard:** arrow keys move the finger, Enter/Space pulls the folder out, Escape puts it back; focus order matches.

## Phase 3 — Pull-up snippet

- [x] `Opus` **3.1** Clicking a folder **pulls it up** out of the stack and shows its **snippet**: a small live preview in that vault's own look
  (its colours, type and a few of the latest note titles; Business shows verdicts, YouTube the pipeline, Music the session…).
- [x] `Sonnet` **3.2** **Special folders:** Epitaph = a link card ("opens your Epitaph site ↗"), no theme options; School = a quick GPA/courses peek
  read from this device; Gradebook = course count and "type grades in".
- [x] `Sonnet` **3.3** Put back: tap outside, Escape, or the back button closes the snippet and the folder drops back into place.

## Phase 4 — Into the vault

- [x] `Opus` **4.1** Clicking the snippet: the folder is **picked up**, **zooms toward you** and **opens** into the vault's room (a FLIP-style
  transition so the folder becomes the room's background colour, then the room fades in).
- [x] `Sonnet` **4.2** The **reverse** when going back to the home: the room shrinks into its folder and it drops back into the cabinet
  (no repeat of the opening animation).
- [x] `Sonnet` **4.3** Direct links (e.g. `#/v/writing/<note>`, the back button, opening from a recent note) skip straight to the room without
  the animation, so nothing ever waits on it.

## Phase 5 — Sound

- [x] `Opus` **5.1** **Sound kit:** short, soft sounds made for this (generated in the browser with Web Audio, or small free-licensed files kept
  in the repo): drawer slide, paper riffle as the finger passes folders, folder lift, whoosh/open. Quiet by default.
- [x] `Sonnet` **5.2** **Mute button** on the home and a setting; remembered on the device. Respects the browser's "tap first" rule (0.5).
- [x] `Haiku` **5.3** Sounds cached for offline; nothing plays when the tab is hidden.

## Phase 6 — Theme presets per vault (later)

- [ ] `Sonnet` **6.1** In the snippet: a **theme preset picker** per vault (start with Light / Dark; each vault's dark version designed to keep
  its personality). Not shown for Epitaph.
- [ ] `Sonnet` **6.2** Store the choice per vault on the device; the room and its snippet both follow it; `theme-color` follows too.
- [ ] `Opus` **6.3** Design the dark (and any extra) presets for each existing room (mockups first). Music is already dark, so its extra preset is a light one.
- [x] `Opus` **6.4** (decided 2026-12-02: no per-folder dossiers; every file uses board A exactly, built) A **dossier of its own for each parent folder** (the open-file view, `js/cabinet/file.js`): today Writing and School share one manila dossier. Same board as 6.3; build follows the user's pick (Sonnet, with 6.1/6.2).

## Phase 7 — Finish

- [x] `Haiku` **7.1** Offline: GSAP and any sound files in the repo, `sw.js` SHELL + VERSION bump; works with no connection after one online visit.
- [ ] `Opus` **7.2** Feel pass on a real phone and the computer: timings, smoothness (60 fps target), battery; trim anything that drags.
- [x] `Sonnet` **7.3** Headless tests: every vault opens from the cabinet, the plain fallback works, reduced motion skips animation, direct links
  skip it, keyboard path works, the other rooms are unchanged.
- [x] `Haiku` **7.4** Docs: a short section in the README on the cabinet, sounds and how to turn animations off.

## Phase 8 — Space home (decided 2026-12-01)

**Decided (user):**
- The **whole home** becomes the space home (not a side mode). Look = the references in `~/Downloads/notes-ref/cabinet/`: `space env3.jpg`
  (line-art orbit diagram), `space env.jpg` + `space env2.jpg` (HUD frames), `space env animated.gif` (rotating line-art ring): black
  field, hairline white strokes, monospace labels, tracked small caps.
- **Distance = activity**, drawn as **orbit rings** like `space env3.jpg` (take A on the 2026-11-30 board): recently used vaults close in,
  dormant ones further out.
- Carried over from 2026-11-30: **vault = cabinet** floating in space; sub-vaults become that cabinet's folders (**max 4 folders per
  cabinet**); notes are the papers in a folder. Feel: **fling with momentum, spin when flung, pan and zoom the space**, tap a cabinet to
  fly in (its drawer opens = today's cabinet home).

**To settle on the 8.0 board (user's picks):**
1. **Style clash:** the rendered cabinet is a coloured steel-and-ink object; the references are white line-art only. Options:
   (a) re-render the cabinets in Blender as white Freestyle lines only, colour returning when you fly in; (b) keep the coloured cabinets
   as the only solid things in a line-art world; (c) cabinets drawn as HUD glyphs on the rings, the real cabinet only after flying in.
2. **Rings vs fling:** a flung cabinet leaves its ring. Does it spring back to the ring its activity sets, or can the user park it
   anywhere (and pin it there)?
3. **What counts as activity:** opening the vault only, or note edits and syncs too.
4. **Dormant vaults:** drift off screen, or collect in an outer belt.
5. **HUD frame:** what the corner readouts show (date, vault count, sync state, last note…), from `space env.jpg`/`env2`.
6. **Epitaph** (an external link) gets a cabinet too, or a different body (e.g. a distant planet).
7. **The opening:** today's clip (one closed cabinet zooming in) becomes the approach to the whole system, or is dropped.

- [x] `Opus` **8.0 Mockup board:** done 2026-12-02. Approved: **H1** (cabinets as orbits, from G1 "written in the stars") and
  **H2** (the line-art 3D cabinet: game-style bracket selector, hover push, held half-pull, quarter turn, opens like a book, the
  inside is a portal into what it opens). Boards on https://claude.ai/artifact/Xax2mTDFYYfhXVNM6LNRwF.

**Decided on the boards (user, 2026-12-02):** orbit = cabinet; today's cabinet becomes **Life** (Writing, YouTube, School, Business);
**Epitaph gets its own cabinet** (second orbit); **4 folders max** per cabinet; inner orbit = cabinet opened last; a cabinet's
folders ride its ring as moons (tap a moon = straight to that folder); black-and-white everywhere until a folder opens; **nothing
inside School changes** (papers, schedule, grades, degree evaluation; the file view `js/cabinet/file.js` stays as it is too).
Fling/park, pan/zoom and the HUD picks are dropped (G1 has none of them).

- [x] `Sonnet` **8.1 Cabinets and activity:** (done 2026-12-02 on Opus; opening times stay on the device, note edits sync) each top-level vault gets a `cabinet` (default `life`; `epitaph` → `epitaph`); cabinets
  list (id, name, num, order) in settings; 4-folder cap (a new vault goes in the first cabinet with room, else a new cabinet);
  record when each vault is opened (the router) so cabinets and folders can be ranked; pure helpers in `js/cabinet/orbit.js`,
  unit-tested; all of it rides the existing sync.
- [x] `Haiku` **8.2 GSAP in the repo:** (done 2026-12-02; GSAP 3.15.1, free standard license) vendor `gsap.min.js` + ScrambleText under `assets/vendor/`, cache them in `sw.js`.
- [x] `Opus` **8.3 Space hub (H1):** (done 2026-12-02) `js/cabinet/space.js`: star, one orbit per cabinet with its name scrolling round it, folder
  moons, the side panel; phone layout (panel becomes a bottom sheet); keyboard and screen-reader order follows the rings; reduced
  motion = still rings.
- [x] `Opus` **8.4 Line-art cabinet (H2):** (done 2026-12-02; 2D stage scale on small screens, since GSAP's world scale is 2D) `js/cabinet/lineart.js`: the 3D CSS cabinet with the cabinet's folders, bracket selector,
  hover push, held pull, the arrival; touch and keyboard; replaces the rendered cabinet on the path (its files stay for now).
- [x] `Opus` **8.5 Into a folder and back:** (done 2026-12-02; the cabinet lives on <body> so it outlives the route; back from a room → `#/c/<cab>`) pull up → quarter turn → open → the portal shows the real thing (the file view for
  folders with papers, the room for single ones) and grows to full screen; the way back plays it in reverse (the router's veil).
- [x] `Sonnet` **8.6 Wire-up:** (done 2026-12-02 on Opus) home = space hub → cabinet → folder; search, quick note, sync and sound move to the hub's panel;
  the plain drawer stays the fallback; old CSS cabinet out of the path.
- [x] `Sonnet` **8.7 Tests, perf and offline:** (done 2026-12-02 on Opus: 129/129 headless, perf p50 16.7 ms desktop and 4× CPU, sw v47) extend `tools/cabinet/test.mjs` and `perf.mjs`; bump `sw.js` VERSION.
- [x] `Haiku` **8.8 Docs:** (done 2026-12-02) README section on the space home.

**Order with the rest of this plan:** 7.2 (feel pass) is for the current home; do it after Phase 8 instead, so the feel pass covers
the home that ships. Phase 6 dark presets are unaffected (they live in the rooms).

**Orbits rearranged (user, 2026-12-03):** Life → **Hobbies** (YouTube, Writing, Epitaph); **Work** (Business); **Lies** (School), a
hidden cabinet: tap the star 5 times for a one-line prompt, set a code on first use (only a salted PBKDF2 hash is kept, per device),
the right code reveals its ring and flies in; it stays open only while you are in it (its cabinet or its folders' pages), and its
addresses send you home otherwise. Hiding, not encryption. Built in `js/cabinet/lies.js`, gated in the router. The **Life** name goes
to the tracker (docs/plans/life-vault.md): its own orbit, always the innermost, opening a CRT computer instead of a cabinet.

## Resume protocol

On "go" or "G": read this file, `git log` since the last ticked step and any tweak-log lines; say what changed since the plan
was written and whether it affects later steps; check the model matches the next step (see Which model); then continue. After each step:
tick it, update **Status** (% done, current step, what's left) and add a tweak-log line if the user changed something along the way.

## Tweak log

- 2026-12-02: **Later (parked by user):** maybe change the schedule's pin icon (other icon / colour, or none on online cards). Also unconfirmed whether UNF's bar says "Online" or "Distance Learning" (kept "Online"). Schedule term boxes + Online bar shipped (fbef52c).
- 2026-12-02: user: the opened UNF pages (View Grades, Degree Evaluation) stay exactly as they are; everything else may change. School's file view built as UNF look x C Editorial (board MGiZd9wsb7PKGGm6XhaXUC, DossierSchoolUNF): navy bar, vertical SCHOOL title, index with blue bar, giant paper numbers, fanned papers, solid Open button. Light now; `.is-dark` tokens ready for the 6.1/6.2 switch. Writing keeps dossier A.
- 2026-12-02: 6.3 picks: Writing, YouTube, Business dark and Music light approved as drawn on MGiZd9wsb7PKGGm6XhaXUC. School + its papers (UNF) get NO switch: opened pages keep today's look. Open: lock Canvas (grades.css follows prefers-color-scheme today) to light, or keep it following the phone.
- 2026-12-02: user: keep one dossier for every file, exactly board A (https://claude.ai/artifact/QPebECCHtbri53JkJVckVL, Main.dc.html), and build it before anything else. The C touches (big number, red bar, live snippets on the papers) are gone: papers are cream sheets listing the newest notes, open button on the paper, side tabs, crumb, prev / 1 of N / next nav. Folder drawn at 1060 x 640 and scaled to fit; phones stack. 6.4 closed; the 6.3 dark presets wait.
- 2026-12-02: 6.3 + 6.4 board published: https://claude.ai/artifact/MGiZd9wsb7PKGGm6XhaXUC (Light/Dark per room, Music gets Light, School gets Auto too; look picker in the snippet; dossiers: Writing A pixel binder / B manuscript box, School A report card / B two-pocket folder). Waiting on picks.
- 2026-12-02: user: do the look work first. Phase 6 moved ahead of Phase 8; added 6.4 (each parent folder's dossier gets its own look instead of one shared manila dossier).
- 2026-12-02: user moved on from the folders to Phase 8. 8.0 board published (new artboard `Space.dc.html` on the space canvas, left of take A): line-art orbit system in the space env look, picks 1-7 as live toggles. Waiting for the user's picks.
- 2026-12-02: user: "significantly better", wants more inspiration. Two more boards under it: B nav map (`SpaceNav.dc.html`: 3D wireframe grid, drop lines, target lock; refs Homeworld, Elite Dangerous, Mass Effect) and C astrolabe dial (`SpaceDial.dc.html`: rotating time rings, pointer picks the vault; refs astrolabes, Cellarius, watch dials, the env gif). Waiting for a pick of direction.
- 2026-12-02: user: "the dial has the most promise"; asked for dials drawing on the Epitaph refs plus outside dial/space/organization/game refs, and GSAP if it helps. Two GSAP boards (gsap 3.15 + Draggable + Inertia + ScrambleText uploaded as canvas assets): D Orloj (`SpaceOrloj.dc.html`: Epitaph amber CRT, Prague astronomical clock rings, calendar ring, real lunar-age moon, vertical JP text, thrown rings snap a vault to the pointer) and E Turntable (`SpaceDeck.dc.html`: Hi-Fi Rush vinyl pause menu, Persona slanted menus and red wipe, tonearm needle picks the vault, drawer folders as a B-side tracklist). If GSAP ships, it is vendored into the repo and cached by the service worker (no CDN).
- 2026-12-02: user likes D and E, loves the astrolabe; wants D recoloured (too close to Epitaph) and one more of each. D recoloured to lapis/bone/vermilion with Cinzel (no CRT, no Japanese). New GSAP boards: C2 astrolabe with a draggable alidade rule, mechanical ring parts, rete and orbiting folder satellites (`SpaceAstro2.dc.html`); D2 gear train, chain depth = recency, dormant gears unhook (`SpaceGears.dc.html`); E2 vintage radio receiver, presets = vaults, signal = recency (`SpaceRadio.dc.html`).
- 2026-12-02: user: the turntable (E) is the best of the animated designs right now; the astrolabes have got a bit complicated (not bad).
- 2026-12-02: user asked for more like the record player and receiver. Two GSAP boards: E3 jukebox (`SpaceJukebox.dc.html`: records in a magazine, the machine pulls one onto the platter, title strips are the chart ranked by recency, coin drop = fly in) and E4 tape deck (`SpaceTape.dc.html`: mixtape shelf, tape loads itself, reels wind on as days pass, opening a vault rewinds it).
- 2026-12-01: Phase 8 (space home) added from the user's decisions: whole home, the space env look, distance = orbit rings (space env3).
- 2026-12-01: Opus review of Phase 8: restored the 2026-11-30 decisions (vault = cabinet, max 5 folders, fling/spin/pan/zoom) that the first draft left out; listed the open picks for 8.0 (style clash between the coloured rendered cabinet and the line-art look, rings vs fling, activity, dormant, HUD, Epitaph, opening); 8.1 to Sonnet, 8.3 to Opus (motion feel); added 8.6 docs; moved 7.2 after Phase 8.
- 2026-11-29: plan drafted from the user's description.
- 2026-11-29: added the Quality bar (premium, as polished as Epitaph's inventory/skill-tree/stats animations, without copying them) and the finger-or-substitute choice in 0.2.
- 2026-11-29: every step tagged with a model (Haiku / Sonnet / Opus; Fable only as an escalation), prices table and a run order that batches steps by model.
- 2026-11-29: Phase 0 board published (looks, pointers in motion, storyboard with sound cues); awaiting picks.
- 2026-11-29: user's picks: look = mix of B (steel) and C (illustrated paper); pointer = D (loupe), so 2.1 becomes the loupe following the pointer and magnifying the tab under it. Opening changed: start with the cabinet **completely closed, floating in space**, camera **zooms in**, then the drawer **pulls out** and folders can be selected (replaces "cabinet opens → finger appears"). 0.3 storyboard and 0.1 mixed look need a revised board (Opus) before 1.2/1.3. 0.4 and 0.5 stay Sonnet (user chose to switch).
- 2026-11-29: 0.4 sub-vaults = inner folders behind parent; 0.5 = silent first opening, sound on (quiet), mute on home.
- 2026-11-29: revised board published: `mixed` look (steel body, ink outlines, hard shadows, per-vault folder colours) in a starfield; `opening=space` (closed cabinet bobbing small and tilted → 1 s camera zoom → drawer pulls out → folders rise → loupe). Opening is ~2.3 s (over the 1.5 s target; tap skips; can tighten to ~1.8 s).
- 2026-11-29: user OK'd the revised board; 2.3 s opening length is fine. Feedback: "looks a bit flat". For 1.2 (Opus): give the cabinet real volume (visible side and top faces, rim light, cast shadow, depth-of-field on the stars, folders with thickness); if CSS 3D can't get there, switch the cabinet to three.js as the plan's trade-off allows.
- 2026-11-29: 1.1 + 1.4 done on Sonnet. Sub-vaults nest as `children` of their parent folder in the model. `use3D()` is false under reduced motion, without CSS 3D, or when the `animations` setting is off; no settings UI for it yet (comes with the mute button, 5.2). Home still shows the plain drawer until 1.2 exists. sw.js v5.
- 2026-11-29: 1.2 + 1.3 done (Opus). `js/cabinet/scene.js` + `css/cabinet.css`: a real CSS 3D box (top, sides, recess, lower drawer) with the top drawer pulled out and folders standing in it, camera looking down from the right so it isn't flat; starfield + nebula; dark page chrome in space mode (`body[data-home=space]`). Opening: closed cabinet bobbing far away → 1 s zoom → drawer slides out → folders rise → header/recent fade in; once per session (sessionStorage), tap/key or Skip button jumps to the end. **Plain CSS transitions instead of GSAP** (no extra file to keep offline; revisit only if 2.2's springs need it). Sub-vaults are listed as chips under the cabinet until 3.1. Gotcha: Chrome mis-sorts folder tabs behind the cabinet's top panel at steep angles, so the drawer sits low enough that tabs stay below the top (scene.js size()). Known: a brief light flash before the dark home on first load (theme is set after the async animations check).
- 2026-11-29: 2.1 done (Opus): the loupe (2D overlay in the stage) rests on the front folder's tab after the opening, glides to whichever tab is hovered or focused (eased, follows the tab while it lifts), shows the name magnified in that vault's colours; text shrinks to fit long names. User: "cool but could be better", offered a reference image of a cabinet — restyle the cabinet from it when it arrives.
- 2026-11-30: cabinet restyled from the user's reference photos (~/Downloads/notes-ref/cabinet/cab1.jpg, cab2.jpg: classic steel filing cabinets). User: keep it **2 drawers tall, not 4**. Borrowed: deep body (depth 1.2× width), drawer fronts standing proud with dark seams and visible thickness, rectangular chrome label frame + slim bar handle on standoffs, lid lip, dark plinth, slide rails on the open drawer. Kept the ink outlines (steel + illustrated mix).
- 2026-11-30: user asked about Fable/Blender; chose option 1 (Blender-rendered cabinet + live HTML folders). Test render made headless (Blender 5.2, Cycles, Freestyle ink): script + render in ~/.cache/vaults-work/blender/ (build_cabinet.py, cab-test.png/.blend, compare.png). Awaiting the user's verdict vs the CSS version.

- 2026-11-30: Blender pass 2 (thicker ink, folders hold exact colours, closer framing, overlapping panels fixed) → user: **go with Blender**. Added Phase 1B (layers, folder slots via homography, opening clip, sizes/offline, CSS fallback). Renders in ~/.cache/vaults-work/blender (cab-test2.png, compare2.png).
- 2026-11-30: 1B.1 done (Opus). The script sorts objects into BODY / FRONT / FOLDERS collections and renders `back.png` (whole cabinet, empty drawer), `front.png` (drawer front, label, handle, near (+x) side wall and its rail; the rest is holdout, so light and shadows match) and `preview.png` (with placeholder folders). Checked: the front layer's pixels all sit on the back layer; test slabs between them read correctly. For 1B.2: clip each HTML folder at the drawer floor (nothing in the front layer hides the part below the drawer). The empty drawer shows a softbox highlight on its floor; the folders cover most of it. Masters in ~/.cache/vaults-work/blender/layers (WebP for the site comes in 1B.4).
- 2026-11-30: 1B.3 done (Opus). `clip` pass in build_cabinet.py (49 frames, 30 fps, 1.6 s): closed cabinet far off, tilted 26° and bobbing → 1 s ease-out zoom while it straightens → top drawer slides out (from frame 22) with a small settle. Render layers and clip at the SAME sample count (32) so the last frame equals back.png exactly (checked: difference 0). `tools/cabinet/encode_clip.sh <dir> [width]` → opening.webm (VP9 + alpha: 178 KB at 1200 px, 67 KB at 600 px) and opening.webp (Safari fallback: 832 KB / 421 KB, too heavy for the 600 KB budget; 1B.4 should use the 600 px WebP or keep the CSS opening on Safari). Page hookup (play clip, swap to back.png on the last frame, tap to skip) left to 1B.2 so the layers, folders and clip go in together (Sonnet: reuses the existing opening's skip logic in scene.js). Fix along the way: parenting to a fresh empty needs `Matrix.Translation(loc)` as the parent inverse, since matrix_world isn't computed yet.
- 2026-11-30: 1B.2 + 1B.5 done (Sonnet). Instead of per-slot corner JSON, `assets/cabinet/layout.json` holds the render camera as a 3x4 projection matrix + drawer/folder dimensions; `js/cabinet/rendered.js` builds each folder's `matrix3d` from it for ANY number of folders (depth = -pull + dd*(0.74 - i*0.68/(n-1)), same spacing rule as the old CSS cabinet), so new vaults just get a slot. Hover lift = the folder's inner `.cabr-lift` moves up its own slot (60 element px). Stack: back.webp < folders < front.webp, loupe above. First visit plays opening.webm (fetched to a blob URL because the service worker can't answer Range requests); clip end → still layers appear under the video → folders rise (55 ms stagger) → loupe. Safari skips the clip (VP9 alpha not decoded) and fades in; any asset failing → the CSS cabinet (scene.js) mounts instead (tested by hiding front.webp). Loupe extracted to `js/cabinet/loupe.js`, shared by both. Home layers total 247 KB (back 42, front 26, clip 178), so the 600 KB budget is met; sw.js v9 caches them. Checked headless: mid-clip, settled, phone width on a repeat visit (no clip), fallback. Open for 1B.4/Opus: phone tabs are small at 390 px (loupe reads them; a closer phone camera render would help), hover lift and click not yet tried with a real pointer, `render` of the opening only has the empty drawer (folders rise in HTML).
- 2026-11-30: 1B.4 done (Sonnet). Two camera variants from `build_cabinet.py` (`VARIANT=desk|phone`, `SCALE=1|2`; layout.json now carries `variant`, `size`, `crop`): desk 1200×1000 as before; phone 900×1200 portrait, closer (3.0) and higher (38°), crop 900×1060. `tools/cabinet/render_all.sh` renders them (phone back/front/clip, desk 2× back/front, desk 1× layout; the desk clip is unchanged and not re-rendered), `tools/cabinet/pack.sh` encodes to `assets/cabinet/{back,front}.{desk,desk-2x,phone}.webp`, `opening.{desk,phone}.webm`, `layout.{desk,phone}.json`. `rendered.js` picks the phone camera on portrait/narrow screens (`max-width 640px` or aspect ≤ 4/5) and the 2× desk still when the cropped frame would show above ~1.15× in device pixels; frame size, crop, aspect ratio come from the layout file. Deviation from the plan: no phone 2× (the 900 px render is already ~2.3× its 390 px display size). Weights per device: desk 1× 233 KB, desk 2× 302 KB, phone 168 KB (all under the 600 KB budget); sw.js v10 caches every variant for offline. Checked headless at 390×844 and 1280×900 (clip plays, folders sit on the drawer, loupe on top) and with `front.phone.webp` missing (CSS cabinet takes over). Phone tabs fill the width but are still only ~9 px high at 390 px, so the loupe stays the way to read them; a hover/touch check with a real pointer is left for 2.2.
- 2026-11-30: 2.2 done (Opus), on the rendered cabinet. `js/cabinet/physics.js`: three springs per folder (lift along its own up, lean about its bottom edge, depth shift). Pointed folder rises 0.065 and tips back 2°; folders in front lean toward the viewer (-4.5°) and part forward, folders behind lean away (+3°), fading 0.55× per folder. A fast sweep (≥7 folders/s) flicks up to 3 folders ahead of the pointer, 45 ms apart (peak ~6°, all settled ~1.2 s after a full sweep). Lean and lift go straight into each folder's `matrix3d` (`folderH` in rendered.js generalises the slot homography). Pointing is a hit test on each folder's RESTING tab/face outline (frontmost wins), plus the pointed folder keeps its raised tab and the strip it lifted into view, so the motion can't make hover flicker; the drawer front's own pixels (alpha of front.webp) block pointing. A click that lands on a leaning neighbour opens the pointed folder; keyboard focus points too. The loupe now takes `aim()` from the physics (`mountLoupe(..., { manual: true })`). First pass was too strong (front folders dropped and exposed a whole face, which belongs to 3.1), so the targets were halved. Touch is untouched (2.3); the CSS fallback keeps its plain CSS hover. Checked headless: hit test right on every tab, pointed-folder screenshot, sweep numbers, click redirect. Not yet tried with a real mouse.
- 2026-11-30: 3.1 done (Opus), on the rendered cabinet. A click (or Enter) on a folder now pulls it up instead of opening it: one soft spring (k 150, c 19, ≈0.5 s, a hair of overshoot) lifts it 0.5, brings it forward to just in front of the frontmost folder (`TUNE.pull.shiftFor`, so deep folders come all the way forward) and turns it to face the camera: lean 0.6× the camera's elevation and yaw 0.85× its azimuth, both read from layout.P so desk and phone each get their own, the yaw growing with the square of the lift so the folder only turns once it's clear of the drawer. Once it has risen past 0.28 it draws above the drawer front (`.is-above`, z-index 5) and goes back under on the way down. The face shows its snippet (`js/cabinet/snippet.js`, data from `peekOf` in model.js): Writing = pixel window with the 3 latest titles + ages + sub-vaults; YouTube = cream window with the 5-stage pipeline counts and latest videos with their stage; Business = grid ledger with GO/NO/PENDING tally and latest verdicts; Music = dark DAW panel with song-stage counts and bpm/key; everything else a plain card (3.2 does Epitaph/School/Gradebook properly). Clicking the pulled folder opens the vault (plain navigation until 4.1); a click anywhere else or Escape drops it back (the back button is still 3.3). Loupe hides while a folder is pulled. Bug found on the way: `classList.toggle(name, undefined)` flips instead of forcing off. Checked headless: pulls of Business, YouTube, Writing, Epitaph (deepest) and School, phone pull, hit test still right on every tab, and the click/Enter/Escape/open flow. The sub-vault chips under the cabinet stay for now (links can't nest inside the folder's link; 3.2/3.3 can make the snippet's 'inside' line clickable another way).
- 2026-11-30: 4.1 done (Opus). Clicking (or Enter on) the pulled folder zooms into its vault instead of jumping: a fixed full-screen layer (`.cab-zoom`, appended to body so it survives the route change) starts exactly on the folder's projected outline, face + tab as an 8-point `clip-path` polygon in the folder's colour, with a flat copy of the snippet on the face's bounding box (lines up because the pulled folder faces the camera). Over 700 ms (cubic-bezier(.65,0,.35,1), WAAPI) the polygon grows to the viewport with the tab flattening into the top edge, the colour turns into the room's background (`THEME_COLOR`, moved from app.js to ui.js), the snippet copy scales with it and is gone by halfway, and the cabinet stage pushes in 1.14× toward the folder and darkens. Then the hash changes; `app.js` now fires `vaults:routed` after a room renders, and the layer waits for it (1.5 s at most) plus two frames before fading out over 280 ms, so the room is revealed already drawn. Epitaph (external) and ctrl/cmd/shift-clicks stay plain links; clicks during the zoom are swallowed. Checked headless by freezing the animations (`getAnimations()`, pause, set `currentTime`) at 60/250/450/690 ms and at the end (YouTube room, layer removed). The way back (4.2) and direct links skipping it (4.3) are the Sonnet steps.
- 2026-11-30: Sonnet batch done (2.3, 2.4, 3.2, 3.3, 4.2, 4.3), all in `rendered.js` unless noted.
  - **2.3 touch:** dragging a finger along the folders moves the pointer (lift, loupe) once it has moved 8 px; lifting leaves it on the last folder; a tap pulls the folder under it (or the one the finger was left on); a drag never counts as a tap (clicks within 60 ms of a drag are swallowed). `touch-action: none` on the cabinet stage so the drag doesn't scroll (the header and everything below still scroll). **Deviation:** no flick-to-scroll: the stack never needs it, since folder spacing compresses to fit however many vaults there are.
  - **2.4 keyboard:** arrows move focus (and so the pointer) along the stack, up/right toward the back, down/left toward the front; Home/End jump to the ends; Space pulls (Enter already did, as a link); Escape puts back and returns focus to that folder. Arrows only act when focus is inside the cabinet, or nothing is focused and the cabinet is on screen, so keyboard page scrolling still works elsewhere. Pulling moves focus onto the folder so Enter then opens it.
  - **3.3 put back:** tap outside, Escape, and the back button. Pulling pushes a history entry; the back button (popstate) puts the folder back; putting back any other way pops that entry again, and opening the vault pops it just before navigating, so Back from the room lands on the plain home, not a second pulled state. Known edge: leaving the home by a chip/search/recent link while a folder is pulled leaves that one entry behind (Back then needs one extra press).
  - **3.2 special folders:** Epitaph = amber CRT link card ("opens your Epitaph site ↗"); School = GPA headline (official cumulative if set, else this month's snapshot) + course count read from the same local data as the dashboard (Canvas import, else Gradebook), with a "no GPA yet" state; Gradebook = course count card. Gradebook sits inside School, so its card shows only when reached another way (its folder isn't a top-level one).
  - **4.2 the way back:** `zoomInto` remembers the vault in sessionStorage (`ZOOMED_KEY`, now in ui.js); on the next route to the drawer, `app.js` covers the screen at once with a veil in that room's colour (before tearing the room down), the cabinet takes it (`window.__vaultsVeil`), pulls that folder instantly under it (`physics.setPulled(i, { instant: true })`), plays the zoom frames with `direction: 'reverse'` (room colour shrinks onto the folder, stage eases out from 1.14× and brightens), then the folder drops back on its spring. No opening replay. A veil nobody takes is removed after 3 s; a room entered any other way clears the memory.
  - **4.3 direct links:** nothing waits on the animation: the zoom only exists on the cabinet's own click; direct links, the back button and recent notes route normally; reduced motion, CSS-3D missing or animations off never mount the cabinet; no `element.animate` means a plain navigation.
  - Checked headless: arrows/Home/End/Space/Escape with focus, history length and Back, touch drag then tap, the School card with and without data, reverse zoom frozen at 150/400 ms and end state (no layers left, nothing pulled, memory cleared).
- 2026-11-30: 5.1 done (Opus). `js/cabinet/sound.js`: all five sounds synthesised with Web Audio (no files, so nothing to cache and it works offline): **tick** (band-passed noise 3.2–5 kHz, 45 ms, plus a tiny pitched card-edge click; random pitch; at most one per 34 ms so a sweep riffles), **lift** (noise band sweeping 700→2600 Hz over 240 ms over a 170→95 Hz thump), **drop** (the reverse, landing with a 120→60 Hz thump at 200 ms), **whoosh** (low-passed noise swelling to 3 kHz just past the middle of the 700 ms zoom, panned left→right, with a sub thump; `whoosh(true)` is the way back, panned the other way, landing at the end), **drawer** (low rumble fluttered by a 32 Hz bearing wobble, 750 ms, ending in a metal tick and a thump; played 1 s into the opening clip only if sound is already unlocked, so the first opening stays silent per 0.5). Chain: compressor → 9 kHz roll-off → master 0.32. Nothing before the first pointer/key/touch (the context is created then), nothing while the tab is hidden, nothing when muted (setting `sound`, default on; `isMuted`/`setMuted` are ready for 5.2's button). Hooked in rendered.js: tick on each new folder pointed at, lift on pull, drop on put back (and on the way back after the shrink), whoosh on the zoom in and reversed on the way back. Checked by rendering each sound offline in the browser: peaks −15 to −25 dBFS (tick the quietest, −25), audible lengths 26/181/306/583/696/753 ms. Preview of the whole kit in sequence: ~/Downloads/vaults-cabinet-sounds-preview.wav (not in the repo). Not yet heard by a person.
- 2026-11-30: 5.2 + 7.3 done (Sonnet).
  - **5.2:** a "♪ Sound / ✕ Muted" button in the home's header (cabinet home only), `aria-pressed`, remembered in the `sound` setting; `sound.js` exports `loaded` (resolves once the saved choice is read) so the button shows the right state at once. The "tap first" rule needed no extra code: the audio context is only created on the first pointer/key/touch.
  - **7.3:** `tools/cabinet/test.mjs` (`node tools/cabinet/test.mjs [name]`): serves the repo on a temp port, drives headless Chromium over CDP, 55 checks in 10 scenarios, exit code 1 on failure: every vault zooms in from its folder and back (clean, nothing left pulled), animations-off and reduced-motion give the plain drawer, blocked images give the CSS cabinet, direct links skip the zoom and veil, keyboard path (arrows, Home/End, Space, Escape + focus, Enter opens), back button un-pulls, touch drag/tap + phone camera, mute remembered across a reload, every room renders alone with no cabinet leftovers, and no page errors in any of them. All 55 pass.
- 2026-11-30: 5.3, 7.1, 7.4 done (Haiku).
  - **5.3:** nothing to cache: the sounds are synthesised in code (`sound.js`), so there are no sound files for `sw.js`. Nothing plays while the tab is hidden (`canPlay` checks `document.hidden`).
  - **7.1:** checked the `sw.js` SHELL against disk: all 47 entries exist, every JS module and CSS file is listed, and every cabinet asset is listed. No GSAP is used (plain CSS and Web Animations), so there is nothing to vendor. `VERSION` bumped to v17.
  - **7.4:** README section "The cabinet home" covers the interaction, the sound button, how to turn animations off, offline, and the test command.
  - **Gap found:** there is no on-screen animations toggle. The README documents the developer-console way and the OS reduced-motion setting. Adding a toggle beside the mute button is a small Sonnet change if the user wants one.
- 2026-11-30: 7.2 first half (Opus, measured). New `tools/cabinet/perf.mjs` samples rAF frame intervals during the hover sweep, pull, put back, zoom in and way back, on desktop and on a 4x-slowed CPU at phone size (env `IDLE=ms` waits before measuring, `PRELOAD=1` loads the snippet fonts first). Found and fixed: (1) the zoom dimmed the cabinet with `filter: brightness()`, which repainted the whole stage every frame (runs of 50 ms frames during the motion) → now a `.cabr-dim` black layer whose opacity animates (composited); (2) the first pull froze ~230 ms when the snippet's vault fonts were first used (confirmed: gone when fonts are preloaded) → `warmSnippets()` loads the ten snippet fonts with `document.fonts.load`, one per idle slot, starting at mount (during the opening clip, or before anything is pointed at); a first try that laid every snippet out off-screen instead caused its own 200 ms stalls mid-hover and was dropped; (3) the zoom's first frame created a big new GPU layer → the settled stage is `will-change: transform`. Result: sweep/pull/put-back steady 60 fps on both; zoom one 167 ms frame at its very start (was 233) then 60 fps; way back's two long frames happen under the room-colour veil before the shrink (not visible). Headless runs on software rendering, so real-GPU numbers should be better. Test suite still 55/55. **Still open (needs the user):** how it feels in the hand on a real phone and the computer, and the sounds (preview: ~/Downloads/vaults-cabinet-sounds-preview.wav).
- 2026-11-30: user asked for a way to **sift through a folder's papers** in the pulled view when it holds other vaults (School → Gradebook; Writing → Music, TV shows, Movies). Built (Opus): the pulled snippet becomes a stack (`.sn-stack`, one `.sn-paper` per vault, its own first; `--d` = distance from the front: offset up-right, smaller, a touch darker; springy transition), with ‹ › buttons and a dark pill "Music · 2 / 4" under it. Flip with the buttons, ←/→ while pulled (wraps round), or a sideways swipe/drag (> 40 px, mostly horizontal); each flip ticks. Opening zooms into the paper in front (room colour, snippet copy and href all follow it); the way back finds the parent folder and re-opens the stack on that paper. Folder aria-label names the front paper and its position. Pushed with the earlier work on request (main → GitHub Pages). Tests 55/55.
- 2026-11-30: user feedback from the phone (Opus): (1) the controls around the cabinet were clutter and off-theme → moved INTO the scene, laid on with the same projection as the folders (`planeH`/`sceneSpots` in rendered.js, positions from build_cabinet.py): search = the drawer's "VAULTS" label card + "⌕ search" stamped above it (opens a paper search sheet; ✕, Escape or a tap elsewhere closes it), quick note = a notepad lying on the lid, sound = a SOUND plate with a toggle on the front rail above the open drawer (first tried on the side panel: too foreshortened to tap on a phone). The header's search box, + Quick note, the Sound button and the "INSIDE …" chips are gone from the cabinet home (the plain drawer keeps its header). (2) Sifting papers with small ‹ › buttons was irritating (too small; taps opened the page by accident) → replaced by the **open file** (`js/cabinet/file.js`): a pulled folder with inner vaults shows a yellow "4 papers · tap to open the file" ribbon; tapping it opens the folder flat (grows out of the folder): big name tabs, the papers stacked with the ones underneath peeking out, the top paper follows the finger/mouse sideways and snaps (past 28% of its width or a flick: left = to the back, right = the previous one slides back in from the left; a short slow drag snaps back), ←/→ flip, and ONLY the big "Open Music →" button opens a paper (zooms from that paper into the room). ✕, tap outside, Escape or Back close the file (it has its own history entry), leaving the folder pulled. (3) The finger dragging along the folders snapping to fixed spots: user said that is fine, unchanged. Tests now 70 checks (scene controls, open file added; mute test moved to the plate): all pass. Pushed.
- 2026-11-30: user picked **B** for the open file: a Blender-rendered open manila folder as the backdrop, with the live HTML papers turning on a hinge at the spine (3D rotation, shading, a shadow sweeping over the page below), following the finger. Opus; test render first. Queued after School.
- 2026-11-30: **Space home idea (parked, brainstorm later).** User: several cabinets floating in space like Epitaph's movable map pieces; vault = cabinet (sub-vaults become its folders, max 5 folders per cabinet, any number of papers = notes per folder); wanted feel: fling with momentum, spin when flung, pan/zoom the space, tap a cabinet to fly in (drawer opens = today's cabinet). User's own caveat: Epitaph's map had a purpose; here it's cool but not yet functional, so **brainstorm what space is FOR before building** (e.g. distance = how active a vault is, cabinets you haven't opened drift away, grouping by project). Not started.
- 2026-11-30: **Space home: purpose picked = distance = activity** (user chose option 1 over grouping-by-project and pure showcase). Mockup board with three interactive takes (A orbit rings, B depth field, C tethers + pin): https://claude.ai/artifact/Xax2mTDFYYfhXVNM6LNRwF. Still a mockup; no plan steps yet. Open: what resets a clock (open only, or note edits too), pinning, dormant belt vs drifting off.
- 2026-12-02: user asked for an Xbox-style UI or something cyberpunk. Two GSAP boards: F1 console dashboard (`SpaceConsole.dc.html`: an original console-style home, not Xbox's own look; tiles in a recency row, the hero art swaps on focus, a side guide, the tile grows into the launch screen) and F2 netrun radar (`SpaceNetrun.dc.html`: vaults are nodes on ICE rings by recency, a radar sweep pings them, a trace log, glitch "jack in").
- 2026-12-02: user deleted F1 console, F2 netrun and E3 jukebox, and asked to go back to the space concept using outside refs and their Epitaph refs. Two GSAP boards, black and white: G1 written in the stars (`SpaceStars.dc.html`: from the Cassini and "star written in the stars" posters; each vault is a tilted orbit with its name scrolling around it, inner ring = last opened, orbits slow and lose signal) and G2 lunar age (`SpaceLunar.dc.html`: from the MOON poster, the digit sphere and the wireframe hills; each vault is a moon that is full when opened and wanes over a month, eclipsed after 3).
- 2026-12-02: **PICK: G1 written in the stars** (`SpaceStars.dc.html`) is the space home. Kept for reference: E turntable, E2 receiver, E4 tape deck, G2 lunar age. Deleted: 8.0 line art, B nav map, C dial, C2 astrolabe, D orloj, D2 gears. Open question: whether "vault" gets renamed to fit the stars theme.
- 2026-12-02: naming decided: **vault → orbit** ("Orbit 1 · Writing", inner orbit = last opened; the number code becomes Nº04). Folders and notes keep their names. G1 board wording updated. Still open: whether the app name stays "Vaults" or becomes "Orbits". The in-app rename happens in the build step, not before.
- 2026-12-02: **structure leaning A: orbit = cabinet.** Today's cabinet becomes the "Life" orbit and its five folders ride the ring as moons. **Hard rule from the user: nothing inside School changes** (papers, schedule, grades, degree evaluation). Everything else may be restyled. Boards: H1 cabinets as orbits (`SpaceOrbits.dc.html`: Life plus two example cabinets; tap a ring to fly into the cabinet, tap a moon to go straight to a folder) and H2 line-art cabinet (`SpaceCabinet.dc.html`: a real 3D CSS cabinet in G1's black-and-white line style; finger tracing, push, pull up, open → white flash → the room in its own colour).
- 2026-12-02: H2 feedback: hover is good, the zoom was bad (the pulled folder hung in the air). Reworked: the finger now grips the tab every frame and the folder only comes half out; opening is one camera move: lift out in hand → camera turns to face it → the cover opens like a book and the inside takes the folder's colour → camera dives in and the inside becomes the room (no white flash).
- 2026-12-02: H2 feedback: "pull up, rotate then open" — a folder opens like a book. Now: lift clear of the drawer → camera faces it → the folder turns a quarter turn (fold on the left, tab out on the right) → the cover swings open on the fold → dive into the page. The inside page is counter-rotated so it reads upright.
- 2026-12-02: **cabinet cap is now 4 folders** (user; Epitaph clipped through the cabinet at 5). Epitaph moves to another cabinet (which one: still open). H2 v2, checked frame by frame in headless Chromium: finger fixed (it never showed before), held half-pull with the tab lit instead of a white slab, the rest of the cabinet fades back while the folder lifts, turns on its side, opens, and the inside is a **portal**: a miniature of the whole room fits the page and grows to exactly full size as the camera goes through. In the real build the portal shows the real room (School untouched).
- 2026-12-02: user: drop the finger, use a small game-style selector that blends in. H2 now has a target-lock selector: four thin corner brackets frame the hovered tab, with a small bobbing chevron above; they glide tab to tab and snap tight (lock-on) when a folder is picked. User: "otherwise everything is good" — H2's hover, pull, quarter turn, portal open and 4-folder drawer are approved.
