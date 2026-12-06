# Due soon covers two school days

## Why

Due soon shows work due today and tomorrow. On a Sunday, a kid sitting down
to do homework sees nothing when the next work is due Tuesday, even though
that's exactly what they want to get ahead on. Saturday is worse: Monday is
out of reach too. Due soon should always answer "what's due in the next two
school days?"

## Goals

- Due soon covers today (when it's a weekday) and the next school day, with
  Saturday and Sunday skipped.
- Nothing falls through: weekend-due work inside that span still shows.
- Weekday behaviour Monday to Thursday stays exactly as it is.

## Non-goals

- Holidays and school breaks. The extension can't know them ahead of time;
  only weekends are skipped.
- A separate "Coming up" section, or moving the week to start on Sunday.

## Approaches

1. **Due soon counts school days (chosen).** Same section, same two-day
   promise, measured in school days.
2. Widen Due soon to three school days. Rejected: Due soon is meant to be
   two days.
3. Keep Due soon as is and add a "Coming up" section. Rejected: more
   sections, and Due soon would still be empty on a Sunday.
4. Start the week on Sunday. Rejected: moves the gap to Saturday and doesn't
   touch Due soon.

## The rule

Due soon holds unfinished work due from now until the end of the second
school day, counting today when it's a weekday.

| Looking on | Covers |
|---|---|
| Mon–Thu | today and tomorrow |
| Friday | Friday, the weekend, Monday |
| Saturday | the weekend, Monday, Tuesday |
| Sunday | Sunday, Monday, Tuesday |

## Labels

"Today" and "Tomorrow" as now (plus "45 min" / "3 hours" when it's close).
Any later day shows its short weekday name: "Mon", "Tue". Sunday looking at
Monday reads "Tomorrow".

## Where it applies

Everything that means Due soon: the dashboard section, the print page, the
daily log's Due soon counts and the assignment-page check (`dueSoonCheck`).
SPEC.md's Due soon line is updated.

## Left to the builder

- Keep `dueToday` / `dueTomorrow` or split differently: `dueToday` stays
  today; the rest of the span goes in `dueTomorrow` (documented in SPEC as
  "after today, through the second school day"), so callers keep working.
- Unit tests for each day of the week and for an empty Due soon.
