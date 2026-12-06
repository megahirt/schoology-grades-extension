# Tests & projects

Issue #156. Builds on the Due soon change (two school days) on the same branch.

## Why

A kid should see tests and projects coming early enough to start studying
or working on them, not the night before. Due soon only looks two school days
ahead, and this is work you can't do in one night.

## Goals

- A **🗓️ Tests & projects** section right under Due soon, on the student's
  and the parent's dashboard.
- It covers work due from now through the end of next week (Sunday), and
  never past the end of the current quarter. On a Sunday the coming school
  week counts as this week (decided after the first build).
- Tests, quizzes, projects, and the reviews and study guides that prepare for
  a test.
- Nothing is listed twice: once an item falls within Due soon's two school
  days, it moves up to Due soon with a small tag.

## Non-goals

- Schoology's calendar feed (test-day events, its `common-assessment` type).
  Researched in docs/ideas.md; left for later.
- A way to hide a wrong match. Wait and see how good the matching is.
- Any effect on GO/NO-GO, the progress bar, streaks or records.

## Approaches

1. **Its own section, no repeats (chosen).** Due soon stays "tonight's list";
   the new section only holds what's further out; tags in Due soon still flag
   the big things.
2. Its own section listing everything, so near tests show in both lists.
   Rejected: repeats.
3. A "coming up" tail inside Due soon. Rejected: Due soon gets long and mixes
   tonight's work with next week's.

Data source: the grade report only (titles and grading categories), not the
calendar feed, for the first version.

## What counts

From the grade data the extension already has: the title, and the class's
grading category (`course.categories[].title`, matched by
`assignment.categoryId`). Whole words, any case.

- **Test:** the title has test, quiz, exam or midterm, or "final" next to
  exam or test ("Final Exam", "Final Test"); or the category has test, quiz,
  exam or assessment. Exception: in a category whose only such word is
  "assessment", the title must also have a test word.
- **Project:** the category has project or presentation; or the title has
  project, presentation, speech, essay or report, or "paper" not after "on"
  ("Research paper" counts, "Lesson Check (on paper)" doesn't).
- **Review:** the title has review or "study guide" and is tied to a test (a
  test word in the title or a test category). A review is shown as prep.
- Only unfinished work: not graded, not submitted, not marked turned in or
  done, not Missing, not past due.

Checked against the family's real upcoming work (Dec 2026): it picks up the
unit tests, quizzes, exams, the exam and test reviews, the speech, the
presentation and the essays, and leaves out "Final PRINTED essays"'s false
"final" (it's still in, as an essay).

## The section

- One line each, like Due soon: title, class, and when: the short weekday
  ("Wed"), with the date ("Wed, Dec 16") only when two days ahead share
  that weekday (decided after the first build).
- Order: by due date. A review sits indented right under its test when they
  share a class and the review is due on or before the test.
- Each review moves to Due soon on its own schedule, even if its test is
  further out.
- Hidden when empty, like the other sections.

## In Due soon

Items that would count here but fall within Due soon's span stay in Due soon
and get a small tag: "test", "project" or "review".

## Print page

A short "Tests & projects" list after Due soon, cut with "+N more" like the
others. The three-kid sheet (#157) will use it.

## Constraints

- No real kid names in code, tests or commits (use Sam, Jamie, Alex, Riley).
- SPEC.md gets a Tests & projects entry.

## Left to the builder

- Where the matching lives (a small pure module is fine) and the summary
  field names.
- The tag's look.
