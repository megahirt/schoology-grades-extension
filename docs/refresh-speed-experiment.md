# Refresh speed: per-child preview reads (option 5)

Run live on app.schoology.com with our parent account (three children),
2026-12-03 between 04:00 and 06:30. Scripts ran in the signed-in dev
Chromium and parsed pages with the extension's own parser. Children are A,
B, C below; no names or ids are written down.

## Short answer

**Doable and robust in everything tested, in one specific form:**

1. Read every child's **whole grades report at once**, each through a
   preview link that names the child:
   `/course/<one of the child's courses>/preview/<child uid>/parent?url=parent/grades_attendance/grades`
2. Then check assignment pages **one child at a time** (two pages at a time,
   as option 1 now does).

That replaces 12 requests one after another (switch, confirm, report,
confirm, for each child) with 3 requests at once. **The reports went from a
median of 6.7 s to 1.6 s**, and they never once came back wrong. A real
refresh should go from about 9.2 s today to about 4 s.

The form first proposed (one preview link per class, everything at once)
is **not workable**: Schoology's rate limit refuses it.

## What was tested

| Test | Rounds | Result |
|---|---|---|
| Whole reports, all children at once, vs today's method | 15 | 45 of 45 identical |
| Same, while another "tab" switched child every 250 ms | 10 | 30 of 30 identical |
| Same, through the one class two of the children share | 10 (+8) | 20 of 20 identical* |
| Full prototype: reports at once, then page checks | 16 | reports 48 of 48 right; page checks: see below |
| Bad course id: another child's, a made-up one, a made-up child | 1 each | 403, session unchanged: safe to detect |

\* The first shared-class run "differed" after midnight. The parser
decides overdue against today's date, so a baseline from before midnight
can't match. With one fixed clock, all 10 rounds matched.

"Identical" means every class, grade, grading period and assignment field
was the same as today's method. On top of that, each answer was checked:

- the page's own settings name the child the link asked for
  (`"uid":<child>,"name":…`);
- every assignment link in it names that child;
- the status is 200.

## What I found about Schoology

- **The report preview renders in place.** It's a single 200 response, and
  the page names the child the link asked for, even when the session was
  viewing another child. That's why reading every child at once is safe.
- **Assignment preview links redirect.** The first request switches the
  session to the child, then redirects to the page, which is read as
  whichever child the session is on by then. Read at the same time as
  another child's pages, they came back for the wrong child or 403. So
  page checks must stay one child at a time.
- **Rate limit: 429 Too Many Requests, `Retry-After: 10`.** Roughly 3
  requests a second is fine; about 6 a second gets refused within about 20
  requests. 31 per-class requests at once had most refused. (I didn't
  probe it harder, so as not to hammer the live site.)
- **Two pages from different classes read at once can trip each other**,
  even for the same child: 403 on a course page in 2 of 6 rounds, never
  one at a time. This affected option 1 as first built.

## Changes already made on this branch because of this

- **Option 1 (pages two at a time):** a 403 from two pages read at once is
  now read again on its own afterwards, and a 429 is waited out and read
  once more. Live: 30 of 30 children's checks gave the same answers as one
  at a time, 95 s instead of 137 s in all. Twice a 429 made one child's
  check slower (13.6 s instead of 5.7 s).
- **Every parent's assignment page must name the right child.** This
  closes a gap in today's code: a parent switching child in another tab
  during a refresh could get one child's page read for another. It was
  seen live in the chaos runs, and it would matter most in the class two
  children share. A page naming another child is read again on its own;
  if it still does, it counts as unread and the item stays as it was.
- **Option 3:** the child on screen is read first and saved as soon as
  they're done (live: 3.2 to 4.2 s instead of waiting for everyone).

## Built (branch per-child-preview-refresh)

How it works:
- Every child's report is read at once through the preview link, with one
  class id per child taken from the last refresh.
- A preview counts only if all of these hold:
  - it is a signed-in 200 page at the same address (not redirected);
  - the page settings name that child;
  - it parses into at least one class;
  - no assignment link names another child.
- If any check fails, that child is read the old way (switch, confirm, read,
  confirm). The first refresh, with no saved data, is read the old way.
- Assignment pages are still checked one child at a time, the child on
  screen first.
- The viewed child is restored at the end.

Tested live on 2026-12-03, 07:40 to 09:00, during school hours. The
extension's own code was run in Node, with each request made inside the
signed-in Schoology tab. Each round read the old way, then the new way, and
compared every class, grade, assignment and page-check answer.

| Run | Rounds | Result |
|---|---|---|
| Plain | 15 | 45 of 45 identical. All read through the preview, and the viewed child was restored every time. |
| Another tab switching child every 250 ms | 10 | 29 of 30 identical (see below) |
| Same, with a third read on any difference | 15 | 45 of 45 reports identical. 1 page-check difference (see below) |
| Real extension refresh, each child on screen in turn | 3 | All via preview, no errors |

- **The one report difference** was one item's due date for child C, in
  the 45 seconds between the old read and the new one. Our other
  explanation was that another child's data had mixed in. That would need
  a class two children share, with a different due date for each child.
  The only shared class is A and B's, and none of its items has a
  different due date per child. C isn't in it. The likely cause is a
  teacher editing the date during school hours, and every later round
  matched. To be sure next time, the test script now re-reads on any
  difference to see which read was right; that never happened again in
  15 more rounds.
- **The page-check difference** came from the assignment page checks
  (option 1), not the reports. Another tab switching child every 250 ms
  can make a page name the wrong child twice in a row. The page then
  counts as unread and the item keeps its old answer, as designed.
- **Speed:**
  - Test script, which re-reads every assignment page each time: median
    16.2 s before, 10.2 s now.
  - Real extension: 5.8 to 6.8 s, down from about 9.2 s.
  - The child on screen is saved in 2.9 to 4.1 s.
- A 429 happened in about 1 round in 4 under chaos. It slowed the
  assignment page checks (about 20 s that round) but never changed an
  answer.

Still untested:
- other families or schools, including npchristian.org;
- the Safari path, which fetches through the page (the same checks apply);
- a child with no classes. Their preview has no classes, so it falls back
  to the old way, which reports it as before.
