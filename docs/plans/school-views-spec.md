# School views: the exact formats (spec for Phase 3)

What each reference page looks like, written down once so the views can be built to match. **No personal values here** (the repo is
public): labels, columns, order, colours and measurements only. The references themselves stay in `~/Downloads/notes-ref/SChool/`.
Colours were sampled from the user's screenshots. Where a screenshot doesn't show something, it is listed under "Not shown".

## 1. View Grades (the UNF student portal table)

Reference: `My grades view.jpg`, 1918 × 962 px, desktop layout.

**Page frame**
- Top bar, full width, navy `#0a233f`, ~32 px: wordmark "UNF" + thin divider + "Student" at the left in white; the student's name with a person icon at the right.
- Under it a white strip with one blue link, "View Grades" (link blue `#3194d4`, ~15 px). Page background `#f6f8f7`.
- Heading, bold ~16 px: `Student Grades - <Name> (<student number>)`.
- Two filters under the heading: a text dropdown "All Terms ⌄" and a bordered select "Undergraduate".

**GPA Summary box** (bordered, ~200 × 78 px, light grey border `#c4c5c5`)
- Title "GPA Summary" bold ~12 px, with a small blue link "View Details" beside it.
- Four cells in a row separated by thin vertical rules. Top line the value, bottom line the label in small grey:
  `-` / **All Terms**, `n.nn` / **Institutional**, `n.nn` / **Transfer**, `n.nn` / **Overall**. Values are blue; two decimals.

**Course Work table**
- Section title "Course Work" (~14 px) at the left; at the right a search box, placeholder `Search by Course Title or Subject Code (ALT+Y)` with a magnifier icon at its right end.
- Header row, white, small text (~11 px, dark), each sortable column with a small up/down arrow pair at its right edge.
- Columns, in this order (width share in brackets): **Subject** (12%), **Course Title** (14%), **Campus** (8%), **Midterm Grade** (9%), **Final Grade** (11%), **Attempted Hours** (7%), **Earned Hours** (7%), **GPA Hours** (8%), **Quality Points** (9%), **CRN** (8%), **Term** (7%).
- Rows ~31 px tall, striped: white and `#eeeeef` alternating. Text ~11 px.
  - Subject: course code with a space, then `, 0` (the section), e.g. `ABC 1234, 0`.
  - Course Title: a blue link (`#3194d4`).
  - Campus: a code (`MC`, `DL`).
  - Midterm Grade: `S` or empty.
  - **Final Grade: the letter inside a circle** (~38 px across, 1 px dark ring `#151618`, white inside), centred in its cell. Letters as UNF gives them: `A A- B+ B B- C+ C C- D+ D D- F`, and `W`, `NG`, `NC`, `P`.
  - Hours: three decimals (`3.000`, `0.000`). Quality Points: two decimals (`9.90`). CRN: a blue link. Term: `Spring 2026` style.
- Order: newest term at the top, and within a term the order the courses were listed (not alphabetical).
- Numbers behind the columns: Attempted = course credits; Earned = credits if passed else 0; GPA Hours = credits if the grade counts in GPA else 0 (W, NG, NC, P, S do not count; F counts); Quality Points = grade points × GPA Hours.

## 2. Degree Evaluation (Degree Works, Student View)

References: `updated screenshot.png` (1334 × 629, the current top of the page) and `Ellucian Degree Works Dashboard.pdf` (an older print, the sections below the header).

**Header** (page background `#fafafa`)
- Title "Degree Evaluation", bold ~32 px, black; at the right three icon buttons: print, email, "⋮" menu.
- A white card with a 4 px grey top rule (`#a7a8a9`) and soft shadow. Inside, three read-only outlined fields in a row, each with a tiny label above its value: **Student ID**, **Name**, **Program** (field fill `#f8f8f8`, 1 px grey border, radius ~6 px).
- Below the fields, "label value" pairs, label bold ~14 px, value regular, wrapping onto lines in this order:
  1. **Level**, **Classification**, **Major**, **Degree**, **College**
  2. **Combined Transfer & Institutional Undergraduate GPA**, **Assigned Primary Advisor**, **Academic Standing**, **Cohort**
  3. **Cohort Term**, **Graduation Deadline**, **Matriculation Term**, **Athlete**, **Honors**, **International**
  (The older PDF print shows Name/Program only, a "Show more" toggle and a slightly different order; follow the newer screenshot.)

**Tabs** under the header card: **Academic** (active: bold blue `#026bc8` text with a 3 px blue underline) and **What-If** (plain grey).

**Panel** (white card)
- Left: a bordered select, floating label "Format", value "Student View".
- Middle (after a thin vertical rule): "Degree progress" (bold ~17 px) over two rings (~68 px, thin 4 px arc, track `#f0f0f0`, arc grey `#a7a8a9`, the percentage centred inside in grey), labels under them: **Requirements**, **Credits**. Beside them **Institutional GPA** (small) over a large number (~24 px).
- A vertical rule closes the panel.

**Audit body** (from the PDF; one block per requirement, top to bottom)
- "Audit date" line: `Audit date  MM/DD/YYYY h:mm AM/PM` (label bold).
- Each block starts with a 2 px dark rule, then:
  - Heading in bold ~24 px sans-serif (Roboto-like), e.g. `Degree in <Degree name>`.
  - A status badge under it, outlined, uppercase, ~13 px, radius 3 px: **NOT MET** in red `#d42828` (border and text) or **MET** in green `#00804d`.
  - A two-column meta grid in grey ~15 px: `Credits required: N` | `Catalog term: Fall 20XX`, then `Credits applied: N` | `GPA: n.nn` (blocks without credits show only Catalog term and GPA).
  - A justified policy paragraph (regular ~15 px, line height ~1.5) when the section has one.
  - Rows: one per sub-requirement, a status icon at the left, the label in capitals, separated by thin rules (`#ddd`).
- Block order and the row labels, as in the sample print: **Degree in `<name>`** (no rows) · **General Education Requirements - N** (Communications, Humanities, Social Sciences, Mathematics, Natural Sciences, Additional General Education Credits) · **Florida Gordon Rule** (Communication (Writing) Gordon Rule Courses, Computation (Math) Gordon Rule Courses) · **State of Florida Civic Literacy Requirement** (Information, Florida Civic Literacy (Test)-Still Needed, Florida Civic Literacy Requirement (Approved Course), Additional Information) · **State of Florida Foreign Language Requirement** (Foreign Language Requirement Satisfied, Additional Information) · **Major Prerequisites, `<Major>`** (one row per required course: Programming I, Principles of Financial Accounting, Principles of Managerial Accounting, Computer Applications for Business, Principles of Macroeconomics, Principles of Microeconomics, Calculus for Business, Elementary Statistics for Business) · **Major in `<Major>`** (Requisite Requirement, Core Requirements, Major Requirements, Major Electives, Oral Exit Requirement, Additional Courses) · **University Honors Requirements** (an advisor note row, Hicks Honors Foundation Curriculum - FTIC, Symposium, Honors Capstone Requirement) · **Credits NOT Required for Total Hours** · **Insufficient**.
- The last two list classes, not requirements. Heading + `Credits applied: N   Classes applied: N`, then one block per class with a label column (bold ~14 px) and a value column: **Course**, **Title**, **Grade**, **Credits**, **Term**, **Repeated** (`(R)` when repeated), and a bold `Satisfied by:` line for credit from tests (for example an AP exam).
- Status icons (circle ~20 px at the row's left): **Met** = green check in a ring; **Not met** = empty red ring; **Met (with classes in-progress)** = blue ring half filled; **Nearly met - see advisor** = amber "!" in a ring; **Prerequisite** = blue clipboard-check; `@` = any course number; `(R)` = repeated class.
- **Legend** block at the bottom (the six lines above) then a **Disclaimer** paragraph and, in the print only, a footer "Ellucian Degree Works - © …".

## 3. Schedule (week grid of cards)

Reference: `schedule view.jpg`, 1271 × 477 px.

- A navy header band `#0a2140`, ~42 px, five equal columns **Monday, Tuesday, Wednesday, Thursday, Friday**, white bold ~15 px centred. No weekend columns. Page white.
- Under each day, the day's cards stacked vertically, ~10 px gap, column gutter ~12 px. Friday is shown even when empty.
- Card: light blue `#ddebf8`, radius ~6 px, ~235 × 120 px, text centred, four lines:
  1. course code (`ABC1234`, no space), regular ~15 px;
  2. course title, bold ~13 px;
  3. the time `3:00 PM – 4:15 PM` (en dash, regular ~13 px grey) — or, for an online course, the words `Distance Learning`;
  4. a pin (📍 in rose `#d03d73`) then `building / room` (e.g. `15 / 1203`), or `Online`.
- A course that meets on several days gets a card in each of those columns.
- Order inside a day is **the order the courses were registered**, not by start time (the reference shows a later class above an earlier one on the same day). Build it that way, and offer "sort by time" as an extra, not the default.

## Not shown in any reference (ask before guessing)

- What the **What-If** tab shows (idea: the prospective GPA planner).
- Hover, focus and pressed states on rows, tabs and cards; the sort arrows' behaviour; what **View Details** opens.
- How the original pages look on a phone (all three are desktop captures). For the app, the rule is the same layout scaled to fit, with the table scrolling sideways, until the user says otherwise.
- The expanded rows inside each Degree Works block (the print collapsed them).
