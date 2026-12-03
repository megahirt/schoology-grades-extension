# Refresh speed: the per-child preview experiment (option 5)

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

## If we build option 5

- **A course id per child:** take one from the last saved dashboard. On
  the first refresh, or if the preview answers anything but a 200 page
  naming that child, fall back to today's switch-and-read for that child.
- **Keep every check above on each report:** status 200, page names the
  child, links name the child, the page parses. Any failure falls back.
- **Restore the parent's viewed child at the end**, as today. The previews
  leave the session on whichever child finished last.
- **Still untested:**
  - during the school day, when Schoology is busier (everything here ran
    at night);
  - other families or schools, including npchristian.org;
  - a child with no classes;
  - the Safari path, which fetches through the page.

  A short daytime re-run of the same checks before shipping would
  close the first of these.
