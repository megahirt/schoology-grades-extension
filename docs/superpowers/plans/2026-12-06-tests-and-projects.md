# Tests & projects — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A 🗓️ Tests & projects section under Due soon listing tests, quizzes, projects and test reviews due after Due soon's span through the end of next week (inside the quarter), with a small tag on such items while they're in Due soon.

**Architecture:** A pure module `extension/src/big-work.js` decides what an assignment is (test / project / review) from its title and grading category and orders the section. `summarizeStudent` (rules.js) tags Due soon items and builds a new `testsAhead` list. The dashboard and print page render it.

**Tech Stack:** plain ES modules, Vitest, Playwright (Chromium locally).

**Spec:** `docs/superpowers/specs/2026-12-06-tests-and-projects-design.md`

## Global Constraints

- Grade data only (title + `course.categories[].title` via `assignment.categoryId`, matched as in grade-history.js:56–70: `String(a.categoryId || a.periodId || '')`). No calendar feed.
- Whole words, any case. Test words: test, quiz, exam, midterm; "final" only next to exam/test. Project words: project, presentation, speech, essay, report; "paper" not after "on".
- Window: from `dueSoonEnd(now)` up to `min(Monday 00:00 after next week, end of the current quarter)`.
- Unfinished only: not graded, not submitted, not marked turned in / done, not Missing, not excused, not past due.
- No effect on GO/NO-GO, the week bar, streaks or records. Hidden when empty.
- No real kid names in code, tests or commits (Sam, Jamie, Alex, Riley).

## Review Focus

- A class with no quarters (semester only, or no dated periods): no quarter cap, window is just the two weeks.
- An "Assessments" category item titled "Persuasive Speech": a project (speech), not a test.
- A review due after its test (a "Test corrections review"): stays a separate line, not indented under the earlier test.
- Two tests in one class with one review between them: the review goes under the next test after it, not the first.
- Band "Playing Tests" category: counts as tests.

---

### Task 1: What counts — `big-work.js`

**Files:**
- Create: `extension/src/big-work.js`
- Test: `test/unit/big-work.test.js`

**Interfaces:**
- Produces:
  - `export function categoryTitle(a, course): string` — the item's grading-category title, '' when none.
  - `export function bigKind(title: string, category = ''): 'test' | 'project' | 'review' | null`.
  - `export function orderAhead(items): Array<{ a, prep: boolean }>` — items (each with `due`, `courseId`, `bigKind`) by due date; a `review` is moved directly under the first `test` in the same `courseId` due at or after it, with `prep: true`; otherwise it keeps its place with `prep: false`.

- [ ] **Step 1: Write the failing tests** (`bigKind`), each one `expect(bigKind(title, category)).toBe(kind)`:
  - test: `('WWI / 1920s Test','Assignments')`, `('Unit 1b Test','Tests (45%)')`, `('USA States Quiz #2 (East)','Test')`, `('Exam','Quizzes/Tests/Projects')`, `('Honors English 10 2026 S1 Exam','Assessments')`, `('Biblical Narrative Open Notes Quiz','Quizzes')`, `('Scales','Playing Tests')`, `('Final Exam','')`, `('Chapter 3 Midterm','')`.
  - review: `('Unit 5 Test Review','Tests/Quizzes')`, `('Exam Review','Homework')`, `('Gimkit Exam Review VOCAB','Participation')`, `('Chapter 4 Study Guide','Tests')`.
  - project: `('Persuasive Speech','Assessments')`, `('Christmas Presentation','Projects/Presentations')`, `('Final PRINTED essays','Homework')`, `('Research paper','')`, `('Science Fair','Projects')`.
  - null: `('5.5 Lesson Check (on paper)','Lesson Checks')`, `('Supreme Court Analysis','Work')`, `('Contest entry','')`, `('Final reflection','Homework')`, `('Vocabulary review','Homework')`, `('Reading log','Assessments')`.
  - `categoryTitle({ categoryId: '7-12' }, { categories: [{ id: '7-12', title: 'Tests (45%)' }] })` → `'Tests (45%)'`; missing → `''`.
  - `orderAhead`: in course c1, Review A (Mon), Test A (Tue), Review B (Wed), Test B (Fri) → titles in order `Test A, Review A, Test B, Review B`, with `prep` `false, true, false, true`. A review in c2 with no c2 test stays alone (`prep: false`). A review due after the only test in its class stays alone.
- [ ] **Step 2: Run** `npx vitest run test/unit/big-work.test.js` — fails (module missing).
- [ ] **Step 3: Implement** the three functions. Order of checks in `bigKind`: review (review / study guide, with a test word in the title or a test category) → test (title test word, or a test/quiz/exam category, or an "assessment"-only category plus a title test word) → project (project/presentation category, or a project word in the title) → null. "Final" alone is not a test word.
- [ ] **Step 4: Run** the file — passes.
- [ ] **Step 5: Commit** "Tests & projects: tell tests, reviews and projects from titles and categories".

### Task 2: The list — `summarizeStudent`

**Files:**
- Modify: `extension/src/rules.js` (`currentPeriodStart` ~207; Due soon branches in `summarizeStudent` ~355 and ~400; return object)
- Modify: `SPEC.md` (new bullet after Due soon)
- Test: `test/unit/rules.test.js`

**Interfaces:**
- Consumes: `bigKind`, `categoryTitle` (Task 1); `dueSoonEnd` (rules.js).
- Produces:
  - `export function testsAheadEnd(now): Date` — local midnight on the Monday after next week (weeks run Monday to Sunday): Sun Dec 13 → Mon Dec 21 00:00; Wed Dec 9 → Mon Dec 21 00:00; Mon Dec 14 → Mon Dec 28 00:00.
  - `export function currentPeriodEnd(course, now): Date | null` — the end of the quarter containing `now` (non-top-level, non-exam period with `start <= now <= end`), else the semester's, else null.
  - Summary gains `testsAhead: item[]` (each item has `bigKind`), and Due soon items get `bigKind` (null when ordinary).

- [ ] **Step 1: Write the failing tests** (`describe('Tests & projects')`, `settings.now` = Sun Dec 13 2026 12:00):
  - `testsAheadEnd`: Sun Dec 13 → `new Date(2026,11,21)`; Wed Dec 9 → `new Date(2026,11,21)`; Mon Dec 14 → `new Date(2026,11,28)`.
  - Course with pending items: 'Unit 1b Test' Tue Dec 15 (in Due soon, `bigKind` 'test', not in `testsAhead`), 'Persuasive Speech' (category Assessments) Wed Dec 16, 'Unit 5 Test' Fri Dec 18, 'Ordinary worksheet' Thu Dec 17, 'Exam' Mon Dec 21 (past the window) → `testsAhead` titles `['Persuasive Speech','Unit 5 Test']`.
  - Same course with a quarter ending Thu Dec 17 23:59 (`periods: [{ title: 'Q2', start: '2026-10-19T00:00:00', end: '2026-12-17T23:59:59' }]`) → `['Persuasive Speech']`.
  - A course with no periods → no quarter cap (the first case's result).
  - Graded, submitted, marked-done, Missing and excused tests in the window → not in `testsAhead`.
  - `summary.verdict` and `dueToday`/`dueTomorrow` lengths are unchanged by the new list (existing Due soon tests still pass).
- [ ] **Step 2: Run** `npx vitest run test/unit/rules.test.js` — new tests fail.
- [ ] **Step 3: Implement**: compute `kind = bigKind(a.title, categoryTitle(a, course))` per assignment; set `item.bigKind = kind` where Due soon pushes; where an unfinished item (both the paper-work branch and the final branch) falls at or after `dueSoonUntil`, push to `testsAhead` when `kind` and `due < min(testsAheadEnd(now), currentPeriodEnd(course, now) ?? Infinity)`. Sort `testsAhead` by due.
- [ ] **Step 4: Update SPEC.md**: a "Tests & projects" bullet after Due soon stating the rules above (what counts, window, no repeats, no effect on the verdict).
- [ ] **Step 5: Run** `npx vitest run` — all pass.
- [ ] **Step 6: Commit** "Tests & projects: the list in the summary, and tags on Due soon".

### Task 3: The section and the tag on the dashboard

**Files:**
- Modify: `extension/src/dashboard-format.js` (new `aheadLabel`)
- Modify: `extension/src/dashboard-sections.js` (`SECTION_EMOJI.tests = '🗓️'`; new `renderTestsAhead`; call it after `renderDue` at ~708; tag in `renderDue` rows)
- Modify: `extension/src/dashboard.css` (`.big-tag`, `.ahead-row.prep`)
- Test: `test/unit/dashboard-view.test.js`

**Interfaces:**
- Consumes: `summary.testsAhead`, item `bigKind` (Task 2); `orderAhead` (Task 1).
- Produces: `export function aheadLabel(due, now): string` — short weekday ("Wed") when due before next week's Monday, else weekday + month + day ("Mon, Dec 21" as `toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })`).
  `export function renderTestsAhead(full, { now }): string` — '' when empty.

- [ ] **Step 1: Write the failing tests** (now = Wed Dec 9 2026 12:00):
  - `aheadLabel(<Fri Dec 11>)` → `'Fri'`; `aheadLabel(<Tue Dec 15>)` → `new Date(2026,11,15).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })`.
  - `renderStudentBody` with Unit 5 Test (Fri Dec 11), Unit 5 Test Review (Thu Dec 10 — inside Due soon, so in Due soon with tag), Persuasive Speech (Tue Dec 15) → html has `Tests &amp; projects · 2`, the Due soon row for the review contains `class="big-tag review"` and text `review`, and the section lists Unit 5 Test before Persuasive Speech.
  - A review due Mon Dec 14 and its test due Wed Dec 16 in the same class (both outside Due soon): the review row has class `prep` and comes right after the test row.
  - No qualifying items → html has no `Tests &amp; projects`.
- [ ] **Step 2: Run** `npx vitest run test/unit/dashboard-view.test.js` — fails.
- [ ] **Step 3: Implement**: rows like `renderDue`'s (title link, class, chip with `aheadLabel`), no mark button; `prep` rows indented; section via the existing `section(title, rows, emoji)` helper, title `Tests & projects · N`. In `renderDue`, a row whose `a.bigKind` is set gets `<span class="big-tag ${kind}">${kind}</span>` after the title. CSS: small rounded tag, muted purple (matches the mockup); `prep` rows indented 16px with a "↳" lead.
- [ ] **Step 4: Run** `npx vitest run` — all pass.
- [ ] **Step 5: Commit** "Tests & projects: the section under Due soon, and tags in Due soon".

### Task 4: Print page, then the whole thing

**Files:**
- Modify: `extension/src/print-view.js` (a `list('Tests & projects', …, 'tests', box)` after Due soon in the left column; `EMOJI.tests`)
- Test: `test/unit/print-view.test.js`

- [ ] **Step 1: Write the failing test:** on Wed Dec 9 2026 noon, a sheet with 'Unit 5 Test' due Tue Dec 15 contains `Tests &amp; projects` and `Unit 5 Test`, with its sub line containing the `aheadLabel` text.
- [ ] **Step 2: Run** `npx vitest run test/unit/print-view.test.js` — fails.
- [ ] **Step 3: Implement** the list (prep rows' titles prefixed "↳ ").
- [ ] **Step 4: Run** `npm run lint`, `npx vitest run`, `npm run test:e2e -- --project=chromium` — all pass.
- [ ] **Step 5: Commit** "Print page: Tests & projects".
- [ ] **Step 6: Dev browser:** `npm run build:dev`, reload the extension over CDP (port 9333), reload the parent home page once, and read the panel: a Tests & projects section with the coming exams (inside the quarter), and tags on Due soon's tests.
