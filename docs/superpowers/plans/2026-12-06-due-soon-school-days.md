# Due soon covers two school days — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Due soon holds unfinished work due from now through the end of the second school day (weekdays only), labelled Today / Tomorrow / short weekday.

**Architecture:** One pure helper, `dueSoonEnd(now)` in `rules.js`, gives the end of the span; `summarizeStudent` and `dueSoonCheck` use it. One label helper, `dueDayLabel(due, now)` in `dashboard-format.js`, names the day; the dashboard chip and the print page use it.

**Tech Stack:** plain ES modules, Vitest (unit), Playwright (e2e, Chromium locally).

**Spec:** `docs/superpowers/specs/2026-12-06-due-soon-school-days-design.md`

## Global Constraints

- School days are Monday to Friday, local time. No holidays.
- Monday to Thursday behaviour is unchanged: today and tomorrow.
- `dueToday` stays "due today"; `dueTomorrow` now means "after today, through the second school day". Field names don't change (daily log, print page and dashboard keep working).
- Labels: "Today", "Tomorrow", else `toLocaleDateString(undefined, { weekday: 'short' })` ("Mon"). "45 min" / "3 hours" rules unchanged.
- No real kid names in code, tests or commits.

## Review Focus

- Friday evening: Saturday- and Sunday-due work shows, labelled "Sat" / "Sun", and Monday's shows as "Mon".
- Sunday: Monday's work reads "Tomorrow", Tuesday's reads "Tue", Wednesday's doesn't show.
- Work with only a due date (no time) on a later day gets the weekday label, not "Tomorrow".
- Late Sunday night (11:30 pm): the span still ends at the end of Tuesday.
- Daylight-saving weekend: the span is built with `setDate`, so a 23- or 25-hour day doesn't shift it.

---

### Task 1: The span — `dueSoonEnd` and `summarizeStudent`

**Files:**
- Modify: `extension/src/rules.js` (near `startOfDay` ~219; `summarizeStudent` 254+: replace `dayAfterStart` with `dueSoonEnd(now)` in both Due soon branches ~353 and ~388)
- Modify: `SPEC.md:111` (Due soon line)
- Test: `test/unit/rules.test.js`

**Interfaces:**
- Produces: `export function dueSoonEnd(now: Date | number): Date` — local midnight at the start of the day after the second school day, counting `now`'s day when it's a weekday.

- [ ] **Step 1: Write the failing tests** in a `describe('Due soon covers two school days')`:
  - `dueSoonEnd`: Mon Dec 7 2026 noon → Wed Dec 9 00:00; Thu Dec 10 → Sat Dec 12 00:00; Fri Dec 11 → Tue Dec 15 00:00; Sat Dec 12 → Wed Dec 16 00:00; Sun Dec 13 23:30 → Wed Dec 16 00:00.
  - `summarizeStudent` with `settings.now` = Sun Dec 13 2026 12:00 and pending items due Mon 23:59, Tue 23:59, Wed 23:59, Sun 18:00: `dueToday` = [Sun], `dueTomorrow` = [Mon, Tue] (titles), Wed in neither.
  - Same items, `now` = Fri Dec 11 12:00 plus one due Sat 12:00: `dueTomorrow` = [Sat, Mon], Tue absent.
  - `now` = Sun with nothing due before Wed: both lists empty.
- [ ] **Step 2: Run** `npx vitest run test/unit/rules.test.js` — the new tests fail (`dueSoonEnd` not exported).
- [ ] **Step 3: Implement** `dueSoonEnd` (walk forward a day at a time with `setDate`, counting days whose `getDay()` isn't 0 or 6, stop after the second) and use it as the upper bound of `dueTomorrow` in both branches.
- [ ] **Step 4: Update SPEC.md** Due soon line: "outstanding items due from now through the end of the second school day (Mon–Fri; today counts when it's a weekday). `dueToday` is today; `dueTomorrow` is the rest of that span."
- [ ] **Step 5: Run** `npx vitest run` — all pass.
- [ ] **Step 6: Commit** `rules.js`, `SPEC.md`, `rules.test.js`: "Due soon: the next two school days, not just today and tomorrow".

### Task 2: Labels — dashboard chip and print page

**Files:**
- Modify: `extension/src/dashboard-format.js` (new export)
- Modify: `extension/src/dashboard-sections.js:135` (`dueSoonWhen` fallback)
- Modify: `extension/src/print-view.js:163` (the literal `'Tomorrow'`)
- Test: `test/unit/dashboard-view.test.js` (beside the `dueSoonWhen` tests ~458), `test/unit/print-view.test.js`

**Interfaces:**
- Consumes: `dueTomorrow` from Task 1.
- Produces: `export function dueDayLabel(due: string, now: number): string` — "Today" for today's local date, "Tomorrow" for the next, else the short weekday. Unparseable `due` → "Tomorrow" (the old fallback).

- [ ] **Step 1: Write the failing tests:**
  - `dueDayLabel` with now = Sun Dec 13 2026 12:00: Mon Dec 14 23:59 → "Tomorrow"; Tue Dec 15 23:59 → "Tue"; date-only `'2026-12-15'` → "Tue"; Sun 18:00 → "Today".
  - `dueSoonWhen({ due: <Tue 23:59> }, 'tomorrow', <Sun noon>)` → "Tue"; `dueSoonWhen({ due: <Mon 23:59> }, 'tomorrow', <Sun noon>)` → "Tomorrow"; existing "45 min" / "3 hours" tests unchanged.
  - `renderDue` on Sunday noon with a Tuesday item renders `<span class="chip tomorrow"…>Tue</span>`.
  - Print view on Fri Dec 11 2026 noon with a Monday item: its sub line contains "Mon", not "Tomorrow".
- [ ] **Step 2: Run** `npx vitest run test/unit/dashboard-view.test.js test/unit/print-view.test.js` — new tests fail.
- [ ] **Step 3: Implement** `dueDayLabel`; `dueSoonWhen` returns `dueDayLabel(a.due, now)` where it returned the 'Tomorrow' fallback (keep `'Today'` for `day === 'today'`); `print-view.js` uses `dueDayLabel(a.due, now)` for `dueTomorrow` rows (it already has a `now`; check the name in scope).
- [ ] **Step 4: Run** `npx vitest run` — all pass.
- [ ] **Step 5: Commit**: "Due soon: name the day (Mon, Tue) past tomorrow".

### Task 3: Assignment-page check, then the whole thing

**Files:**
- Modify: `extension/src/assignment-page.js:144` (`dueSoonCheck`)
- Test: `test/unit/assignment-page.test.js`

**Interfaces:**
- Consumes: `dueSoonEnd` from Task 1 (import from `./rules.js`; neither file imports anything, so there's no cycle).

- [ ] **Step 1: Write the failing test:** `dueSoonCheck` with now = Sat Dec 12 2026 12:00 on a pending item with `url` and `id` due Tue Dec 15 23:59 → true; due Wed Dec 16 09:00 → false.
- [ ] **Step 2: Run** `npx vitest run test/unit/assignment-page.test.js` — fails.
- [ ] **Step 3: Implement:** replace the `+2 days` end with `dueSoonEnd(now)`.
- [ ] **Step 4: Run** `npm run lint`, `npx vitest run`, then `npm run test:e2e -- --project=chromium` from the repo root — all pass.
- [ ] **Step 5: Commit**: "Assignment pages: the same two-school-day Due soon".
- [ ] **Step 6: Check in the dev browser** (`npm run chromium`, already running on CDP port 9333: rebuild and reload the extension): on Sunday, a kid whose next work is Tuesday sees it in Due soon labelled "Tue".
