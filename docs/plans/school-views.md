# School: exact UNF views — action plan

Adds a folder inside School (next to Gradebook) that reproduces three UNF pages **exactly** — the Degree Works "Degree Evaluation"
(Student View), the "View Grades" table and the class schedule — so the user can compare it with the real sites side by side and copy
numbers across without getting lost. Everything is typed in by hand (an edit side, like the Gradebook), and the numbers are calculated
the way UNF calculates them.

> **`docs/` is public**, like the whole repo. No grades, names, student numbers or course lists in this file, in tests or in examples.
> The user's references live in `~/Downloads/notes-ref/SChool/` and never go into the repo.

## Status (2026-11-30)

**13 of 13 steps done (100%).** All views built, matched to the references, cached offline and documented in the README. Open items are the user's (Summer 2026 courses, retake rule, rounding, Degree Works print, What-If). Parked (the user will return to these): the month-by-month
whiteboard board, linking this to the Gradebook, the missing Summer 2026 courses, the planned terms to Fall 2027, the expanded
Degree Works print.

## What the user asked for (2026-11-30)

- The site should look **exactly** like (1) Ellucian Degree Works and (2) UNF "View Grades", plus (3) a schedule view in the existing
  blue-card layout. "The more exact they look the better", so copying data across is easy.
- Built as **a folder within School**; School itself (https://blankslateimmortal.github.io/notes-app/#/v/school) stays as it is for now.
- **An edit portion like the Gradebook**: the user inputs everything by hand. (No paste/import; the user chose hand entry.)
- GPA: show **both** term and cumulative, calculated correctly. Month-by-month numbers are **prospective** (what the GPA would be if the
  current letters were final). They are not official until finals post and the user updates View Grades and Degree Works.
- Degree Works requirement rows show how many are needed and the credits each course provides.
- Whiteboard layout (Jan/Feb/Mar columns, GPA row, term timeline) comes later; so do the Gradebook link and the planned courses.

## Rules that decide the design

1. **Exact formats.** Same field names, order, labels, badges (NOT MET / MET), progress rings, circled final grades, column set and
   blue schedule cards as the references. When in doubt, copy the reference; don't redesign.
2. **Private by construction.** Data lives in IndexedDB `meta` key `unf` on the device, like the Gradebook. It is never written to the
   `outbox`, so it can never reach the public repo through GitHub sync. Tests use made-up data. The fixed catalog text of the
   Degree Works sections (titles, rules, "credits required") may ship in the app; anything personal does not.
3. **UNF's own math, not the app's.** UNF scale: A 4.0, A- 3.7, B+ 3.3, B 3.0, B- 2.7, C+ 2.3, C 2.0, C- 1.7, D+ 1.3, D 1.0, D- 0.7, F 0.
   (The Gradebook's `SCALE` uses 3.67/3.33; leave it alone, UNF gets its own table.) W, NG, NC, P and S stay out of GPA hours; F counts.
   Quality points = grade points × GPA hours. GPA = quality points ÷ GPA hours. A repeated course follows UNF's repeat rule once the user
   confirms it (open question: replace the old grade or average).
4. **Official vs prospective** is always visible: prospective numbers carry a "prospective" label and never overwrite an official grade.
   A course goes official only when the user enters its final grade.
5. **Checked against real numbers.** The engine must reproduce what UNF shows for the user's own data (checked locally from a file kept
   outside the repo, never committed), and a made-up dataset covers the same rules in the repo's tests.

## Data model (step 1.1)

Stored as one object under `unf`:

- `header`: the Degree Works top block (student ID, name, program, level, classification, major, degree, college, combined GPA, advisor,
  academic standing, cohort, cohort term, graduation deadline, matriculation term, athlete, honors, international), plus the two ring values.
- `terms[]`: `{ name, status: 'completed' | 'inprogress' | 'planned', courses[] }`.
- course: `{ subject, number, title, campus, credits, midterm, final, attempted, earned, gpaHours, crn, repeat, prospective: { 'YYYY-MM': letter } }`.
  Attempted, earned, GPA hours and quality points are calculated from the grade by default and can be typed over to match UNF exactly.
- `requirements[]`: Degree Works sections `{ title, status, creditsRequired, creditsApplied, catalogTerm, gpa, note, rows[] }`, each row
  `{ label, state: 'met' | 'notmet' | 'inprogress', course? }`, plus the "Credits NOT required for total hours" and "Insufficient" lists.
- `schedule[]`: `{ code, title, days[], start, end, building, room, online }`.

## Phase 0 — Capture the formats

- [x] `Sonnet` **0.1 Field list:** from the five references, write down (here, with no personal values) each page's exact fields, column order,
  labels, badge text, ring and legend wording, and the visual measurements that matter (colours, row stripes, circle size, card width).
  Use that as the spec for Phase 3. Ask the user only for anything a screenshot doesn't show (hover states, the What-If tab).
  **Done:** see `school-views-spec.md`.

## Phase 1 — Data and the UNF engine

- [x] `Sonnet` **1.1 Data module:** `js/unf.js` with the model above, load/save to `meta` `unf` (never the outbox), empty defaults.
- [x] `Sonnet` **1.2 GPA engine:** UNF scale, GPA hours, quality points, term GPA, cumulative GPA, "if final" prospective GPA by month,
  Degree Works ring values (credits earned ÷ 120, requirements met ÷ total). Plain node test file with made-up data covering W/NG/P,
  an F, a repeat and a 4-credit course.
- [x] `Sonnet` **1.3 The folder:** a vault `unf` (num 05.2, parent `school`, theme `unf`, no notes) with the "added later" migration, a
  cabinet card line, the route in `app.js` and its colour; School's own dashboard unchanged.

## Phase 2 — The edit side (like the Gradebook)

- [x] `Sonnet` **2.1 Terms and courses:** add/edit terms and course rows (code, title, campus, credits, midterm, final, CRN, repeat), mark a term
  completed / in progress / planned. Saves as you type, "Saved on this device".
- [x] `Sonnet` **2.2 Degree Works editor:** header fields, requirement sections and their rows. A row can point at a transcript course, and then
  its ✓ / ○ and the section's credits applied follow that course by default.
- [x] `Sonnet` **2.3 Schedule editor:** meetings with days, times, building/room or "Distance Learning / Online".
- [x] `Sonnet` **2.4 Prospective grades:** per in-progress course, a letter for each month of the term; an "Official" action that moves a final
  grade into the course and ends its prospective months.

## Phase 3 — The exact views

- [x] `Sonnet` **3.1 View Grades:** the UNF table (columns as in the reference, circled final grades, GPA Summary box with All Terms /
  Institutional / Transfer / Overall, term and level filters, search).
- [x] `Sonnet` **3.2 Degree Evaluation:** Student View: the header block, Academic / What-If tabs, Degree progress rings, section blocks with
  badges and rows, "Credits NOT required for total hours", "Insufficient", the legend.
- [x] `Sonnet` **3.3 Schedule:** Mon–Fri header, blue cards with code, title, time and 📍 building / room (or Online).
- [x] `Opus` **3.4 Fidelity pass:** put each view next to its reference screenshot at the same width and fix every difference that matters.

## Phase 4 — Close

- [x] `Haiku` **4.1** Cache list and version bump in `sw.js`, a short README section, tick this plan.

## Which model

| Model | Steps |
|---|---|
| Haiku 5.5 | 4.1 |
| Sonnet 5.5 | 0.1, 1.1, 1.2, 1.3, 2.1, 2.2, 2.3, 2.4, 3.1, 3.2, 3.3 |
| Opus 5.5 | 3.4 (matching a reference by eye is a judgment call) |

Tally: Sonnet 11, Opus 1, Haiku 1. Doing the Sonnet steps on Opus would cost about twice as much with no gain: the references leave
little room for taste. Switch with `/model` before 3.4, and back for anything after.

## Open questions (the user will come back to these)

- Repeat rule: when a course is retaken, does UNF replace the first grade or average both? The engine will do what the user confirms.
- Courses taken in Summer 2026 are missing from View Grades; the user is looking into why. Add them when they know.
- Rounding: UNF may truncate instead of rounding (one value the user wrote down, 2.74, is 2.7452 exactly; the engine rounds to 2.75). Typed official GPAs always win on screen, so this only matters for calculated ones. Ask the user which UNF does.
- Planned terms (Spring 2027 on): the user will list them later.
- Degree Works print with every section expanded, so each requirement's course rows can be filled in exactly.
- Whiteboard month board: the clean look or the marker-on-white look; where it sits (inside this folder or next to it); whether it feeds
  from the Gradebook's assignments or from typed letters.
- The What-If tab in the reference could host the prospective GPA. Not decided.

## Resume protocol

On "go" or "G": read this file, `git log` since the last ticked step and any tweak-log lines; say what changed since the plan was written
and whether it affects later steps; check the model matches the next step (see Which model); then continue. After each step: tick it,
update **Status** (% done, current step, what's left) and add a tweak-log line if the user changed something along the way.

## Tweak log

- 2026-11-30: plan written from the user's five references and answers (hand entry, folder inside School, exact formats, both GPAs,
  prospective until finals post). Parked: month board, Gradebook link, Summer 2026 courses, planned terms, expanded Degree Works print.
- 2026-11-30: 0.1 done. Wrote `docs/plans/school-views-spec.md` (View Grades table, Degree Evaluation header/tabs/panel/audit blocks/icons/legend, Schedule grid; colours sampled from the screenshots, no personal values). Findings that change the build: (1) the schedule reference lists a day's cards in registration order, NOT by time (a 6 PM class sits above a 4:30 PM one), so the default is entry order with an optional sort; (2) the newer Degree Works screenshot has a different header (Student ID/Name/Program fields, Academic and What-If tabs, Format select) than the older PDF, so the newer one is the spec; (3) the older print collapses each requirement's course rows, still needed from the user; (4) View Grades orders newest term first, courses within a term in listed order. Still not shown: the What-If tab, hover states, phone layouts.
- 2026-11-30: 1.1 done. `js/unf.js`: `emptyUnf()` (header in Degree Works print order, typed-over ring and official GPA values, `degreeCreditsTotal` 120, terms, requirements, schedule), factories `newTerm/newCourse/newRequirement/newRow/newMeeting`, `normalizeUnf` (fills anything missing), `loadUnf/saveUnf` over `meta` key `unf` (checked: the outbox count stayed 0 after a save), `termsNewestFirst`, `allCourses`, `subjectCell` (`ABC 1234, 0`), `codeNoSpace` (`ABC1234`). Course attempted/earned/GPA hours/quality points are `null` = calculate from the grade, a number = typed over to match UNF. In-progress letters live in `course.prospective['YYYY-MM']`.
- 2026-11-30: 1.2 done. `js/unf-gpa.js` (pure, no storage) + `js/unf-terms.js` (term keys): UNF scale, `courseNumbers` (attempted/earned/GPA hours/quality points, typed-over values win), `termSummary`, `cumulative` (optionally through a term), `cumulativeByTerm`, `prospective(data, 'YYYY-MM')` (in-progress letters carried forward month to month; never written back; courses with no letter listed in `missing`), `creditsPercent`, `requirementsPercent`, and `supersededIds` for retakes with a policy switch: `'all'` (every attempt counts, the default) or `'replace'` (only the latest counts), because UNF's rule is still unconfirmed. `tests/unf-gpa.test.mjs` (`node --test tests/unf-gpa.test.mjs`, made-up data): 9 tests pass. Checked against the real transcript with a throwaway script kept outside the repo (~/.cache/vaults-work/unf-real-check.mjs): 55 GPA hours, 166.10 quality points, 3.02, and every term's quality points match View Grades. Cumulative by term: 2.88, 3.04, 2.75 (2.7452), 2.89, 3.02.
- 2026-11-30: 1.3 done. Vault `unf` (name UNF, num 05.2, parent `school`, theme `unf`, no notes) added to DEFAULT_VAULTS and ADDED_LATER (existing installs get it); route `unf` in app.js; `THEME_COLOR.unf` `#f6f8f7`; `css/unf.css` (navy bar, tabs, page `#f6f8f7`); `js/views/unf.js` is the shell: navy bar, tabs Degree Evaluation / View Grades / Schedule / Edit (`#/v/unf`, `/grades`, `/schedule`, `/edit`), each showing a "built in step …" note until its step lands; cabinet card for the folder (navy, overall GPA, course/term counts); folder skin; sw.js v21 caches the new files. School's own dashboard is unchanged. Tests: 76 pass (added: School's file lists School | Gradebook | UNF, Open UNF reaches its room, the tabs, and the UNF room in the all-rooms check).
- 2026-11-30: 2.1 done. `js/views/unf-edit.js`: `#/v/unf/edit` lists terms newest first (status pill, course count, term GPA) with an overall-GPA strip and an add-term form (name suggestions, status); `#/v/unf/edit:<termId>` edits one term (name, status, delete) and its courses: subject, number, section, title, campus, credits, midterm, final grade, CRN, repeated; under each course the numbers View Grades will print (attempted, earned, GPA hours, quality points) update live from `unf-gpa.js`, and a "Match UNF exactly" section types over any of them. Term strip shows term GPA and overall GPA through that term. Autosaves (400 ms debounce, "Saved on this device") to `meta` `unf` only. 44 px+ fields, one column on a phone. Tests: 81 pass (new: add a term, a 4-credit A- course shows 14.80 and a 3.70 term GPA, it is saved, and the outbox stays empty).
- 2026-11-30: 2.2 done. `js/unf-dw.js` (pure, 6 tests in `tests/unf-dw.test.mjs`): `rowState` (a row that points at a transcript course follows it: passed with at least `minGrade` (default C) = met; a course in an in-progress term = in progress; lower grade, W, F or NG = not met; a row with no course keeps its typed state), `rowCredits`, `sectionState` (badge typed or `auto` = MET only when every row is met), `sectionCredits` (typed wins, else the rows; class lists sum their credits), `STANDARD_SECTIONS` (the 10 catalog headings in print order: Degree in · General Education · Gordon Rule · Civic Literacy · Foreign Language · Major Prerequisites · Major · Honors · Credits NOT Required · Insufficient). Editor pages under the Edit tab (new menu: Terms & courses · Degree Works · Schedule · Prospective grades): `edit:degree` (the 18 header fields in print order, the two ring %, credits the degree needs, institutional/transfer/overall GPA, audit date; calculated values show as greyed placeholders, typing UNF's number overrides; the list of blocks with badge and credits; "Add the standard blocks"; add a block) and `edit:req:<id>` (title, kind requirement or class list, badge, credits required/applied, catalog term, GPA, policy text; rows with label, "follows this course" picker, needed grade, or typed state and credits; class-list rows have course, title, grade, credits, term, repeated, satisfied-by). Tests: 93 pass.
- 2026-11-30: 2.3 + 2.4 done.
  - **2.3 schedule editor** (`js/views/unf-edit-sch.js`, `#/v/unf/edit:schedule`): one card per class (code, title, day pills Mon–Fri, start/end time pickers, building + room or "Online (Distance Learning)"), optional "fill from a course you entered" for in-progress courses, ↑ ↓ to reorder (the week grid keeps this order, as UNF's does), delete; shows live how the card will read (`3:00 PM – 4:15 PM`, `15 / 1203`). Times stored as `HH:MM`; `fmtTime`/`timeRange` in unf.js.
  - **2.4 prospective grades** (`js/views/unf-edit-months.js`, `#/v/unf/edit:months`): for each in-progress term a board like the whiteboard: a row per course, a column per month (Spring Jan–Apr, Summer May–Aug, Fall Aug–Dec by default, stored in `term.months`, add/remove months), a letter picker in each cell, and under the columns the term GPA and the overall GPA each month would give (from `prospective()`), labelled as prospective. Nothing is written to a grade. **Make official** asks for the posted final grade (default: the last prospective letter), sets `course.final` (the prospective letters stay as history), shows the course as done with its circled grade, and offers to mark the term completed once every course has one. `defaultMonths`/`monthLabel`/`nextMonth` in unf-terms.js.
  - Tests: 96 headless checks pass (new: board columns and rows, B+C in January = 2.43 term GPA and 2.60 overall including an official B term, letters carry forward, nothing becomes official, Make official, a class saved with MW 15:00–16:15 building 15 room 1203) and 16 node tests.
- 2026-11-30: 3.1 done. `js/views/unf-grades.js` (`#/v/unf/grades`): the UNF portal look-alike per the spec: navy "UNF | Student" bar with the name, the "View Grades" crumb, "Student Grades - Name (ID)", the All Terms and Undergraduate filters (the term filter works), the GPA Summary box (All Terms `-`, Institutional, Transfer, Overall: typed official values win, else calculated; transfer defaults 0.00), "Course Work" with the search box (ALT+Y focuses it), and the 11-column table (sortable headers with arrows, striped rows, circled final grades, 3-decimal hours, 2-decimal quality points, blue titles and CRNs, subject `ABC 1234, 0`, newest term first, entry order inside a term). Full width on the page; on a phone the table scrolls sideways. Checked against the user's real transcript, entered locally only: 21 rows, Institutional and Overall 3.02, per-row numbers as in the screenshot. Tests: 104 headless checks pass.
- 2026-11-30: 3.2 + 3.3 done.
  - **3.2 Degree Evaluation** (`js/views/unf-degree.js`, the folder's first tab `#/v/unf`): the Degree Works Student View per the newer screenshot: "Degree Evaluation" title with print / email / menu icons (print works), grey-topped card with Student ID / Name / Program fields and the three info lines in print order (the combined GPA falls back to the calculated overall), Academic and What-If tabs (What-If shows a note for now: its content is undecided), the panel with the Format select, "Degree progress" rings (typed Requirements % and Credits % win, else calculated) and Institutional GPA, then "Audit date" and the blocks: a 2 px rule, 24 px heading, MET / NOT MET badge (red `#d42828` / green `#00804d`), the credits and catalog-term grid, the policy paragraph, icon rows (met, not met, in progress, nearly, prerequisite as inline SVG), class-list blocks (Course, Title, Grade, Credits, Term, Repeated, Satisfied by), then the Legend and Disclaimer. A row that follows a transcript course expands on click to show it (an addition: the original print shows rows collapsed). Calculated values: 43% credits and 6% requirements on the seeded test data.
  - **3.3 Schedule** (`js/views/unf-schedule.js`): the navy Monday to Friday header, blue cards (code, bold title, time range or "Distance Learning", rose pin + building / room or "Online") in each day a class meets, in entry order (checked: it reproduces the reference's Tuesday order), plus an optional "Sort by time".
  - Checked against the user's reference screenshots with real data entered locally only (nothing committed). Tests: 118 headless checks pass (new: header fields, info-line order, rings, badges, icon rows, row expansion, legend, What-If tab, schedule columns, entry order, card text, sort by time) and 16 node tests.
- 2026-11-30: 3.4 done (Opus). Each view rendered at its reference's exact width with the real data (entered locally only) and stacked against the screenshot, then measured and fixed:
  - **View Grades** (1918 px): everything was too big and loose → 14 px title, 10 px table text, 11 px filters, the GPA box 199 × 76 with 12 px values; link blue `#316699` (was too bright), crumb link `#3194d4`; grade circle a thin `#ababab` ring (was black); **light `#eeeeef` column lines**; **striping only in the link columns** (Course Title, CRN: `#f2f2f2` on even rows), as UNF does it, not whole rows; tiny grey sort arrows at the header's top-right; search box 310 × 16 with 9 px text; column widths measured from the reference (11.3 / 14.2 / 8.5 / 10 / 10.6 / 7.1 ×4 / 8.5 / 8.5 %); block spacing matched to within a few px.
  - **Degree Evaluation** (1334 px): page gutter 23 px; 30 px title; card 5 px grey top rule, fields 54 px tall with 32 px gaps; info lines 14 px, label/value spacing as printed; tabs 129 px, What-If regular weight, 16 px gap before the panel; **Institutional GPA moved next to the rings inside the dividers** (it was a third column); rings 68 px with a 3 px arc and the % at full size.
  - **Schedule** (1271 px): codes semi-bold 13.5 px, titles semi-bold 12.5 px, narrower UI font, 120 px cards with 4 px radius, and the pin redrawn as a small pushpin like the reference's.
  Tests still 118/118. Comparison images in ~/.cache/vaults-work/shots/cmp-*.png (they contain real data; local only).
- 2026-11-30: 4.1 done (Haiku). Offline shell checked: every JS module and CSS file is listed in `sw.js` (the School views and their data modules included); the cabinet assets are listed too (an earlier check reported them missing only because its path check did not strip the `./assets/cabinet/` prefix). README got a School section. `VERSION` v22. Plan complete: 13 of 13.
