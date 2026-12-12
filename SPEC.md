# Schoology Dashboard Extension — build contract (SPEC)

Repo: `schoology-grades-extension` (public, @megahirt).
This file is the interface contract
between the three build workstreams. Do not change an exported function name or a
storage key without updating this file and every caller.

## Platform priority: SAFARI FIRST, Chrome second (decision 2026-11-06)

Many students use Safari (school Macs and iPhones), so the Safari version is what
matters most. Chrome (Web Store, $5 one-time, Unlisted) is second.
- Shared codebase must be Safari-compatible from day one: use the
  `webextension-polyfill` and the `browser.*` namespace with Promise-based APIs
  everywhere (never `chrome.*` callbacks as the primary path). The polyfill is
  bundled; no remote code (MV3 bans it anyway).
- AVOID Chrome-only APIs as primary paths. In particular, do NOT make the
  offscreen `DOM_PARSER` the primary parse route — it is Chrome-only and does
  not exist in Safari. The bundled pure-JS parser (`node-html-parser`) is the
  portable default that works in Safari. Offscreen may exist only as a
  Chrome-only enhancement, never as a dependency.
- Do NOT use Chrome-only APIs the shared code depends on: no `sidePanel`, no
  `declarativeNetRequest`, no offscreen document in the critical path. Use the
  common subset: `storage`, `alarms`, `runtime` messaging, `tabs`, `scripting`,
  content scripts, action popup. Safari supports service workers for web
  extensions since Safari 16.4 — target modern Safari.
- Safari distribution is part of the build, not a follow-up: `xcrun
  safari-web-extension-packager` (new name; formerly safari-web-extension-converter
  — try the packager name first) produces the Xcode project + macOS app wrapper
  from the shared extension folder; since iOS 26, App Store Connect's web Safari
  Web Extension Packager can also package a ZIP upload with no Mac/Xcode.
  Distribution is via the Mac App Store only (no separate Safari Extensions
  Gallery; do NOT treat Developer-ID notarized outside-store distribution as
  viable). After conversion, strip browser_specific_settings/key/side_panel/
  offscreen from the manifest. Local testing: Safari Settings > Developer >
  Allow Unsigned Extensions (resets every Safari quit) > Add Temporary
  Extension, or the Xcode loop (open .xcodeproj, Product > Run, enable in
  Safari Settings > Extensions); debug via Develop > Web Extension Background
  Pages. Enabling the extension is NOT the same as granting page access —
  per-site / Always Allow access must be granted separately or the content
  script never runs. TestFlight is the reliable route for other Macs (100
  internal / 10,000 external testers, 90-day builds, first external build needs
  Beta App Review). Review checks Guideline 4.4 (containing app must have real
  functionality, e.g. help/settings screen — must not be blank) and 2.1
  completeness; plan 1–7 days, submit 2–3 weeks early (Oct 2026 reports show
  12–22 day tails for first submissions; never promise tighter timing). Updates
  ride with app updates: bump CFBundleShortVersionString per release and
  CFBundleVersion per upload. Apple Developer Program $99/year; a free Apple ID
  (Personal Team) cannot distribute at all and its profiles expire in 7 days.
  The account owner must personally: Apple ID + 2FA, enrol as Individual, verify identity,
  pay $99, accept the licence, create API key/certs, add a helper via App Store
  Connect roles (never share his Apple ID password/2FA). CI can build/submit on
  macOS runners (secrets: base64 .p12 + password, provisioning profiles, App
  Store Connect API key, Team ID); Xcode Cloud has 25 compute hours/month
  included with membership.
- The live background-fetch probe runs in SAFARI as the primary target (and
  Chrome as well if cheap). Report Safari results first.
- GitHub Actions CI covers both browsers; the release workflow produces the
  Safari path first, Chrome second.
- README must state Safari-first and why (students use Safari).

## Background (verified research, 2026-11-06)

- Manifest V3. One shared codebase for Chrome and Safari.
- NO Schoology API, NO OAuth, NO stored Schoology password. Auth = the user's
  existing logged-in browser session (cookies).
- The Schoology REST API Grade object has NO "missing" flag (exception is only
  1=excused, 2=incomplete). The Missing flag lives ONLY on the Grades web page
  (orange hexagon / text "Missing"). A plain numeric 0 is NEVER treated as Missing.
- Background service-worker `fetch(url, {credentials:'include'})` + host_permissions
  is the primary data path, but it is NOT proven for Schoology (community reports
  say SW fetch sometimes does not attach cookies). The live probe (test/probe/)
  must test it against real Schoology. Fallbacks in order: (1) fetch+parse from
  the popup page, (2) hidden background tab + content script.
- Parent detection: `GET {base}/iapi/parent/info` returns JSON with `view_mode`,
  `view_child`, and child profiles. Per-child JSON endpoints are parameterised by
  child UID (`/iapi/parent/overdue_submissions/<uid>`, `/home/feed?children=<uid>`).
  Whether HTML Grades pages accept a per-child parameter is UNVERIFIED — the
  extension must not assume it; it fetches per-child data via the parameterised
  endpoints and per-course pages, and records what worked.
- Data volume is tiny; `chrome.storage.local` is the source of truth. Never keep
  fetched grades only in service-worker globals (SW terminates after ~30s idle).
- NO LLM anywhere in the extension. All verdicts are deterministic arithmetic.

## Rules engine (deterministic, customizable)

Defaults (the shipped default rules — defaults, NOT hard-coded for everyone):
- `gradeThreshold: 75` (75 passes, below 75 is NO-GO)
- `missingThreshold: 2` (NO-GO if missingCount >= 2; one Missing alone is GO)
- `overdueThreshold: 4` (NO-GO if 4 or more Overdue items; slider 2-8)
- Badge states the reason: "NO-GO — Missing work", "NO-GO — Low grades",
  "NO-GO — Missing work + Low grades", otherwise "GO".
- "Missing" = ONLY items explicitly marked Missing on the Schoology Grades page.
  Missing work due before the current grading period began (the latest
  quarter that has started, else the semester) is left out entirely: it can
  no longer be turned in, so it neither shows nor counts toward NO-GO.
  Submitted work from an earlier period still waits on the teacher.
  Ungraded + not-Missing = in-between, OK, not counted. To Do overdue flags ignored.
- "Calendar" section (every view, just above Classes; `renderMiniCalendar`,
  `miniMonth` in `src/calendar-view.js`): a month in whole weeks of Monday
  to Friday only (weekend work isn't shown there, even when there is some;
  the calendar page shows it; a week whose weekdays are all another month's
  is left off), each day's number and a dot per item in its class's border color
  (red when missing or overdue, gray for custom tasks), at most 4, then
  "+N". Today is outlined. Nothing to hover or tap on the days (a screen
  reader hears each day's work). ‹ › flip to earlier and later months (the
  dashboard keeps how far, for as long as it's open); then a bold gray Open
  calendar button opens the calendar page (the dashboard's only way to
  it: the header has no calendar button). Not shown when the grades couldn't be read.
- "Hot off the press" section (every view, above Classes; `recentGrades`):
  graded items due today or in the 4 school days before it (weekdays only),
  newest due date first, at most the 10 newest, one line
  each: "Title  Class  N days ago  33/34 A+ 🔥 97%". The due date stands in
  for when it was graded. A school break (2+ weekdays with nothing due across
  the family, plus the weekends next to it) doesn't count toward the 4 days,
  up to 28 days back (`recentGradesFrom`, `familyDueDates`). The title is
  green at `doingWellPercent` or above; 🔥 follows an A or A+; a grade below
  the passing grade is red with 😮. Hovering a row shows its full title,
  points and due date.
- GO/NO-GO is shown in the parent view only. A student's own view shows a
  "things to finish first" note instead.
- Class list: a class with no grade yet for the current quarter shows "—"
  there; its semester grade stands (and is what GO/NO-GO uses).
- Due soon: outstanding (not yet graded) items due from now through the end
  of the second school day (Monday to Friday; today counts when it's a
  weekday; `dueSoonEnd`): Mon–Thu, today and tomorrow; Friday, through
  Monday; Saturday and Sunday, through Tuesday. Work due on a weekend day in
  that span shows too. Only weekends are skipped (holidays aren't known
  ahead). `dueToday` is today; `dueTomorrow` is the rest of the span,
  labelled "Tomorrow" or the short weekday ("Tue"). No due time given = due
  at end of day. Missing items always stay in Missing.
- Tests & projects (🗓️, right under Due soon; `testsAhead`): unfinished tests,
  quizzes, projects and test reviews due after Due soon's span, up to the
  Monday after next week (`testsAheadEnd`; weeks run Monday to Sunday, but
  on a Sunday the coming week counts as this week) and never past the end of the
  current quarter, counting the exam days right after it (`currentPeriodEnd`;
  a class with no quarters stops at the semester's end; no cap when no dated
  period holds today; work due at the period's last minute counts). What counts (`big-work.js` `bigKind`, from the title and the
  grading category, whole words, any case): a test has test, quiz, exam or
  midterm in the title or the category ("Assessments" alone doesn't count);
  a project has project, presentation, speech, essay, report or "paper" (not
  "on paper") in the title, or project/presentation in the category; a
  review has review or "study guide" and a test word in the title or
  category. Unfinished = not graded, submitted, marked, Missing, excused or
  past due. Nothing is listed twice: items within Due soon stay there with a
  small "test", "project" or "review" tag. Each line shows the short weekday
  ("Thu"), with the date ("Thu, Dec 17") only when another day ahead in Due
  soon or this section falls on the same weekday (`aheadLabel`). Ordered by
  due date only (a review is not moved next to its test). Hidden when
  empty. No effect on GO/NO-GO, the week bar, streaks or records.
- Overdue (😬, right after Missing): items past their due date AND time with no
  grade, no submission, no family mark and NOT Missing (nor excused or
  incomplete), due in the current grading period (quarter). Oldest first, one
  tight line each: the title (cut short if needed) and how many days late.
  Often it's paper or in-class work Schoology never shows as submitted, so a
  parent OR the student can mark it turned in (a parent's marks count on
  Overdue items only); a marked item stays in place, struck through, with
  Undo. Overdue counts toward GO/NO-GO only at its own Family rules limit
  (overdueThreshold, default 4, slider 2-8). Past-due work from an earlier
  period disappears. The card and the closed panel tab show Missing and
  Overdue counts (no Due soon count). This week's progress bar counts this
  week's work plus this quarter's earlier Missing and Overdue work; an opened
  class lists that earlier work too, Overdue marked 😬.
- "Waiting on teacher" (near the bottom of the dashboard) holds:
  - Submitted work Schoology hasn't graded yet, whether or not the teacher
    marked it Missing. It does NOT count as Missing (no Undo: Schoology
    reported it). It leaves Waiting once graded.
  - Items the family marked, each with Undo, plus the note "Marking
    something done or turned in is for your own use — nobody is notified.":
  - "Turned in" on a Missing item: while Schoology still shows it Missing it
    waits here and does NOT count as Missing. Once Schoology grades it or
    removes the Missing mark it drops out on its own.
  - The grey ✓ "Mark as done" on a Due soon item: it leaves Due soon and waits
    here until graded, even after its due date. If the teacher marks it
    Missing it counts as Missing again (a "done" mark never hides Missing).
  Stored as `turnedIn` and `markedDone`: `{ [studentUid]: [assignmentId] }`.
- Own tasks (`src/my-tasks.js`, settings page "Custom tasks"): things Schoology doesn't track (band practice, vocabulary
  review), each on chosen days of the week, with an optional time and end
  date. A student keeps their own; a parent keeps a list per child (a box
  per child on the card). Each shows in Due soon once, on its next day in
  Due soon's span (no tag), and is ticked off like other work by
  whoever is looking, a parent too (id `mine:<task>:<date>`). Only the days ticked off are stored, and they
  are kept, for a future calendar of what was done. A missed day
  just goes away: never Missing or Overdue, and never part of GO/NO-GO, the
  week's bar or records. On the card each task can be edited, turned off
  and on, moved up or down, and removed (trash icon). Past its end date a
  task stays in the list, turned off; turning it on clears the end date. A
  + by the Due soon heading ("Add your own task", or "Add a task for Sam")
  opens the card for that child (`options.html?kid=<uid>#my-tasks`).
- Class looks (`src/class-look.js`, settings page "Classes"): each class has
  a light color (10, `PALETTE`; no red, which means missing or overdue) and
  an icon (`ICONS`, about 45 high-school subjects). Until one is picked,
  colors go in turn by the class's place and the icon is a best guess from
  the class's name (`guessIcon`; "other" 📘 when nothing fits). The
  settings card lists one child's classes, the ones Classes shows (a parent picks the child), each
  with an icon menu and ten color swatches; a pick saves at once to
  `classLook`. The color shows on the calendar (items, dots, key) and as a
  bar left of each class in Classes; the icon shows before the class's name
  in Classes and in the calendar's key (`classLooks`).
- Refresh: one at a time (`startRefresh` in background.js; a second request
  joins the running one; gives up after 2 minutes). Progress is stored as
  `refreshState` `{ running, startedAt, done, total, label, finishedAt, ok,
  error }`, so every popup and panel shows a "Refreshing grades…" banner
  with a progress bar and a greyed-out refresh button.
- Auto-refresh: each Schoology page load (top frame) sends
  `schoology-page-loaded`. The background refreshes when the stored data is
  older than 60 minutes and the page is on the configured Schoology site.
  A parent refresh briefly switches Schoology's "viewing as" child, so a
  Schoology page that loads during one gets a "Reload page" notice.
- Partial data: when some grade rows could not be read, the verdict shows
  UNKNOWN instead of GO/NO-GO.
- Service-worker HTML parsing uses parse5 (spec-compliant). Live Schoology
  leaves `<span class="has-dropbox-icon grade-pending-icon">` unclosed on
  ungraded submissions; the earlier non-spec parser dropped every later row.
- Class grades (`parser-core.js`): `grade` (what GO/NO-GO uses) is the
  current quarter: a grading period nested under a semester, not an exam,
  whose dates include today; between quarters, the latest one that has
  started. A quarter that has started with no grade yet, or a course with no
  quarters, falls back to the semester or course grade (`gradeLabel` says
  which, and the dashboard notes it). `overallGrade` / `overallLabel` is the
  second column: "Semester" (the current semester) until a later semester
  has any grade, then "Overall" (the course grade, or the semesters' average).
- Links: every assignment title with a Schoology page links to it, and
  every class title links to that class's grades, opening in a new tab.
  For a parent these use Schoology's preview link
  (`/course/<id>/preview/<child uid>/parent?url=…`), which also switches
  the viewed child; `/course/<id>/student_grades` is 403 for any other child.
- Class names are tidied for display (`src/names.js`): a leading number
  ("07 English" -> "English") is dropped, and a short all-caps code
  ("BPL ") is dropped when it starts two or more of the child's classes.
  A code on one class only ("US History") stays.
- Grade chart: clicking a class name or its bar opens (and closes) a chart
  under it: each graded assignment as a dot (green at/above the passing
  grade, red below), the class grade over time as a line from the first
  day of school to today (one line per grading period, each starting
  fresh), and a dashed passing line; desktop hover shows the class grade at
  that date. The line is rebuilt from the graded assignments
  (`src/grade-history.js`): points earned / possible, or category weights
  ("(35%)" on the grades page, parsed into `course.categories`). Missing
  work counts as zero; its points are worked out from the period grade
  Schoology shows, so the line ends on Schoology's number. The class's
  Schoology link sits under the chart. Drawn by `src/grade-chart.js`.
- The class list leaves out sections with no grade data (no course grade and
  no graded assignment, e.g. advisory or house group): `hasGradeData()`.
  Their teacher-marked Missing items, if any, still count.
- Dashboard panel: Safari has no extension side-panel API, so the content
  script docks the dashboard on the right edge of Schoology pages
  (`src/panel.js`, a shadow root that never touches Schoology's elements; a
  bottom sheet on phones). Settings › Display › Panel style: Floating (over
  the page, with a shadow) or Docked (`panelStyle: 'docked'`: no shadow, and
  Schoology's page narrows to the space left via a class on <html> and a
  small style element, both removed when the panel closes). The toolbar popup shows the same view
  (`src/dashboard-view.js`). `settings.showPanel` turns the panel off.
- Calendar page (`popup/calendar.html`, `src/calendar-view.js`), opened by
  the Calendar section's Open calendar button (message `open-calendar`): one
  child's work by due date, a week (Monday to Friday, a column a day) or a
  month (whole weeks of Monday to Friday, up to 3 items a day, then "+N
  more"). Saturday and Sunday show only when a weekend shown has work on
  it: then they share a narrow Weekend strip after Friday (about a third of
  a day wide), Saturday over Sunday; in a month the strip is in every week
  so the weeks line up, with 1 item a day there, then "+N". A month leaves
  off a week whose Monday to Friday all belong to another month (the 1st
  on a weekend; `monthWeeks`), unless its weekend is this month's and has
  work; its counts leave that week out too. Close (right of Print, as on
  Settings) closes the tab and goes back to Schoology. It shows the
  same classes as the dashboard's Classes (`visibleCourses`: only classes
  with grade data). Each class has its own color (`classColors`, from
  `classLook`; custom tasks are gray): an item is white with black text,
  its class's color a bar on its left; tests (light purple) and projects
  (light blue) have their own fill, bold, whatever the class; missing and
  overdue work is filled light red (over a test's or project's fill). The
  key below lists each class in its color with its icon, then Missing /
  Overdue, Test and Project in their fills (no Done entry).
  Print (in the header, right of Week / Month; or the browser's own Print)
  prints the week or month shown on one landscape page, drawn as on a wide
  screen even from a phone or a narrow window (the phone layout is for
  screens only), without the buttons, shrunk to fit if needed
  (`printScale`). On paper each piece of work not done yet (and each
  custom task not ticked off) has a box before its title to tick by pencil. Where an item stands (`weekState`) shows in its text:
  done is struck through, missing and overdue are red (missing with
  Schoology's Missing icon, overdue with 😬); tests and projects have their
  own fill (`bigKind`). Graded work shows its percent and the emoji Hot off the
  press uses when grades are shown. Class names show only in the key and
  the hover text. Today is outlined. ‹ Today › move a week
  or month at a time (arrow keys too); a parent switches children; the
  choice stays in the address (`?uid=&view=&date=`). Excused work is left
  out. On a phone the week is a list and the month shows a dot per item in
  its class's color (red when missing or overdue).
  Custom tasks show on their days too (`calendarItems` with `{ tasks, done }`):
  done on each day ticked off (`mine:<task>:<date>` in `markedDone`, kept
  even if the task was later changed, turned off or ended), faint on past
  days that weren't ("skipped", not counted), coming up ahead; never before
  the day the task was added (from its id) or after its end date.
- Print page (`popup/print.html`, `src/print-view.js`): one child on one
  sheet of Letter paper; long lists are cut with "+N more", then the sheet
  shrinks to fit. A grey Close button closes the tab and goes back to
  Schoology (`closeThisTab` in `src/close-tab.js`, shared with Settings).
  A parent with two or more children gets a box per child
  in the bar instead, with the child they were looking at ticked, and the
  page waits for the Print button. One ticked: that child's sheet. Two or
  more (`?uids=`): a strip per child, up to 3 a page (4 = 2 +
  2, 5 = 3 + 2: `familyPages`), with a dotted cut line between strips. A strip (`renderSlip`) has a
  one-line header (name, GO/NO-GO when shown, date) and Missing, Overdue, Due
  soon and Tests & projects, each with a box to tick; no class table. Hot off
  the press comes last when there's room: it's shortened first (to 2, `shortenOptional`), then
  left out, before the to-do lists are cut (to 2 each).

`extension/src/rules.js` (pure JS, no chrome APIs, importable by node tests):
- `DEFAULT_SETTINGS` — object: `{ gradeThreshold: 75, missingThreshold: 2, overdueThreshold: 4,
  notSoGoodDays: 7, showGoNoGo: true, gradeVisibility: 'both',
  gradeDisplay: 'percent', showPanel: true }`
- `computeVerdict({ missingCount, lowestClassGrade, settings })` ->
  `{ verdict: 'GO'|'NO-GO', reasons: string[] }` where reasons use the exact
  badge wording above.
- `summarizeStudent(courses, settings, turnedInIds?, doneIds?)` -> per-student summary (also `waiting`):
  `{ missingCount, missingItems, lowestClassGrade, lowClasses, dueToday,
    dueTomorrow, doingWell, notSoGood, testsAhead, verdict }`. Every item
  carries `bigKind` ('test' | 'project' | 'review' | null). With
  `settings.hideOldOverdue` (off by default), `overdueItems` leaves out work
  due more than `OLD_OVERDUE_DAYS` (7) days ago.
- `dueSoonEnd(now)` -> Date: local midnight after the second school day.
- `testsAheadEnd(now)` -> Date: local midnight on the Monday after next week
  (on a Sunday, the coming week is this week).
- `currentPeriodEnd(course, now)` -> Date | null: the end of the quarter that
  holds now, through an exam period starting the next day; else the end of
  the semester that holds now; null when no dated period holds now.

`extension/src/big-work.js` (pure JS):
- `bigKind(title, category = '')` -> 'test' | 'project' | 'review' | null.
- `categoryTitle(assignment, course)` -> the grading category's title, or ''.

## Real-vs-skip classifier

`extension/src/classifier.js` (pure JS):
- `classifySection(section)` where section = `{ name, gradedItemCount,
  hasPeriodGrade, assignmentCount }` -> `{ recommendation: 'include'|'check'|'skip', score, reasons[] }`.
- Scoring (deterministic, documented in code): +40 if a period grade is posted,
  +3 per graded item (cap +30), +1 per assignment (cap +10), -15 if the name
  matches advisory/study-hall/house-group/advisory patterns (case-insensitive:
  'advisory','study hall','house group','homeroom','mentor').
  Thresholds: score >= 60 'include', 25–59 'check', < 25 'skip'.
- Real classes have real grades posted; advisory/study-hall types have very
  little grade information. The dashboard shows only classes with grades
  posted (`hasGradeData`); there is no per-class setting.

## Grades HTML parser

`extension/src/parser-core.js` is DOM-agnostic (browser DOM in the content
script, `node-html-parser` via `extension/src/parser.js` in the service worker
and tests). The markup it reads was **verified against live Schoology on
2026-11-06** (parent account, `/parent/grades_attendance/grades` and
`/course/<id>/student_grades`); the full annotated structure is in the
parser-core.js header.

- `parseGradesHtml(html, { courseId, courseName, sourceUrl, baseUrl, now } = {})` ->
  `{ courses: [{ id, name, sectionTitle, grade, gradeSource, periods, assignments, url }],
    parseWarnings: string[] }`.
- One course per `.gradebook-course` block; one assignment per `tr.item-row`,
  **including rows with class `hidden`** (items in collapsed grading periods).
- Assignment: `{ id, title, kind, due (ISO|null), dueText, score, maxPoints,
  letterGrade, status: 'missing'|'incomplete'|'excused'|'graded'|'pending'|'overdue',
  submitted, submissionNote, gradePending, periodId, url, sourceUrl }`.
- Missing = ONLY the teacher's Missing exception (`.exception-icon.missing` /
  `.exception-text` "Missing"). NEVER inferred from a 0 score, from overdue, or
  from a missing submission. A Missing row can also carry "This student has
  made a submission that has not been graded" (teacher lag) — kept as
  `submitted: true`, still Missing.
- Class grade: the course-row grade when shown, else the top-level grading
  period (semester) containing today, else the latest graded one.
- SELF-CHECK: grade rows present but nothing parsed -> `error: 'PARSE_EMPTY'`;
  callers show "could not read grades", never a green GO.

## Schoology fetch layer

`extension/src/schoology.js` (global `fetch`, injectable `fetchImpl`; all
requests `{ credentials: 'include' }`; endpoints verified live 2026-11-06):
- `createClient({ baseUrl, fetchImpl })` -> `{ detectAccount(), fetchPage(url),
  fetchPage(url), fetchStudentDashboard(), fetchParentDashboards(),
  runLiveProbe(url) }`.
- `detectAccount()`: `GET /iapi/parent/info` -> `{ response_code, body: {
  session: { view_mode, view_child }, children: { "<uid>": { uid, username,
  profile_tiny } } } }`. Children present => parent; else a logged-in `/home`
  => student; a login page => loggedOut.
- Parent flow (`fetchParentDashboards({ courseIds, first, onChild, … })`):
  1. Every child's whole report at once (`REPORT_PREVIEW_CONCURRENCY`, 3, at
     a time), for each child with a class id from the last refresh
     (`courseIdsOf(saved dashboards)`):
     `GET /course/<class id>/preview/<child uid>/parent?url=parent/grades_attendance/grades`.
     Verified live 2026-12-03: one 200 page, not redirected, showing that
     child even while the session views another. It is believed only if it
     is a signed-in 200 page at the same address, the page settings name the
     child (`"uid":<child>,"name":"…"`), it parses into classes, and no
     assignment link names another child (`source.attribution`
     `preview-page-confirmed`). A class that isn't the child's answers 403.
  2. Then one child at a time, the child on screen (`first`) first: a child
     whose preview failed any check is read the old way —
     `GET /parent/home?child_uid=<uid>` (switches the session's viewed
     child), confirm `view_child` via `/iapi/parent/info`,
     `GET /parent/grades_attendance/grades`, confirm `view_child` again
     (`view-child-confirmed`; any mismatch => verdict UNKNOWN, never another
     child's grades) — and that child's assignment pages are checked
     (`checkOverdueWork`, two at a time, every page must name the child).
     Assignment pages are never read for two children at once: their links
     redirect, and the page shows whichever child the session is on by then.
     `onChild` saves each child as soon as they're done.
  The originally viewed child is restored afterwards. See
  `docs/refresh-speed-experiment.md` for the live measurements.
- Student flow (NOT verified live — no student account was available):
  `GET /grades/grades`, falling back to `/course/<id>/student_grades` for the
  courses linked from `/home`.
- Not used: `/iapi/parent/overdue_submissions` (omits teacher-marked Missing
  items, includes non-Missing ones) and `/home/feed` (submission events only).

## Storage keys (browser.storage.local)

Kept per site and per signed-in person (extension/src/storage.js, "PER SITE
AND PER USER"). A **user key** is stored as `<key>@<origin>#<uid>`, a **site
key** as `<key>@<origin>`, a **shared key** as it is.

User keys (one person's account on one site):

- `dashboards` — `{ [studentUid]: { studentName, pictureUrl, courses, summary,
  updatedAt, source } }`.
- `account` — `{ type, children, detectedAt }`.
- `records` — personal bests (rewards.js), which only go up.
- `dailyLog` — one entry a day (daily-log.js), for streaks and records.
- `turnedIn` — `{ [studentUid]: [assignmentId, ...] }` marked turned in.
- `markedDone` — `{ [studentUid]: [assignmentId, ...] }` (Due soon) marked done.
- `classLook` — each class's color and icon picked in Settings (`src/class-look.js`): `{ [courseId]: { color: paletteId, icon: iconId } }`; a class not in it gets the color in turn and the best-guess icon.
- `myTasks` — own repeating tasks (`src/my-tasks.js`): `{ [childUid]: [{ id, name, days: [0-6], time?: 'HH:MM', until?: 'YYYY-MM-DD', off?: true }] }`, in the person's order; a student's own under `self`.
- `classAdmins` — `{ [courseId]: { uids, at } }`, each class's admins, kept a
  month (Email the teacher).
- `classTeacher` — `{ [courseId]: uid }`, the teacher last emailed per class.
- `dashboardChild` — the child last picked in any popup or panel.
- `noSubmissions` — assignments whose own page says nothing is turned in
  online (assignment-page.js), left out of Overdue.

Site keys:

- `refreshState` — the running or last refresh: `{ running, reason, done, total,
  label, startedAt, finishedAt, ok, error }`.
- `user` — who the site shows: `{ uid, name, type, signedOut, checkedAt }`.
- `loginUrl` — the site's own sign-in page, as last seen in a tab.

Shared keys:

- `settings` — the settings object (rules.js DEFAULT_SETTINGS plus
  `schoologyBase`; dev builds also keep `lastGradesUrl`).
- `sites` — the origins that have data (the popup's site switch, the alarm).
- `usersSeen` — `{ "<origin>#<uid>": "YYYY-MM-DD" }`, the last day each person
  was signed in. pruneStaleUsers removes the user keys of anyone not seen
  for 90 days (except whoever a site shows), on install, update and browser
  start.
- `panelOpen` — whether the in-page panel is open.
- `whatsNewPending` — `{ version, from, at }` after an update, until What's
  new has been shown.
- `seenItems`, `weekSeen`, `markNoticeSeen` — what the dashboard has already
  highlighted (new items, this week's bar, the marks notice).
- `demoMode` — demo mode is on (demo-mode.js); demo data replaces the rest.
- `liveTest` — the latest live-probe evidence object (dev builds).

## Messages (browser.runtime.sendMessage)

To the background (background.js `onMessage`). From a content script (a
Schoology tab) the site is always the tab's own origin, never a value in the
message; extension pages (popup, options, dashboard) may name a `site`.

- `refresh-now` — start a refresh of the site; answers when it ends.
- `page-user` — a page's `{ uid }` or `{ signedOut, loginUrl }`: who is signed
  in on the site.
- `schoology-page-loaded` — a Schoology page opened (refresh when
  `autoRefresh` is on and the data is old).
- `grades-scraped` — `{ url, courses }` read from a Grades page in the tab.
- `get-dashboards` — the site's saved dashboards.
- `teacher-compose-url` — `{ courseId, uid }`: Schoology's compose page for
  the class's teachers (same origin as the site only).
- `view-child` — `{ uid }`: make the parent's session view that child.
- `open-print` — open the print sheet for a child.
- `open-calendar` — open the calendar page for a child.
- `first-class` — `{ open }`: true once per browser session, for the first
  dashboard to show grades, which then opens its first class (its week and
  grade chart) so people see that a class opens (`src/first-class.js`). Kept
  as `firstClassShown` in `storage.session`, which the browser empties on a
  restart and when the extension is updated or reloaded; without it (Safari
  before 16.4), in the background's memory.
- `open-options` — open the settings page (content scripts can't); with `section` (and `kid`), at that section for that child (`optionsPath`, `src/options-link.js`).
- `run-live-probe` — dev builds, extension pages only.
- `grades-page-url` — dev builds only: remember the last Grades URL.

To a content script (browser.tabs.sendMessage):

- `page-fetch` — make a read-only same-origin request from the page and
  return the answer (page-fetch.js), when the background's own requests
  reach Schoology signed out (Safari).

## Extension file layout

- `extension/manifest.json` — MV3. permissions: `storage`, `alarms`,
  `scripting`, `tabs`. host_permissions: `https://*.schoology.com/*`.
  action default_popup: `popup/popup.html`. background service_worker:
  `background.js`. content_scripts on `https://*.schoology.com/*` -> `content.js`.
  options_page: `options/options.html`.
- `extension/background.js` — service worker. Top-level listeners only. Alarm
  `refresh-grades` (every 60 min, only while Chrome runs) + `chrome.runtime.onMessage`
  (see Messages above). Delegates fetching to
  schoology.js and parsing to parser.js; writes results to storage; never holds
  grades in globals.
- `extension/content.js` — runs on Schoology Grades pages (document_idle + a
  MutationObserver wait for the grades table). Scrapes the RENDERED DOM with the
  same multi-signal Missing detection as the parser, sends `{ type: 'grades-scraped',
  url, courses }` to the background, reports who is signed in (`page-user`),
  and answers `page-fetch`. Dev builds also report the page URL for the live
  probe. Adds only the dashboard panel to the page.
- `extension/popup/` — dashboard UI. Reads `dashboards` + `settings` from
  storage on open. Parent view: one section per child + GO/NO-GO badge with
  reason. Student view: just their own dashboard, Schoology avatar
  (`pictureUrl`), class icons, NO GO/NO-GO emphasis (badge hidden unless a
  parent enabled it in settings). "Refresh now" button. "Demo data" button that
  loads the bundled fixture snapshot so the extension works out of the box with
  zero setup. Shows `updatedAt` and a stale warning if data is older than 24h.
- `extension/options/` — one settings page, saved on every change:
  Account (connection, children, Refresh now), Family rules (passing grade,
  Missing limit, GO/NO-GO badge), Display (Doing well / Not so good windows,
  panel on Schoology pages, refresh when Schoology opens = `autoRefresh`, who
  sees grades, percent/points, hide overdue work older than a week =
  `hideOldOverdue`), Privacy & data (clear saved grades and
  marks), Developer (dev  builds: data source, live test, demo data). Profile pictures always come
  from Schoology (initials when there is none).
- `scripts/build.mjs` — `node scripts/build.mjs [--dev]`: bundles `src/*.js`
  with esbuild into `dist/`, copies manifest/popup/options/content. `--dev`
  adds `http://localhost/*` to host_permissions and renames the extension
  "(Dev)" so Playwright e2e can point it at the mock server. Prod build must
  NOT contain localhost permissions.

## Mock Schoology server (test/)

`test/mock-server/server.js` serves the live endpoint shapes above, with HTML
rendered in the live Grades markup by `test/mock-server/markup.js`. All people
and data are made up. Personas via `POST /login?as=student|parent`:
- student "Alex Student": Algebra 2 (68%), American Literature (82%, 1 Missing),
  United States History (95%), Advisory 11 (no grades);
- parent with "Sam Rivera" (2 Missing + a 55% class = NO-GO) and "Jamie Rivera"
  (1 Missing, all classes >= 90 = GO); the viewed child is a cookie switched by
  `/parent/home?child_uid=`.

## Tests

- Unit (vitest, `test/unit/`): `rules.test.js`, `classifier.test.js`,
  `parser.test.js` (live-markup fixture + mock markup), `schoology.test.js`
  (fetch layer against the mock server with a stub fetch).
- E2E (Playwright, `test/e2e/extension.spec.js`): launches Chromium with the
  unpacked DEV build, starts the mock server, sets `settings.schoologyBase` to
  the mock URL via the extension options page, clicks Refresh, and asserts the
  popup renders correct Missing counts and GO/NO-GO verdicts for BOTH the
  student persona and the parent persona (two children). Uses
  `chromium.launchPersistentContext` with `--load-extension`.
- `npm test` = unit tests. `npm run test:e2e` = Playwright e2e (starts mock
  server automatically). `npm run build` / `npm run build:dev` = build script.

## Probe extension (test/probe/)

Minimal standalone MV3 extension that proves (or disproves) the two unproven
points against REAL Schoology. See `test/probe/README.md` (owned by the
probe workstream). It must: capture the exact Grades URL from the logged-in UI
(content script), fetch that URL from the service worker with
credentials:'include', record the evidence object from `runLiveProbe`, and show
results in its popup. Fallback buttons in the popup: "Fetch from popup" and
"Hidden tab scrape", each recording their own evidence. Results are written to
`test/probe/LIVE-TEST-RESULTS.md` after the browser-task run. Never put
credentials in the probe, logs, or the repo.
